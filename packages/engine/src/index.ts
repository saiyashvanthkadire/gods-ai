export type EscalationState = 'IDLE'|'GENTLE'|'FIRM'|'ALARM'|'WORRIED'|'GUARDIAN_ALERT';
export type EscalationEvent = {id:string;type:string;triggerAt:number;expiresAt:number;maxAttempts:number;intervalMs:number;snoozes:number;maxSnoozes:number;attempt:number;state:EscalationState;acknowledgedAt?:number;conditionMetAt?:number;cancelledAt?:number;nextAt:number;lastReason?:string};
export type TransitionResult = {event:EscalationEvent;changed:boolean;reason:string};

export function createEvent(input:Pick<EscalationEvent,'id'|'type'|'triggerAt'|'expiresAt'|'maxAttempts'|'intervalMs'>, now=Date.now()):EscalationEvent {
  return {...input,snoozes:0,maxSnoozes:2,attempt:0,state:'IDLE',nextAt:Math.max(input.triggerAt,now)};
}

export function acknowledge(event:EscalationEvent, now=Date.now()):TransitionResult {
  if(isStopped(event)) return {event,changed:false,reason:'already_stopped'};
  return {event:{...event,state:'IDLE',acknowledgedAt:now,nextAt:0,lastReason:'acknowledged'},changed:true,reason:'acknowledged'};
}

export function satisfy(event:EscalationEvent, now=Date.now()):TransitionResult {
  if(isStopped(event)) return {event,changed:false,reason:'already_stopped'};
  return {event:{...event,state:'IDLE',conditionMetAt:now,nextAt:0,lastReason:'condition_met'},changed:true,reason:'condition_met'};
}

export function cancel(event:EscalationEvent, now=Date.now()):TransitionResult {
  if(isStopped(event)) return {event,changed:false,reason:'already_stopped'};
  return {event:{...event,state:'IDLE',cancelledAt:now,nextAt:0,lastReason:'cancelled'},changed:true,reason:'cancelled'};
}

export function snooze(event:EscalationEvent, durationMs:number, now=Date.now()):TransitionResult {
  if(isStopped(event)) return {event,changed:false,reason:'already_stopped'};
  if(event.snoozes>=event.maxSnoozes) return {event,changed:false,reason:'snooze_limit'};
  return {event:{...event,snoozes:event.snoozes+1,nextAt:Math.min(now+durationMs,event.expiresAt),lastReason:'snoozed'},changed:true,reason:'snoozed'};
}

export function advance(event:EscalationEvent, now=Date.now(), guardianEnabled=false):TransitionResult {
  if(isStopped(event)) return {event,changed:false,reason:'already_stopped'};
  if(now>=event.expiresAt){return {event:{...event,state:'IDLE',nextAt:0,lastReason:'expired'},changed:true,reason:'expired'};}
  if(now<event.nextAt) return {event,changed:false,reason:'not_due'};
  const attempt=event.attempt+1;
  const state=stateForAttempt(attempt,event.maxAttempts,guardianEnabled);
  if(state==='IDLE') return {event:{...event,state:'IDLE',nextAt:0,lastReason:'attempt_limit'},changed:true,reason:'attempt_limit'};
  const nextAt=Math.min(event.expiresAt,now+event.intervalMs);
  return {event:{...event,attempt,state,nextAt,lastReason:'escalated'},changed:true,reason:'escalated'};
}

export function stateForAttempt(attempt:number,maxAttempts:number,guardianEnabled=false):EscalationState {
  if(attempt<=0)return 'IDLE';
  if(attempt===1)return 'GENTLE';
  if(attempt===2)return 'FIRM';
  if(attempt===3)return 'ALARM';
  if(attempt===4)return 'WORRIED';
  if(attempt===5&&guardianEnabled&&attempt<=maxAttempts)return 'GUARDIAN_ALERT';
  return attempt<maxAttempts?'WORRIED':'IDLE';
}

export function isStopped(event:EscalationEvent):boolean{return event.acknowledgedAt!==undefined||event.conditionMetAt!==undefined||event.cancelledAt!==undefined||event.lastReason==='expired'||event.lastReason==='attempt_limit';}

export function recoveryClasses(attended:number,held:number,target=.8):number {
  if(!Number.isFinite(attended)||!Number.isFinite(held)||attended<0||held<0||attended>held||target<=0||target>=1) throw new Error('Invalid attendance values');
  if(held===0||attended/held>=target)return 0;
  return Math.max(0,Math.ceil((target*held-attended)/(1-target)-1e-9));
}

