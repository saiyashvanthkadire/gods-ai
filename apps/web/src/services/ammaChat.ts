import { apiPost } from './api';
import { useAmmaStore } from '../state/store';
import { auth, firebaseConfigured, functions } from './firebase';

export type AmmaChatTurn = { role: 'user' | 'assistant'; content: string };
export type AmmaChatReply = { reply: string; mode: 'cloud' | 'local'; notice?: string };

export async function askAmmaConversation(input: {
  messages: AmmaChatTurn[];
  language: string;
  style: string;
}): Promise<AmmaChatReply> {
  if (!firebaseConfigured || !functions) {
    return {
      reply: buildLocalReply(input),
      mode: 'local',
      notice: 'Firebase is not configured yet. Amma is replying in local companion mode.',
    };
  }
  if (!auth?.currentUser) {
    return {
      reply: buildLocalReply(input),
      mode: 'local',
      notice: 'Sign in from Settings for live Gemini AI replies. Amma is replying in local companion mode right now.',
    };
  }

  try {
    const result = await apiPost<{ reply: string }>("chat", input);
    const reply = result.reply?.trim();

    if (reply) return { reply, mode: "cloud" };

    return {
      reply: buildLocalReply(input),
      mode: "local",
      notice: "Cloud chat returned an empty response. Amma replied in local companion mode.",
    };
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 0;
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : status === 401 ? 'functions/unauthenticated' : status === 429 ? 'functions/resource-exhausted' : status === 400 ? 'functions/invalid-argument' : status === 503 ? 'functions/unavailable' : '';
    if (code.endsWith('/unauthenticated')) {
      throw new Error('Your sign-in expired. Reconnect your account in Settings.');
    }
    if (code.endsWith('/resource-exhausted')) {
      throw new Error('Amma needs a short pause. Please try again in a minute.');
    }
    if (code.endsWith('/invalid-argument')) {
      throw new Error('Keep your message under 700 characters and try again.');
    }

    const notice = code.endsWith('/permission-denied')
      ? 'Firebase App Check blocked the cloud chat call (add VITE_FIREBASE_APP_CHECK_SITE_KEY). Replying in local companion mode.'
      : code.endsWith('/unavailable') || code.endsWith('/deadline-exceeded')
        ? 'Cloud AI service is unavailable (check GEMINI_API_KEY secret in Firebase Functions). Replying in local companion mode.'
        : 'Cloud chat function (chatWithAmma) is not deployed or reachable on this Firebase project yet. Replying in local companion mode.';

    return {
      reply: buildLocalReply(input),
      mode: 'local',
      notice,
    };
  }
}

