/**
 * "Continue with Google": asks Google, on the phone, for an ID token the API can check.
 *
 * The native module is loaded only when the button is pressed. It exists only in builds made after it was added: an
 * over-the-air update also reaches older builds, which must keep working and say what to do instead of crashing.
 */

/** The Firebase project's "web" client ID. Public: the token Google returns is meant for the API, which checks this ID. */
export const GOOGLE_WEB_CLIENT_ID = '358582480807-bb898fghqnm0fogptkn4gb4f7gg4da6t.apps.googleusercontent.com';

export const GOOGLE_NEEDS_UPDATE_MESSAGE = 'Google sign-in needs the latest version of the app. Update it, or use your email and password.';
export const GOOGLE_FAILED_MESSAGE = 'Google sign-in did not work. Try again, or use your email and password.';

/**
 * @returns the ID token, or null when the person closed Google's window
 * @throws Error with a message fit to show
 */
export async function requestGoogleIdToken(): Promise<string | null> {
  let google: typeof import('@react-native-google-signin/google-signin');
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded on demand, see above
    google = require('@react-native-google-signin/google-signin');
  } catch {
    throw new Error(GOOGLE_NEEDS_UPDATE_MESSAGE);
  }
  const { GoogleSignin } = google;
  try {
    GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Forget the last choice, so the person can pick which Google account to use.
    await GoogleSignin.signOut();
    const response = await GoogleSignin.signIn();
    if (response.type !== 'success') return null;
    if (!response.data.idToken) throw new Error('Google returned no ID token');
    return response.data.idToken;
  } catch (error) {
    console.warn('Google sign-in failed:', error);
    throw new Error(GOOGLE_FAILED_MESSAGE);
  }
}
