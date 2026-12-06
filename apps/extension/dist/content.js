(async()=>{
  if(window.top!==window)return;
  const rules=await chrome.runtime.sendMessage({type:'AMMA_GET_RULES'}).catch(()=>null);if(!rules?.enabled)return;
  const host=location.hostname.replace(/^www\./,'');if(!rules.domains?.some(domain=>host===domain||host.endsWith(`.${domain}`)))return;
  const now=new Date(),minutes=now.getHours()*60+now.getMinutes(),day=now.getDay();
  const active=(rules.windows||[]).some(w=>{const [sh,sm]=w.start.split(':').map(Number),[eh,em]=w.end.split(':').map(Number);return(w.days||[]).includes(day)&&minutes>=sh*60+sm&&minutes<eh*60+em});if(!active)return;
  const today=now.toLocaleDateString(),used=rules.passDate===today?rules.used:0;if(used>=rules.passes)return;
  const overlay=document.createElement('div');overlay.id='amma-focus-overlay';overlay.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="amma-title"><span class="mark" aria-hidden="true">A</span><p class="eyebrow">A GENTLE CHECK-IN</p><h1 id="amma-title">Amma’s here</h1><p class="message"></p><p class="context">You opened ${host} during a focus window.</p><div class="buttons"><button class="return">Okay, closing</button><button class="pass">Emergency 5 min (${Math.max(0,rules.passes-used)} left)</button></div><button class="dismiss">Dismiss for now</button><small>Your focus settings run in this browser extension. Amma does not read this site’s content.</small></section>`;
  const style=document.createElement('link');style.rel='stylesheet';style.href=chrome.runtime.getURL('focus.css');document.documentElement.append(style);document.documentElement.append(overlay);overlay.querySelector('.message').textContent=rules.message||'Class time, kanna. Take a breath, then come back when you’re ready.';
  overlay.querySelector('.return').addEventListener('click',()=>{location.href=chrome.runtime.getURL('focus.html')});
  overlay.querySelector('.dismiss').addEventListener('click',()=>overlay.remove());
  overlay.querySelector('.pass').addEventListener('click',async event=>{const result=await chrome.runtime.sendMessage({type:'AMMA_USE_PASS'});if(result?.ok){overlay.remove();setTimeout(()=>location.reload(),5*60*1000)}else{event.currentTarget.textContent='No passes left today';event.currentTarget.disabled=true}});
  overlay.querySelector('.return').focus();
})();
