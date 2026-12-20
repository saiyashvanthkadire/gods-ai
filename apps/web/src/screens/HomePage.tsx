import { useEffect,useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, BellRing, BookOpen, Check, CheckCheck, Clock3, MapPin, Navigation, Sparkles, Target, Utensils } from 'lucide-react';
import { useAmmaStore } from '../state/store';
import { AmmaCard, Badge, Button, Card, PageHeader, SectionTitle, Stat } from '../components/ui';
import { DailyScreenTimeCard } from '../components/DailyScreenTimeCard';
import { Link } from 'react-router-dom';
import { generateAmmaText } from '../services/messages';
import { playAmmaVoice } from '../services/ammaVoice';
import { getClassLocation } from '../services/classLocations';
import { canDeliverNotifications } from '../services/notifications';

export function HomePage() {
  const { t } = useTranslation();
  const { profile, classes, wakeTime, leaveTime, reachTime, attendance, careItems, dailyReminders } = useAmmaStore();
  const [message,setMessage]=useState(t('goodMorningLine'));
  useEffect(()=>{let active=true;void generateAmmaText('Your first college class is coming up. Give the student a kind morning reminder.','Sweet').then(text=>{if(active)setMessage(text)});return()=>{active=false}},[profile.name,profile.language,profile.style]);
  const total = Object.values(attendance).reduce((sum, entry) => sum + entry.held, 0);
  const present = Object.values(attendance).reduce((sum, entry) => sum + entry.attended, 0);
  const rate = total ? Math.round(present / total * 100) : 0;
  const notificationsReady = canDeliverNotifications();
  const weekday=(new Date().getDay()+6)%7,jsWeekday=new Date().getDay(),now=new Date().toTimeString().slice(0,5);
  const todayClasses = classes.filter((item) => item.weekday === weekday).sort((a,b)=>a.start.localeCompare(b.start));
  const nextClass = todayClasses.find((c) => c.start >= now);
  const careDone = careItems.filter((item) => item.done).length;
  const todaysPlan=[
    {key:'wake',time:wakeTime,title:t('wake'),detail:'Wake-up reminder',icon:<BellRing size={17}/>,done:false},
    {key:'leave',time:leaveTime,title:t('leaveHome'),detail:'Leave-home reminder',icon:<Navigation size={17}/>,done:false},
    {key:'college',time:reachTime,title:t('reachCollege'),detail:'College arrival check',icon:<MapPin size={17}/>,done:false},
    ...todayClasses.map(item=>({key:`class-${item.id}`,time:item.start,title:item.subject,detail:`${item.room||(getClassLocation(item.id)?'Saved class GPS location':'Location not set')}${item.professor?` - ${item.professor}`:''}`,icon:<BookOpen size={17}/>,done:false})),
    ...dailyReminders.filter(item=>item.enabled&&item.weekdays.includes(jsWeekday)).map(item=>({key:`daily-${item.id}`,time:item.time,title:item.title,detail:item.details||'Daily reminder',icon:<BellRing size={17}/>,done:false})),
    ...careItems.filter(item=>item.enabled).map(item=>({key:`care-${item.id}`,time:to24Hour(item.time),title:item.label,detail:item.details||'Daily care reminder',icon:<Utensils size={17}/>,done:item.done})),
  ].sort((a,b)=>a.time.localeCompare(b.time));

  return <div className="page home-page">
    <PageHeader eyebrow={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} title={t('greeting', { name: profile.name || t('greetingFallback') })} description="One step at a time. Amma has your day in mind." action={<Badge tone="success"><span className="status-dot"/> {t('onTrack')}</Badge>}/>
    <div className="home-grid">
      <div className="home-main">
        <AmmaCard onPlay={()=>void playAmmaVoice(message,profile.language,'wake')}>{message}</AmmaCard>
        {!notificationsReady&&<Card className="notification-setup-card"><div><b>Turn on automatic reminders</b><p>Allow notifications so Amma can remind you about classes, daily plans, and meals.</p></div><Link className="button primary" to="/settings">Enable in settings</Link></Card>}
        <section className="today-timeline panel">
          <SectionTitle title={t('todayPlan')} action={<Link className="text-link" to="/timetable">Full timetable <ArrowRight size={14}/></Link>}/>
          <div className="timeline">
            {todaysPlan.map((item,index)=><TimelineRow key={item.key} time={item.time} title={item.title} detail={item.detail} icon={item.icon} done={item.done} last={index===todaysPlan.length-1}/>)}
            {!todaysPlan.length&&<div className="timeline-empty">No classes or personal reminders are scheduled today.</div>}
          </div>
          <Link className="text-link home-reminder-link" to="/reminders">Manage daily reminders <ArrowRight size={14}/></Link>
        </section>
        <div className="quick-actions">
          <Button onClick={() => window.dispatchEvent(new CustomEvent('amma-action', { detail: 'leaving' }))}><Navigation size={17}/>{t('leaving')}</Button>
          <Button variant="secondary" onClick={() => window.dispatchEvent(new CustomEvent('amma-action', { detail: 'arrived' }))}><MapPin size={17}/>{t('arrived')}</Button>
        </div>
      </div>
      <div className="home-side">
        <div className="stats-grid">
          <Stat icon={<CheckCheck size={19}/>} value={`${rate}%`} label={t('attendanceRate')} sub="Across your recorded classes"/>
          <Stat icon={<Clock3 size={19}/>} value={`${careDone}/${careItems.length}`} label="Care reminders" sub="Checked off today" color="green"/>
          <Stat icon={<Target size={19}/>} value={`${todayClasses.length}`} label="Classes today" sub={nextClass?`Next at ${nextClass.start}`:'No upcoming class'} color="lavender"/>
          <Stat icon={<Sparkles size={19}/>} value={`${dailyReminders.filter(item=>item.enabled&&item.weekdays.includes(jsWeekday)).length}`} label="Personal reminders" sub="Scheduled for today" color="gold"/>
        </div>
        <Card className="next-class-card"><SectionTitle title={t('nextClass')}/>{nextClass ? <><div className="class-time"><span>{nextClass.start}</span><Badge tone="soft">Today</Badge></div><h3>{nextClass.subject}</h3><p>{nextClass.room||(getClassLocation(nextClass.id)?'Saved class GPS location':'Location not set')}{nextClass.professor?` - ${nextClass.professor}`:''}</p><Link className="text-link" to="/timetable">View class details <ArrowRight size={14}/></Link></> : <p>{todayClasses.length?'All your classes for today are finished.':'No classes scheduled today.'}</p>}</Card>
        <Card className="care-progress"><div className="care-progress-head"><span className="progress-icon"><Check size={18}/></span><span><b>Small things count</b><small>Your daily care checklist</small></span><b className="care-count">{careDone}/{careItems.length}</b></div><div className="progress-track"><span style={{width: `${careItems.length ? careDone / careItems.length * 100 : 0}%`}}/></div><Link className="text-link" to="/care">Edit meals and care times <ArrowRight size={14}/></Link></Card>
        <DailyScreenTimeCard compact/>
      </div>
    </div>
    <div className="mobile-bottom-action"><Button onClick={() => window.dispatchEvent(new CustomEvent('amma-action', { detail: 'leaving' }))}><Navigation size={17}/>{t('leaving')}</Button></div>
  </div>;
}

function TimelineRow({ time, title, detail, icon, done = false, last = false }: { time: string; title: string; detail: string; icon: React.ReactNode; done?: boolean; last?: boolean }) {
  return <div className={`timeline-row ${done?'is-done':''} ${last?'last':''}`}><time>{time}</time><span className="timeline-marker">{icon}</span><div className="timeline-copy"><b>{title}</b><small>{detail}</small></div>{done && <Check size={16} className="timeline-check"/>}</div>;
}
function to24Hour(value:string){const match=value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);if(!match)return value;let hour=Number(match[1])%12;if(match[3].toUpperCase()==='PM')hour+=12;return `${String(hour).padStart(2,'0')}:${match[2]}`}
