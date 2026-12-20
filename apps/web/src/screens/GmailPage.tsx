import { useEffect, useState } from 'react';
import { Check, ExternalLink, Filter, Mail, RefreshCw, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAmmaStore, type GmailCandidate } from '../state/store';
import {
  googleClientIdConfigured,
  googleOAuthConfigured,
  openApkBrowserGoogleConnect,
  requestGoogleAccessToken,
  requestGoogleAccessTokenViaGis,
} from '../services/googleOAuth';
import { scanGmailInboxWithFallback } from '../services/googleSync';
import { consumePendingNativeOAuth, type NativeOAuthPayload } from '../services/androidUsage';
import { isWebViewLike } from '../services/notifications';
import { Badge, Button, Card, EmptyState, PageHeader, SectionTitle } from '../components/ui';

const GMAIL_TOKEN_KEY = 'amma-gmail-session-token-v1';
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

function readSessionToken(): string {
  try {
    return sessionStorage.getItem(GMAIL_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function writeSessionToken(value: string): void {
  try {
    if (value) sessionStorage.setItem(GMAIL_TOKEN_KEY, value);
    else sessionStorage.removeItem(GMAIL_TOKEN_KEY);
  } catch {
    /* Ignore session storage errors. */
  }
}

const demo: GmailCandidate[] = [
  {
    id: 'demo-exam',
    sender: 'notices@college.example',
    subject: 'Sample: Mid-semester examination schedule',
    type: 'Exam',
    dueDate: '2026-12-12',
    confidence: 0.92,
    state: 'pending',
  },
  {
    id: 'demo-task',
    sender: 'faculty@college.example',
    subject: 'Sample: Physics lab report submission',
    type: 'Assignment',
    dueDate: '2026-12-08',
    confidence: 0.84,
    state: 'pending',
  },
];

export function GmailPage() {
  const items = useAmmaStore((s) => s.gmailItems);
  const setItems = useAmmaStore((s) => s.setGmailItems);
  const review = useAmmaStore((s) => s.reviewGmailItem);
  const location = useLocation();
  const apkHandoff = new URLSearchParams(location.search).get('apk') === '1';
  const nativeWebView = isWebViewLike();

  const [token, setToken] = useState(() => readSessionToken());
  const [sender, setSender] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [showOriginHelp, setShowOriginHelp] = useState(false);
  const [sample, setSample] = useState(false);
  const oauthReady = googleOAuthConfigured();
  const hasClientId = googleClientIdConfigured();
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const runScanWithToken = async (activeToken: string, customSender = sender) => {
    setBusy(true);
    setMessage('Checking selected college senders…');
    try {
      const data = await scanGmailInboxWithFallback(activeToken, customSender);
      const currentItems = useAmmaStore.getState().gmailItems;
      setItems([...data.items, ...currentItems.filter((old) => !data.items.some((next) => next.id === old.id))]);
      setSample(false);
      setMessage(
        data.items.length
          ? `Found ${data.items.length} possible deadline${data.items.length === 1 ? '' : 's'} out of ${data.checked} checked emails.`
          : `Checked ${data.checked} recent messages. No exam or assignment keywords matched — try clearing the sender filter or adding college sender domains.`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Gmail check failed. You can try again.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const applyNativePayload = (payload: NativeOAuthPayload | null) => {
      if (!payload) return;
      if (payload.route && payload.route !== '/gmail') return;
      if (payload.error) {
        setMessage(payload.error);
        return;
      }
      if (payload.accessToken) {
        writeSessionToken(payload.accessToken);
        try { sessionStorage.removeItem('amma-gmail-pending-scan'); } catch { /* Ignore storage errors. */ }
        setToken(payload.accessToken);
        setShowOriginHelp(false);
        void runScanWithToken(payload.accessToken);
      }
    };
    const pendingToken = readSessionToken();
    try {
      if (pendingToken && sessionStorage.getItem('amma-gmail-pending-scan') === '1') {
        sessionStorage.removeItem('amma-gmail-pending-scan');
        void runScanWithToken(pendingToken);
      }
    } catch {
      /* Ignore storage errors. */
    }
    applyNativePayload(consumePendingNativeOAuth());
    const onNativeOAuth = (event: Event) => {
      applyNativePayload((event as CustomEvent<NativeOAuthPayload>).detail || null);
    };
    window.addEventListener('amma-native-oauth', onNativeOAuth);
    return () => window.removeEventListener('amma-native-oauth', onNativeOAuth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTokenSuccess = async (value: string) => {
    writeSessionToken(value);
    setToken(value);
    setShowOriginHelp(false);
    await runScanWithToken(value);
    if (apkHandoff) {
      window.location.href = `godsi://oauth#route=${encodeURIComponent('/gmail')}&access_token=${encodeURIComponent(value)}`;
    }
  };

  const connect = async () => {
    if (nativeWebView) {
      const launched = openApkBrowserGoogleConnect('/gmail');
      setMessage(
        launched
          ? 'Opened Chrome so you can sign in to Google safely. Approve Gmail read-only access there and it will return to GodsI AI automatically.'
          : 'Could not open Chrome automatically. Open https://godsi-ai.web.app/gmail in Chrome while signed into the same GodsI AI account.',
      );
      return;
    }
    try {
      const value = await requestGoogleAccessToken(GMAIL_SCOPE);
      await handleTokenSuccess(value);
    } catch (error) {
      setShowOriginHelp(true);
      setMessage(error instanceof Error ? error.message : 'Gmail access was not granted.');
    }
  };

  const connectViaClientId = async () => {
    try {
      const value = await requestGoogleAccessTokenViaGis(GMAIL_SCOPE);
      await handleTokenSuccess(value);
    } catch (error) {
      setShowOriginHelp(true);
      setMessage(error instanceof Error ? error.message : 'Gmail access was not granted.');
    }
  };

  const scan = async () => {
    if (!token) {
      setMessage('Connect your Google account first.');
      return;
    }
    await runScanWithToken(token);
  };

  const loadDemo = () => {
    setItems(demo);
    setSample(true);
    setMessage('Sample items loaded. They are examples, not messages from your inbox.');
  };

  const disconnect = () => {
    writeSessionToken('');
    setToken('');
    setItems([]);
    setSample(false);
    setMessage('Disconnected. The session token was cleared from this page.');
  };

  const pending = items.filter((x) => x.state === 'pending');

  return (
    <div className="page">
      <PageHeader
        eyebrow="OPTIONAL · GOOGLE OAUTH"
        title="Gmail smart inbox"
        description="Find likely deadlines in college email, then approve the ones you want to keep."
        action={
          token ? (
            <div className="inbox-buttons">
              {apkHandoff && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    window.location.href = `godsi://oauth#route=${encodeURIComponent('/gmail')}&access_token=${encodeURIComponent(token)}`;
                  }}
                >
                  <Smartphone size={16} />
                  Send back to APK
                </Button>
              )}
              <Button variant="secondary" onClick={disconnect}>
                <Trash2 size={16} />
                Disconnect
              </Button>
            </div>
          ) : (
            <Button onClick={() => void connect()}>
              {nativeWebView ? <Smartphone size={16} /> : <Mail size={16} />}
              {nativeWebView ? 'Connect in Chrome' : 'Connect Gmail'}
            </Button>
          )
        }
      />
      <div className="mail-privacy">
        <ShieldCheck size={17} />
        <span>
          Read-only access. Amma checks only the senders you choose and reads only the subject plus a short snippet for
          extraction. Full email bodies are not stored.
        </span>
      </div>
      {!oauthReady && (
        <div className="inline-status" role="status">
          Live Gmail connection needs <code>VITE_GOOGLE_CLIENT_ID</code> in <code>.env.local</code> (Google Cloud OAuth
          Web Client ID with Gmail API enabled). You can test the flow right now with <b>Preview sample</b>.
        </div>
      )}
      <div className="inbox-controls">
        <label>
          College sender/domain allow list
          <input
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            placeholder="college.edu, notices@college.edu"
          />
          <small>Separate entries with commas, or leave blank to scan recent exam/assignment/deadline emails.</small>
        </label>
        <div className="inbox-buttons">
          <Button variant="secondary" disabled={busy || !token} onClick={() => void scan()}>
            {busy ? <span className="spin-dot" /> : <RefreshCw size={16} />}
            Scan now
          </Button>
          <Button variant="ghost" onClick={loadDemo}>
            Preview sample
          </Button>
        </div>
      </div>
      {message && (
        <div className="inline-status" role="status">
          <p>{message}</p>
          {showOriginHelp && !nativeWebView && (
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {hasClientId && (
                <Button variant="secondary" onClick={() => void connectViaClientId()}>
                  Try OAuth Client ID
                </Button>
              )}
              {currentOrigin && (
                <small>
                  Origin to allow if configuring Google Cloud OAuth: <code>{currentOrigin}</code>
                </small>
              )}
            </div>
          )}
        </div>
      )}
      <Card>
        <div className="inbox-list-head">
          <SectionTitle title="Review suggestions" />
          <Badge tone="soft">
            {pending.length} to review{sample ? ' · sample' : ''}
          </Badge>
        </div>
        {pending.length ? (
          pending.map((item) => (
            <article className="email-row" key={item.id}>
              <span className="mail-avatar">
                <Mail size={17} />
              </span>
              <div className="email-copy">
                <div className="email-meta">
                  <b>{item.sender}</b>
                  <Badge tone="soft">{item.type}</Badge>
                </div>
                <h3>{item.subject}</h3>
                <p>
                  {item.dueDate
                    ? `Suggested date: ${new Date(`${item.dueDate}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
                    : 'No clear date found'}{' '}
                  · {Math.round(item.confidence * 100)}% confidence
                </p>
                <small>Suggestion only — confirm details in the original email before relying on this date.</small>
              </div>
              <div className="email-actions">
                <Button
                  onClick={() => {
                    review(item.id, 'approved');
                    setMessage('Added to your deadlines. Please verify the date against the email.');
                  }}
                >
                  <Check size={15} />
                  Add
                </Button>
                <Button variant="ghost" onClick={() => review(item.id, 'ignored')}>
                  Ignore
                </Button>
              </div>
            </article>
          ))
        ) : (
          <EmptyState
            title="Nothing needs review"
            body="Connect your college Gmail account or load sample items to see how suggestions work."
            action={
              !token ? (
                <Button variant="secondary" onClick={loadDemo}>
                  Show sample preview
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>
      <div className="mail-foot">
        <Filter size={15} />
        <span>Amma never sends, deletes, archives, or labels messages. Revoke access from your Google Account at any time.</span>
        <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
          Google permissions <ExternalLink size={13} />
        </a>
      </div>
    </div>
  );
}
