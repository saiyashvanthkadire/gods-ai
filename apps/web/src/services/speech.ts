import { nativeUsageBridge } from './androidUsage';

export function speak(text: string, language: string): { spoken: boolean; reason?: string } {
  const bridge = nativeUsageBridge();
  if (bridge) {
    try {
      bridge.speak(text, language);
      return { spoken: true };
    } catch {
      /* Fall back to browser speech synthesis if native TTS fails. */
    }
  }
  if (!('speechSynthesis' in window)) return { spoken: false, reason: 'Speech is not supported in this browser.' };
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const locale: Record<string, string> = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN', tenglish: 'en-IN' };
  utterance.lang = locale[language] || 'en-IN';
  utterance.rate = 0.92;
  const voices = window.speechSynthesis.getVoices();
  const voice =
    voices.find((v) => v.lang.toLowerCase() === utterance.lang.toLowerCase() && /female|heera|lekha|kalpana/i.test(v.name)) ||
    voices.find((v) => v.lang.toLowerCase() === utterance.lang.toLowerCase());
  if (voice) utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
  return { spoken: true };
}

export function supportsWakeLock() {
  return 'wakeLock' in navigator;
}
export async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  try {
    return 'wakeLock' in navigator ? await navigator.wakeLock.request('screen') : null;
  } catch {
    return null;
  }
}
