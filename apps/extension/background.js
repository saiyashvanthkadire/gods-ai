const DEFAULTS = { enabled: true, domains: ['instagram.com','youtube.com','reddit.com'], windows: [{start:'08:00',end:'17:00',days:[1,2,3,4,5,6]}], message: 'Class time, kanna. Bring your attention back when you’re ready.', passes: 2, used: 0, passDate: new Date().toLocaleDateString() };
chrome.runtime.onInstalled.addListener(async()=>{const current=await chrome.storage.sync.get('ammaRules');if(!current.ammaRules)await chrome.storage.sync.set({ammaRules:DEFAULTS});});
chrome.alarms.create('amma-pass-reset',{periodInMinutes:60});
chrome.alarms.onAlarm.addListener(async alarm=>{if(alarm.name!=='amma-pass-reset')return;const {ammaRules=DEFAULTS}=await chrome.storage.sync.get('ammaRules');const today=new Date().toLocaleDateString();if(ammaRules.passDate!==today)await chrome.storage.sync.set({ammaRules:{...ammaRules,used:0,passDate:today}})});
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  if(message?.type==='AMMA_GET_RULES'){chrome.storage.sync.get('ammaRules').then(({ammaRules=DEFAULTS})=>sendResponse(ammaRules));return true;}
  if(message?.type==='AMMA_USE_PASS'){chrome.storage.sync.get('ammaRules').then(async({ammaRules=DEFAULTS})=>{const today=new Date().toLocaleDateString(),used=ammaRules.passDate===today?ammaRules.used:0;if(used>=ammaRules.passes){sendResponse({ok:false,remaining:0});return}const next={...ammaRules,used:used+1,passDate:today};await chrome.storage.sync.set({ammaRules:next});sendResponse({ok:true,remaining:next.passes-next.used})});return true;}
});
