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
type AndroidNativeBridge={getStatus:()=>string;getTodayUsage:()=>string;saveConfig:(json:string)=>string;clearConfig:()=>void;openUsageAccessSettings:()=>void;requestNotificationPermission:()=>void;openNotificationSettings:()=>void;startSpeechRecognition:(language:string)=>void;stopSpeechRecognition:()=>void;speak:(text:string,language:string)=>void;stopSpeaking:()=>void};
declare global{interface Window{AmmaNative?:AndroidNativeBridge}}
const KEY='amma-android-usage-config-v1';
export const defaultAndroidUsageConfig:AndroidUsageConfig={enabled:false,dailyLimitMinutes:90,selectedPackages:[]};
export function nativeUsageBridge(){return typeof window==='undefined'?undefined:window.AmmaNative;}
export function readAndroidUsageConfig():AndroidUsageConfig{try{const saved=JSON.parse(localStorage.getItem(KEY)||'{}') as Partial<AndroidUsageConfig>;return{...defaultAndroidUsageConfig,...saved,selectedPackages:Array.isArray(saved.selectedPackages)?saved.selectedPackages.filter((pkg):pkg is string=>typeof pkg==='string'):[]}}catch{return defaultAndroidUsageConfig}}
export function writeAndroidUsageConfig(config:AndroidUsageConfig){localStorage.setItem(KEY,JSON.stringify(config))}
export function clearAndroidUsageConfig(){localStorage.removeItem(KEY);try{nativeUsageBridge()?.clearConfig()}catch{/* Native settings may already be unavailable. */}}
export function readNativeUsageStatus(){const bridge=nativeUsageBridge();if(!bridge)return null;try{return JSON.parse(bridge.getStatus()) as AndroidUsageStatus}catch{return null}}
export function readNativeUsageSummary(){const bridge=nativeUsageBridge();if(!bridge)return null;try{return JSON.parse(bridge.getTodayUsage()) as AndroidUsageSummary}catch{return null}}
export function saveNativeUsageConfig(config:AndroidUsageConfig){const bridge=nativeUsageBridge();if(!bridge)return null;try{return JSON.parse(bridge.saveConfig(JSON.stringify(config))) as AndroidUsageStatus&{saved:boolean;error?:string}}catch{return null}}
