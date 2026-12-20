export type AndroidUsageApp={packageName:string;label:string};
export const trackableAndroidApps:AndroidUsageApp[]=[
  {packageName:'com.instagram.android',label:'Instagram'},
  {packageName:'com.google.android.youtube',label:'YouTube'},
  {packageName:'com.whatsapp',label:'WhatsApp'},
  {packageName:'com.facebook.katana',label:'Facebook'},
  {packageName:'com.zhiliaoapp.musically',label:'TikTok'},
  {packageName:'com.supercell.clashofclans',label:'Clash of Clans'},
  {packageName:'com.dts.freefireth',label:'Free Fire'},
  {packageName:'com.pubg.imobile',label:'Battlegrounds Mobile India'},
];
export type AndroidUsageConfig={enabled:boolean;dailyLimitMinutes:number;selectedPackages:string[]};
export type AndroidUsageStatus={native:boolean;usageAccess:boolean;notifications:boolean;enabled:boolean;dailyLimitMinutes:number;selectedPackages:string[]};
export type AndroidUsageSummary={usageAccess:boolean;dailyLimitMinutes:number;totalMinutes:number;apps:{packageName:string;minutes:number}[]};
export type AndroidAllAppsUsageSummary={usageAccess:boolean;date:string;totalMinutes:number;totalSeconds:number;apps:{packageName:string;label:string;minutes:number;seconds:number}[]};
export type NativeAppEntry={packageName:string;label:string};
export type NativeOpenAppResult={ok:boolean;packageName?:string;appLabel?:string;error?:string};
export type NativeContactMatch={name:string;phone:string};
export type NativeContactsResult={ok:boolean;permissionRequired?:boolean;error?:string;matches:NativeContactMatch[]};
export type NativeWhatsAppResult={ok:boolean;error?:string};
export type NativeShareAppResult={ok:boolean;mode?:'share'|'launch';appLabel?:string;packageName?:string;error?:string};
export type NativeOAuthPayload={accessToken?:string;route?:string;error?:string};
type AndroidNativeBridge={getStatus:()=>string;getTodayUsage:()=>string;getAllTodayUsage?:()=>string;saveConfig:(json:string)=>string;clearConfig:()=>void;openUsageAccessSettings:()=>void;requestNotificationPermission:()=>void;openNotificationSettings:()=>void;startSpeechRecognition:(language:string)=>void;stopSpeechRecognition:()=>void;speak:(text:string,language:string)=>void;stopSpeaking:()=>void;getLaunchableApps?:()=>string;openAppByName?:(query:string)=>string;hasContactsPermission?:()=>boolean;requestContactsPermission?:()=>void;findContacts?:(nameQuery:string)=>string;getAllContacts?:()=>string;openWhatsAppChat?:(phoneDigits:string,message:string)=>string;openSmsChat?:(phoneDigits:string,message:string)=>string;shareTextToApp?:(appQuery:string,message:string)=>string;showNotification?:(title:string,body:string,tag:string)=>void;notificationsAllowed?:()=>boolean;getLastKnownLocation?:()=>string;openExternalUrl?:(url:string)=>boolean;consumePendingOAuth?:()=>string};
declare global{interface Window{AmmaNative?:AndroidNativeBridge}}
const KEY='amma-android-usage-config-v1';
export const defaultAndroidUsageConfig:AndroidUsageConfig={enabled:false,dailyLimitMinutes:90,selectedPackages:[]};
export function nativeUsageBridge(){return typeof window==='undefined'?undefined:window.AmmaNative;}
export function readAndroidUsageConfig():AndroidUsageConfig{try{const saved=JSON.parse(localStorage.getItem(KEY)||'{}') as Partial<AndroidUsageConfig>;return{...defaultAndroidUsageConfig,...saved,selectedPackages:Array.isArray(saved.selectedPackages)?saved.selectedPackages.filter((pkg):pkg is string=>typeof pkg==='string'):[]}}catch{return defaultAndroidUsageConfig}}
export function writeAndroidUsageConfig(config:AndroidUsageConfig){localStorage.setItem(KEY,JSON.stringify(config))}
export function clearAndroidUsageConfig(){localStorage.removeItem(KEY);try{nativeUsageBridge()?.clearConfig()}catch{/* Native settings may already be unavailable. */}}
export function readNativeUsageStatus(){const bridge=nativeUsageBridge();if(!bridge)return null;try{return JSON.parse(bridge.getStatus()) as AndroidUsageStatus}catch{return null}}
export function readNativeUsageSummary(){const bridge=nativeUsageBridge();if(!bridge)return null;try{return JSON.parse(bridge.getTodayUsage()) as AndroidUsageSummary}catch{return null}}
export function readAllNativeTodayUsage(){const bridge=nativeUsageBridge();if(!bridge?.getAllTodayUsage)return null;try{return JSON.parse(bridge.getAllTodayUsage()) as AndroidAllAppsUsageSummary}catch{return null}}
export function saveNativeUsageConfig(config:AndroidUsageConfig){const bridge=nativeUsageBridge();if(!bridge)return null;try{return JSON.parse(bridge.saveConfig(JSON.stringify(config))) as AndroidUsageStatus&{saved:boolean;error?:string}}catch{return null}}
export function listNativeApps():NativeAppEntry[]{const bridge=nativeUsageBridge();if(!bridge?.getLaunchableApps)return[];try{const parsed=JSON.parse(bridge.getLaunchableApps());return Array.isArray(parsed)?parsed:[]}catch{return[]}}
export function openNativeApp(query:string):NativeOpenAppResult|null{const bridge=nativeUsageBridge();if(!bridge?.openAppByName)return null;try{return JSON.parse(bridge.openAppByName(query)) as NativeOpenAppResult}catch{return{ok:false,error:'Could not launch app from native bridge.'}}}
export function hasNativeContactsPermission():boolean|null{const bridge=nativeUsageBridge();if(!bridge?.hasContactsPermission)return null;try{return Boolean(bridge.hasContactsPermission())}catch{return null}}
export function requestNativeContactsPermission(){try{nativeUsageBridge()?.requestContactsPermission?.()}catch{/* Ignore if unavailable. */}}
export function findNativeContacts(nameQuery:string):NativeContactsResult|null{const bridge=nativeUsageBridge();if(!bridge?.findContacts)return null;try{return JSON.parse(bridge.findContacts(nameQuery)) as NativeContactsResult}catch{return{ok:false,error:'Could not search Android contacts.',matches:[]}}}
export function listNativeContacts():{ok:boolean;permissionRequired?:boolean;contacts:NativeContactMatch[]}|null{const bridge=nativeUsageBridge();if(!bridge?.getAllContacts)return null;try{return JSON.parse(bridge.getAllContacts())}catch{return{ok:false,contacts:[]}}}
export function openNativeWhatsAppChat(phoneDigits:string,message:string):NativeWhatsAppResult|null{const bridge=nativeUsageBridge();if(!bridge?.openWhatsAppChat)return null;try{return JSON.parse(bridge.openWhatsAppChat(phoneDigits,message)) as NativeWhatsAppResult}catch{return{ok:false,error:'Could not open WhatsApp from native bridge.'}}}
export function openNativeSmsChat(phoneDigits:string,message:string):NativeWhatsAppResult|null{const bridge=nativeUsageBridge();if(!bridge?.openSmsChat)return null;try{return JSON.parse(bridge.openSmsChat(phoneDigits,message)) as NativeWhatsAppResult}catch{return{ok:false,error:'Could not open Messages from native bridge.'}}}
export function shareNativeTextToApp(appQuery:string,message:string):NativeShareAppResult|null{const bridge=nativeUsageBridge();if(!bridge?.shareTextToApp)return null;try{return JSON.parse(bridge.shareTextToApp(appQuery,message)) as NativeShareAppResult}catch{return{ok:false,error:'Could not share text to that app.'}}}
export function showNativeNotification(title:string,body:string,tag='amma-reminder'){try{nativeUsageBridge()?.showNotification?.(title,body,tag)}catch{/* Ignore if unavailable. */}}
export function nativeNotificationsAllowed():boolean|null{const bridge=nativeUsageBridge();if(!bridge?.notificationsAllowed)return null;try{return Boolean(bridge.notificationsAllowed())}catch{return null}}
export function readNativeLastLocation():{ok:boolean;permissionRequired?:boolean;latitude?:number;longitude?:number;accuracy?:number;timestamp?:number}|null{const bridge=nativeUsageBridge();if(!bridge?.getLastKnownLocation)return null;try{return JSON.parse(bridge.getLastKnownLocation())}catch{return null}}
export function openNativeExternalUrl(url:string):boolean{try{return Boolean(nativeUsageBridge()?.openExternalUrl?.(url))}catch{return false}}
export function consumePendingNativeOAuth():NativeOAuthPayload|null{const bridge=nativeUsageBridge();if(!bridge?.consumePendingOAuth)return null;try{const raw=bridge.consumePendingOAuth();return raw?JSON.parse(raw) as NativeOAuthPayload:null}catch{return null}}
