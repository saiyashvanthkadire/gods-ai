import { nativeUsageBridge } from './androidUsage';
import { speak } from './speech';

type BrowserRecognitionResult = { transcript: string };
type BrowserRecognitionEvent = { results: ArrayLike<ArrayLike<BrowserRecognitionResult>> };
export type BrowserRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type BrowserRecognitionConstructor = new () => BrowserRecognition;

declare global {
  interface Window {
    SpeechRecognition?: BrowserRecognitionConstructor;
    webkitSpeechRecognition?: BrowserRecognitionConstructor;
  }
}

const LOCALE_MAP: Record<string, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
  tenglish: 'en-IN',
};

/** Speaks a reply using Android native TTS when available, or Web Speech synthesis. */
export function speakVoiceReply(text: string, language: string): void {
  const bridge = nativeUsageBridge();
  if (bridge) {
    bridge.speak(text, language);
    return;
  }
  speak(text, language);
}

/** Stops any active TTS playback. */
export function stopVoiceReply(): void {
  nativeUsageBridge()?.stopSpeaking();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/** Subscribes to native Android speech recognition window events. */
export function subscribeNativeSpeech(
  onTranscript: (transcript: string) => void,
  onError: (message: string) => void,
): () => void {
  const onResult = (event: Event) => {
    const detail = (event as CustomEvent<{ transcript?: string }>).detail;
    const transcript = detail?.transcript?.trim();
    if (transcript) onTranscript(transcript);
    else onError('I did not catch that. Try speaking again.');
  };
  const onErr = (event: Event) => {
    const detail = (event as CustomEvent<{ message?: string }>).detail;
    onError(detail?.message || 'Voice input could not start.');
  };
  window.addEventListener('amma-speech-result', onResult);
  window.addEventListener('amma-speech-error', onErr);
  return () => {
    window.removeEventListener('amma-speech-result', onResult);
    window.removeEventListener('amma-speech-error', onErr);
  };
}

function describeSpeechError(code?: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone or speech permission was blocked. Allow microphone access in browser settings (and use HTTPS or localhost).';
    case 'audio-capture':
      return 'No working microphone was detected on this device.';
    case 'network':
      return 'Browser speech recognition needs an active internet connection (or Chrome/Edge speech service). You can type the command below.';
    case 'no-speech':
      return 'No speech was heard. Tap the mic and speak right away.';
    case 'aborted':
      return 'Voice listening stopped.';
    default:
      return code
        ? `Speech recognition failed (${code}). Try Chrome/Edge or type the command below.`
        : 'I could not hear that clearly. Please try again.';
  }
}

/** Starts speech recognition via Android native bridge or browser Web Speech API. */
export function startSpeechCapture(opts: {
  language: string;
  onTranscript: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): BrowserRecognition | null {
  const bridge = nativeUsageBridge();
  if (bridge) {
    bridge.startSpeechRecognition(opts.language);
    return null;
  }
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    opts.onError('Browser voice input requires HTTPS or localhost. Use localhost, HTTPS, or the Android app.');
    opts.onEnd();
    return null;
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    opts.onError('Voice input is not supported in this browser. Use Chrome/Edge, the Android app, or type your command below.');
    opts.onEnd();
    return null;
  }
  const recognizer = new Recognition();
  recognizer.lang = LOCALE_MAP[opts.language] || 'en-IN';
  recognizer.continuous = false;
  recognizer.interimResults = false;
  recognizer.maxAlternatives = 1;
  let settled = false;
  recognizer.onresult = (event) => {
    settled = true;
    const transcript = event.results[0]?.[0]?.transcript?.trim();
    opts.onEnd();
    if (transcript) opts.onTranscript(transcript);
    else opts.onError('I did not catch that. Try speaking again.');
  };
  recognizer.onerror = (event) => {
    settled = true;
    opts.onEnd();
    opts.onError(describeSpeechError(event.error));
  };
  recognizer.onend = () => {
    if (!settled) opts.onEnd();
  };
  try {
    recognizer.start();
    return recognizer;
  } catch {
    opts.onEnd();
    opts.onError('Voice input could not start. Please try again.');
    return null;
  }
}

/** Stops an active speech capture session. */
export function stopSpeechCapture(recognizer: BrowserRecognition | null): void {
  recognizer?.stop();
  nativeUsageBridge()?.stopSpeechRecognition();
}
