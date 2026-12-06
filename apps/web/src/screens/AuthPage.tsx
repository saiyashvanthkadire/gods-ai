import { useEffect, useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { ArrowLeft, Cloud, Heart, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { auth, firebaseConfigured } from '../services/firebase';
import { nativeUsageBridge } from '../services/androidUsage';
import { subscribeCloudSync, syncNow, type CloudSyncState } from '../services/cloudSync';
import { useAmmaStore } from '../state/store';
import { Badge, Button, Card, PageHeader } from '../components/ui';

type AuthMode = 'signin' | 'create' | 'reset';

export function AuthPage({
  entryMode = false,
  onContinueGuest,
}: {
  entryMode?: boolean;
  onContinueGuest?: () => void;
}) {
  const [user, setUser] = useState<User | null>(() => auth?.currentUser || null);
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [justAuthenticated, setJustAuthenticated] = useState(false);
  const [syncState, setSyncState] = useState<CloudSyncState>({ status: 'idle', lastSyncedAt: null });

  const profile = useAmmaStore((s) => s.profile);
  const saveProfile = useAmmaStore((s) => s.saveProfile);
  const native = Boolean(nativeUsageBridge());
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = (location.state as { from?: string } | null)?.from || (profile.onboarded ? '/' : '/settings');

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (next) => {
      setUser(next);
    });
  }, []);

  useEffect(() => subscribeCloudSync(setSyncState), []);

  useEffect(() => {
    if (user && justAuthenticated && !entryMode) {
      navigate(returnTo, { replace: true });
    }
  }, [user, justAuthenticated, entryMode, navigate, returnTo]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!auth) return;
    const normalized = email.trim();
    if (!normalized) {
      setMessage('Enter your email address.');
      return;
    }
    if (mode !== 'reset' && password.length < 6) {
      setMessage('Enter a password with at least 6 characters.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, normalized);
        setMessage('Password reset email sent. Check your inbox and spam folder.');
      } else if (mode === 'create') {
        const cred = await createUserWithEmailAndPassword(auth, normalized, password);
        const cleanName = name.trim();
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
          saveProfile({ name: cleanName });
        }
        setPassword('');
        setJustAuthenticated(true);
        await syncNow();
      } else {
        await signInWithEmailAndPassword(auth, normalized, password);
        setPassword('');
        setJustAuthenticated(true);
        await syncNow();
      }
    } catch (error) {
      setMessage(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    if (!auth) return;
    setBusy(true);
    setMessage('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      if (cred.user.displayName && !profile.name) {
        saveProfile({ name: cred.user.displayName.split(' ')[0] });
      }
      setJustAuthenticated(true);
      await syncNow();
    } catch (error) {
      setMessage(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const continueAsGuest = () => {
    localStorage.setItem('amma-guest-mode', 'true');
    if (onContinueGuest) {
      onContinueGuest();
    } else {
      navigate('/');
    }
  };

  return (
    <div className="auth-page">
      <PageHeader
        eyebrow="YOUR AMMA ACCOUNT"
        title={user ? 'Firebase account connected' : 'Sign in to GodsI AI'}
        description="Store your timetable, attendance, tasks, and daily routines safely in Firebase across devices."
        action={
          profile.onboarded ? (
            <Link className="auth-back-link" to="/settings">
              <ArrowLeft size={16} />
              Back to Settings
            </Link>
          ) : undefined
        }
      />

      <Card className="auth-page-card">
        <div className="auth-brand-mark">
          <Heart size={24} fill="currentColor" />
          <span>GodsI AI</span>
        </div>

        {!firebaseConfigured ? (
          <div className="auth-config-message" role="status">
            <b>Firebase is not configured yet</b>
            <p>
              Set the Firebase web values in the workspace-root <code>.env.local</code> and restart the app. Your local
              Amma features remain available.
            </p>
            {entryMode && (
              <Button className="auth-guest-button" variant="secondary" onClick={continueAsGuest}>
                Continue in local mode
              </Button>
            )}
          </div>
        ) : user ? (
          <div className="auth-connected">
            <div className="sync-status-row">
              <div>
                <b>{user.displayName || user.email}</b>
                <small>{user.email}</small>
              </div>
              <Badge tone={syncState.status === 'error' ? 'warning' : 'success'}>
                <Cloud size={13} />
                {syncState.status === 'syncing'
                  ? 'Syncing…'
                  : syncState.status === 'error'
                    ? 'Sync attention needed'
                    : syncState.status === 'offline'
                      ? 'Offline queued'
                      : 'Synced to Firebase'}
              </Badge>
            </div>
            {syncState.error && (
              <p className="auth-page-message" role="alert">
                {syncState.error}
              </p>
            )}
            <div className="auth-connected-actions">
              <Button onClick={() => navigate('/')}>Continue to Amma</Button>
              <Button variant="secondary" disabled={busy} onClick={() => void syncNow()}>
                <RefreshCw size={15} />
                Sync data now
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  void signOut(auth!);
                  setJustAuthenticated(false);
                }}
              >
                <LogOut size={15} />
                Sign out
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="auth-mode-tabs" role="tablist" aria-label="Authentication options">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                className={mode === 'signin' ? 'active' : ''}
                onClick={() => {
                  setMode('signin');
                  setMessage('');
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'create'}
                className={mode === 'create' ? 'active' : ''}
                onClick={() => {
                  setMode('create');
                  setMessage('');
                }}
              >
                Create account
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'reset'}
                className={mode === 'reset' ? 'active' : ''}
                onClick={() => {
                  setMode('reset');
                  setMessage('');
                }}
              >
                Reset password
              </button>
            </div>

            <form className="auth-page-form" onSubmit={submit}>
              {mode === 'create' && (
                <>
                  <label htmlFor="auth-name">Your name</label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    maxLength={32}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Name Amma calls you (e.g. Sai)"
                  />
                </>
              )}
              <label htmlFor="auth-email">Email address</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
              {mode !== 'reset' && (
                <>
                  <label htmlFor="auth-password">Password</label>
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                    minLength={6}
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 6 characters"
                  />
                </>
              )}
              <Button type="submit" disabled={busy}>
                <LogIn size={17} />
                {busy
                  ? 'Please wait…'
                  : mode === 'create'
                    ? 'Create account & save to Firebase'
                    : mode === 'reset'
                      ? 'Send reset email'
                      : 'Sign in with email'}
              </Button>
            </form>

            {!native && (
              <>
                <div className="auth-divider">
                  <span>or</span>
                </div>
                <Button
                  className="auth-google-button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void google()}
                >
                  <LogIn size={17} />
                  Continue with Google
                </Button>
              </>
            )}
            {native && <p className="auth-help">Email and password sign-in is supported in the Android app.</p>}

            {!profile.onboarded && (
              <Button className="auth-guest-button" variant="ghost" disabled={busy} onClick={continueAsGuest}>
                Continue without account (save on this device only)
              </Button>
            )}

            {message && (
              <p className="auth-page-message" role="alert">
                {message}
              </p>
            )}
            <p className="auth-privacy-note">
              Your timetable, attendance, tasks, and settings sync to your private Firebase account. Location pins and
              screen-time stay on this device.
            </p>
          </>
        )}
      </Card>
    </div>
  );
}

