import { browserMessaging } from './firebase';
import { getToken, onMessage } from 'firebase/messaging';
import { recordLocalEvent } from './offlineDb';

export async function requestWebPush():Promise<{ok:boolean;message:string;token?:string}>{
  if(!('Notification'in window))return {ok:false,message:'This browser does not support notifications.'};
  const permission=await Notification.requestPermission();
  if(permission!=='granted')return {ok:false,message:'Notifications are not enabled. Amma will keep reminders in this browser.'};
  try{const messaging=await browserMessaging();if(!messaging)return {ok:true,message:'Notifications allowed. Connect Firebase to enable push while the app is closed.'};const vapid=import.meta.env.VITE_FIREBASE_VAPID_KEY;if(!vapid)return {ok:true,message:'Notifications allowed. Add the Firebase web push key to enable closed-tab delivery.'};const token=await getToken(messaging,{vapidKey:vapid,serviceWorkerRegistration:await navigator.serviceWorker.ready});return {ok:true,message:'Push notifications are ready.',token};}catch{return {ok:true,message:'Notifications allowed, but push setup needs attention.'};}
}

export async function listenForForegroundPush(onPush:(title:string,body:string,data:Record<string,string>)=>void){const messaging=await browserMessaging();if(!messaging)return()=>{};return onMessage(messaging,payload=>{const data=payload.data||{},title=payload.notification?.title||data.title||'GodsI AI',body=payload.notification?.body||data.body||'Amma has a reminder for you.';onPush(title,body,data);void recordLocalEvent({type:'push_received',state:'GENTLE',reason:'foreground_message',details:title});});}
