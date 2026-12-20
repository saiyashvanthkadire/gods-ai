import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BellRing, BookOpen, CalendarDays, ChartNoAxesColumnIncreasing, ChevronUp, CircleHelp, Clock3, Focus, HeartHandshake, History, Home, LogIn, LogOut, Mail, MapPin, Menu, MessageCircle, Mic, Settings, ShieldCheck, Smartphone, X } from 'lucide-react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { i18n } from '../i18n';
import { useAmmaStore } from '../state/store';
import { auth, firebaseConfigured } from '../services/firebase';
import { HomePage } from '../screens/HomePage';
import { TimetablePage } from '../screens/TimetablePage';
import { AttendancePage } from '../screens/AttendancePage';
import { CarePage } from '../screens/CarePage';
import { SettingsPage } from '../screens/SettingsPage';
import { AlarmPage } from '../screens/AlarmPage';
import { CallPage } from '../screens/CallPage';
import { GeofencePage } from '../screens/GeofencePage';
import { FocusPage } from '../screens/FocusPage';
import { HistoryPage } from '../screens/HistoryPage';
import { GmailPage } from '../screens/GmailPage';
import { ClassroomPage } from '../screens/ClassroomPage';
import { ChatPage } from '../screens/ChatPage';
import { VoiceActionsPage } from '../screens/VoiceActionsPage';
import { GuardianPage } from '../screens/GuardianPage';
import { RemindersPage } from '../screens/RemindersPage';
import { AuthPage } from '../screens/AuthPage';
import { handleReminderAction } from '../services/reminders';
import { scheduleRoutines } from '../services/reminders';
import { listenForForegroundPush, showAppNotification } from '../services/notifications';
import { playAmmaVoice } from '../services/ammaVoice';
import { alertClassWhileOutside, checkActiveClassLocationNow, findActiveClassNow, type ClassOutsideAlertDetail } from '../services/classLocationAlerts';
import { getClassLocation } from '../services/classLocations';
import { recordClassAttendance } from '../services/attendance';
import { startLocalScheduler } from '../services/localScheduler';
import { startCloudSync } from '../services/cloudSync';
import { checkClassPresence, checkCollegeArrival, getPlaces, locate, startCollegeWatch } from '../services/geo';
import { localDb, recordLocalEvent } from '../services/offlineDb';
import { getTodayScreenTimeSnapshot, purgeStaleScreenTime, recordWebActiveSeconds, syncAndroidScreenTimeToCloud } from '../services/screenTime';
import { consumePendingNativeOAuth, type NativeOAuthPayload } from '../services/androidUsage';

const destinations = [
  { to: '/', key: 'home', icon: Home },
  { to: '/timetable', key: 'timetable', icon: CalendarDays },
  { to: '/attendance', key: 'attendance', icon: ChartNoAxesColumnIncreasing },
  { to: '/care', key: 'careStudy', icon: HeartHandshake },
  { to: '/settings', key: 'settings', icon: Settings },
] as const;

const mobileDestinations = [
  { to: '/', key: 'home', icon: Home, isVoice: false },
  { to: '/timetable', key: 'timetable', icon: CalendarDays, isVoice: false },
  { to: '/voice', key: 'voice', icon: Mic, isVoice: true },
  { to: '/attendance', key: 'attendance', icon: ChartNoAxesColumnIncreasing, isVoice: false },
  { to: '/care', key: 'careStudy', icon: HeartHandshake, isVoice: false },
] as const;

