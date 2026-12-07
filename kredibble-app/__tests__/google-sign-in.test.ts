import * as SecureStore from 'expo-secure-store';
import { googleSignInMobile } from '../src/lib/api';
import { GOOGLE_FAILED_MESSAGE, requestGoogleIdToken } from '../src/lib/google-sign-in';

// "Continue with Google" in the app. ALL DATA IS FAKE.

jest.mock('react-native', () => ({ Platform: { OS: 'android', select: jest.fn(() => 'http://localhost:4000/api/v1') } }));

const mockSignIn = jest.fn();
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn().mockResolvedValue(true),
    signOut: jest.fn().mockResolvedValue(null),
    signIn: () => mockSignIn(),
  },
}));

const respond = (payload: unknown, status = 200) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: status < 300, status, json: async () => payload }) as unknown as typeof fetch;
};

beforeEach(() => {
  (SecureStore as unknown as { clearAll: () => void }).clearAll();
  mockSignIn.mockReset();
});

test('returns the ID token, or null when the person closes Google\'s window', async () => {
  mockSignIn.mockResolvedValueOnce({ type: 'success', data: { idToken: 'google-token' } });
  await expect(requestGoogleIdToken()).resolves.toBe('google-token');
  mockSignIn.mockResolvedValueOnce({ type: 'cancelled', data: null });
  await expect(requestGoogleIdToken()).resolves.toBeNull();
});

test('a failure from Google becomes a message fit to show', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockSignIn.mockRejectedValueOnce(new Error('DEVELOPER_ERROR'));
  await expect(requestGoogleIdToken()).rejects.toThrow(GOOGLE_FAILED_MESSAGE);
});

test('saves a session only once there is one', async () => {
  respond({ data: { needsDetails: true, profile: { email: 'a@example.com', firstName: 'A', lastName: 'B' } } });
  await googleSignInMobile({ idToken: 'google-token' });
  expect(await SecureStore.getItemAsync('kredibble_app_token')).toBeNull();

  respond({ data: { token: 'session-token', refreshToken: 'refresh', user: { id: 'u1', name: 'A B', email: 'a@example.com', role: 'seeker' } } });
  await googleSignInMobile({ idToken: 'google-token', role: 'seeker', dateOfBirth: '2000-01-01' });
  expect(await SecureStore.getItemAsync('kredibble_app_token')).toBe('session-token');
});
