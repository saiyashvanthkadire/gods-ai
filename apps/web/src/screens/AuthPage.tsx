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
import {
  AlertCircle,
  ArrowLeft,
  BellRing,
  CalendarCheck2,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Heart,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { auth, firebaseConfigured } from '../services/firebase';
import { nativeUsageBridge } from '../services/androidUsage';
import { subscribeCloudSync, syncNow, type CloudSyncState } from '../services/cloudSync';
import { useAmmaStore } from '../state/store';
import { Badge, Button, Card } from '../components/ui';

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
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [messageTone, setMessageTone] = useState<'error' | 'info'>('error');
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

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setMessage('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!auth) return;
    const normalized = email.trim();
    if (!normalized) {
      setMessageTone('error');
      setMessage('Enter your email address.');
      return;
    }
    if (mode !== 'reset' && password.length < 6) {
      setMessageTone('error');
      setMessage('Enter a password with at least 6 characters.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, normalized);
        setMessageTone('info');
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
      setMessageTone('error');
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
      setMessageTone('error');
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

  const heading = user
    ? 'Firebase account connected'
    : mode === 'create'
      ? 'Create your account'
      : mode === 'reset'
        ? 'Reset your password'
        : 'Welcome back';

  const subtitle = user
    ? 'Your timetable, attendance, tasks, and daily routines are synced to Firebase.'
    : mode === 'create'
      ? 'Back up your timetable, attendance, and tasks safely across your phone and web.'
      : mode === 'reset'
        ? 'Enter your email address and we will send you a password reset link.'
        : 'Sign in to keep your timetable, attendance, and reminders in sync across devices.';

  const card = (
    <Card className="auth-page-card">
      <div className="auth-card-head">
        <div className="auth-brand-badge" aria-hidden="true">
          <Heart size={20} fill="currentColor" />
        </div>
        <span className="auth-eyebrow">YOUR AMMA ACCOUNT</span>
        <h1>{heading}</h1>
        <p className="auth-card-subtitle">{subtitle}</p>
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
            <p className="auth-page-message is-error" role="alert">
              <AlertCircle size={16} />
              <span>{syncState.error}</span>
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
              onClick={() => switchMode('signin')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'create'}
              className={mode === 'create' ? 'active' : ''}
              onClick={() => switchMode('create')}
            >
              Create account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'reset'}
              className={mode === 'reset' ? 'active' : ''}
              onClick={() => switchMode('reset')}
            >
              Reset password
            </button>
          </div>

          <form className="auth-page-form" onSubmit={submit}>
            {mode === 'create' && (
              <div className="auth-field">
                <label htmlFor="auth-name">Your name</label>
                <div className="auth-input-wrap">
                  <UserIcon size={16} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    maxLength={32}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Name Amma calls you (e.g. Sai)"
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-email">Email address</label>
              <div className="auth-input-wrap">
                <Mail size={16} className="auth-input-icon" aria-hidden="true" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="auth-field">
                <div className="auth-label-row">
                  <label htmlFor="auth-password">Password</label>
                  {mode === 'signin' && (
                    <button type="button" className="auth-inline-link" onClick={() => switchMode('reset')}>
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="auth-input-wrap">
                  <Lock size={16} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                    minLength={6}
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 6 characters"
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((value) => !value)}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            )}

            <Button type="submit" disabled={busy} className="auth-submit-btn">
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
                <span>or continue with</span>
              </div>
              <Button
                className="auth-google-button"
                variant="secondary"
                disabled={busy}
                onClick={() => void google()}
              >
                <svg className="auth-google-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12S6.6 21.8 12 21.8c6.9 0 9.6-4.8 9.6-7.3 0-.5-.1-.9-.1-1.3H12Z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.3 7.3l3.2 2.3C7.3 7.6 9.5 6.1 12 6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.2 14.6 2.2 12 2.2c-3.8 0-7.1 2.1-8.7 5.1Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 21.8c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.4c1.6 3.2 4.9 5.5 8.8 5.5Z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.5 13.2H12v3.9h5.4c-.5 1.4-1.6 2.4-3 2.9l3 2.5c1.8-1.6 2.8-4.1 2.8-7.1 0-.7-.1-1.4-.2-2.2Z"
                  />
                </svg>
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
            <p className={`auth-page-message ${messageTone === 'info' ? 'is-info' : 'is-error'}`} role="alert">
              {messageTone === 'info' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{message}</span>
            </p>
          )}

          <p className="auth-privacy-note">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              Your timetable, attendance, tasks, and settings sync to Firebase. Location pins and screen time stay on
              this device.
            </span>
          </p>
        </>
      )}
    </Card>
  );

  if (entryMode) {
    return (
      <div className="auth-shell">
        <aside className="auth-hero">
          <div className="auth-hero-brand">
            <span className="brand-mark" aria-hidden="true">
              G
            </span>
            <span>GodsI AI</span>
          </div>
          <div className="auth-hero-copy">
            <span className="auth-hero-tag">COLLEGE DAY COMPANION</span>
            <h2>A calmer way to stay on top of every college day.</h2>
            <p>
              Keep classes, attendance goals, assignments, and gentle reminders organized across your phone and laptop.
            </p>
            <div className="auth-hero-points">
              <div className="auth-highlight">
                <span className="auth-highlight-icon">
                  <CalendarCheck2 size={18} />
                </span>
                <div>
                  <b>Timetable &amp; Attendance</b>
                  <small>Automatic schedule awareness with 75% safety alerts.</small>
                </div>
              </div>
              <div className="auth-highlight">
                <span className="auth-highlight-icon">
                  <BellRing size={18} />
                </span>
                <div>
                  <b>Timely Care &amp; Deadlines</b>
                  <small>Gentle voice &amp; notification reminders that respect quiet hours.</small>
                </div>
              </div>
              <div className="auth-highlight">
                <span className="auth-highlight-icon">
                  <ShieldCheck size={18} />
                </span>
                <div>
                  <b>Private by Design</b>
                  <small>Your routines sync privately while device pins &amp; screen time stay local.</small>
                </div>
              </div>
            </div>
          </div>
        </aside>
        <div className="auth-entry-main">{card}</div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      {profile.onboarded && (
        <div className="auth-page-nav">
          <Link className="auth-back-link" to="/settings">
            <ArrowLeft size={16} />
            Back to Settings
          </Link>
        </div>
      )}
      {card}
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