export function App() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const profile = useAmmaStore((s) => s.profile);
  const reminderConfig = useAmmaStore((s) => JSON.stringify([s.profile.onboarded,s.wakeTime,s.leaveTime,s.reachTime,s.classes,s.careItems,s.dailyReminders,s.collegeHolidays,s.sickModeUntil]));
  const locationEnabled=useAmmaStore(s=>s.locationEnabled);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [actionMessage, setActionMessage] = useState('');
  const [actionKind, setActionKind] = useState<'arrived'|'leaving'|'exit'|'uncertain'|'class_outside'|null>(null);
  const [serviceMessage,setServiceMessage]=useState('');
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth?.currentUser || null);
  const [guestMode, setGuestMode] = useState(() => localStorage.getItem('amma-guest-mode') === 'true');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const mobileLabel = (key: (typeof mobileDestinations)[number]['key']) => {
    if (key === 'voice') return 'Voice';
    if (key === 'careStudy' && i18n.language.startsWith('en')) return 'Care';
    return t(key);
  };

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (user) => setCurrentUser(user));
  }, []);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  useEffect(() => startCloudSync(), []);
  useEffect(() => startLocalScheduler(), []);
  useEffect(() => {
    purgeStaleScreenTime();
    const syncNativeIfReady = () => {
      const snap = getTodayScreenTimeSnapshot();
      if (snap.source === 'android' && snap.usageAccess) {
        void syncAndroidScreenTimeToCloud(snap);
      }
    };
    syncNativeIfReady();
    let ticks = 0;
    const timer = window.setInterval(() => {
      purgeStaleScreenTime();
      if (document.visibilityState === 'visible') {
        recordWebActiveSeconds(1);
        ticks += 1;
        if (ticks % 30 === 0) syncNativeIfReady();
      }
    }, 1_000);
    window.addEventListener('amma-native-resume', syncNativeIfReady);
    const storeNativeToken = (payload: NativeOAuthPayload | null) => {
      if (!payload?.accessToken) return;
      const isClassroom = payload.route === '/classroom';
      try {
        sessionStorage.setItem(
          isClassroom ? 'amma-classroom-session-token-v1' : 'amma-gmail-session-token-v1',
          payload.accessToken,
        );
        sessionStorage.setItem(isClassroom ? 'amma-classroom-pending-scan' : 'amma-gmail-pending-scan', '1');
      } catch {
        /* Ignore storage errors. */
      }
      if (payload.route && payload.route !== location.pathname) {
        navigate(payload.route);
      }
    };
    const onNativeOAuth = (event: Event) => {
      storeNativeToken((event as CustomEvent<NativeOAuthPayload>).detail || null);
    };
    const pendingOAuth = consumePendingNativeOAuth();
    if (pendingOAuth) storeNativeToken(pendingOAuth);
    window.addEventListener('amma-native-oauth', onNativeOAuth);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('amma-native-resume', syncNativeIfReady);
      window.removeEventListener('amma-native-oauth', onNativeOAuth);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(()=>{
    let active=true,stop:(()=>void)|undefined;
    void listenForForegroundPush(async(title,incomingBody,data)=>{
      let body=incomingBody,locationAlertHandled=false;const current=useAmmaStore.getState();
      if(data.type==='class'&&current.locationEnabled){try{const item=current.classes.find(entry=>String(data.reminderId||'').startsWith(`class-${entry.id}-`)),place=await checkClassPresence({id:item?.id||''});if(place.inside===false&&place.confidence==='confirmed'){if(item)locationAlertHandled=await alertClassWhileOutside(item,'class_time',place.target);else body=`You are outside your saved college area. ${body} Please head to class now.`;}if(place.inside===true&&place.confidence==='confirmed'&&item)await recordClassAttendance(item,'location');}catch{/* Do not infer location when the check fails. */}}
      if(locationAlertHandled)return;
      await showAppNotification(title, body, {
        tag: data.reminderId || 'amma-push',
        route: data.route,
        reminderId: data.reminderId,
      });
      const voice=useAmmaStore.getState().profile;if(voice.autoSpeakReminders&&document.visibilityState==='visible')void playAmmaVoice(body,voice.language,'other');
    }).then(unsubscribe=>{if(active)stop=unsubscribe;else unsubscribe()}).catch(()=>undefined);
    return()=>{active=false;stop?.()};
  },[]);
  useEffect(() => {
    const config=JSON.parse(reminderConfig) as unknown[],onboarded=config[0]===true,sickModeUntil=Number(config[8]||0);
    if (!onboarded) return;
    const timer=window.setTimeout(()=>void scheduleRoutines().catch(() => undefined),650);
    const sickTimer=sickModeUntil>Date.now()?window.setTimeout(()=>void scheduleRoutines().catch(()=>undefined),sickModeUntil-Date.now()+1000):undefined;
    return ()=>{window.clearTimeout(timer);if(sickTimer)window.clearTimeout(sickTimer)};
  }, [reminderConfig]);
  useEffect(()=>{
    if(!profile.onboarded)return;
    let midnightTimer:number|undefined,active=true;
    const armMidnight=()=>{const next=new Date();next.setHours(24,0,5,0);midnightTimer=window.setTimeout(()=>{if(!active)return;void scheduleRoutines().catch(()=>undefined);armMidnight()},next.getTime()-Date.now())};
    armMidnight();return()=>{active=false;if(midnightTimer)window.clearTimeout(midnightTimer)};
  },[profile.onboarded]);
  useEffect(()=>{if(!locationEnabled)return;void checkActiveClassLocationNow().catch(()=>undefined);return startCollegeWatch((event,message)=>{if(event==='entered'){void markArrival(true);setServiceMessage(message);return;}if(event==='uncertain'){setServiceMessage(message);return;}const state=useAmmaStore.getState(),item=findActiveClassNow(state.classes);if(item)void alertClassWhileOutside(item,'live_geofence',getClassLocation(item.id)?'class':'college');else void recordLocalEvent({type:'geofence_exit',state:'confirmed',reason:'outside_class_hours'});});},[locationEnabled]);
  useEffect(()=>{
    const onClassAlert=(event:Event)=>{const detail=(event as CustomEvent<ClassOutsideAlertDetail>).detail;if(!detail?.body)return;setActionKind('class_outside');setActionMessage(detail.body);};
    const onClassStatus=(event:Event)=>{const detail=(event as CustomEvent<{message?:string}>).detail;if(detail?.message)setServiceMessage(detail.message);};
    const onInAppNotif=(event:Event)=>{const detail=(event as CustomEvent<{title?:string;body?:string}>).detail;if(detail?.body)setServiceMessage(detail.title?`${detail.title}: ${detail.body}`:detail.body);};
    window.addEventListener('amma-class-alert',onClassAlert);
    window.addEventListener('amma-class-present',onClassStatus);
    window.addEventListener('amma-class-absent',onClassStatus);
    window.addEventListener('amma-inapp-notification',onInAppNotif);
    return()=>{window.removeEventListener('amma-class-alert',onClassAlert);window.removeEventListener('amma-class-present',onClassStatus);window.removeEventListener('amma-class-absent',onClassStatus);window.removeEventListener('amma-inapp-notification',onInAppNotif)};
  },[]);
  useEffect(() => { const query=new URLSearchParams(location.search),id=query.get('reminder'),action=query.get('action');if(!id)return;if(action==='acknowledge'||action==='snooze'){void handleReminderAction(id,action).then(()=>setServiceMessage(action==='snooze'?'Amma will check in again in five minutes.':'Reminder acknowledged. Have a good morning, kanna.')).catch(e=>setServiceMessage(e instanceof Error?e.message:'Could not update this reminder.'));navigate('/',{replace:true});return;}const requested=query.get('route'),inferred=id.startsWith('class-')?'/timetable':id.startsWith('care-')?'/care':id.startsWith('daily-')?'/reminders':'/alarm',route=['/alarm','/calling','/timetable','/care','/reminders'].includes(requested||'')?requested!:inferred;if(location.pathname!==route)navigate(`${route}?reminder=${encodeURIComponent(id)}`,{replace:true}); },[location.pathname,location.search,navigate]);
  useEffect(()=>{const listener=(event:MessageEvent)=>{const data=event.data as {type?:string;action?:string;reminderId?:string};if(data?.type==='AMMA_REMINDER_ACTION'&&data.reminderId&&(data.action==='acknowledge'||data.action==='snooze'))void handleReminderAction(data.reminderId,data.action).then(()=>setServiceMessage(data.action==='snooze'?'Snoozed for five minutes.':'Reminder acknowledged.')).catch(e=>setServiceMessage(e instanceof Error?e.message:'Could not update reminder.'))};navigator.serviceWorker?.addEventListener('message',listener);return()=>navigator.serviceWorker?.removeEventListener('message',listener)},[]);
  useEffect(() => {
    const handler=async(event:Event)=>{
      const kind=(event as CustomEvent<'arrived'|'leaving'>).detail;
      setActionKind(kind);
      setActionMessage(kind==='arrived'?'Checking your college location…':'Checking your leaving status…');
      try{
        if(kind==='arrived'){
          const result=await checkCollegeArrival();
          if(result.inside===true&&result.confidence==='confirmed'){
            useAmmaStore.getState().setLocationEnabled(true);
            await markArrival(true);
            setActionMessage('You are inside the saved college radius. Arrival confirmed and live class checks are active.');
          }else if(result.inside===false){
            setActionMessage(`You are outside the saved college radius${result.distanceM!=null?` (${Math.round(result.distanceM)} m away)`:''}. You can confirm arrival manually or update the pin in Places.`);
          }else{
            setActionMessage('Location is uncertain. Try again near an open area, or confirm arrival manually.');
          }
        }else{
          await satisfyLeaveReminder();
          const home=getPlaces().home;
          if(!home){
            await recordLocalEvent({type:'leave_check',state:'manual',reason:'no_home_pin'});
            setActionMessage('Marked that you are leaving for college. Set a home pin in Places if you also want GPS verification at home.');
            return;
          }
          const point=await locate();
          useAmmaStore.getState().setLocationEnabled(true);
          const {evaluateGeofence}=await import('@amma/engine');
          const result=evaluateGeofence(point,home,home.radius);
          setActionMessage(result.inside?'You are near your saved home pin. Leave check saved — safe travels, kanna.':'Leave check saved. Live college arrival tracking is on as you head to class.');
          await recordLocalEvent({type:'leave_check',state:result.confidence,reason:result.reason});
        }
      }catch(error){
        setActionMessage(error instanceof Error?error.message:'Location is not available. You can confirm manually.');
      }
    };
    window.addEventListener('amma-action',handler);
    return()=>window.removeEventListener('amma-action',handler);
  },[]);

  if (location.pathname === '/login' || location.pathname === '/auth') {
    if (!profile.onboarded) {
      return <AuthPage entryMode onContinueGuest={() => { localStorage.setItem('amma-guest-mode', 'true'); setGuestMode(true); navigate('/'); }} />;
    }
  }
  if (!profile.onboarded) {
    if (firebaseConfigured && !currentUser && !guestMode) {
      return <AuthPage entryMode onContinueGuest={() => { localStorage.setItem('amma-guest-mode', 'true'); setGuestMode(true); }} />;
    }
    return <Onboarding onSignIn={() => navigate('/login')} />;
  }

  const nav = <>
    <div className="brand"><div className="brand-mark" aria-hidden="true">G</div><span>{t('brand')}</span></div>
    <nav className="nav-list" aria-label={t('menu')}>
      <span className="nav-section-label">Your day</span>
      {destinations.map(({ to, key, icon: Icon }) => <Link key={to} to={to} onClick={() => setDrawerOpen(false)} className={`nav-link ${location.pathname === to ? 'active' : ''}`} aria-current={location.pathname === to ? 'page' : undefined}><Icon size={20} strokeWidth={1.8}/><span>{t(key)}</span></Link>)}
    </nav>
    <nav className="nav-tool-group" aria-label="More tools">
      <span className="nav-section-label">More tools</span>
      {[
        { to: '/chat', label: 'Talk with Amma', icon: MessageCircle },
        { to: '/voice', label: 'Voice commands', icon: Mic },
        { to: '/focus', label: 'Focus mode', icon: Focus },
        { to: '/reminders', label: 'Reminders', icon: BellRing },
        { to: '/map', label: 'Places', icon: MapPin },
        { to: '/history', label: 'Activity history', icon: History },
        { to: '/gmail', label: 'Gmail tasks', icon: Mail },
        { to: '/classroom', label: 'Classroom', icon: BookOpen },
      ].map(({ to, label, icon: Icon }) => <Link key={to} to={to} onClick={() => setDrawerOpen(false)} className={`nav-link ${location.pathname === to ? 'active' : ''}`} aria-current={location.pathname === to ? 'page' : undefined}><Icon size={19} strokeWidth={1.8}/><span>{label}</span></Link>)}
    </nav>
    <div className="sidebar-bottom" ref={profileMenuRef}>
      <div className="side-help"><CircleHelp size={18}/><span>{profile.name ? `${t('greeting', { name: profile.name })}` : t('tagline')}</span></div>
      {profileMenuOpen && (
        <div className="profile-menu" role="menu" aria-label="Account menu">
          <button
            type="button"
            role="menuitem"
            className="profile-menu-item"
            onClick={() => {
              setProfileMenuOpen(false);
              setDrawerOpen(false);
              navigate('/settings');
            }}
          >
            <Settings size={16} />
            <span>{t('settings')}</span>
          </button>
          {currentUser && auth ? (
            <button
              type="button"
              role="menuitem"
              className="profile-menu-item danger"
              onClick={() => {
                setProfileMenuOpen(false);
                setDrawerOpen(false);
                if (auth) {
                  void signOut(auth).then(() => {
                    setServiceMessage('Signed out of Firebase.');
                    navigate('/login');
                  });
                }
              }}
            >
              <LogOut size={16} />
              <span>Log out</span>
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="profile-menu-item"
              onClick={() => {
                setProfileMenuOpen(false);
                setDrawerOpen(false);
                navigate('/login');
              }}
            >
              <LogIn size={16} />
              <span>Sign in</span>
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        className={`profile-mini profile-trigger ${profileMenuOpen ? 'open' : ''}`}
        aria-expanded={profileMenuOpen}
        aria-haspopup="menu"
        onClick={() => setProfileMenuOpen((open) => !open)}
      >
        <span className="avatar-small">{(profile.name || currentUser?.displayName || 'A').slice(0, 1).toUpperCase()}</span>
        <span>
          <b>{profile.name || currentUser?.displayName || currentUser?.email || 'Amma friend'}</b>
          <small>{profile.style}</small>
        </span>
        <ChevronUp size={17} className={`profile-chevron ${profileMenuOpen ? 'rotated' : ''}`} />
      </button>
    </div>
  </>;

  const specialScreen=location.pathname==='/alarm'||location.pathname==='/calling';
  const confirmManual=async()=>{await markArrival(false);setActionMessage('');setActionKind(null);setServiceMessage('Arrival saved as manually confirmed.');};
  const confirmLeavingManual=async()=>{await satisfyLeaveReminder();await recordLocalEvent({type:'leave_check',state:'manual',reason:'manual_confirmation'});setActionMessage('');setActionKind(null);setServiceMessage('Leaving check-in saved. Safe travels, kanna.');};
  return <div className={`app-frame ${specialScreen?'special-screen':''}`}>
    {drawerOpen && <button className="drawer-scrim" aria-label="Close navigation" onClick={() => setDrawerOpen(false)} />}
    <aside className={`sidebar ${drawerOpen ? 'drawer-open' : ''}`}>{nav}</aside>
    <main className="main-column">
      <header className="topbar"><button className="icon-button mobile-menu" aria-label={t('openMenu')} onClick={() => setDrawerOpen(!drawerOpen)}>{drawerOpen ? <X/> : <Menu/>}</button><div className="mobile-brand"><span className="brand-mark">G</span>{t('brand')}</div><div className="topbar-right"><span className={`connection-pill ${online ? 'is-online' : 'is-offline'}`}><span className="status-dot"/>{online ? 'Online' : t('offline')}</span>{!currentUser && firebaseConfigured && <Link className="topbar-signin" to="/login"><LogIn size={15}/><span>Sign in</span></Link>}<button className="icon-button" aria-label="Talk with Amma" onClick={() => navigate('/chat')}><MessageCircle size={19}/></button></div></header>
      <div className="desktop-limit">
        <div className="phone-capability-banner"><Smartphone size={18}/><span>{t('desktopBanner')}</span></div>
        <Routes>
          <Route path="/" element={<HomePage/>}/><Route path="/timetable" element={<TimetablePage/>}/><Route path="/attendance" element={<AttendancePage/>}/><Route path="/care" element={<CarePage/>}/><Route path="/reminders" element={<RemindersPage/>}/><Route path="/settings" element={<SettingsPage/>}/><Route path="/login" element={<AuthPage/>}/><Route path="/auth" element={<AuthPage/>}/><Route path="/alarm" element={<AlarmPage/>}/><Route path="/calling" element={<CallPage/>}/><Route path="/map" element={<GeofencePage/>}/><Route path="/focus" element={<FocusPage/>}/><Route path="/chat" element={<ChatPage/>}/><Route path="/voice" element={<VoiceActionsPage/>}/><Route path="/history" element={<HistoryPage/>}/><Route path="/gmail" element={<GmailPage/>}/><Route path="/classroom" element={<ClassroomPage/>}/><Route path="/guardian" element={<GuardianPage/>}/><Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>
      </div>
    </main>
    <aside className="amma-aside"><div className="aside-head"><span className="avatar-large">A</span><div><b>Amma</b><small>{t('onTrack')}</small></div><span className="status-dot"/></div><p className="aside-note">{t('goodMorningLine')}</p><div className="aside-section"><div className="section-heading"><b>{t('dailyCare')}</b><span>Today</span></div><CareMiniList/></div><div className="aside-footer"><ShieldCheck size={16}/><span>Private by design. You choose what Amma can see.</span></div></aside>
    <nav className="bottom-nav" aria-label={t('menu')}>{mobileDestinations.map(({to,key,icon:Icon,isVoice})=>{const active=location.pathname===to;return <button key={to} type="button" className={`${isVoice?'bottom-nav-voice':''} ${active?'selected':''}`.trim()} aria-label={isVoice?'Voice commands':undefined} aria-current={active?'page':undefined} onClick={()=>navigate(to)}>{isVoice?<div className="bottom-nav-voice-orb"><Icon size={20}/></div>:<Icon size={20}/>}<span>{mobileLabel(key)}</span></button>;})}</nav>
    {actionMessage&&<div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget){setActionMessage('');setActionKind(null)}}}><section className="dialog arrival-dialog" role="dialog" aria-modal="true" aria-labelledby="arrival-title"><div className="dialog-head"><div><span className="eyebrow">ON-DEVICE CHECK</span><h2 id="arrival-title">{actionKind==='arrived'?'College arrival':actionKind==='exit'?'Left college during class':actionKind==='class_outside'?'Go and attend your class':actionKind==='uncertain'?'Location is uncertain':'Leaving home'}</h2></div><button className="icon-button" aria-label="Close" onClick={()=>{setActionMessage('');setActionKind(null)}}><X/></button></div><p>{actionMessage}</p>{actionKind==='exit'&&<div className="exit-options">{['Break','Permission','Emergency'].map(reason=><button key={reason} className="button secondary" onClick={()=>{void recordLocalEvent({type:'college_exit_reason',state:'confirmed',reason:reason.toLowerCase()});setServiceMessage(`Thanks for letting Amma know: ${reason.toLowerCase()}.`);setActionMessage('');setActionKind(null)}}>{reason}</button>)}</div>}<div className="dialog-actions">{(actionKind==='arrived'||actionKind==='leaving')&&<button className="button secondary" onClick={()=>{setActionMessage('');setActionKind(null);navigate('/map')}}>Open Places map</button>}{actionKind==='arrived'&&<button className="button secondary" onClick={()=>void confirmManual()}>Confirm manually</button>}{actionKind==='leaving'&&<button className="button secondary" onClick={()=>void confirmLeavingManual()}>Confirm leaving</button>}<button className="button primary" onClick={()=>{setActionMessage('');setActionKind(null)}}>{actionKind==='class_outside'?'Going to class':'Got it'}</button></div></section></div>}
    <div className="sr-only" aria-live="polite">{!online?t('offline'):''}</div>
    {serviceMessage&&<div className="toast" role="status">{serviceMessage}<button aria-label="Dismiss" onClick={()=>setServiceMessage('')}>×</button></div>}
  </div>;
}

async function satisfyLeaveReminder(){const date=new Date(),key=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;try{await handleReminderAction(`leave-${key}`,'satisfy')}catch{/* no scheduled leave reminder to stop */}}

async function markArrival(verified:boolean){const store=useAmmaStore.getState();const current=findActiveClassNow(store.classes);const date=new Date(),key=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;if(current)await recordClassAttendance(current,verified?'location':'manual');else{const id=`arrival-college-${key}`;if(!await localDb.events.get(id))await localDb.events.put({id,type:'attendance_arrival',state:verified?'confirmed':'manual',at:Date.now(),reason:verified?'location_verified':'manual_confirmation',details:'College arrival'});}try{await handleReminderAction(`reach-${key}`,'satisfy')}catch{/* no scheduled push event to stop */}}

function CareMiniList() {
  const items = useAmmaStore((s) => s.careItems);
  const toggle = useAmmaStore((s) => s.toggleCare);
  const { t } = useTranslation();
  return <div className="care-mini-list">{items.slice(0, 4).map((item) => <button key={item.id} className={`care-mini ${item.done ? 'done' : ''}`} onClick={() => toggle(item.id)} aria-pressed={item.done}><span className="mini-check">{item.done ? '✓' : ''}</span><span>{t(item.label)}</span><time>{item.time}</time></button>)}</div>;
}

function Onboarding({ onSignIn }: { onSignIn: () => void }) {
  const { t } = useTranslation();
  const profileName = useAmmaStore((s) => s.profile.name);
  const saveProfile = useAmmaStore((s) => s.saveProfile);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(profileName || auth?.currentUser?.displayName || '');
  const [language, setLanguage] = useState(i18n.language);
  const [style, setStyle] = useState('Soft Amma');
  const [notice, setNotice] = useState(false);
  const steps = [t('yourName'), t('language'), t('style'), 'Reminders and permissions'];
  const finish = () => { saveProfile({ name: name.trim() || 'kanna', language, style, onboarded: true }); void i18n.changeLanguage(language); };
  const permissionGuide = async () => {
    if (!('Notification' in window)) { setNotice(false); return; }
    if (Notification.permission === 'default') {
      const result = await Notification.requestPermission();
      setNotice(result === 'granted');
    } else setNotice(Notification.permission === 'granted');
  };
  const advance = () => step < 3 ? setStep(step + 1) : finish();
  return <div className="onboarding-shell"><div className="onboarding-welcome"><div className="brand"><div className="brand-mark">G</div><span>{t('brand')}</span></div><div className="welcome-copy"><span className="eyebrow">{t('tagline')}</span><h1>{t('setupTitle')}</h1><p>{t('setupSubtitle')}</p><div className="welcome-points"><span><Clock3/> A kinder nudge for your mornings</span><span><HeartHandshake/> Support for classes and study</span><span><ShieldCheck/> You stay in control of your data</span></div></div><small>Made for college days, with care.</small></div>
    <section className="onboarding-card" aria-labelledby="setup-title"><div className="stepper" aria-label={`Step ${step + 1} of 4`}>{steps.map((label,i)=><span key={label} className={i<=step?'current':''} title={label}/>)}</div><div className="step-count">STEP {step+1} OF 4</div><h2 id="setup-title">{steps[step]}</h2>
      {step===0&&<><label className="field-label" htmlFor="student-name">{t('yourName')}</label><input autoFocus id="student-name" className="text-input" value={name} onChange={(e)=>setName(e.target.value)} placeholder={t('namePlaceholder')} maxLength={32}/><p className="field-hint">A name or pet name you’re comfortable hearing in reminders.</p>{!auth?.currentUser && firebaseConfigured && <button type="button" className="text-link" style={{ marginTop: 12, background: 'transparent', border: 0, padding: 0 }} onClick={onSignIn}>Already have an account? Sign in with Firebase →</button>}</>}
      {step===1&&<div className="choice-grid">{[['en','english','EN'],['te','telugu','తె'],['hi','hindi','हि'],['tenglish','tenglish','Tg']].map(([code,key,mark])=><button key={code} className={`choice-card ${language===code?'chosen':''}`} onClick={()=>{setLanguage(code);void i18n.changeLanguage(code)}}><span>{mark}</span><b>{t(key)}</b><small>{code==='te'?'తెలుగు':code==='hi'?'हिन्दी':code==='tenglish'?'Telugu + English':'Hello there'}</small></button>)}</div>}
      {step===2&&<div className="style-list">{[['Soft Amma','soft','A gentle nudge, with room to breathe.'],['Strict Amma','strict','Clear and direct when it matters.'],['Funny Amma','funny','A little humour for the busy days.']].map(([value,key,desc])=><button key={value} className={`style-option ${style===value?'chosen':''}`} onClick={()=>setStyle(value)}><span className="style-radio"/><span><b>{t(key)}</b><small>{desc}</small></span></button>)}</div>}
      {step===3&&<div className="permission-intro"><span className="permission-icon"><ShieldCheck/></span><b>Start with gentle reminders</b><p>Notifications help Amma remind you about wake-up time and classes. Location checks and integrations are optional and can be enabled later.</p><button className={`secondary-button ${notice?'success-button':''}`} onClick={permissionGuide}>{notice?'Notifications allowed':'Allow notifications'}</button><small>Browser support varies. A PWA alarm is a push notification and alarm page, not a lock-screen alarm.</small></div>}
      <div className="onboarding-actions"><button className="text-button" onClick={()=>step===0?finish():setStep(step-1)}>{step===0?t('skip'):'Back'}</button><button className="primary-button" onClick={advance}>{step===3?t('finish'):t('continue')}<span aria-hidden="true">→</span></button></div>
    </section></div>;
}
