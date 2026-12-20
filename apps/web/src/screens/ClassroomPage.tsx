import { useEffect, useState } from 'react';
import { CalendarDays, Check, FileText, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import {
  googleClientIdConfigured,
  googleOAuthConfigured,
  openApkBrowserGoogleConnect,
  requestGoogleAccessToken,
  requestGoogleAccessTokenViaGis,
} from '../services/googleOAuth';
import { syncClassroomWithFallback, type ClassroomSyncItem } from '../services/googleSync';
import { consumePendingNativeOAuth, type NativeOAuthPayload } from '../services/androidUsage';
import { isWebViewLike } from '../services/notifications';
import { useAmmaStore } from '../state/store';
import { Button, Card, PageHeader } from '../components/ui';

const words = ['exam', 'test', 'holiday', 'submit', 'cancelled', 'assignment', 'deadline'];
const CLASSROOM_TOKEN_KEY = 'amma-classroom-session-token-v1';
const CLASSROOM_SCOPE =
  'https://www.googleapis.com/auth/classroom.courses.readonly https://www.googleapis.com/auth/classroom.coursework.me.readonly https://www.googleapis.com/auth/calendar.events.readonly';

function readClassroomToken(): string {
  try {
    return sessionStorage.getItem(CLASSROOM_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function writeClassroomToken(value: string): void {
  try {
    if (value) sessionStorage.setItem(CLASSROOM_TOKEN_KEY, value);
    else sessionStorage.removeItem(CLASSROOM_TOKEN_KEY);
  } catch {
    /* Ignore storage errors. */
  }
}

export function ClassroomPage() {
  const addTask = useAmmaStore((s) => s.addTask);
  const location = useLocation();
  const apkHandoff = new URLSearchParams(location.search).get('apk') === '1';
  const nativeWebView = isWebViewLike();

  const [notice, setNotice] = useState('');
  const [text, setText] = useState('');
  const [calendarToken, setCalendarToken] = useState(() => readClassroomToken());
  const [busy, setBusy] = useState(false);
  const [showOriginHelp, setShowOriginHelp] = useState(false);
  const [items, setItems] = useState<ClassroomSyncItem[]>([]);
  const oauthReady = googleOAuthConfigured();
  const hasClientId = googleClientIdConfigured();

  const parseNotice = () => {
    const line = text
      .split(/[.!?\n]/)
      .map((x) => x.trim())
      .find((x) => words.some((w) => x.toLowerCase().includes(w)));
    if (!line) {
      setNotice('No class change or deadline keywords found. You can still add a task manually.');
      return;
    }
    if (line.toLowerCase().includes('cancelled')) {
      setNotice(`Possible class cancellation found: “${line}” Check with your college before relying on it.`);
      return;
    }
    const date = line.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
    let due = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);
    if (date) {
      const year = date[3] ? Number(date[3].length === 2 ? `20${date[3]}` : date[3]) : new Date().getFullYear();
      due = new Date(year, Number(date[2]) - 1, Number(date[1])).toISOString().slice(0, 10);
    }
    addTask({ title: line.slice(0, 90), due, kind: line.toLowerCase().includes('exam') ? 'Exam' : 'Notice' });
    setNotice('Draft task added from the pasted notice. Please verify the date and class with the original notice.');
  };

  const syncWithToken = async (accessToken: string) => {
    setBusy(true);
    try {
      const data = await syncClassroomWithFallback(accessToken);
      setItems(data.items);
      setShowOriginHelp(false);
      setNotice(`Found ${data.items.length} coursework and calendar items. Review dates before adding.`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not sync classroom data.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const applyPayload = (payload: NativeOAuthPayload | null) => {
      if (!payload || payload.route !== '/classroom') return;
      if (payload.error) {
        setNotice(payload.error);
        return;
      }
      if (payload.accessToken) {
        writeClassroomToken(payload.accessToken);
        try { sessionStorage.removeItem('amma-classroom-pending-scan'); } catch { /* Ignore storage errors. */ }
        setCalendarToken(payload.accessToken);
        void syncWithToken(payload.accessToken);
      }
    };
    const pendingToken = readClassroomToken();
    try {
      if (pendingToken && sessionStorage.getItem('amma-classroom-pending-scan') === '1') {
        sessionStorage.removeItem('amma-classroom-pending-scan');
        void syncWithToken(pendingToken);
      }
    } catch {
      /* Ignore storage errors. */
    }
    applyPayload(consumePendingNativeOAuth());
    const onNativeOAuth = (event: Event) => {
      applyPayload((event as CustomEvent<NativeOAuthPayload>).detail || null);
    };
    window.addEventListener('amma-native-oauth', onNativeOAuth);
    return () => window.removeEventListener('amma-native-oauth', onNativeOAuth);
  }, []);

  const sync = async (useGis = false) => {
    if (!calendarToken && nativeWebView) {
      const launched = openApkBrowserGoogleConnect('/classroom');
      setNotice(
        launched
          ? 'Opened Chrome so you can sign in to Google Classroom safely. Approve read-only access there and it will return automatically.'
          : 'Could not open Chrome automatically. Open https://godsi-ai.web.app/classroom in Chrome.',
      );
      return;
    }
    setBusy(true);
    try {
      const accessToken =
        calendarToken ||
        (useGis ? await requestGoogleAccessTokenViaGis(CLASSROOM_SCOPE) : await requestGoogleAccessToken(CLASSROOM_SCOPE));
      writeClassroomToken(accessToken);
      setCalendarToken(accessToken);
      setShowOriginHelp(false);
      const data = await syncClassroomWithFallback(accessToken);
      setItems(data.items);
      setNotice(`Found ${data.items.length} coursework and calendar items. Review dates before adding.`);
      if (apkHandoff) {
        window.location.href = `godsi://oauth#route=${encodeURIComponent('/classroom')}&access_token=${encodeURIComponent(accessToken)}`;
      }
    } catch (e) {
      setShowOriginHelp(true);
      setNotice(e instanceof Error ? e.message : 'Could not sync classroom data.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="OPTIONAL · READ-ONLY CONNECTION"
        title="Classroom and notices"
        description="Bring assignments and schedule changes into one place."
      />
      <div className="classroom-grid">
        <Card>
          <div className="settings-card-head">
            <span className="settings-icon">
              <CalendarDays />
            </span>
            <div>
              <h2>Google Classroom &amp; Calendar</h2>
              <p>Read-only courses, assignments and due dates.</p>
            </div>
          </div>
          <div className="mail-privacy">
            <ShieldCheck size={17} />
            <span>Each service has a separate permission screen. Amma never edits coursework or calendar events.</span>
          </div>
          <p className="field-hint">Google tokens stay in page memory only and are cleared when you leave.</p>
          <Button disabled={busy} onClick={() => void sync(false)}>
            {busy ? <span className="spin-dot" /> : nativeWebView ? <Smartphone size={16} /> : <RefreshCw size={16} />}
            {nativeWebView && !calendarToken ? 'Connect in Chrome' : 'Connect and sync coursework'}
          </Button>
          {showOriginHelp && hasClientId && !nativeWebView && (
            <Button variant="secondary" disabled={busy} onClick={() => void sync(true)}>
              Try OAuth Client ID
            </Button>
          )}
          {!oauthReady && (
            <p className="inline-status">
              Live Classroom &amp; Calendar sync requires <code>VITE_GOOGLE_CLIENT_ID</code> in <code>.env.local</code>{' '}
              (with Classroom &amp; Calendar APIs enabled). Pasting notices works offline now.
            </p>
          )}
          {items.map((item) => (
            <div className="classroom-item" key={`${item.title}${item.due}`}>
              <FileText size={17} />
              <span>
                <b>{item.title}</b>
                <small>
                  {item.course} · {item.due}
                </small>
              </span>
              <Button variant="secondary" onClick={() => addTask({ title: item.title, due: item.due, kind: 'Classroom' })}>
                <Check size={15} />
                Add
              </Button>
            </div>
          ))}
        </Card>
        <Card>
          <div className="settings-card-head">
            <span className="settings-icon">
              <FileText />
            </span>
            <div>
              <h2>Paste a college notice</h2>
              <p>Keyword matching runs locally in your browser.</p>
            </div>
          </div>
          <textarea
            className="notice-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={7}
            placeholder="Paste a short notice. Amma looks for exam, test, holiday, submit, or cancelled and creates a draft only."
          />
          <Button onClick={parseNotice}>Find possible action</Button>
          {notice && (
            <div className="inline-status" role="status">
              {notice}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
