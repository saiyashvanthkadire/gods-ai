import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BellRing, Check, Clock3, Volume2, VolumeX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { useAmmaStore } from '../state/store';
import { recordLocalEvent } from '../services/offlineDb';
import { requestWakeLock, speak } from '../services/speech';
import { handleReminderAction } from '../services/reminders';
import { Button } from '../components/ui';

export function AlarmPage(){
  const {wakeTime,profile}=useAmmaStore();const [params]=useSearchParams();const reminderId=params.get('reminder');const todayKey=new Date().toISOString().slice(0,10);const [armed,setArmed]=useState(localStorage.getItem('amma-alarm-armed')===todayKey),[active,setActive]=useState(false),[value,setValue]=useState(0),[snoozes,setSnoozes]=useState(0),[muted,setMuted]=useState(false),[now,setNow]=useState(new Date());const audio=useRef<AudioContext|null>(null);const wakeLock=useRef<WakeLockSentinel|null>(null);
  useEffect(()=>{const id=window.setInterval(()=>setNow(new Date()),1000);return()=>window.clearInterval(id)},[]);
  useEffect(()=>{if(reminderId)void import('../services/offlineDb').then(({localDb})=>localDb.reminders.get(reminderId).then(record=>{if(record)setSnoozes(record.snoozes)}))},[reminderId]);
  useEffect(()=>{if(!active)return;let context:AudioContext;try{context=audio.current||new AudioContext();audio.current=context;const play=()=>{if(!context||context.state==='suspended'||muted)return;const osc=context.createOscillator(),gain=context.createGain();osc.type='sine';osc.frequency.value=730;gain.gain.setValueAtTime(.0001,context.currentTime);gain.gain.exponentialRampToValueAtTime(.08,context.currentTime+.03);gain.gain.exponentialRampToValueAtTime(.0001,context.currentTime+.6);osc.connect(gain);gain.connect(context.destination);osc.start();osc.stop(context.currentTime+.65)};play();const id=window.setInterval(play,1400);return()=>window.clearInterval(id)}catch{return} },[active,muted]);
  useEffect(()=>()=>{wakeLock.current?.release();audio.current?.close()},[]);
  useEffect(()=>{if(reminderId&&armed&&!active)void arm()},[reminderId,armed]);
  const arm=async()=>{try{audio.current=new AudioContext();await audio.current.resume();}catch{} localStorage.setItem('amma-alarm-armed',todayKey);setArmed(true);setActive(true);wakeLock.current=await requestWakeLock();speak(`Wake up, ${profile.name||'kanna'}. It is ${wakeTime}. Take your time and get ready.`,profile.language);};
  const dismiss=async(force=false)=>{if(!force&&value<95)return;setActive(false);setValue(0);await wakeLock.current?.release();await recordLocalEvent({type:'wake_alarm',state:'IDLE',reason:'acknowledged'});if(reminderId)await handleReminderAction(reminderId,'acknowledge').catch(()=>undefined);};
  const snooze=async()=>{if(snoozes>=2)return;setSnoozes(s=>s+1);setActive(false);setValue(0);await wakeLock.current?.release();await recordLocalEvent({type:'wake_alarm',state:'GENTLE',reason:'snoozed'});if(reminderId)await handleReminderAction(reminderId,'snooze').catch(()=>undefined);};
  return <main className="alarm-page"><div className="alarm-inner"><Link to="/" className="alarm-back"><ArrowLeft size={17}/>Back to Amma</Link><div className={`alarm-ring ${active?'pulsing':''}`}><BellRing size={29}/></div><span className="alarm-state">{active?'YOUR MORNING NUDGE':'WAKE-UP ALARM'}</span><div className="alarm-time">{now.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',hour12:false})}</div><div className="alarm-line">Good morning, {profile.name||'kanna'}. A new day is waiting for you. Take one breath, then sit up.</div><div className="alarm-schedule"><Clock3 size={16}/> Wake-up time <b>{wakeTime}</b><span>·</span> Attempt {active?1:0} · {active?'Sweet':'Ready'}</div>
      {!armed?<><Button onClick={arm}><Volume2 size={17}/>Arm today’s alarm</Button><p className="alarm-hint">Tap once to enable sound and keep this page awake while it is open.</p></>:<><label className="slider-label" htmlFor="wake-slider">Slide to confirm you are up</label><div className="slider-wrap"><input id="wake-slider" type="range" min="0" max="100" value={value} onChange={e=>{setValue(+e.target.value);if(+e.target.value>=95)void dismiss(true)}} aria-valuetext={value>=95?'I am up':'Slide to I am up'}/><span><Check size={20}/></span><b>SLIDE: I AM UP</b></div><div className="alarm-actions"><Button variant="secondary" disabled={snoozes>=2} onClick={()=>void snooze()}><Clock3 size={16}/>Snooze · {2-snoozes} left</Button><button className="sound-toggle" onClick={()=>setMuted(!muted)} aria-label={muted?'Turn alarm sound on':'Mute alarm sound'}>{muted?<VolumeX/>:<Volume2/>}</button></div></>}
      <p className="alarm-limit">A web alarm is a notification and alarm page, not a native lock-screen alarm.</p>
    </div></main>;
}
