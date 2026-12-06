import { useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Radius, Size } from '../../constants/design';
import { authStore } from '../../constants/authStore';
import { googleSignInMobile, type AuthResponse } from '../../lib/api';
import { requestGoogleIdToken } from '../../lib/google-sign-in';
import { openPrivacyPolicy, openTermsOfService } from '../../lib/legal';
import { MIN_SIGNUP_AGE, checkDateOfBirth, friendlyServerMessage } from '../../lib/signup-validation';
import { DateOfBirthField } from './DateOfBirthField';
import { GoogleLogo } from './GoogleLogo';

type Role = 'seeker' | 'hirer';

const ROLES: { value: Role; label: string }[] = [
  { value: 'seeker', label: 'Find Opportunities' },
  { value: 'hirer', label: 'Hiring Talent' },
];

/**
 * "Continue with Google" for the login and sign-up screens. A person with an account goes straight in. Someone new is first
 * asked what Google cannot tell us: whether they are hiring, and their date of birth.
 */
export function GoogleSignInButton({ label, initialRole }: { label: string; initialRole: Role }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<{ idToken: string; firstName: string; email: string } | null>(null);
  const [role, setRole] = useState<Role>(initialRole);
  const [dob, setDob] = useState({ day: '', month: '', year: '' });

  const enter = (session: AuthResponse) => {
    setPending(null);
    authStore.setSession(session.token, session.user);
    authStore.setRole(session.user.role === 'hirer' ? 'hirer' : 'seeker');
    router.replace('/(auth)/loading');
  };

  const run = async (step: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await step();
    } catch (failure) {
      setError(failure instanceof Error ? friendlyServerMessage(failure.message) : 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    run(async () => {
      const idToken = await requestGoogleIdToken();
      if (!idToken) return;
      const result = await googleSignInMobile({ idToken });
      if ('needsDetails' in result) {
        setRole(initialRole);
        setPending({ idToken, firstName: result.profile.firstName, email: result.profile.email });
      } else {
        enter(result);
      }
    });

  const finish = () =>
    run(async () => {
      if (!pending) return;
      const checked = checkDateOfBirth(dob.day, dob.month, dob.year);
      if (!checked.ok) throw new Error(checked.message);
      const result = await googleSignInMobile({ idToken: pending.idToken, role, dateOfBirth: checked.value });
      if (!('needsDetails' in result)) enter(result);
    });

  const message = error ? (
    <Text style={{ fontSize: 13, color: Colors.error, marginBottom: 12 }} className="font-sans" accessibilityRole="alert">{error}</Text>
  ) : null;

  return (
    <>
      {!pending && message}
      <TouchableOpacity
        testID="google-sign-in"
        onPress={start}
        disabled={busy}
        accessibilityRole="button"
        style={{ height: Size.controlHeight, backgroundColor: Colors.primary10, borderRadius: Radius.control, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 12 }}
      >
        {busy && !pending ? (
          <ActivityIndicator color={Colors.primary} />
        ) : (
          <>
            <View style={{ marginRight: 12 }}>
              <GoogleLogo size={20} />
            </View>
            <Text style={{ fontSize: 14, color: Colors.primary, fontWeight: 'bold' }} className="font-sans">{label}</Text>
          </>
        )}
      </TouchableOpacity>

      <Modal visible={pending !== null} animationType="slide" onRequestClose={() => setPending(null)}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, backgroundColor: Colors.bgScreen }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 22, fontWeight: 'bold', color: Colors.primary, marginBottom: 6 }} className="font-sans">
            {pending?.firstName ? `Almost done, ${pending.firstName}` : 'Almost done'}
          </Text>
          <Text style={{ fontSize: 14, color: Colors.textMuted, marginBottom: 20 }} className="font-sans">{pending?.email}</Text>

          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }} accessibilityRole="radiogroup">
            {ROLES.map((option) => {
              const active = role === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  testID={`google-role-${option.value}`}
                  onPress={() => setRole(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  style={{ flex: 1, height: 48, borderRadius: 12, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center', borderColor: active ? Colors.primary : Colors.borderDefault, backgroundColor: Colors.bgCard }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '600', color: active ? Colors.primary : Colors.textMuted }} className="font-sans">{option.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={{ fontSize: 13, fontWeight: '500', color: Colors.textDefault, marginBottom: 8 }} className="font-sans">Date of birth</Text>
          <DateOfBirthField {...dob} onChange={setDob} />
          <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 6, marginBottom: 16 }} className="font-sans">
            {`You must be ${MIN_SIGNUP_AGE} or older. It is never shown to other people.`}
          </Text>

          {message}
          <TouchableOpacity
            testID="google-finish"
            onPress={finish}
            disabled={busy}
            accessibilityRole="button"
            style={{ height: Size.controlHeight, borderRadius: Radius.control, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.primary }}
          >
            {busy ? <ActivityIndicator color={Colors.textOnPrimary} /> : <Text style={{ fontSize: 15, fontWeight: 'bold', color: Colors.textOnPrimary }} className="font-sans">Create account</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setPending(null); setError(''); }} accessibilityRole="button" style={{ height: 44, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontSize: 14, color: Colors.textMuted }} className="font-sans">Cancel</Text>
          </TouchableOpacity>
          <Text style={{ marginTop: 8, fontSize: 12, color: Colors.textMuted, lineHeight: 18, textAlign: 'center' }} className="font-sans">
            By creating an account you agree to our{' '}
            <Text style={{ color: Colors.primary, fontWeight: '600' }} onPress={() => void openTermsOfService()}>Terms of Service</Text>
            {' '}and{' '}
            <Text style={{ color: Colors.primary, fontWeight: '600' }} onPress={() => void openPrivacyPolicy()}>Privacy Policy</Text>.
          </Text>
        </ScrollView>
      </Modal>
    </>
  );
}
