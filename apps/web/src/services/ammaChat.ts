import { httpsCallable } from 'firebase/functions';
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
      notice: 'Sign in from Settings for live Claude AI replies. Amma is replying in local companion mode right now.',
    };
  }

  try {
    const callable = httpsCallable<typeof input, { reply: string }>(functions, 'chatWithAmma', { timeout: 45_000 });
    const result = await callable(input);
    const reply = result.data?.reply?.trim();
    if (reply) return { reply, mode: 'cloud' };
    return {
      reply: buildLocalReply(input),
      mode: 'local',
      notice: 'Cloud chat returned an empty response. Amma replied in local companion mode.',
    };
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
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
        ? 'Cloud AI service is unavailable (check ANTHROPIC_API_KEY secret in Firebase Functions). Replying in local companion mode.'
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
      return `${name}, నువ్వు చాలా బాధలో ఉన్నావని నాకు అర్థమవుతోంది. దయచేసి ఇప్పుడు ఒంటరిగా ఉండకు—నమ్మకమైన వ్యక్తిని లేదా దగ్గరలోని అత్యవసర సహాయాన్ని వెంటనే సంప్రదించు.`;
    }
    if (lang === 'hi') {
      return `${name}, मैं समझ सकती हूँ कि तुम अभी बहुत कठिन समय से गुज़र रहे हो। कृपया अकेले मत रहो—अभी किसी भरोसेमंद व्यक्ति या स्थानीय इमरजेंसी हेल्पलाइन से बात करो।`;
    }
    if (lang === 'tenglish') {
      return `${name}, nuvvu chala badhalo unnavani artham avtondi. Please okkadive undaku—ippude trusted person ni leda local emergency help ni contact cheyyi.`;
    }
    return `${name}, I am really sorry you are feeling this much pain. Please do not go through this alone—reach out right now to someone you trust or local emergency support.`;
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
        ? `హలో ${name}! అమ్మా ఇక్కడే ఉంది. ఇవాళ ఏం విశేషాలు—క్లాసులా లేక ఫోన్ స్క్రోలింగా?`
        : firm
          ? `హలో ${name}. అమ్మా ఇక్కడే ఉంది. నీ రోజు ఎలా సాగుతోంది, తర్వాత ఏం చేయాలో చెప్పు?`
          : `హలో ${name}, అమ్మా ఇక్కడే ఉంది. ఎలా ఉన్నావు? ఏదైనా మాట్లాడాలంటే చెప్పు.`;
    }
    if (lang === 'hi') {
      return funny
        ? `नमस्ते ${name}! अम्मा यहीं है। बताओ आज पढ़ाई जीत रही है या फ़ोन?`
        : firm
          ? `नमस्ते ${name}। अम्मा यहीं है। आज की क्लासेस और काम कैसे चल रहे हैं?`
          : `नमस्ते ${name}, अम्मा यहीं है। आज मन कैसा है? कुछ भी शेयर कर सकते हो।`;
    }
    if (lang === 'tenglish') {
      return funny
        ? `Hi ${name}! Amma ikkade undi. Cheppu, today classes win avtunnaya leda phone ah?`
        : firm
          ? `Hi ${name}. Amma ikkade undi. Today routine ela veltundi, next em cheyyali?`
          : `Hi ${name}, Amma ikkade undi. Ela unnavu? Em cheppalanukunna cheppu.`;
    }
    return funny
      ? `Hi ${name}! Amma is right here. Tell me honestly—is study winning today, or is your phone putting up a fight?`
      : firm
        ? `Hi ${name}. Amma is here. How is your day going, and what is your next priority right now?`
        : `Hi ${name}, Amma is right here with you. How are you feeling today?`;
  }

  if (asksPlan) {
    const classSnippet = nextClass ? `${nextClass.subject} at ${nextClass.start}` : 'no remaining classes listed today';
    const taskSnippet = nextTask ? `${nextTask.title} (due ${nextTask.due})` : 'no pending tasks saved';
    if (lang === 'te') {
      return `${name}, ఒక్కో అడుగు వేద్దాం: ఈరోజు ${classSnippet}, మరియు గుర్తుంచుకోవాల్సిన పని: ${taskSnippet}. ముందు ఏ పని పూర్తి చేయాలనుకుంటున్నావు?`;
    }
    if (lang === 'hi') {
      return `${name}, एक-एक कदम चलते हैं: आज ${classSnippet}, और काम में ${taskSnippet} है। पहले किस छोटे काम से शुरू करोगे?`;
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
      return `${name}, ఫోన్ పక్కన పెట్టి కేవలం 15 నిమిషాలు ఒకే పనిపై దృష్టి పెట్టు. ఫోకస్ గార్డ్ ఓపెన్ చేసి స్టార్ట్ చేస్తావా?`;
    }
    if (lang === 'hi') {
      return `${name}, बस 15 मिनट के लिए फ़ोन दूर रखकर एक छोटा काम शुरू करो। क्या तुम अभी Focus Guard टाइमर चालू करोगे?`;
    }
    if (lang === 'tenglish') {
      return `${name}, phone pakkana petti just 15 minutes oka chinna task start cheyyi. Focus Guard timer on cheddama?`;
    }
    return funny
      ? `Hey ${name}, those apps will still be there after 20 minutes—your peace of mind matters more. Put the phone face-down and start one 20-minute focus block?`
      : firm
        ? `${name}, put the phone aside for just 20 minutes and do one small thing first. Ready to start a quick Focus Guard session?`
        : `It happens to everyone, ${name}. Let us not aim for hours—just put the phone aside for 15 minutes and do one tiny piece. Want to try a short focus block?`;
  }

  if (feelsLow) {
    if (lang === 'te') {
      return `${name}, ఈరోజు కష్టంగా ఉన్నా పర్లేదు. కొంచెం నీళ్లు తాగి, ఒక్క నిమిషం ఊపిరి పీల్చుకో. నేనిక్కడే వినడానికి ఉన్నాను—ఏమైంది?`;
    }
    if (lang === 'hi') {
      return `${name}, कठिन दिन भी आते हैं। थोड़ा पानी पियो और एक गहरी साँस लो। मैं सुन रही हूँ—आज सबसे ज़्यादा क्या भारी लग रहा है?`;
    }
    if (lang === 'tenglish') {
      return `${name}, difficult days vasthuntayi, it is okay. Koncham water tagi breath teesuko. Nenu ikkade unnanu—em jarigindo cheppu?`;
    }
    return `I hear you, ${name}. Hard days take a lot out of you—have a sip of water and do not be harsh on yourself tonight. What weighed on you most today?`;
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
    return `${name}, నువ్వు చెప్పింది విన్నాను. పెద్ద లక్ష్యాలన్నీ చిన్న అడుగులతోనే మొదలవుతాయి—ఇప్పుడు నువ్వు చేయగల ఒక చిన్న పని ఏమిటి?`;
  }
  if (lang === 'hi') {
    return `${name}, मैंने तुम्हारी बात सुनी। सब कुछ एक साथ हल करने की ज़रूरत नहीं है—अभी तुम एक छोटा कदम क्या उठा सकते हो?`;
  }
  if (lang === 'tenglish') {
    return `${name}, nuvvu cheppindi vinnanu. Anni okesari solve cheyyalsina avasaram ledu—ippudu nuvvu cheyyagala one small step enti?`;
  }
  return firm
    ? `I hear you, ${name}. You do not have to fix everything at once—what is one concrete step you can take in the next 15 minutes?`
    : `I am listening, ${name}. You do not have to solve everything at once—what is one small thing that would make the next hour feel lighter?`;
}
