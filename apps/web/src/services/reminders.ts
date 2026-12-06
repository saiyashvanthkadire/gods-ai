import { httpsCallable } from 'firebase/functions';
import { fallbackMessages } from '@amma/engine';
import { useAmmaStore } from '../state/store';
import { auth, functions } from './firebase';
import { localDb, type ReminderRecord } from './offlineDb';
import { getClassLocation } from './classLocations';

type SaveInput={id:string;type:string;triggerAtMs:number;expiresAtMs:number;stepsAtMs:number[];messages:string[];tones:string[];maxAttempts:number;intervalMs:number;pushText:string};
let serverSchedulingUnavailable=false;
export async function scheduleRoutines(days=7):Promise<{scheduled:number;message:string}>{
  serverSchedulingUnavailable=false;
  const state=useAmmaStore.getState(),now=new Date(),language=state.profile.language==='tenglish'?'tenglish':state.profile.language==='te'?'te':state.profile.language==='hi'?'hi':'en';let scheduled=0,serverScheduled=0,serverFailed=false;const desiredIds=new Set<string>();
  for(let offset=0;offset<days;offset++){
    const date=new Date(now);date.setDate(now.getDate()+offset);const key=localDateKey(date),weekday=(date.getDay()+6)%7,isCollegeDay=date.getDay()!==0&&!state.collegeHolidays.includes(key);if(state.sickModeUntil>Date.now())continue;
    const add=async(input:Parameters<typeof save>[0])=>{desiredIds.add(input.id);const remote=await save(input);scheduled++;if(remote)serverScheduled++;else if(auth?.currentUser&&localStorage.getItem('amma-web-push-enabled')==='true')serverFailed=true;};
    if(isCollegeDay){
      const wake=toDate(date,state.wakeTime);if(wake.getTime()>Date.now()-60_000){const times=[0,5,10].map(m=>wake.getTime()+m*60_000);await add({id:`wake-${key}`,type:'wake',times,expires:wake.getTime()+25*60_000,tones:['Sweet','Firm','Worried'],language,name:state.profile.name||'kanna'});}
      const leave=toDate(date,state.leaveTime);if(leave.getTime()+20*60_000>Date.now()){const mins=[-30,-15,0,10,15,20],times=mins.map(m=>leave.getTime()+m*60_000).filter(t=>t>Date.now()-60_000);if(times.length)await add({id:`leave-${key}`,type:'leave_college',times,expires:leave.getTime()+45*60_000,tones:times.map((_,i)=>i===0?'Sweet':i===1?'Firm':i===2?'Angry-but-loving':'Worried'),language,name:state.profile.name||'kanna'});}
      const reach=toDate(date,state.reachTime);if(reach.getTime()>Date.now()-60_000)await add({id:`reach-${key}`,type:'college_check',times:[reach.getTime()],expires:reach.getTime()+45*60_000,tones:['Worried'],language,name:state.profile.name||'kanna'});
      for(const item of state.classes.filter(c=>c.weekday===weekday)){const start=toDate(date,item.start);if(start.getTime()>Date.now()-60_000)await add({id:`class-${item.id}-${key}`,type:'class',times:[start.getTime()],expires:start.getTime()+10*60_000,tones:['Sweet'],language,name:state.profile.name||'kanna',announcement:`${item.subject} starts now. Location: ${item.room||(getClassLocation(item.id)?'your saved class location':'room not set')}.`});}
    }
    for(const item of state.dailyReminders.filter(r=>r.enabled&&r.weekdays.includes(date.getDay()))){const at=toDate(date,item.time);if(at.getTime()>Date.now()-60_000)await add({id:`daily-${item.id}-${key}`,type:'daily',times:[at.getTime()],expires:at.getTime()+10*60_000,tones:['Sweet'],language,name:state.profile.name||'kanna',announcement:`Time for your reminder: ${item.title}.${item.details?` ${item.details}`:''}`});}
    for(const item of state.careItems.filter(r=>r.enabled)){const at=toDate(date,normalizeTime(item.time));if(at.getTime()>Date.now()-60_000)await add({id:`care-${item.id}-${key}`,type:'care',times:[at.getTime()],expires:at.getTime()+10*60_000,tones:['Sweet'],language,name:state.profile.name||'kanna',announcement:`Time for ${item.label}.${item.details?` ${item.details}`:''}`});}
  }
  const pruneBefore=Date.now()+days*24*60*60_000,obsolete=await localDb.reminders.where('status').equals('scheduled').and(item=>item.triggerAt>Date.now()&&item.triggerAt<pruneBefore&&['class','daily','care','wake','leave_college','college_check'].includes(item.type)&&!desiredIds.has(item.id)).toArray();
  for(const item of obsolete){await localDb.reminders.update(item.id,{status:'stopped',state:'IDLE'});if(functions&&auth?.currentUser&&localStorage.getItem('amma-web-push-enabled')==='true')await httpsCallable(functions,'recordReminderAction')({id:item.id,action:'cancel'}).catch(()=>{serverFailed=true;});}
  const pushRequested=Boolean(auth?.currentUser&&localStorage.getItem('amma-web-push-enabled')==='true');
  if(pushRequested&&!serverFailed&&serverScheduled>0)localStorage.setItem('amma-server-push-scheduled','true');else localStorage.setItem('amma-server-push-scheduled','false');
  const message=pushRequested?(serverFailed?'Some cloud schedules failed. Amma will also remind you while this page is open.':`Saved ${scheduled} reminders; ${serverScheduled} are scheduled for web push.`):'Reminders are scheduled on this device while Amma is open. Sign in and enable web push for closed-tab delivery.';
  return {scheduled,message};
}

