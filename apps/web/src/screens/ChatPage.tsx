import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, LoaderCircle, MessageCircle, Mic, MicOff, Plus, Send, Volume2, VolumeX } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { useAmmaStore } from '../state/store';
import { askAmmaConversation, type AmmaChatTurn } from '../services/ammaChat';
import { auth, firebaseConfigured } from '../services/firebase';
import {
  nativeUsageBridge,
  requestNativeContactsPermission,
  type NativeContactMatch,
} from '../services/androidUsage';
import {
  executeVoiceCommand,
  launchMessageToContact,
  parseVoiceCommand,
  type VoiceCommandResult,
} from '../services/voiceCommands';
import {
  speakVoiceReply,
  startSpeechCapture,
  stopSpeechCapture,
  stopVoiceReply,
  subscribeNativeSpeech,
  type BrowserRecognition,
} from '../services/voiceInput';
import { Badge, Button, Card, PageHeader } from '../components/ui';

type ChatLine=AmmaChatTurn&{id:string};

export function ChatPage(){
  const profile=useAmmaStore(state=>state.profile);
  const [signedIn,setSignedIn]=useState(Boolean(auth?.currentUser));
  const [messages,setMessages]=useState<ChatLine[]>([]);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(false);
  const [listening,setListening]=useState(false);
  const [voiceReplies,setVoiceReplies]=useState(()=>localStorage.getItem('amma-chat-voice-enabled')!=='false');
  const [status,setStatus]=useState('');
  const [pendingAction,setPendingAction]=useState<VoiceCommandResult|null>(null);
  const [chatMode,setChatMode]=useState<'cloud'|'local'>(firebaseConfigured&&auth?.currentUser?'cloud':'local');
  const endRef=useRef<HTMLDivElement>(null);
  const recognitionRef=useRef<BrowserRecognition|null>(null);
  const pendingVoiceCmdRef=useRef('');

  useEffect(()=>auth?onAuthStateChanged(auth,user=>{const isSignedIn=Boolean(user);setSignedIn(isSignedIn);setChatMode(firebaseConfigured&&isSignedIn?'cloud':'local')}):undefined,[]);
  useEffect(()=>{endRef.current?.scrollIntoView({behavior:'smooth',block:'end'})},[messages,busy]);

  const speakReply=useCallback((text:string)=>{speakVoiceReply(text,profile.language)},[profile.language]);

  const sendMessage=useCallback(async(override?:string)=>{
    const content=(override??draft).trim();
    if(!content||busy||content.length>700)return;
    const userMessage:ChatLine={id:crypto.randomUUID(),role:'user',content};
    const userTurn:AmmaChatTurn={role:'user',content};
    const priorTurns=messages.map<AmmaChatTurn>(({role,content:text})=>({role,content:text}));
    const history:AmmaChatTurn[]=[...priorTurns,userTurn].slice(-12);
    setMessages(current=>[...current,userMessage]);setDraft('');setBusy(true);setStatus('');setPendingAction(null);
    try{
      if(parseVoiceCommand(content)){
        const action=await executeVoiceCommand(content);
        if(action.status==='needs_contacts_permission'){
          pendingVoiceCmdRef.current=content;
          if(nativeUsageBridge()?.requestContactsPermission)requestNativeContactsPermission();
        }else{
          pendingVoiceCmdRef.current='';
        }
        if(action.status==='needs_selection'||action.status==='needs_contacts_permission')setPendingAction(action);
        if(action.status!=='executed')setStatus(action.detail);
        setMessages(current=>[...current,{id:crypto.randomUUID(),role:'assistant',content:action.spokenReply}]);
        if(voiceReplies)speakReply(action.spokenReply);
        return;
      }
      const result=await askAmmaConversation({messages:history,language:profile.language,style:profile.style});
      setChatMode(result.mode);
      if(result.notice)setStatus(result.notice);
      setMessages(current=>[...current,{id:crypto.randomUUID(),role:'assistant',content:result.reply}]);
      if(voiceReplies)speakReply(result.reply);
    }catch(error){setStatus(error instanceof Error?error.message:'Amma could not reply. Please try again.')}
    finally{setBusy(false)}
  },[busy,draft,messages,profile.language,profile.style,speakReply,voiceReplies]);

  useEffect(()=>subscribeNativeSpeech(
    transcript=>{setListening(false);void sendMessage(transcript)},
    message=>{setListening(false);setStatus(message)},
  ),[sendMessage]);

  useEffect(()=>{
    const onContactsPerm=(event:Event)=>{
      const granted=Boolean((event as CustomEvent<{granted?:boolean}>).detail?.granted);
      if(!granted||!pendingVoiceCmdRef.current)return;
      const retryText=pendingVoiceCmdRef.current;
      pendingVoiceCmdRef.current='';
      void executeVoiceCommand(retryText).then(action=>{
        setPendingAction(action.status==='needs_selection'?action:null);
        setStatus(action.status==='executed'?'':action.detail);
        setMessages(current=>[...current,{id:crypto.randomUUID(),role:'assistant',content:action.spokenReply}]);
        if(voiceReplies)speakReply(action.spokenReply);
      });
    };
    window.addEventListener('amma-contacts-permission',onContactsPerm);
    return()=>window.removeEventListener('amma-contacts-permission',onContactsPerm);
  },[speakReply,voiceReplies]);

  useEffect(()=>()=>{stopSpeechCapture(recognitionRef.current);stopVoiceReply()},[]);

  const startVoice=()=>{
    setStatus('');setListening(true);
    recognitionRef.current=startSpeechCapture({
      language:profile.language,
      onTranscript:transcript=>{void sendMessage(transcript)},
      onError:message=>setStatus(message),
      onEnd:()=>setListening(false),
    });
  };

  const stopVoice=()=>{stopSpeechCapture(recognitionRef.current);setListening(false)};
  const clearConversation=()=>{setMessages([]);setDraft('');setStatus('');setPendingAction(null);stopVoiceReply()};
  const setVoice=(enabled:boolean)=>{setVoiceReplies(enabled);localStorage.setItem('amma-chat-voice-enabled',String(enabled));if(!enabled)stopVoiceReply()};
  const pickContact=(candidate:NativeContactMatch)=>{
    if(!pendingAction?.command||pendingAction.command.type!=='send_message')return;
    const outcome=launchMessageToContact(candidate,pendingAction.command.message,pendingAction.command.app);
    setPendingAction(null);
    setStatus(outcome.status==='executed'?'':outcome.detail);
    setMessages(current=>[...current,{id:crypto.randomUUID(),role:'assistant',content:outcome.spokenReply}]);
    if(voiceReplies)speakReply(outcome.spokenReply);
  };
  const canChat=true;
  const cloudReady=firebaseConfigured&&signedIn&&chatMode==='cloud';

  return <div className="page chat-page">
    <PageHeader eyebrow="A LITTLE TALK WITH AMMA" title="Talk with Amma" description="Speak or type. Amma will listen, remember this conversation while it stays open, and answer in your chosen language." action={<div className="chat-header-actions"><Button variant="secondary" onClick={()=>setVoice(!voiceReplies)} aria-pressed={voiceReplies}>{voiceReplies?<Volume2 size={16}/>:<VolumeX size={16}/>}Voice replies {voiceReplies?'on':'off'}</Button><Button variant="ghost" onClick={clearConversation}><Plus size={16}/>New chat</Button></div>}/>
    {!firebaseConfigured&&<div className="chat-notice" role="status"><Bot size={18}/><span>Using local companion replies because Firebase is not configured. Create the workspace-root <code>.env.local</code> from <code>.env.example</code>, set the Gemini secret, and deploy Functions for cloud AI chat.</span></div>}
    {firebaseConfigured&&!signedIn&&<div className="chat-notice" role="status"><Bot size={18}/><span>Using local companion replies. <Link to="/settings">Sign in from Settings</Link> to connect cloud AI chat.</span></div>}
    <Card className="chat-card"><div className="chat-topline"><span className="chat-avatar">A</span><div><b>Amma</b><small>{cloudReady?'Here with you · Cloud AI':'Here with you · Local mode'}</small></div><Badge tone={cloudReady?'success':'soft'}>{cloudReady?'Ready':'Local mode'}</Badge></div>
      <div className="chat-transcript" role="log" aria-label="Conversation with Amma" aria-live="polite">
        {messages.length===0&&<div className="chat-welcome"><span className="chat-welcome-icon"><MessageCircle size={22}/></span><h2>Hi {profile.name||'kanna'}, what’s on your mind?</h2><p>You can talk about classes, routines, or anything you’d like to share. I’ll listen without judging.</p><div className="chat-prompts">{['Help me plan my day','I feel distracted','I had a difficult day'].map(prompt=><button type="button" key={prompt} disabled={!canChat||busy} onClick={()=>void sendMessage(prompt)}>{prompt}</button>)}</div></div>}
        {messages.map(message=><article key={message.id} className={`chat-message ${message.role==='user'?'student-message':'amma-message'}`}><span className="chat-message-avatar">{message.role==='user'?(profile.name||'You').slice(0,1).toUpperCase():'A'}</span><div className="chat-message-body"><small>{message.role==='user'?(profile.name||'You'):'Amma'}</small><p>{message.content}</p>{message.role==='assistant'&&<button type="button" className="chat-speak" aria-label="Play Amma reply" onClick={()=>speakReply(message.content)}><Volume2 size={15}/>Listen</button>}</div></article>)}
        {busy&&<div className="chat-thinking" role="status"><LoaderCircle size={16} className="spin"/> Amma is thinking…</div>}
        <div ref={endRef}/>
      </div>
      {status&&<p className="chat-status" role="status">{status}</p>}
      {pendingAction?.status==='needs_contacts_permission'&&nativeUsageBridge()?.requestContactsPermission&&<div className="chat-status-actions"><Button variant="secondary" onClick={()=>requestNativeContactsPermission()}>Allow Android Contacts</Button><Link className="text-link" to="/voice">Or manage quick contacts</Link></div>}
      {pendingAction?.status==='needs_selection'&&pendingAction.candidates&&<div className="chat-status-actions">{pendingAction.candidates.map(candidate=><Button key={`${candidate.name}-${candidate.phone}`} variant="secondary" onClick={()=>pickContact(candidate)}>{candidate.name} ({candidate.phone})</Button>)}</div>}
      <form className="chat-composer" onSubmit={event=>{event.preventDefault();void sendMessage()}}><label className="sr-only" htmlFor="amma-chat-input">Message Amma</label><textarea id="amma-chat-input" value={draft} maxLength={700} disabled={!canChat||busy} onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void sendMessage()}}} placeholder="Tell Amma what’s on your mind…" rows={2}/><div className="chat-composer-actions"><small>Up to 700 characters · Enter to send</small><div>{listening?<Button type="button" variant="danger" onClick={stopVoice}><MicOff size={17}/>Stop listening</Button>:<Button type="button" variant="secondary" disabled={!canChat||busy} aria-label="Speak to Amma" onClick={startVoice}><Mic size={17}/>Speak</Button>}<Button type="submit" disabled={!canChat||busy||!draft.trim()}><Send size={16}/>Send</Button></div></div></form>
      <p className="chat-privacy">The microphone is used only after you tap Speak. Your device or browser speech service transcribes it and may process audio under its own terms. Amma sends up to 12 recent text turns to Gemini for replies; chat history stays in this open page and is not saved to Amma’s database.</p>
    </Card>
  </div>;
}
