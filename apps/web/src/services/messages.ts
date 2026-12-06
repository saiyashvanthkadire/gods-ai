import { httpsCallable } from 'firebase/functions';
import { fallbackMessages, type FallbackLanguage, type FallbackTone } from '@amma/engine';
import { useAmmaStore } from '../state/store';
import { auth, firebaseConfigured, functions } from './firebase';

const cache=new Map<string,string>();
const toneMap:Record<string,FallbackTone>={Sweet:'gentle',Firm:'firm','Angry-but-loving':'alarm',Worried:'worried'};
export async function generateAmmaText(event:string,tone:'Sweet'|'Firm'|'Angry-but-loving'|'Worried'='Sweet'){
  const {profile}=useAmmaStore.getState(),language=(['en','te','hi','tenglish'].includes(profile.language)?profile.language:'en') as FallbackLanguage;
  const key=`${language}:${tone}:${event}:${new Date().toLocaleDateString()}`;if(cache.has(key))return cache.get(key)!;
  const options=fallbackMessages(language,toneMap[tone]);const fallback=options[(new Date().getDay()+event.length)%options.length];
  if(firebaseConfigured&&functions&&auth?.currentUser){try{const call=httpsCallable<{name:string;event:string;time:string;language:string;tone:string},{text:string}> (functions,'generateAmmaMessage');const result=await call({name:profile.name||'kanna',event:event.slice(0,100),time:new Date().toLocaleTimeString(),language,tone});const text=result.data.text;if(text&&text.split(/\s+/).length<=34){cache.set(key,text);return text}}catch{/* A reviewed offline fallback is always available. */}}
  cache.set(key,fallback);return fallback;
}
