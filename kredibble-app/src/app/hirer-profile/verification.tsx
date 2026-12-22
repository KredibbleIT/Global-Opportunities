import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2, ChevronLeft, Clock, FileText, ShieldAlert, ShieldCheck } from 'lucide-react-native';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { useToast } from '../../components/ui/ToastProvider';
import { authStore } from '../../constants/authStore';
import { Colors, Radius } from '../../constants/design';
import {
  VERIFICATION_DOCS, companyState, loadVerification, receivedCount, requestVerification, sendVerificationDoc,
  type CompanyState, type DocState, type VerificationKey, type VerificationSnapshot,
} from '../../lib/company-verification';
import { pickDocument, pickImage } from '../../lib/file-picker';

const DOC_STATUS: Record<Exclude<DocState, 'missing'>, { text: string; color: string; Icon: typeof Clock }> = {
  waiting: { text: 'Received', color: Colors.textMuted, Icon: Clock },
  approved: { text: 'Approved', color: Colors.success, Icon: CheckCircle2 },
  rejected: { text: 'Not accepted. Please send it again.', color: Colors.error, Icon: AlertCircle },
  lost: { text: 'This file did not reach us. Please send it again.', color: Colors.error, Icon: AlertCircle },
};

/** The box at the top: where the company stands and what to do next. */
const banner = (state: CompanyState, received: number): { title: string; text: string; bg: string; border: string; color: string } => {
  const amber = { bg: Colors.warningTint, border: '#FDE68A', color: Colors.warning };
  switch (state) {
    case 'verified':
      return { title: 'Verified company', text: 'Our staff checked your documents.', bg: Colors.successTint, border: '#BBF7D0', color: Colors.success };
    case 'rejected':
      return { title: 'Something needs to be sent again', text: 'Our staff could not accept every document. Replace the ones marked below.', bg: Colors.errorTint, border: '#FECACA', color: Colors.error };
    case 'review':
      return { title: 'Waiting for review', text: 'Our staff have your documents. We will tell you when they decide.', ...amber };
    case 'ready':
      return { title: 'Ready to send', text: 'All four documents have arrived. Send them for review to finish.', ...amber };
    default:
      return { title: 'Not verified yet', text: `${received} of ${VERIFICATION_DOCS.length} documents received. Add the rest, then send them for review.`, ...amber };
  }
};

/** Company verification: the four documents, what staff said about each, and the request for a review. Everything shown comes from the server. */
export default function VerificationCenterScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const [snapshot, setSnapshot] = useState<VerificationSnapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState<VerificationKey | 'request' | null>(null);

  useEffect(() => {
    let active = true;
    loadVerification()
      .then((data) => { if (active) { setSnapshot(data); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  const reload = () => setAttempt((count) => count + 1);

  const send = async (key: VerificationKey, isImage: boolean) => {
    try {
      const file = isImage ? await pickImage({ allowsEditing: true, aspect: [1, 1] }) : await pickDocument();
      if (!file) return;
      setSending(key);
      await sendVerificationDoc(key, file);
      setSnapshot((current) => (current ? { ...current, docs: { ...current.docs, [key]: 'waiting' } } : current));
      showToast('We received your document.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? `Not sent. ${err.message}` : 'Not sent. Please try again.', 'error');
    } finally {
      setSending(null);
    }
  };

  const askForReview = async () => {
    setSending('request');
    try {
      await requestVerification();
      setSnapshot((current) => (current ? { ...current, requested: true } : current));
      showToast('Sent. Our staff will review your documents.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? `Not sent. ${err.message}` : 'Not sent. Please try again.', 'error');
    } finally {
      setSending(null);
    }
  };

  const state = snapshot && companyState({ ...snapshot, verified: authStore.company?.verified });
  const top = state && banner(state, receivedCount(snapshot.docs));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
          style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: Colors.borderDefault, backgroundColor: Colors.white, justifyContent: 'center', alignItems: 'center' }}
        >
          <ChevronLeft size={20} color={Colors.textHeading} />
        </TouchableOpacity>
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: Colors.textHeading }} className="font-sans">Company verification</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {!snapshot && !failed && <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />}
        {!snapshot && failed && <LoadFailed what="your documents" onRetry={() => { setFailed(false); reload(); }} />}

        {snapshot && top && (
          <>
            <View testID={`verification-${state}`} style={{ flexDirection: 'row', gap: 10, borderRadius: Radius.card, padding: 16, marginBottom: 20, borderWidth: 1, backgroundColor: top.bg, borderColor: top.border }}>
              {state === 'verified' ? <ShieldCheck size={22} color={top.color} /> : <ShieldAlert size={22} color={top.color} />}
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: top.color }} className="font-sans">{top.title}</Text>
                <Text style={{ fontSize: 13, lineHeight: 19, color: Colors.textBody, marginTop: 2 }} className="font-sans">{top.text}</Text>
              </View>
            </View>

            {VERIFICATION_DOCS.map(({ key, label, hint, isImage }) => {
              const docState = snapshot.docs[key];
              const status = docState === 'missing' ? null : DOC_STATUS[docState];
              const isSending = sending === key;
              return (
                <View key={key} testID={`document-${key}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.bgCard, borderRadius: Radius.card, padding: 14, borderWidth: 1, borderColor: Colors.borderDefault, marginBottom: 12 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.bgAlt, justifyContent: 'center', alignItems: 'center' }}>
                    <FileText size={18} color={Colors.textMuted} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.textBody }} className="font-sans">{label}</Text>
                    {status ? (
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 5, marginTop: 3 }}>
                        <View style={{ marginTop: 2 }}><status.Icon size={13} color={status.color} /></View>
                        <Text style={{ flex: 1, fontSize: 12, lineHeight: 17, color: status.color }} className="font-sans">{status.text}</Text>
                      </View>
                    ) : (
                      <Text style={{ fontSize: 12, lineHeight: 17, color: Colors.textMuted, marginTop: 3 }} className="font-sans">{hint}</Text>
                    )}
                  </View>
                  {isSending ? (
                    <ActivityIndicator size="small" color={Colors.primary} accessibilityLabel={`Sending ${label}`} />
                  ) : docState !== 'approved' && state !== 'verified' ? (
                    <TouchableOpacity
                      onPress={() => { void send(key, isImage); }}
                      disabled={sending !== null}
                      accessibilityRole="button"
                      accessibilityLabel={docState === 'missing' ? `Upload ${label}` : `Replace ${label}`}
                      style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: Radius.control, backgroundColor: Colors.primaryTransparent }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '600', color: Colors.primary }} className="font-sans">{docState === 'missing' ? 'Upload' : 'Replace'}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })}

            {state === 'ready' && (
              <TouchableOpacity
                testID="ask-for-review"
                onPress={() => { void askForReview(); }}
                disabled={sending !== null}
                accessibilityRole="button"
                accessibilityState={{ busy: sending === 'request', disabled: sending !== null }}
                style={{ marginTop: 8, minHeight: 52, borderRadius: Radius.control, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.primary }}
              >
                {sending === 'request' ? <ActivityIndicator color={Colors.white} /> : <Text style={{ fontSize: 15, fontWeight: '700', color: Colors.white }} className="font-sans">Send for review</Text>}
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