async function save({id,type,times,expires,tones,language,name,announcement}:{id:string;type:string;times:number[];expires:number;tones:string[];language:'en'|'te'|'hi'|'tenglish';name:string;announcement?:string}):Promise<boolean>{
  const existing=await localDb.reminders.get(id);
  if(existing&&existing.status!=='scheduled')return Boolean(auth?.currentUser&&localStorage.getItem('amma-web-push-enabled')==='true');
  const lines=tones.map((tone,index)=>{if(announcement)return `${name}, ${announcement}`;const toneKey=tone==='Sweet'?'gentle':tone==='Firm'?'firm':tone==='Worried'?'worried':'alarm';const templates=fallbackMessages(language,toneKey);return templates[(index*3+id.length)%templates.length]});
  const record:ReminderRecord={id,type,triggerAt:times[0],expiresAt:expires,attempt:0,state:'IDLE',nextAt:times[0],snoozes:0,status:'scheduled',pushText:lines[0],stepsAt:times,messages:lines,tones};await localDb.reminders.put(record);
  if(!serverSchedulingUnavailable&&functions&&auth?.currentUser&&localStorage.getItem('amma-web-push-enabled')==='true'){try{const call=httpsCallable<SaveInput,{id:string;status:string}>(functions,'saveReminder');await call({id,type,triggerAtMs:times[0],expiresAtMs:expires,stepsAtMs:times,messages:lines,tones,maxAttempts:times.length,intervalMs:5*60_000,pushText:lines[0]});return true;}catch{serverSchedulingUnavailable=true;}}
  return false;
}

export async function handleReminderAction(id:string,action:'acknowledge'|'snooze'|'satisfy'|'cancel'){
  const reminder=await localDb.reminders.get(id);if(!reminder)return;
  if(action==='snooze'&&reminder.snoozes>=2)throw new Error('You have used both snoozes for this reminder.');
  if(functions&&auth?.currentUser)await httpsCallable(functions,'recordReminderAction')({id,action});
  if(action==='snooze')await localDb.reminders.update(id,{snoozes:reminder.snoozes+1,nextAt:Date.now()+5*60_000,status:'scheduled'});
  else await localDb.reminders.update(id,{status:'stopped',state:'IDLE'});
  await (await import('./offlineDb')).recordLocalEvent({type:'reminder_action',state:'IDLE',reason:action,details:id});
}
function toDate(day:Date,time:string){const [hour,minute]=time.split(':').map(Number);const result=new Date(day);result.setHours(hour,minute,0,0);return result;}
function normalizeTime(value:string){const match=value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);if(!match)return value;let hour=Number(match[1])%12;if(match[3].toUpperCase()==='PM')hour+=12;return `${String(hour).padStart(2,'0')}:${match[2]}`;}
function localDateKey(date:Date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}