function buildLocalReply({
  messages,
  language,
  style,
}: {
  messages: AmmaChatTurn[];
  language: string;
  style: string;
}): string {
  const latest = messages[messages.length - 1]?.content.trim() || '';
  const lower = latest.toLowerCase();
  const state = useAmmaStore.getState();
  const name = state.profile.name.trim() || 'kanna';
  const lang = ['te', 'hi', 'tenglish'].includes(language) ? language : 'en';

  if (/(suicid|self[- ]?harm|kill myself|end my life|hurt myself)/i.test(lower)) {
    if (lang === 'te') {
      return `${name}, à°¨à±à°µà±à°µà± à°šà°¾à°²à°¾ à°¬à°¾à°§à°²à±‹ à°‰à°¨à±à°¨à°¾à°µà°¨à°¿ à°¨à°¾à°•à± à°…à°°à±à°¥à°®à°µà±à°¤à±‹à°‚à°¦à°¿. à°¦à°¯à°šà±‡à°¸à°¿ à°‡à°ªà±à°ªà±à°¡à± à°’à°‚à°Ÿà°°à°¿à°—à°¾ à°‰à°‚à°¡à°•à±â€”à°¨à°®à±à°®à°•à°®à±ˆà°¨ à°µà±à°¯à°•à±à°¤à°¿à°¨à°¿ à°²à±‡à°¦à°¾ à°¦à°—à±à°—à°°à°²à±‹à°¨à°¿ à°…à°¤à±à°¯à°µà°¸à°° à°¸à°¹à°¾à°¯à°¾à°¨à±à°¨à°¿ à°µà±†à°‚à°Ÿà°¨à±‡ à°¸à°‚à°ªà±à°°à°¦à°¿à°‚à°šà±.`;
    }
    if (lang === 'hi') {
      return `${name}, à¤®à¥ˆà¤‚ à¤¸à¤®à¤ à¤¸à¤•à¤¤à¥€ à¤¹à¥‚à¤ à¤•à¤¿ à¤¤à¥à¤® à¤…à¤­à¥€ à¤¬à¤¹à¥à¤¤ à¤•à¤ à¤¿à¤¨ à¤¸à¤®à¤¯ à¤¸à¥‡ à¤—à¥à¤œà¤¼à¤° à¤°à¤¹à¥‡ à¤¹à¥‹à¥¤ à¤•à¥ƒà¤ªà¤¯à¤¾ à¤…à¤•à¥‡à¤²à¥‡ à¤®à¤¤ à¤°à¤¹à¥‹â€”à¤…à¤­à¥€ à¤•à¤¿à¤¸à¥€ à¤­à¤°à¥‹à¤¸à¥‡à¤®à¤‚à¤¦ à¤µà¥à¤¯à¤•à¥à¤¤à¤¿ à¤¯à¤¾ à¤¸à¥à¤¥à¤¾à¤¨à¥€à¤¯ à¤‡à¤®à¤°à¤œà¥‡à¤‚à¤¸à¥€ à¤¹à¥‡à¤²à¥à¤ªà¤²à¤¾à¤‡à¤¨ à¤¸à¥‡ à¤¬à¤¾à¤¤ à¤•à¤°à¥‹à¥¤`;
    }
    if (lang === 'tenglish') {
      return `${name}, nuvvu chala badhalo unnavani artham avtondi. Please okkadive undakuâ€”ippude trusted person ni leda local emergency help ni contact cheyyi.`;
    }
    return `${name}, I am really sorry you are feeling this much pain. Please do not go through this aloneâ€”reach out right now to someone you trust or local emergency support.`;
  }

  const weekday = (new Date().getDay() + 6) % 7;
  const nowTime = new Date().toTimeString().slice(0, 5);
  const todayClasses = state.classes.filter((c) => c.weekday === weekday).sort((a, b) => a.start.localeCompare(b.start));
  const nextClass = todayClasses.find((c) => c.start >= nowTime) || todayClasses[0];
  const nextTask = state.tasks.filter((t) => t.approved).sort((a, b) => a.due.localeCompare(b.due))[0];

  const isGreeting = /^(hi+|hlo+|hello+|hey+|namaste|amma|good\s*(morning|afternoon|evening))\b[!.?,\s]*$/i.test(lower);
  const asksPlan = /(plan|schedule|today|timetable|class|routine|task|deadline|homework|assignment)/i.test(lower);
  const feelsDistracted = /(distract|focus|procrastinat|phone|scroll|reel|youtube|instagram|study)/i.test(lower);
  const feelsLow = /(sad|difficult|hard|stress|anxious|tired|low|cry|overwhelm|bad day|lonely|worried)/i.test(lower);
  const asksAttendance = /(attend|bunk|80%|percent|shortage)/i.test(lower);

  const firm = style === 'Strict Amma';
  const funny = style === 'Funny Amma';

  if (isGreeting) {
    if (lang === 'te') {
      return funny
        ? `à°¹à°²à±‹ ${name}! à°…à°®à±à°®à°¾ à°‡à°•à±à°•à°¡à±‡ à°‰à°‚à°¦à°¿. à°‡à°µà°¾à°³ à°à°‚ à°µà°¿à°¶à±‡à°·à°¾à°²à±â€”à°•à±à°²à°¾à°¸à±à°²à°¾ à°²à±‡à°• à°«à±‹à°¨à± à°¸à±à°•à±à°°à±‹à°²à°¿à°‚à°—à°¾?`
        : firm
          ? `à°¹à°²à±‹ ${name}. à°…à°®à±à°®à°¾ à°‡à°•à±à°•à°¡à±‡ à°‰à°‚à°¦à°¿. à°¨à±€ à°°à±‹à°œà± à°Žà°²à°¾ à°¸à°¾à°—à±à°¤à±‹à°‚à°¦à°¿, à°¤à°°à±à°µà°¾à°¤ à°à°‚ à°šà±‡à°¯à°¾à°²à±‹ à°šà±†à°ªà±à°ªà±?`
          : `à°¹à°²à±‹ ${name}, à°…à°®à±à°®à°¾ à°‡à°•à±à°•à°¡à±‡ à°‰à°‚à°¦à°¿. à°Žà°²à°¾ à°‰à°¨à±à°¨à°¾à°µà±? à°à°¦à±ˆà°¨à°¾ à°®à°¾à°Ÿà±à°²à°¾à°¡à°¾à°²à°‚à°Ÿà±‡ à°šà±†à°ªà±à°ªà±.`;
    }
    if (lang === 'hi') {
      return funny
        ? `à¤¨à¤®à¤¸à¥à¤¤à¥‡ ${name}! à¤…à¤®à¥à¤®à¤¾ à¤¯à¤¹à¥€à¤‚ à¤¹à¥ˆà¥¤ à¤¬à¤¤à¤¾à¤“ à¤†à¤œ à¤ªà¤¢à¤¼à¤¾à¤ˆ à¤œà¥€à¤¤ à¤°à¤¹à¥€ à¤¹à¥ˆ à¤¯à¤¾ à¤«à¤¼à¥‹à¤¨?`
        : firm
          ? `à¤¨à¤®à¤¸à¥à¤¤à¥‡ ${name}à¥¤ à¤…à¤®à¥à¤®à¤¾ à¤¯à¤¹à¥€à¤‚ à¤¹à¥ˆà¥¤ à¤†à¤œ à¤•à¥€ à¤•à¥à¤²à¤¾à¤¸à¥‡à¤¸ à¤”à¤° à¤•à¤¾à¤® à¤•à¥ˆà¤¸à¥‡ à¤šà¤² à¤°à¤¹à¥‡ à¤¹à¥ˆà¤‚?`
          : `à¤¨à¤®à¤¸à¥à¤¤à¥‡ ${name}, à¤…à¤®à¥à¤®à¤¾ à¤¯à¤¹à¥€à¤‚ à¤¹à¥ˆà¥¤ à¤†à¤œ à¤®à¤¨ à¤•à¥ˆà¤¸à¤¾ à¤¹à¥ˆ? à¤•à¥à¤› à¤­à¥€ à¤¶à¥‡à¤¯à¤° à¤•à¤° à¤¸à¤•à¤¤à¥‡ à¤¹à¥‹à¥¤`;
    }
    if (lang === 'tenglish') {
      return funny
        ? `Hi ${name}! Amma ikkade undi. Cheppu, today classes win avtunnaya leda phone ah?`
        : firm
          ? `Hi ${name}. Amma ikkade undi. Today routine ela veltundi, next em cheyyali?`
          : `Hi ${name}, Amma ikkade undi. Ela unnavu? Em cheppalanukunna cheppu.`;
    }
    return funny
      ? `Hi ${name}! Amma is right here. Tell me honestlyâ€”is study winning today, or is your phone putting up a fight?`
      : firm
        ? `Hi ${name}. Amma is here. How is your day going, and what is your next priority right now?`
        : `Hi ${name}, Amma is right here with you. How are you feeling today?`;
  }

  if (asksPlan) {
    const classSnippet = nextClass ? `${nextClass.subject} at ${nextClass.start}` : 'no remaining classes listed today';
    const taskSnippet = nextTask ? `${nextTask.title} (due ${nextTask.due})` : 'no pending tasks saved';
    if (lang === 'te') {
      return `${name}, à°’à°•à±à°•à±‹ à°…à°¡à±à°—à± à°µà±‡à°¦à±à°¦à°¾à°‚: à°ˆà°°à±‹à°œà± ${classSnippet}, à°®à°°à°¿à°¯à± à°—à±à°°à±à°¤à±à°‚à°šà±à°•à±‹à°µà°¾à°²à±à°¸à°¿à°¨ à°ªà°¨à°¿: ${taskSnippet}. à°®à±à°‚à°¦à± à° à°ªà°¨à°¿ à°ªà±‚à°°à±à°¤à°¿ à°šà±‡à°¯à°¾à°²à°¨à±à°•à±à°‚à°Ÿà±à°¨à±à°¨à°¾à°µà±?`;
    }
    if (lang === 'hi') {
      return `${name}, à¤à¤•-à¤à¤• à¤•à¤¦à¤® à¤šà¤²à¤¤à¥‡ à¤¹à¥ˆà¤‚: à¤†à¤œ ${classSnippet}, à¤”à¤° à¤•à¤¾à¤® à¤®à¥‡à¤‚ ${taskSnippet} à¤¹à¥ˆà¥¤ à¤ªà¤¹à¤²à¥‡ à¤•à¤¿à¤¸ à¤›à¥‹à¤Ÿà¥‡ à¤•à¤¾à¤® à¤¸à¥‡ à¤¶à¥à¤°à¥‚ à¤•à¤°à¥‹à¤—à¥‡?`;
    }
    if (lang === 'tenglish') {
      return `${name}, one step at a time: today ${classSnippet}, and tasks lo ${taskSnippet} undi. Mundu edi finish cheddam?`;
    }
    return firm
      ? `${name}, let us keep it clear and simple: you have ${classSnippet}, and ${taskSnippet}. Pick one and start a 25-minute block now.`
      : `Let us take it one step at a time, ${name}. On your list today: ${classSnippet}, and ${taskSnippet}. Which one feels easiest to start first?`;
  }

  if (feelsDistracted) {
    if (lang === 'te') {
      return `${name}, à°«à±‹à°¨à± à°ªà°•à±à°•à°¨ à°ªà±†à°Ÿà±à°Ÿà°¿ à°•à±‡à°µà°²à°‚ 15 à°¨à°¿à°®à°¿à°·à°¾à°²à± à°’à°•à±‡ à°ªà°¨à°¿à°ªà±ˆ à°¦à±ƒà°·à±à°Ÿà°¿ à°ªà±†à°Ÿà±à°Ÿà±. à°«à±‹à°•à°¸à± à°—à°¾à°°à±à°¡à± à°“à°ªà±†à°¨à± à°šà±‡à°¸à°¿ à°¸à±à°Ÿà°¾à°°à±à°Ÿà± à°šà±‡à°¸à±à°¤à°¾à°µà°¾?`;
    }
    if (lang === 'hi') {
      return `${name}, à¤¬à¤¸ 15 à¤®à¤¿à¤¨à¤Ÿ à¤•à¥‡ à¤²à¤¿à¤ à¤«à¤¼à¥‹à¤¨ à¤¦à¥‚à¤° à¤°à¤–à¤•à¤° à¤à¤• à¤›à¥‹à¤Ÿà¤¾ à¤•à¤¾à¤® à¤¶à¥à¤°à¥‚ à¤•à¤°à¥‹à¥¤ à¤•à¥à¤¯à¤¾ à¤¤à¥à¤® à¤…à¤­à¥€ Focus Guard à¤Ÿà¤¾à¤‡à¤®à¤° à¤šà¤¾à¤²à¥‚ à¤•à¤°à¥‹à¤—à¥‡?`;
    }
    if (lang === 'tenglish') {
      return `${name}, phone pakkana petti just 15 minutes oka chinna task start cheyyi. Focus Guard timer on cheddama?`;
    }
    return funny
      ? `Hey ${name}, those apps will still be there after 20 minutesâ€”your peace of mind matters more. Put the phone face-down and start one 20-minute focus block?`
      : firm
        ? `${name}, put the phone aside for just 20 minutes and do one small thing first. Ready to start a quick Focus Guard session?`
        : `It happens to everyone, ${name}. Let us not aim for hoursâ€”just put the phone aside for 15 minutes and do one tiny piece. Want to try a short focus block?`;
  }

  if (feelsLow) {
    if (lang === 'te') {
      return `${name}, à°ˆà°°à±‹à°œà± à°•à°·à±à°Ÿà°‚à°—à°¾ à°‰à°¨à±à°¨à°¾ à°ªà°°à±à°²à±‡à°¦à±. à°•à±Šà°‚à°šà±†à°‚ à°¨à±€à°³à±à°²à± à°¤à°¾à°—à°¿, à°’à°•à±à°• à°¨à°¿à°®à°¿à°·à°‚ à°Šà°ªà°¿à°°à°¿ à°ªà±€à°²à±à°šà±à°•à±‹. à°¨à±‡à°¨à°¿à°•à±à°•à°¡à±‡ à°µà°¿à°¨à°¡à°¾à°¨à°¿à°•à°¿ à°‰à°¨à±à°¨à°¾à°¨à±â€”à°à°®à±ˆà°‚à°¦à°¿?`;
    }
    if (lang === 'hi') {
      return `${name}, à¤•à¤ à¤¿à¤¨ à¤¦à¤¿à¤¨ à¤­à¥€ à¤†à¤¤à¥‡ à¤¹à¥ˆà¤‚à¥¤ à¤¥à¥‹à¤¡à¤¼à¤¾ à¤ªà¤¾à¤¨à¥€ à¤ªà¤¿à¤¯à¥‹ à¤”à¤° à¤à¤• à¤—à¤¹à¤°à¥€ à¤¸à¤¾à¤à¤¸ à¤²à¥‹à¥¤ à¤®à¥ˆà¤‚ à¤¸à¥à¤¨ à¤°à¤¹à¥€ à¤¹à¥‚à¤â€”à¤†à¤œ à¤¸à¤¬à¤¸à¥‡ à¤œà¤¼à¥à¤¯à¤¾à¤¦à¤¾ à¤•à¥à¤¯à¤¾ à¤­à¤¾à¤°à¥€ à¤²à¤— à¤°à¤¹à¤¾ à¤¹à¥ˆ?`;
    }
    if (lang === 'tenglish') {
      return `${name}, difficult days vasthuntayi, it is okay. Koncham water tagi breath teesuko. Nenu ikkade unnanuâ€”em jarigindo cheppu?`;
    }
    return `I hear you, ${name}. Hard days take a lot out of youâ€”have a sip of water and do not be harsh on yourself tonight. What weighed on you most today?`;
  }

  if (asksAttendance) {
    const entries = Object.entries(state.attendance);
    const totalHeld = entries.reduce((sum, [, v]) => sum + v.held, 0);
    const totalAtt = entries.reduce((sum, [, v]) => sum + v.attended, 0);
    const pct = totalHeld ? Math.round((totalAtt / totalHeld) * 100) : 0;
    const low = entries.find(([, v]) => v.held > 0 && v.attended / v.held < 0.8);
    if (lang === 'tenglish') {
      return `${name}, mee overall attendance ${pct}% undi${low ? ` (${low[0]} 80% kinda undi)` : ''}. Next classes miss avvakunda velthe steady ga cover avtundi.`;
    }
    return `${name}, your recorded overall attendance is ${pct}%${low ? `, and ${low[0]} is currently below 80%` : ''}. Showing up consistently to the next few classes will keep you safe.`;
  }

  if (lang === 'te') {
    return `${name}, à°¨à±à°µà±à°µà± à°šà±†à°ªà±à°ªà°¿à°‚à°¦à°¿ à°µà°¿à°¨à±à°¨à°¾à°¨à±. à°ªà±†à°¦à±à°¦ à°²à°•à±à°·à±à°¯à°¾à°²à°¨à±à°¨à±€ à°šà°¿à°¨à±à°¨ à°…à°¡à±à°—à±à°²à°¤à±‹à°¨à±‡ à°®à±Šà°¦à°²à°µà±à°¤à°¾à°¯à°¿â€”à°‡à°ªà±à°ªà±à°¡à± à°¨à±à°µà±à°µà± à°šà±‡à°¯à°—à°² à°’à°• à°šà°¿à°¨à±à°¨ à°ªà°¨à°¿ à°à°®à°¿à°Ÿà°¿?`;
  }
  if (lang === 'hi') {
    return `${name}, à¤®à¥ˆà¤‚à¤¨à¥‡ à¤¤à¥à¤®à¥à¤¹à¤¾à¤°à¥€ à¤¬à¤¾à¤¤ à¤¸à¥à¤¨à¥€à¥¤ à¤¸à¤¬ à¤•à¥à¤› à¤à¤• à¤¸à¤¾à¤¥ à¤¹à¤² à¤•à¤°à¤¨à¥‡ à¤•à¥€ à¤œà¤¼à¤°à¥‚à¤°à¤¤ à¤¨à¤¹à¥€à¤‚ à¤¹à¥ˆâ€”à¤…à¤­à¥€ à¤¤à¥à¤® à¤à¤• à¤›à¥‹à¤Ÿà¤¾ à¤•à¤¦à¤® à¤•à¥à¤¯à¤¾ à¤‰à¤ à¤¾ à¤¸à¤•à¤¤à¥‡ à¤¹à¥‹?`;
  }
  if (lang === 'tenglish') {
    return `${name}, nuvvu cheppindi vinnanu. Anni okesari solve cheyyalsina avasaram leduâ€”ippudu nuvvu cheyyagala one small step enti?`;
  }
  return firm
    ? `I hear you, ${name}. You do not have to fix everything at onceâ€”what is one concrete step you can take in the next 15 minutes?`
    : `I am listening, ${name}. You do not have to solve everything at onceâ€”what is one small thing that would make the next hour feel lighter?`;
}