function authErrorMessage(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  if (code === 'auth/operation-not-allowed')
    return 'This sign-in method is disabled in Firebase. Enable Email/Password or Google in Authentication → Sign-in method.';
  if (code === 'auth/invalid-api-key')
    return 'Firebase rejected the API key. Check the Firebase values in the workspace-root .env.local, then restart Amma.';
  if (code === 'auth/unauthorized-domain')
    return `Firebase does not allow ${window.location.hostname}. Add it under Authentication → Settings → Authorized domains.`;
  if (code === 'auth/popup-blocked')
    return 'The browser blocked the Google sign-in popup. Allow popups or use email and password.';
  if (code === 'auth/popup-closed-by-user') return 'The Google sign-in window was closed before it finished.';
  if (code === 'auth/invalid-credential' || code === 'auth/invalid-login-credentials')
    return 'Email or password is incorrect. Try again or use Reset password.';
  if (code === 'auth/email-already-in-use')
    return 'An account already uses this email. Choose Sign in instead.';
  if (code === 'auth/weak-password') return 'Choose a password with at least 6 characters.';
  if (code === 'auth/network-request-failed')
    return 'Could not reach Firebase. Check your internet connection and Firebase settings.';
  if (error instanceof Error) return error.message;
  return 'Sign-in failed. Check Firebase Authentication settings and try again.';
}
