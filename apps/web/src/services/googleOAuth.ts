import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { openNativeExternalUrl } from './androidUsage';
import { firebaseConfigured, getGoogleOAuthAuth } from './firebase';
import { isWebViewLike } from './notifications';

export function googleClientIdConfigured(): boolean {
  return Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim());
}

export function googleOAuthConfigured(): boolean {
  return googleClientIdConfigured() || firebaseConfigured;
}

export function hostedAppBaseUrl(): string {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || 'godsi-ai';
  return `https://${projectId}.web.app`;
}

/** Opens the hosted web route in Chrome/system browser when running inside the Android APK. */
export function openApkBrowserGoogleConnect(route: '/gmail' | '/classroom'): boolean {
  return openNativeExternalUrl(`${hostedAppBaseUrl()}${route}?apk=1`);
}

function formatFirebaseOAuthError(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (code === 'auth/operation-not-allowed') {
    return 'Google sign-in is disabled in Firebase Authentication. Enable Google under Firebase Console → Authentication → Sign-in method, or use a configured OAuth Client ID.';
  }
  if (code === 'auth/unauthorized-domain') {
    return `Add ${origin || 'this domain'} under Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'The browser blocked the Google popup. Allow popups for this site and tap Connect again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google authorization window was closed before completing.';
  }
  return error instanceof Error ? error.message : 'Google access was not granted.';
}

/** Requests a Google API OAuth access token through Firebase's GoogleAuthProvider on an isolated Auth instance. */
export async function requestGoogleAccessTokenViaFirebase(scope: string): Promise<string> {
  const oauthAuth = getGoogleOAuthAuth();
  if (!oauthAuth) {
    throw new Error('Firebase Authentication is not configured in .env.local.');
  }
  const provider = new GoogleAuthProvider();
  for (const item of scope.split(/\s+/).filter(Boolean)) {
    provider.addScope(item);
  }
  provider.setCustomParameters({ prompt: 'consent select_account' });
  try {
    const result = await signInWithPopup(oauthAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      throw new Error('Google sign-in succeeded, but no Gmail/Classroom permission token was returned. Re-try and allow access.');
    }
    return accessToken;
  } catch (error) {
    throw new Error(formatFirebaseOAuthError(error));
  } finally {
    void signOut(oauthAuth).catch(() => undefined);
  }
}

/** Requests a Google API OAuth access token directly via Google Identity Services (requires Authorized JavaScript origins). */
export function requestGoogleAccessTokenViaGis(scope: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      reject(
        new Error(
          'Add VITE_GOOGLE_CLIENT_ID to .env.local (a Google Cloud OAuth Web Client ID) and enable the Gmail, Classroom, and Calendar APIs.',
        ),
      );
      return;
    }
    if (isWebViewLike()) {
      reject(
        new Error(
          'Google blocks OAuth popups inside Android WebView. Use Open in Chrome to connect your Google account.',
        ),
      );
      return;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const request = () => {
      const google = window.google?.accounts?.oauth2;
      if (!google) {
        reject(new Error('Google Sign-In could not load. Check your network and try again.'));
        return;
      }
      const client = google.initTokenClient({
        client_id: clientId,
        scope,
        callback: (response) =>
          response.access_token
            ? resolve(response.access_token)
            : reject(new Error(response.error || 'Google access was not granted.')),
        error_callback: (error) =>
          reject(
            new Error(
              error.type === 'popup_closed'
                ? `Google authorization closed. If you saw "Error 401: invalid_client / no registered origin", add ${origin || 'this site origin'} to Authorized JavaScript origins in Google Cloud Console.`
                : error.type || 'Google sign-in failed.',
            ),
          ),
      });
      client.requestAccessToken();
    };
    if (window.google?.accounts?.oauth2) {
      request();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = request;
    script.onerror = () => reject(new Error('Could not load Google Sign-In.'));
    document.head.append(script);
  });
}

/** Requests a read-only Google access token, preferring Firebase GoogleAuthProvider on Web so GIS origin errors don't block login. */
export async function requestGoogleAccessToken(scope: string): Promise<string> {
  if (isWebViewLike()) {
    throw new Error('Google blocks OAuth popups inside Android WebView. Tap Connect Gmail to finish sign-in in Chrome.');
  }
  if (firebaseConfigured) {
    return requestGoogleAccessTokenViaFirebase(scope);
  }
  return requestGoogleAccessTokenViaGis(scope);
}
