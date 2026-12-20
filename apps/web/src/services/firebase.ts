import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions, type Functions } from 'firebase/functions';
import { getMessaging, isSupported, type Messaging } from 'firebase/messaging';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';

const cfg={apiKey:import.meta.env.VITE_FIREBASE_API_KEY,authDomain:import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,projectId:import.meta.env.VITE_FIREBASE_PROJECT_ID,appId:import.meta.env.VITE_FIREBASE_APP_ID,messagingSenderId:import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID};
export const firebaseConfigured=Boolean(cfg.apiKey&&cfg.projectId&&cfg.appId);
let app:FirebaseApp|undefined,auth:Auth|undefined,firestore:Firestore|undefined,functions:Functions|undefined;
let appCheckInitialized=false;
if(firebaseConfigured){app=getApps()[0]||initializeApp(cfg);auth=getAuth(app);firestore=getFirestore(app);functions=getFunctions(app,'asia-south1');const siteKey=import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY;if(siteKey&&typeof window!=='undefined'&&!appCheckInitialized){try{initializeAppCheck(app,{provider:new ReCaptchaV3Provider(siteKey),isTokenAutoRefreshEnabled:true});appCheckInitialized=true;}catch{appCheckInitialized=true;}}}
export {auth,firestore,functions};
export function getGoogleOAuthAuth():Auth|null{
  if(!firebaseConfigured)return null;
  const oauthApp=getApps().find((item)=>item.name==='amma-google-oauth')||initializeApp(cfg,'amma-google-oauth');
  return getAuth(oauthApp);
}
export async function browserMessaging():Promise<Messaging|null>{if(!firebaseConfigured||!app||!(await isSupported()))return null;return getMessaging(app);}
