import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { deleteUser } from 'firebase/auth';
import { AlarmClock, Bell, BookOpen, Download, FileLock2, Focus, History, Info, Mail, Map, MapPin, MessageCircle, Moon, ShieldCheck, Trash2, Volume2, X } from 'lucide-react';
import { useAmmaStore } from '../state/store';
import { auth, functions } from '../services/firebase';
import { localDb } from '../services/offlineDb';
import { scheduleRoutines } from '../services/reminders';
import { canDeliverNotifications, getNotificationStatusSummary, requestWebPush } from '../services/notifications';
import { locate } from '../services/geo';
import { playAmmaVoice } from '../services/ammaVoice';
import { AccountPanel } from '../components/AccountPanel';
import { Badge, Button, Card, PageHeader } from '../components/ui';
import { clearAndroidUsageConfig, readAndroidUsageConfig } from '../services/androidUsage';

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { profile, saveProfile, wakeTime, leaveTime, reachTime, setRoutine, quietStart, quietEnd, setQuietHours, resetAll,
    guardianEnabled, sickModeUntil, setSickModeUntil, locationEnabled, setLocationEnabled, collegeHolidays, addCollegeHoliday, removeCollegeHoliday } = useAmmaStore();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [locationStatus, setLocationStatus] = useState(locationEnabled ? 'Checks enabled while Amma is open' : 'Not enabled');
  const [installOpen, setInstallOpen] = useState(false);
  const [scheduleStatus, setScheduleStatus] = useState('');
  const [notificationStatus, setNotificationStatus] = useState(() => getNotificationStatusSummary().label);
  const [holidayDraft, setHolidayDraft] = useState('');
  const [deleteStatus, setDeleteStatus] = useState('');
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [voiceStatus,setVoiceStatus]=useState('');
  const mode = sickModeUntil > Date.now();
  useEffect(() => {
    const refresh = () => setNotificationStatus(getNotificationStatusSummary().label);
    window.addEventListener('amma-notification-permission', refresh);
    window.addEventListener('amma-native-resume', refresh);
    return () => {
      window.removeEventListener('amma-notification-permission', refresh);
      window.removeEventListener('amma-native-resume', refresh);
    };
  }, []);
  const enableNotifications = async () => {
    const result = await requestWebPush();
    setNotificationStatus(result.message);
    if (result.ok || canDeliverNotifications()) {
      const scheduled = await scheduleRoutines();
      setScheduleStatus(`${scheduled.message} ${scheduled.scheduled} reminder events are scheduled.`);
    }
  };

  const askLocation = async () => {
    setLocationStatus('Checking device location…');
    try {
      await locate();
      setLocationEnabled(true);
      setLocationStatus('Permission granted; checks run while Amma is open');
    } catch (error) {
      setLocationEnabled(false);
      setLocationStatus(error instanceof Error ? error.message : 'Permission denied; manual confirmation remains available');
    }
  };

  const exportData = async () => {
    const [events, reminders, classes, tasks, attendance, moods, clips] = await Promise.all([
      localDb.events.toArray(), localDb.reminders.toArray(), localDb.classes.toArray(), localDb.tasks.toArray(), localDb.attendance.toArray(), localDb.moods.toArray(), localDb.voiceClips.toArray(),
    ]);
    const data = { profile: useAmmaStore.getState().profile, settings: { wakeTime, leaveTime, reachTime, quietStart, quietEnd }, androidUsage:readAndroidUsageConfig(), events, reminders, classes, tasks, attendance, moods, voiceClips: clips.map(({ id, name, mimeType, createdAt }) => ({ id, name, mimeType, createdAt })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'amma-ai-data-export.json'; anchor.click(); URL.revokeObjectURL(url);
  };

  const deleteData = async () => {
    setDeleteStatus('Deleting saved data…');
    if (auth?.currentUser && functions) {
      try {
        await httpsCallable(functions, 'deleteAccountData')({});
        await deleteUser(auth.currentUser).catch(() => undefined);
      } catch (error) {
        setDeleteStatus(error instanceof Error ? `Cloud deletion failed: ${error.message}. Local data was kept.` : 'Cloud deletion failed. Local data was kept.');
        return;
      }
    }
    try { await localDb.delete(); } catch { /* A fresh database is created next time Amma opens. */ }
    clearAndroidUsageConfig();
    for (const key of Object.keys(localStorage)) if (key.startsWith('amma-')) localStorage.removeItem(key);
    resetAll(); setDeleteOpen(false); window.location.reload();
  };

  return <div className="page">
    <PageHeader eyebrow="YOUR APP, YOUR CHOICES" title={t('settings')} description="Choose what Amma remembers and how she checks in." />
    <div className="settings-layout">
      <div className="settings-main">
        <Card><AccountPanel /></Card>
        <Card>
          <div className="settings-card-head"><span className="settings-icon"><Volume2 /></span><div><h2>Amma’s voice and style</h2><p>Make reminders feel like you.</p></div></div>
          <div className="settings-form">
            <label>Your name<input value={profile.name} maxLength={32} onChange={e => saveProfile({ name: e.target.value })} /></label>
            <label>Language<select value={profile.language} onChange={e => { saveProfile({ language: e.target.value }); void i18n.changeLanguage(e.target.value); }}><option value="en">English</option><option value="te">తెలుగు · Telugu</option><option value="hi">हिन्दी · Hindi</option><option value="tenglish">Tenglish</option></select></label>
            <label>Amma style<select value={profile.style} onChange={e => saveProfile({ style: e.target.value })}><option>Soft Amma</option><option>Strict Amma</option><option>Funny Amma</option></select></label>
          </div>
          <label className="recorded-voice-setting"><input type="checkbox" checked={profile.recordedVoiceEnabled} onChange={e => { if (e.target.checked && !voiceConsent) { setVoiceConsent(true); return; } saveProfile({ recordedVoiceEnabled: e.target.checked }); }} /><span><b>Use my recorded voice for wake-up reminders</b><small>Voice clips stay on this device. Record with the speaker’s permission in Amma calling.</small></span></label>
          <label className="recorded-voice-setting"><input type="checkbox" checked={profile.autoSpeakReminders} onChange={e=>saveProfile({autoSpeakReminders:e.target.checked})}/><span><b>Speak scheduled reminders automatically</b><small>When Amma is open and the screen is active, speak class, daily, and meal reminders using your selected language.</small></span></label>
          <Button variant="secondary" onClick={()=>void playAmmaVoice('This is a test of Amma’s scheduled reminder voice.',profile.language,'other').then(result=>setVoiceStatus(result.spoken?'Voice test started.':'Voice is unavailable in this browser.'))}><Volume2 size={16}/>Test Amma’s voice</Button>{voiceStatus&&<p className="inline-status" role="status">{voiceStatus}</p>}
          {voiceConsent && !profile.recordedVoiceEnabled && <div className="voice-consent"><p>Only record a voice you have permission to use. Audio stays in this browser and can be deleted with your data.</p><Button variant="secondary" onClick={() => { saveProfile({ recordedVoiceEnabled: true }); setVoiceConsent(false); }}>I agree and enable recorded voice</Button></div>}
        </Card>
        <Card>
          <div className="settings-card-head"><span className="settings-icon"><Bell /></span><div><h2>Wake-up and leave times</h2><p>Set your routine, then schedule reminders for the next seven days.</p></div></div>
          <div className="routine-form">{[['wakeTime','Wake up',wakeTime],['leaveTime','Leave home',leaveTime],['reachTime','Reach college by',reachTime]].map(([key,label,value]) => <label key={key}>{label}<input type="time" value={value} onChange={e => setRoutine(key as 'wakeTime'|'leaveTime'|'reachTime',e.target.value)} /></label>)}</div>
          <div className="form-hint"><Info size={15} /> Web reminders are push notifications and an alarm page, not a native lock-screen alarm. Sundays and listed college holidays are skipped.</div>
          <div className="holiday-editor"><label>College holiday<input type="date" value={holidayDraft} onChange={e => setHolidayDraft(e.target.value)} /></label><Button variant="secondary" disabled={!holidayDraft} onClick={() => { addCollegeHoliday(holidayDraft); setHolidayDraft(''); }}>Add holiday</Button>{collegeHolidays.map(date => <button className="holiday-chip" key={date} onClick={() => removeCollegeHoliday(date)} aria-label={`Remove holiday ${date}`}>{date} ×</button>)}</div>
          <div className="schedule-save"><Button variant="secondary" onClick={() => setInstallOpen(true)}>Install and notification guide</Button><Button variant="secondary" onClick={() => void enableNotifications()}>Enable notifications</Button><Button onClick={() => void scheduleRoutines().then(result => setScheduleStatus(`${result.message} ${result.scheduled} reminder events are scheduled.`)).catch(() => setScheduleStatus('Could not save the reminder plan.'))}>Schedule next 7 days</Button></div>
          <p className="inline-status" role="status">{notificationStatus}</p>
          {scheduleStatus && <p className="inline-status" role="status">{scheduleStatus}</p>}
        </Card>
        <Card>
          <div className="settings-card-head"><span className="settings-icon"><Moon /></span><div><h2>Quiet hours</h2><p>Pause spoken and non-urgent reminders while you rest.</p></div></div>
          <div className="routine-form"><label>Start<input type="time" value={quietStart} onChange={e => setQuietHours(e.target.value, quietEnd)} /></label><label>End<input type="time" value={quietEnd} onChange={e => setQuietHours(quietStart, e.target.value)} /></label></div>
        </Card>
        <Card>
          <div className="settings-card-head"><span className="settings-icon"><MapPin /></span><div><h2>Location check</h2><p>Location helps Amma check arrival while the app is open. Raw location and history stay on this device.</p></div></div>
          <div className="permission-status"><Badge tone={locationEnabled ? 'success' : 'neutral'}>{locationStatus}</Badge>{locationEnabled ? <Button variant="danger" onClick={() => { setLocationEnabled(false); setLocationStatus('Location checks paused'); }}>Revoke location checks</Button> : <Button variant="secondary" onClick={askLocation}>Allow location checks</Button>}<Link className="text-link" to="/map">Set home and college pins</Link></div>
        </Card>
        <Card>
          <div className="settings-card-head"><span className="settings-icon"><ShieldCheck /></span><div><h2>Privacy and sharing</h2><p>Amma never reads private social messages or posts.</p></div></div>
          <details className="privacy-details"><summary>What Amma can and cannot see</summary><ul><li>Your timetable, reminder settings and tasks you add.</li><li>Location is evaluated on this device while Amma is open. Raw location history is never uploaded.</li><li>Android app screen-time is optional. If enabled, Amma reads foreground time totals only for the apps you select; it never reads screens, messages, or app content. Usage totals stay on this device.</li><li>Focus sessions notice when you leave this Amma tab. The extension checks selected site domains only; it does not inspect page content.</li><li>Gmail uses read-only access and only the senders or domains you select. Full email bodies are not stored.</li><li>You can revoke permissions, export this device’s data, or delete account and local data.</li></ul></details>
          <div className="data-actions"><Button variant="secondary" onClick={() => void exportData()}><Download size={17} />Export my data</Button><Button variant="danger" onClick={() => setDeleteOpen(true)}><Trash2 size={17} />Delete all my data</Button></div>
          <div className="guardian-note"><FileLock2 size={16} /><span>Guardian sharing {guardianEnabled ? 'is on' : 'is off'} and revocable at any time.</span></div>
        </Card>
        <Card><div className="settings-card-head"><span className="settings-icon"><ShieldCheck /></span><div><h2>More tools</h2><p>Open optional reminders and privacy controls.</p></div></div><div className="tools-grid">{[['/reminders','Daily reminders',<Bell />],['/alarm','Wake-up alarm',<AlarmClock />],['/calling','Amma calling',<Volume2 />],['/map','College map',<Map />],['/focus','Focus guard',<Focus />],['/chat','Talk with Amma',<MessageCircle />],['/gmail','Gmail smart inbox',<Mail />],['/classroom','Classroom and notices',<BookOpen />],['/history','History and logs',<History />],['/guardian','Guardian link',<ShieldCheck />]].map(([url,label,icon]) => <Link className="tool-link" key={String(url)} to={String(url)}>{icon}<span>{label}</span></Link>)}</div></Card>
      </div>
      <div className="settings-side">
        <div className="privacy-promo"><ShieldCheck size={23} /><b>Privacy, in plain language</b><p>Amma uses information you choose to share, and lets you change your mind.</p><a href="#privacy-details" onClick={e => { e.preventDefault(); document.querySelector('.privacy-details')?.scrollIntoView({ behavior: 'smooth' }); }}>Read what Amma can see</a></div>
        <div className="mode-card"><span className="mode-sun" aria-hidden="true">☼</span><div><b>I am sick / emergency</b><p>Pause routine reminders until tomorrow. You can still use Amma normally.</p></div><button className={`mode-switch ${mode ? 'on' : ''}`} role="switch" aria-checked={mode} onClick={() => setSickModeUntil(mode ? 0 : Date.now() + 24 * 60 * 60_000)} aria-label="Pause reminders for sick or emergency mode"><span /></button>{mode && <div className="mode-active" aria-live="polite">Routine reminders paused for today. Take care of yourself.</div>}</div>
        <p className="settings-foot">No selling or sharing of your data. Connected integrations always have their own revoke control.</p>
      </div>
    </div>
    {deleteOpen && <Dialog title="Delete all my data?" onClose={() => setDeleteOpen(false)}><p>This clears account data, connected summaries, and saved data from this browser. Screen-time selections and scheduled checks are cleared too. Android’s Usage Access grant remains in system Settings until you revoke it there. Some service backups may remain for their stated retention period.</p>{deleteStatus && <p className="inline-status" role="status">{deleteStatus}</p>}<div className="dialog-actions"><Button variant="ghost" onClick={() => setDeleteOpen(false)}>Keep my data</Button><Button variant="danger" onClick={() => void deleteData()}>Delete all my data</Button></div></Dialog>}
    {installOpen && <Dialog title="Install Amma for easier access" onClose={() => setInstallOpen(false)}><p>On Android Chrome or desktop Chrome/Edge, open the browser menu and choose <b>Install GodsI AI</b> or <b>Add to Home screen</b>. Then allow notifications if you want reminders.</p><p>On iPhone or iPad (iOS 16.4+), use Share → Add to Home Screen before enabling web push. PWA reminders are push notifications and an alarm page, not a native lock-screen alarm.</p><div className="dialog-actions"><Button onClick={() => setInstallOpen(false)}>Got it</Button></div></Dialog>}
  </div>;
}

function Dialog({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) { return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="dialog-head"><h2 id="dialog-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close"><X /></button></div>{children}</section></div>; }
