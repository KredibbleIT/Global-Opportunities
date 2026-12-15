import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CheckCircle2, FileText, UserRound } from 'lucide-react-native';
import { Colors } from '../../constants/design';
import { authStore } from '../../constants/authStore';
import { lacksCv } from '../../lib/apply-prompt';

/** The longest note the server keeps with an application. */
export const APPLICATION_NOTE_MAX = 2000;

type Props = {
  visible: boolean;
  /** The listing's title and organisation, shown so the person knows what they are applying to. */
  title: string;
  organisation?: string;
  /** Shows the ambassador referral code field (the listing asks for codes). */
  asksForReferralCode: boolean;
  sending: boolean;
  onClose: () => void;
  /** Takes the person to the CV step of their profile. */
  onAddCv: () => void;
  onSend: (note: string, referralCode: string) => void;
};

/**
 * The in-app application: a sheet that shows what goes to the Desk (the person's profile and the CV saved on it), takes an optional note
 * and, when the listing asks for one, an ambassador's referral code, then sends it. Used for listings without their own application link,
 * and beside "Apply on the website" on listings where staff turned on in-app applications too.
 */
export function ApplyInAppSheet({ visible, title, organisation, asksForReferralCode, sending, onClose, onAddCv, onSend }: Props) {
  const [note, setNote] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [user, setUser] = useState(authStore.user);

  useEffect(() => authStore.subscribe(() => setUser(authStore.user)), []);

  const missingCv = lacksCv();
  const close = () => {
    if (!sending) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(17,24,39,0.45)', justifyContent: 'flex-end' }} onPress={close} accessibilityLabel="Close">
          <Pressable style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '92%' }} onPress={() => undefined}>
            <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 12, paddingBottom: 28 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#E5E6F2', marginBottom: 18 }} />

              <Text style={{ fontSize: 20, color: Colors.textBody }} className="font-heading font-bold" accessibilityRole="header">
                Apply in the app
              </Text>
              <Text style={{ fontSize: 14, lineHeight: 20, color: Colors.textMuted, marginTop: 4 }} className="font-sans" numberOfLines={2}>
                {organisation ? `${title} · ${organisation}` : title}
              </Text>

              {/* What goes with the application */}
              <Text style={{ fontSize: 13, fontWeight: '600', color: Colors.textBody, marginTop: 22, marginBottom: 8 }} className="font-sans">
                What we send
              </Text>
              <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#ECEDF5', backgroundColor: '#FAFAFD' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.primary10, alignItems: 'center', justifyContent: 'center' }}>
                    <UserRound size={18} color={Colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.textBody }} className="font-sans" numberOfLines={1}>
                      {user?.name || 'Your profile'}
                    </Text>
                    <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 1 }} className="font-sans" numberOfLines={1}>
                      {user?.email ? `Your profile · ${user.email}` : 'Your profile details'}
                    </Text>
                  </View>
                  <CheckCircle2 size={18} color={Colors.successDot} />
                </View>
                <View style={{ height: 1, backgroundColor: '#ECEDF5', marginHorizontal: 14 }} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: missingCv ? '#FEF3C7' : Colors.primary10, alignItems: 'center', justifyContent: 'center' }}>
                    <FileText size={18} color={missingCv ? '#B45309' : Colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.textBody }} className="font-sans">
                      {missingCv ? 'No CV yet' : 'Your CV'}
                    </Text>
                    <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 1 }} className="font-sans">
                      {missingCv ? 'You can apply without one, but a CV helps.' : 'The CV saved on your profile'}
                    </Text>
                  </View>
                  {missingCv ? (
                    <TouchableOpacity
                      onPress={onAddCv}
                      disabled={sending}
                      accessibilityRole="button"
                      testID="apply-sheet-add-cv"
                      hitSlop={8}
                      style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9999, backgroundColor: Colors.primary10 }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.primary }} className="font-sans">Add CV</Text>
                    </TouchableOpacity>
                  ) : (
                    <CheckCircle2 size={18} color={Colors.successDot} />
                  )}
                </View>
              </View>

              {/* The person's own note */}
              <Text style={{ fontSize: 13, fontWeight: '600', color: Colors.textBody, marginTop: 20, marginBottom: 6 }} className="font-sans" nativeID="apply-note-label">
                A note with your application (optional)
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                editable={!sending}
                multiline
                maxLength={APPLICATION_NOTE_MAX}
                placeholder="Why this opportunity, and what you would bring to it."
                placeholderTextColor={Colors.textMuted}
                accessibilityLabelledBy="apply-note-label"
                testID="apply-note-input"
                textAlignVertical="top"
                style={{ minHeight: 110, maxHeight: 200, borderRadius: 12, borderWidth: 1, borderColor: Colors.borderDefault, backgroundColor: Colors.bgCard, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontSize: 15, lineHeight: 21, color: Colors.textDefault }}
              />
              <Text style={{ fontSize: 11, color: Colors.textMuted, alignSelf: 'flex-end', marginTop: 4 }} className="font-sans">
                {`${note.length}/${APPLICATION_NOTE_MAX}`}
              </Text>

              {asksForReferralCode && (
                <>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: Colors.textBody, marginTop: 10, marginBottom: 6 }} className="font-sans" nativeID="referral-label">
                    Ambassador referral code (optional)
                  </Text>
                  <TextInput
                    value={referralCode}
                    onChangeText={setReferralCode}
                    editable={!sending}
                    placeholder="e.g. GOD-AB12CD"
                    placeholderTextColor={Colors.textMuted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    accessibilityLabelledBy="referral-label"
                    accessibilityHint="The code of the ambassador who told you about this opportunity"
                    testID="referral-code-input"
                    style={{ height: 48, borderRadius: 12, borderWidth: 1, borderColor: Colors.borderDefault, backgroundColor: Colors.bgCard, paddingHorizontal: 14, fontSize: 15, color: Colors.textDefault }}
                  />
                </>
              )}

              <TouchableOpacity
                onPress={() => onSend(note, referralCode)}
                disabled={sending}
                accessibilityRole="button"
                accessibilityState={{ busy: sending, disabled: sending }}
                testID="apply-sheet-send"
                style={{ marginTop: 22, height: 52, borderRadius: 14, backgroundColor: Colors.primary, opacity: sending ? 0.8 : 1, alignItems: 'center', justifyContent: 'center' }}
              >
                {sending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }} className="font-sans">Send application</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={close} disabled={sending} accessibilityRole="button" testID="apply-sheet-cancel" style={{ marginTop: 6, height: 46, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.textMuted }} className="font-sans">Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
