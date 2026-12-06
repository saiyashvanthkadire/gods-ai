import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, LoaderCircle, MessageCircle, Mic, MicOff, Plus, Send, Volume2, VolumeX } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { useAmmaStore } from '../state/store';
import { askAmmaConversation, type AmmaChatTurn } from '../services/ammaChat';
import { auth, firebaseConfigured } from '../services/firebase';
import { nativeUsageBridge } from '../services/androidUsage';
import { speak } from '../services/speech';
import { Badge, Button, Card, PageHeader } from '../components/ui';

type ChatLine=AmmaChatTurn&{id:string};
type BrowserRecognitionResult={transcript:string};
type BrowserRecognitionEvent={results:ArrayLike<ArrayLike<BrowserRecognitionResult>>};
type BrowserRecognition={lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;onresult:((event:BrowserRecognitionEvent)=>void)|null;onerror:((event:{error?:string})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void};
type BrowserRecognitionConstructor=new()=>BrowserRecognition;
declare global{interface Window{SpeechRecognition?:BrowserRecognitionConstructor;webkitSpeechRecognition?:BrowserRecognitionConstructor}}

export function ChatPage(){
  const profile=useAmmaStore(state=>state.profile);
  const [signedIn,setSignedIn]=useState(Boolean(auth?.currentUser));
  const [messages,setMessages]=useState<ChatLine[]>([]);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(false);
  const [listening,setListening]=useState(false);
  const [voiceReplies,setVoiceReplies]=useState(()=>localStorage.getItem('amma-chat-voice-enabled')!=='false');
  const [status,setStatus]=useState('');
  const [chatMode,setChatMode]=useState<'cloud'|'local'>(firebaseConfigured&&auth?.currentUser?'cloud':'local');
  const endRef=useRef<HTMLDivElement>(null);
  const recognitionRef=useRef<BrowserRecognition|null>(null);

  useEffect(()=>auth?onAuthStateChanged(auth,user=>{const isSignedIn=Boolean(user);setSignedIn(isSignedIn);setChatMode(firebaseConfigured&&isSignedIn?'cloud':'local')}):undefined,[]);
  useEffect(()=>{endRef.current?.scrollIntoView({behavior:'smooth',block:'end'})},[messages,busy]);

  const speakReply=useCallback((text:string)=>{
    const bridge=nativeUsageBridge();
    if(bridge){bridge.speak(text,profile.language);return}
    speak(text,profile.language);
  },[profile.language]);

  const sendMessage=useCallback(async(override?:string)=>{
    const content=(override??draft).trim();
    if(!content||busy||content.length>700)return;
    const userMessage:ChatLine={id:crypto.randomUUID(),role:'user',content};
    const userTurn:AmmaChatTurn={role:'user',content};
    const priorTurns=messages.map<AmmaChatTurn>(({role,content:text})=>({role,content:text}));
    const history:AmmaChatTurn[]=[...priorTurns,userTurn].slice(-12);
    setMessages(current=>[...current,userMessage]);setDraft('');setBusy(true);setStatus('');
    try{
      const result=await askAmmaConversation({messages:history,language:profile.language,style:profile.style});
      setChatMode(result.mode);
      if(result.notice)setStatus(result.notice);
      setMessages(current=>[...current,{id:crypto.randomUUID(),role:'assistant',content:result.reply}]);
      if(voiceReplies)speakReply(result.reply);
    }catch(error){setStatus(error instanceof Error?error.message:'Amma could not reply. Please try again.')}
    finally{setBusy(false)}
  },[busy,draft,messages,profile.language,profile.style,speakReply,voiceReplies]);

  useEffect(()=>{
    const onResult=(event:Event)=>{const detail=(event as CustomEvent<{transcript?:string}>).detail,transcript=detail?.transcript?.trim();setListening(false);if(transcript)void sendMessage(transcript)};
    const onError=(event:Event)=>{const detail=(event as CustomEvent<{message?:string}>).detail;setListening(false);setStatus(detail?.message||'Voice input could not start.')};
    window.addEventListener('amma-speech-result',onResult);window.addEventListener('amma-speech-error',onError);
    return()=>{window.removeEventListener('amma-speech-result',onResult);window.removeEventListener('amma-speech-error',onError)};
  },[sendMessage]);

  useEffect(()=>()=>{recognitionRef.current?.stop();nativeUsageBridge()?.stopSpeechRecognition();nativeUsageBridge()?.stopSpeaking();if('speechSynthesis'in window)window.speechSynthesis.cancel()},[]);

  const startVoice=()=>{
    setStatus('');
    const bridge=nativeUsageBridge();
    if(bridge){setListening(true);bridge.startSpeechRecognition(profile.language);return}
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Recognition){setStatus('Voice input is not available in this browser. Use the Android app or type your message.');return}
    const recognizer=new Recognition();recognizer.lang=({en:'en-IN',te:'te-IN',hi:'hi-IN',tenglish:'en-IN'} as Record<string,string>)[profile.language]||'en-IN';recognizer.continuous=false;recognizer.interimResults=false;recognizer.maxAlternatives=1;
    recognizer.onresult=event=>{const transcript=event.results[0]?.[0]?.transcript?.trim();setListening(false);if(transcript)void sendMessage(transcript);else setStatus('I did not catch that. Try speaking again.')};
    recognizer.onerror=event=>{setListening(false);setStatus(event.error==='not-allowed'?'Microphone permission was not granted.':'I could not hear that clearly. Please try again.')};
    recognizer.onend=()=>setListening(false);
    recognitionRef.current=recognizer;setListening(true);try{recognizer.start()}catch{setListening(false);setStatus('Voice input could not start. Please try again.')}
  };

  const stopVoice=()=>{recognitionRef.current?.stop();nativeUsageBridge()?.stopSpeechRecognition();setListening(false)};
  const clearConversation=()=>{setMessages([]);setDraft('');setStatus('');nativeUsageBridge()?.stopSpeaking();if('speechSynthesis'in window)window.speechSynthesis.cancel()};
  const setVoice=(enabled:boolean)=>{setVoiceReplies(enabled);localStorage.setItem('amma-chat-voice-enabled',String(enabled));if(!enabled){nativeUsageBridge()?.stopSpeaking();if('speechSynthesis'in window)window.speechSynthesis.cancel()}};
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
      <form className="chat-composer" onSubmit={event=>{event.preventDefault();void sendMessage()}}><label className="sr-only" htmlFor="amma-chat-input">Message Amma</label><textarea id="amma-chat-input" value={draft} maxLength={700} disabled={!canChat||busy} onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void sendMessage()}}} placeholder="Tell Amma what’s on your mind…" rows={2}/><div className="chat-composer-actions"><small>Up to 700 characters · Enter to send</small><div>{listening?<Button type="button" variant="danger" onClick={stopVoice}><MicOff size={17}/>Stop listening</Button>:<Button type="button" variant="secondary" disabled={!canChat||busy} aria-label="Speak to Amma" onClick={startVoice}><Mic size={17}/>Speak</Button>}<Button type="submit" disabled={!canChat||busy||!draft.trim()}><Send size={16}/>Send</Button></div></div></form>
      <p className="chat-privacy">The microphone is used only after you tap Speak. Your device or browser speech service transcribes it and may process audio under its own terms. Amma sends up to 12 recent text turns to Gemini for replies; chat history stays in this open page and is not saved to Amma’s database.</p>
    </Card>
  </div>;
}