export type Coordinates={latitude:number;longitude:number;accuracy:number;timestamp?:number};
export type GeoResult={inside:boolean|null;distanceM:number|null;confidence:'confirmed'|'uncertain'|'unverified';reason:string};
export function haversineMeters(a:Pick<Coordinates,'latitude'|'longitude'>,b:Pick<Coordinates,'latitude'|'longitude'>):number {
  const rad=Math.PI/180, dLat=(b.latitude-a.latitude)*rad,dLon=(b.longitude-a.longitude)*rad;
  const x=Math.sin(dLat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(dLon/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
export function evaluateGeofence(point:Coordinates,center:Pick<Coordinates,'latitude'|'longitude'>,radiusM:number):GeoResult {
  if(!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude)||point.latitude < -90||point.latitude>90||point.longitude < -180||point.longitude>180)return {inside:null,distanceM:null,confidence:'uncertain',reason:'invalid_coordinates'};
  if(point.accuracy<=0)return {inside:null,distanceM:null,confidence:'unverified',reason:'invalid_accuracy'};
  const distanceM=haversineMeters(point,center);
  if(distanceM>radiusM+point.accuracy&&point.accuracy<=1000)return {inside:false,distanceM,confidence:'confirmed',reason:'outside_radius'};
  if(point.accuracy>Math.max(150,radiusM*.5))return {inside:null,distanceM,confidence:'uncertain',reason:'low_accuracy'};
  const confidence:GeoResult['confidence']=point.accuracy<=100?'confirmed':'uncertain';
  return {inside:distanceM<=radiusM,distanceM,confidence,reason:distanceM<=radiusM?'inside_radius':'outside_radius'};
}
export function impossibleSpeed(previous:Coordinates,current:Coordinates,maxKmh=220):boolean {
  const dt=Math.abs((current.timestamp??Date.now())-(previous.timestamp??Date.now()))/3600000;
  if(dt<=0)return true;
  return haversineMeters(previous,current)/1000/dt>maxKmh;
}

const introductions={
 en:{gentle:['A gentle nudge, kanna.','Hey, beta.','Love, quick reminder.','Morning, my dear.','One small step now.'],firm:['Kanna, it is time to move.','Let’s get going now, beta.','Time to follow your plan.','Please take the next step now.','You can do this; start now.'],alarm:['Kanna, this is time-sensitive.','Beta, please act now.','It is time to get moving.','Your class is coming up now.','Let’s not lose more time.'],worried:['Checking in, kanna.','Beta, are you okay?','I’m here if plans changed.','Could you let me know how you are?','Kanna, what would help right now?']},
 te:{gentle:['చిన్న రిమైండర్ కన్నా.','అమ్మ గుర్తు చేస్తోంది బంగారం.','మెల్లగా మొదలుపెడదామా?','ఒక్క చిన్న అడుగు వేయమ్మా.','కన్నా, ఇది నీకోసం.'],firm:['కన్నా, ఇప్పుడు బయలుదేరే సమయం.','బంగారం, ప్లాన్ ప్రకారం మొదలుపెట్టు.','ఇప్పుడు ముందడుగు వేయమ్మా.','క్లాస్ సమయం దగ్గరపడుతోంది.','నువ్వు చేయగలవు, మొదలుపెట్టు.'],alarm:['కన్నా, ఇది ముఖ్యమైన సమయం.','బంగారం, ఇప్పుడే చర్య తీసుకో.','ఇప్పుడు కదలాల్సిన సమయం.','క్లాస్ సమయం దగ్గరైంది కన్నా.','ఇంకా ఆలస్యం చేయకూడదు.'],worried:['చెక్ చేస్తున్నాను కన్నా.','బంగారం, బాగున్నావా?','ప్లాన్ మారితే చెప్పమ్మా.','ఇప్పుడు నీకు ఏం సహాయం కావాలి?','కన్నా, నీ పరిస్థితి చెప్పగలవా?']},
 hi:{gentle:['एक छोटा सा याद दिलाना, बेटा।','अम्मा की एक प्यारी याद।','धीरे से शुरू करें?','एक छोटा कदम अभी।','बेटा, यह तुम्हारे लिए।'],firm:['बेटा, अब निकलने का समय है।','अब अपनी योजना शुरू करो।','अभी अगला कदम लो।','क्लास का समय पास आ रहा है।','तुम कर सकते हो, शुरू करो।'],alarm:['बेटा, यह ज़रूरी समय है।','कृपया अभी कदम उठाओ।','अब आगे बढ़ने का समय है।','क्लास का समय हो रहा है।','अब और देर न करें।'],worried:['बेटा, हाल पूछ रही हूँ।','क्या तुम ठीक हो?','योजना बदली हो तो बताना।','अभी किस मदद की ज़रूरत है?','तुम कैसी/कैसे हो, बता सकते हो?']},
 tenglish:{gentle:['Small reminder kanna.','Amma nunchi oka gentle nudge.','Slow ga start cheddama?','One chinna step ippude.','Kanna, just for you.'],firm:['Kanna, ippudu move avvali.','Plan prakaram start cheyyi beta.','Next step ippude teesuko.','Class time daggaravutondi.','You can do it, start now.'],alarm:['Kanna, idi time-sensitive.','Beta, ippude action teesuko.','Ippudu bayalderalsina time.','Class time ayyindi kanna.','Inka delay cheyyakudadhu.'],worried:['Checking in kanna.','Beta, baane unnava?','Plan change ayite cheppu.','Ippudu em help kavali?','Kanna, how are things?']}
} as const;
const closings={
 en:{gentle:['When you’re ready, please get dressed.','Have a little water, then begin.','Your next step is to check your bag.','Take a breath and start with one thing.'],firm:['Please get dressed and check your bag.','Set your things by the door now.','Open your timetable and follow the next step.','Choose what you need, then head out.'],alarm:['Please pick up your bag and leave.','Open your timetable and act on it now.','Let me know if plans have changed.','Take your essentials and go safely.'],worried:['Tap “Snooze” or tell me plans changed.','You can choose a smaller next step.','I’ll pause if you need a break.','A quick status check is enough.']},
 te:{gentle:['తయారవడం మొదలుపెట్టు.','కొంచెం నీళ్లు తాగి మొదలు పెట్టు.','బ్యాగ్ ఒకసారి చూసుకో.','ఒక్క పని చేసి మొదలుపెట్టు.'],firm:['తయారై బ్యాగ్ చూసుకుని బయలుదేరు.','నీ వస్తువులు తలుపు దగ్గర పెట్టు.','టైమ్‌టేబుల్ చూసి తర్వాతి పని చేయి.','అవసరమైనవి తీసుకుని బయలుదేరు.'],alarm:['బ్యాగ్ తీసుకుని సురక్షితంగా బయలుదేరు.','టైమ్‌టేబుల్ చూసి వెంటనే చర్య తీసుకో.','ప్లాన్ మారితే నాకు చెప్పు.','అవసరమైనవి తీసుకుని జాగ్రత్తగా వెళ్లు.'],worried:['స్నూజ్ చేయి లేదా ప్లాన్ మారిందని చెప్పు.','చిన్న అడుగుతో మొదలుపెట్టవచ్చు.','విరామం కావాలంటే నేను ఆగుతాను.','ఒక్కసారి ఎలా ఉన్నావో చెప్పు.']},
 hi:{gentle:['तैयार होना शुरू करो।','थोड़ा पानी पीकर शुरू करें।','अपना बैग एक बार देख लो।','एक काम से शुरुआत करो।'],firm:['तैयार होकर बैग जाँचो और निकलो।','अपनी चीज़ें दरवाज़े के पास रखो।','टाइमटेबल देखकर अगला काम करो।','ज़रूरी सामान लेकर निकलो।'],alarm:['बैग लेकर सुरक्षित निकलो।','टाइमटेबल देखकर अभी कदम उठाओ।','योजना बदली हो तो बताना।','ज़रूरी सामान लेकर सावधानी से जाओ।'],worried:['स्नूज़ करो या बताओ कि योजना बदली है।','एक छोटे कदम से शुरू कर सकते हो।','ब्रेक चाहिए तो मैं रुकती हूँ।','बस एक बार हाल बता दो।']},
 tenglish:{gentle:['Ready avvadam start cheyyi.','Koncham water tagi start cheddam.','Bag okasari check chesuko.','Oka small task tho begin cheyyi.'],firm:['Ready ayi bag check chesi vellu.','Mee things door daggara pettu.','Timetable chusi next step follow avvu.','Essentials teesukoni safe ga vellu.'],alarm:['Bag teesukoni safe ga bayalderu.','Timetable chusi ippude action teesuko.','Plan change ayite naaku cheppu.','Essentials teesukoni jagrathaga vellu.'],worried:['Snooze nokku leda plan change ayindani cheppu.','Small step tho start cheyyachu.','Break kavali ante nenu pause chestha.','Just oka status cheppu kanna.']}
} as const;

export type FallbackLanguage=keyof typeof introductions;
export type FallbackTone=keyof typeof introductions.en;
export function fallbackMessages(language:FallbackLanguage,tone:FallbackTone):string[]{
  const starts=introductions[language][tone] as readonly string[];
  const ends=closings[language][tone] as readonly string[];
  return starts.flatMap((start)=>ends.map((end)=>`${start} ${end}`));
}
