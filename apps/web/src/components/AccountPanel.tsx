import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { deleteToken, getToken } from 'firebase/messaging';
import { Cloud, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { auth, firestore, firebaseConfigured, browserMessaging } from '../services/firebase';
import { requestWebPush } from '../services/notifications';
import { scheduleRoutines } from '../services/reminders';
import { subscribeCloudSync, syncNow, type CloudSyncState } from '../services/cloudSync';
import { Badge, Button } from './ui';
import { Link } from 'react-router-dom';

const deviceIdKey = 'amma-device-id';

export function AccountPanel() {
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(localStorage.getItem('amma-web-push-enabled') === 'true');
  const [syncState, setSyncState] = useState<CloudSyncState>({ status: 'idle', lastSyncedAt: null });

  useEffect(() => {
    if (!auth) {
      setUser(null);
      return;
    }
    return onAuthStateChanged(auth, setUser);
  }, []);

  useEffect(() => subscribeCloudSync(setSyncState), []);

  const push = async () => {
    if (!user || !firestore) return;
    setBusy(true);
    try {
      const result = await requestWebPush();
      setMessage(result.message);
      if (!result.token) {
        setPushEnabled(false);
        localStorage.setItem('amma-web-push-enabled', 'false');
        localStorage.setItem('amma-server-push-scheduled', 'false');
        return;
      }
      const matches = await getDocs(
        query(collection(firestore, `users/${user.uid}/devices`), where('token', '==', result.token)),
      );
      const deviceRef = matches.docs[0]?.ref || doc(firestore, `users/${user.uid}/devices/${crypto.randomUUID()}`);
      await setDoc(deviceRef, { token: result.token, pushEnabled: true, platform: 'web', updatedAt: Date.now() }, { merge: true });
      localStorage.setItem(deviceIdKey, deviceRef.id);
      localStorage.setItem('amma-web-push-enabled', 'true');
      setPushEnabled(true);
      const planned = await scheduleRoutines();
      setMessage(`Web push enabled. ${planned.message}`);
    } catch {
      setMessage('Push token or reminder schedule could not be saved. Check Firebase configuration and Firestore rules.');
    } finally {
      setBusy(false);
    }
  };

  const revokePush = async () => {
    if (!user || !firestore) return;
    setBusy(true);
    try {
      const messaging = await browserMessaging();
      if (messaging) {
        const token = await getToken(messaging, { vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY }).catch(() => '');
        if (token) {
          const matches = await getDocs(
            query(collection(firestore, `users/${user.uid}/devices`), where('token', '==', token)),
          );
          await Promise.all(matches.docs.map((item) => deleteDoc(item.ref)));
        }
        await deleteToken(messaging).catch(() => undefined);
      }
      localStorage.removeItem(deviceIdKey);
      localStorage.setItem('amma-web-push-enabled', 'false');
      localStorage.setItem('amma-server-push-scheduled', 'false');
      setPushEnabled(false);
      setMessage('Web push disabled on this device. Other devices keep their own reminder settings.');
    } catch {
      setMessage('Could not remove this browser push token. Disable notifications in browser settings too.');
    } finally {
      setBusy(false);
    }
  };

  const manualSync = async () => {
    setBusy(true);
    try {
      await syncNow();
      setMessage('All timetable, attendance, tasks, and settings synced to Firebase.');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (auth) await signOut(auth);
    setMessage('Account disconnected. This device still keeps its local data.');
  };

  const title = user
    ? `Synced as ${user.displayName || user.email}`
    : firebaseConfigured
      ? 'Sign in to sync with Firebase'
      : 'Local demo mode';

  const badgeLabel =
    syncState.status === 'syncing'
      ? 'Syncing…'
      : syncState.status === 'error'
        ? 'Sync error'
        : syncState.status === 'offline'
          ? 'Offline'
          : syncState.lastSyncedAt
            ? `Synced ${new Date(syncState.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
            : 'Connected';

  return (
    <div className="account-panel">
      <span className="settings-icon">
        <Cloud />
      </span>
      <div className="account-content">
        <b>{title}</b>
        <p>
          {firebaseConfigured
            ? user
              ? 'Your timetable, attendance, tasks, care items, and daily reminders sync automatically to Firestore.'
              : 'Sign in to store your timetable, attendance, tasks, and routines in Firebase across devices.'
            : 'Firebase settings are missing. The app remains in local demo mode until they are configured.'}
        </p>
        {!firebaseConfigured && (
          <small className="auth-help">
            Vite reads the workspace-root <code>.env.local</code>. Create it from <code>.env.example</code>, fill in the
            Firebase web settings, then restart the dev server.
          </small>
        )}
        {syncState.error && (
          <small className="auth-message" role="alert">
            Firebase sync note: {syncState.error}
          </small>
        )}
        {message && (
          <small className="auth-message" role="status">
            {message}
          </small>
        )}
        {!user && (
          <div className="account-actions">
            <Link className="button primary" to="/login">
              <LogIn size={15} />
              {firebaseConfigured ? 'Sign in or create account' : 'Authentication setup'}
            </Link>
          </div>
        )}
        {user && (
          <div className="account-actions">
            <Button variant="secondary" disabled={busy} onClick={() => void manualSync()}>
              <RefreshCw size={15} />
              Sync now
            </Button>
            <Button variant={pushEnabled ? 'danger' : 'secondary'} disabled={busy} onClick={() => void (pushEnabled ? revokePush() : push())}>
              <RefreshCw size={15} />
              {pushEnabled ? 'Disable web push' : 'Enable web push'}
            </Button>
            <Button variant="ghost" onClick={() => void disconnect()}>
              <LogOut size={15} />
              Disconnect
            </Button>
          </div>
        )}
      </div>
      {user && <Badge tone={syncState.status === 'error' ? 'warning' : 'success'}>{badgeLabel}</Badge>}
    </div>
  );
}
