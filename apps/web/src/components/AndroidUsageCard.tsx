 import { useCallback, useEffect, useState } from 'react';
import { Activity, Bell, Check, Smartphone } from 'lucide-react';
import { Badge, Button, Card, SectionTitle } from './ui';
import { nativeUsageBridge, readAndroidUsageConfig, readNativeUsageStatus, readNativeUsageSummary, saveNativeUsageConfig, trackableAndroidApps, writeAndroidUsageConfig, type AndroidUsageConfig, type AndroidUsageStatus, type AndroidUsageSummary } from '../services/androidUsage';

export function AndroidUsageCard(){
  const [config,setConfig]=useState<AndroidUsageConfig>(()=>readAndroidUsageConfig());
  const [status,setStatus]=useState<AndroidUsageStatus|null>(null);
  const [summary,setSummary]=useState<AndroidUsageSummary|null>(null);
  const [message,setMessage]=useState('');
  const isNative=Boolean(nativeUsageBridge());
  const refresh=useCallback(()=>{const nextStatus=readNativeUsageStatus();setStatus(nextStatus);setSummary(readNativeUsageSummary());if(nextStatus?.enabled){const next={enabled:true,dailyLimitMinutes:nextStatus.dailyLimitMinutes,selectedPackages:nextStatus.selectedPackages};setConfig(next);writeAndroidUsageConfig(next)}},[]);
  useEffect(()=>{refresh();window.addEventListener('amma-native-resume',refresh);const onVisible=()=>{if(document.visibilityState==='visible')refresh()};document.addEventListener('visibilitychange',onVisible);const timer=window.setInterval(refresh,60_000);return()=>{window.removeEventListener('amma-native-resume',refresh);document.removeEventListener('visibilitychange',onVisible);window.clearInterval(timer)}},[refresh]);
  const update=(next:AndroidUsageConfig)=>{setConfig(next);writeAndroidUsageConfig(next);setMessage('Settings saved on this device.');if(isNative){const result=saveNativeUsageConfig(next);if(result?.error)setMessage(result.error);else if(!result?.saved)setMessage('Could not save these settings.');else refresh()}};
  const requestUsageAccess=()=>{if(!isNative){setMessage('Install the Android app to request Usage Access.');return}nativeUsageBridge()?.openUsageAccessSettings()};
  const requestNotifications=()=>{nativeUsageBridge()?.requestNotificationPermission();setMessage('Allow notifications in the Android prompt, then return to Amma.')};
  const openNotificationSettings=()=>nativeUsageBridge()?.openNotificationSettings();
  const enabled=Boolean(status?.enabled);
  const appMinutes=new Map((summary?.apps||[]).map(item=>[item.packageName,item.minutes]));
  return <Card className="android-usage-card">
    <div className="usage-card-head"><span className="settings-icon"><Smartphone size={18}/></span><div><SectionTitle title="Android app screen-time reminders"/><p>Choose apps and a daily limit. Amma will gently remind you to take a break.</p></div><Badge tone={enabled?'success':'neutral'}>{enabled?'On':'Optional'}</Badge></div>
    {!isNative?<div className="usage-native-needed"><Activity size={17}/><span>Other-app usage needs the installed Android version of Amma. The browser app cannot access phone-wide usage.</span></div>:<>
      <div className="usage-native-needed"><Activity size={17}/><span>Android grants Usage Access for app-time summaries. Amma reads foreground minutes only for apps you select; it does not read content or messages, and totals stay on this phone.</span></div>
      <div className="usage-permission-row"><span><b>Usage Access</b><small>{status?.usageAccess?'Allowed on this phone':'Required to read selected apps’ time'}</small></span><Button variant={status?.usageAccess?'secondary':'primary'} onClick={requestUsageAccess}>{status?.usageAccess?'Review permission':'Allow Usage Access'}</Button></div>
      <div className="usage-permission-row"><span><b>Reminder notifications</b><small>{status?.notifications?'Allowed':'Required to show the screen-time reminder'}</small></span><Button variant="secondary" disabled={status?.notifications} onClick={requestNotifications}><Bell size={15}/>{status?.notifications?'Notifications allowed':'Allow notifications'}</Button></div>
      {status&&!status.notifications&&<button type="button" className="usage-settings-link" onClick={openNotificationSettings}>Open Android notification settings</button>}
      <div className="usage-limit-row"><label htmlFor="usage-limit">Daily limit across selected apps</label><select id="usage-limit" value={config.dailyLimitMinutes} onChange={event=>update({...config,dailyLimitMinutes:Number(event.target.value)})}>{[30,45,60,90,120,180,240].map(value=><option value={value} key={value}>{value<60?`${value} minutes`:`${value/60} hour${value===60?'':'s'}`}</option>)}</select></div>
      <div className="usage-app-list" aria-label="Apps Amma may count">{trackableAndroidApps.map(app=>{const selected=config.selectedPackages.includes(app.packageName);return <label key={app.packageName} className={`usage-app-option ${selected?'selected':''}`}><input type="checkbox" checked={selected} onChange={event=>update({...config,selectedPackages:event.target.checked?[...new Set([...config.selectedPackages,app.packageName])]:config.selectedPackages.filter(pkg=>pkg!==app.packageName)})}/><span className="usage-check">{selected&&<Check size={13}/>}</span><span className="usage-app-name">{app.label}</span><small>{appMinutes.get(app.packageName)??0} min today</small></label>})}</div>
      <div className="usage-summary"><span>Selected apps today</span><b>{summary?.totalMinutes??0} / {config.dailyLimitMinutes} min</b></div>
      {!status?.usageAccess&&<p className="field-hint">After allowing Usage Access in Android Settings, return here and select the apps you want Amma to count.</p>}
      {status?.usageAccess&&status?.notifications&&config.selectedPackages.length>0?<Button onClick={()=>{const next={...config,enabled:!enabled};update(next);setMessage(next.enabled?'Daily screen-time reminders are on. Android checks in the background about every 15 minutes.':'Screen-time reminders are paused.')}}>{enabled?'Pause screen-time reminders':'Turn on screen-time reminders'}</Button>:null}
      <p className="usage-privacy-note">Amma reads foreground time totals only. Selected apps and usage totals stay on this device; no screen content is read or uploaded. Android may delay background checks by about 15 minutes or longer.</p>
    </>}{message&&<p className="inline-status" role="status">{message}</p>}
  </Card>;
}
