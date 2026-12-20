import { useAmmaStore } from '../state/store';
import {
  findNativeContacts,
  listNativeContacts,
  nativeUsageBridge,
  openNativeApp,
  openNativeSmsChat,
  openNativeWhatsAppChat,
  shareNativeTextToApp,
  type NativeContactMatch,
} from './androidUsage';
import { isWebViewLike } from './notifications';

export type ParsedVoiceCommand =
  | { type: 'open_app'; appName: string; raw: string }
  | { type: 'send_message'; app: string; recipient: string; message: string; raw: string };

export type VoiceCommandStatus =
  | 'executed'
  | 'needs_selection'
  | 'needs_contacts_permission'
  | 'not_found'
  | 'browser_limited'
  | 'unrecognized'
  | 'error';

export type VoiceCommandResult = {
  status: VoiceCommandStatus;
  command: ParsedVoiceCommand | null;
  spokenReply: string;
  detail: string;
  candidates?: NativeContactMatch[];
  openedUrl?: string;
};

const CLEAN_LEADING = /^(?:hey\s+amma|amma|please|can you|could you|kindly)\s+/i;

function cleanFragment(value: string): string {
  return value.replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s+/g, ' ').trim();
}

function cleanMessageBody(value: string): string {
  return cleanFragment(value).replace(/^(?:(?:a|the)\s+)?(?:message|msg|text)\s+/i, '').trim();
}

const RESERVED_RECIPIENT_WORDS = new Set([
  'and',
  'or',
  'to',
  'the',
  'a',
  'an',
  'for',
  'with',
  'on',
  'in',
  'at',
  'by',
  'from',
  'send',
  'write',
  'type',
  'message',
  'msg',
  'text',
  'whatsapp',
  'open',
  'launch',
  'start',
]);

function validRecipient(value: string): string {
  const cleaned = cleanRecipient(value);
  if (!cleaned || RESERVED_RECIPIENT_WORDS.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

function cleanRecipient(value: string): string {
  return cleanFragment(value)
    .replace(/^(?:the\s+)?(?:contact|person)\s+/i, '')
    .replace(/^(?:my\s+(?:friend|brother|sister|bro|sis)|the)\s+/i, '')
    .trim();
}

function normalizeWhatsAppWord(text: string): string {
  return text
    .replace(/\bwhats\s*app\b/gi, 'WhatsApp')
    .replace(/\bwhat['’]?s\s+up\b/gi, 'WhatsApp');
}

function normalizeAppLabel(app: string): string {
  const lower = app.trim().toLowerCase().replace(/^the\s+/i, '').replace(/\s+app(?:lication)?$/i, '').trim();
  if (!lower || lower === 'whatsapp' || lower === 'whatsapp business') return lower === 'whatsapp business' ? 'WhatsApp Business' : 'WhatsApp';
  if (lower === 'sms' || lower === 'message' || lower === 'messages' || lower === 'text' || lower === 'text message') return 'Messages';
  if (lower === 'mail' || lower === 'email' || lower === 'gmail') return 'Gmail';
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function isSmsApp(app: string): boolean {
  return app === 'Messages';
}

function isWhatsAppApp(app: string): boolean {
  return app === 'WhatsApp' || app === 'WhatsApp Business';
}

/** Parses spoken or typed voice commands for app launching and messaging across apps. */
export function parseVoiceCommand(transcript: string): ParsedVoiceCommand | null {
  const raw = transcript.trim();
  if (!raw) return null;

  let text = normalizeWhatsAppWord(raw.replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim());
  while (CLEAN_LEADING.test(text)) {
    text = text.replace(CLEAN_LEADING, '').trim();
  }

  // Handle spoken "WhatsApp and send ..." as "Open WhatsApp and send ..."
  if (/^whatsapp\s+and\s+(?:send|write|type|message|msg|text|tell|ping)\b/i.test(text)) {
    text = `open ${text}`;
  }

  // 1. "open [the] <app> and send/message/tell ..."
  const openAppToSaying = text.match(
    /^(?:open|launch|start)\s+(?:the\s+)?([a-z0-9 ._-]+?)\s+(?:and\s+)?(?:send|write|type)(?:\s+(?:a|the)\s+(?:message|msg|text))?\s+to\s+(.+?)\s+(?:saying|that|message|msg|:)\s+(.+)$/i,
  );
  if (openAppToSaying) {
    const app = normalizeAppLabel(openAppToSaying[1]);
    const recipient = validRecipient(openAppToSaying[2]);
    const message = cleanMessageBody(openAppToSaying[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const openAppToDirect = text.match(
    /^(?:open|launch|start)\s+(?:the\s+)?([a-z0-9 ._-]+?)\s+(?:and\s+)?(?:send|write|type)\s+(?:(?:a|the)\s+)?(?:message|msg|text)\s+to\s+([^\s]+)\s+(.+)$/i,
  );
  if (openAppToDirect) {
    const app = normalizeAppLabel(openAppToDirect[1]);
    const recipient = validRecipient(openAppToDirect[2]);
    const message = cleanMessageBody(openAppToDirect[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const openAppSendTo = text.match(
    /^(?:open|launch|start)\s+(?:the\s+)?([a-z0-9 ._-]+?)\s+(?:and\s+)?(?:send|write|type)\s+(.+?)\s+to\s+(.+)$/i,
  );
  if (openAppSendTo) {
    const app = normalizeAppLabel(openAppSendTo[1]);
    const message = cleanMessageBody(openAppSendTo[2]);
    const recipient = validRecipient(openAppSendTo[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const openAppMsgSaying = text.match(
    /^(?:open|launch|start)\s+(?:the\s+)?([a-z0-9 ._-]+?)\s+(?:and\s+)?(?:message|msg|text|tell|ping)\s+(?:to\s+)?(.+?)\s+(?:saying|that|:)\s+(.+)$/i,
  );
  if (openAppMsgSaying) {
    const app = normalizeAppLabel(openAppMsgSaying[1]);
    const recipient = validRecipient(openAppMsgSaying[2]);
    const message = cleanMessageBody(openAppMsgSaying[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const openAppMsgDirect = text.match(
    /^(?:open|launch|start)\s+(?:the\s+)?([a-z0-9 ._-]+?)\s+(?:and\s+)?(?:message|msg|text|tell|ping)\s+(?:to\s+)?([^\s]+)\s+(.+)$/i,
  );
  if (openAppMsgDirect) {
    const app = normalizeAppLabel(openAppMsgDirect[1]);
    const recipient = validRecipient(openAppMsgDirect[2]);
    const message = cleanMessageBody(openAppMsgDirect[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  // 2. "send ... on/via/using/in <app>"
  const sendOnApp = text.match(
    /^(?:send|write|type)\s+(.+?)\s+to\s+(.+?)\s+(?:on|via|using|in)\s+(?:the\s+)?([a-z0-9 ._-]+)$/i,
  );
  if (sendOnApp) {
    const message = cleanMessageBody(sendOnApp[1]);
    const recipient = validRecipient(sendOnApp[2]);
    const app = normalizeAppLabel(sendOnApp[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const sendAppToSaying = text.match(
    /^(?:send|write|type)\s+(?:(?:a|the)\s+)?(whatsapp|telegram|sms|messages?|instagram|snapchat|messenger|gmail|email)\s+(?:message|msg|text|mail)\s+to\s+(.+?)\s+(?:saying|that|:)\s+(.+)$/i,
  );
  if (sendAppToSaying) {
    const app = normalizeAppLabel(sendAppToSaying[1]);
    const recipient = validRecipient(sendAppToSaying[2]);
    const message = cleanMessageBody(sendAppToSaying[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const sendAppMsgTo = text.match(
    /^(?:send|write|type)\s+(?:(?:a|the)\s+)?(whatsapp|telegram|sms|messages?|instagram|snapchat|messenger|gmail|email)\s+(?:message|msg|text|mail)\s+(.+?)\s+to\s+(.+)$/i,
  );
  if (sendAppMsgTo && !/^to\b/i.test(sendAppMsgTo[2])) {
    const app = normalizeAppLabel(sendAppMsgTo[1]);
    const message = cleanMessageBody(sendAppMsgTo[2]);
    const recipient = validRecipient(sendAppMsgTo[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const sendToOnAppSaying = text.match(
    /^(?:send|write|type)(?:\s+(?:a|the)\s+(?:message|msg|text))?\s+to\s+(.+?)\s+(?:on|via|using|in)\s+(?:the\s+)?([a-z0-9 ._-]+?)\s+(?:saying|that|:)\s+(.+)$/i,
  );
  if (sendToOnAppSaying) {
    const recipient = validRecipient(sendToOnAppSaying[1]);
    const app = normalizeAppLabel(sendToOnAppSaying[2]);
    const message = cleanMessageBody(sendToOnAppSaying[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const sendToOnAppDirect = text.match(
    /^(?:send|write|type)\s+(?:(?:a|the)\s+(?:message|msg|text)\s+)?to\s+(.+?)\s+(?:on|via|using|in)\s+(?:the\s+)?(whatsapp|telegram|sms|messages?|instagram|snapchat|messenger|gmail|email)\s+(.+)$/i,
  );
  if (sendToOnAppDirect) {
    const recipient = validRecipient(sendToOnAppDirect[1]);
    const app = normalizeAppLabel(sendToOnAppDirect[2]);
    const message = cleanMessageBody(sendToOnAppDirect[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  const msgPersonOnApp = text.match(
    /^(?:message|msg|text|tell|ping)\s+(?:to\s+)?(.+?)\s+(?:on|via|using|in)\s+(?:the\s+)?([a-z0-9 ._-]+?)(?:\s+(?:saying|that|:))?\s+(.+)$/i,
  );
  if (msgPersonOnApp) {
    const recipient = validRecipient(msgPersonOnApp[1]);
    const app = normalizeAppLabel(msgPersonOnApp[2]);
    const message = cleanMessageBody(msgPersonOnApp[3]);
    if (recipient && message) return { type: 'send_message', app, recipient, message, raw };
  }

  // 3. Generic message without naming an app -> defaults to WhatsApp
  const genericToSaying = text.match(
    /^(?:send|write|type)(?:\s+(?:a|the)\s+(?:message|msg|text))?\s+to\s+(.+?)\s+(?:saying|that|:)\s+(.+)$/i,
  );
  if (genericToSaying) {
    const recipient = validRecipient(genericToSaying[1]);
    const message = cleanMessageBody(genericToSaying[2]);
    if (recipient && message) return { type: 'send_message', app: 'WhatsApp', recipient, message, raw };
  }

  const genericToDirect = text.match(
    /^(?:send|write|type)\s+(?:(?:a|the)\s+(?:message|msg|text)\s+)?to\s+([^\s]+)\s+(.+)$/i,
  );
  if (genericToDirect) {
    const recipient = validRecipient(genericToDirect[1]);
    const message = cleanMessageBody(genericToDirect[2]);
    if (recipient && message) return { type: 'send_message', app: 'WhatsApp', recipient, message, raw };
  }

  const genericSendTo = text.match(/^(?:send|write|type)\s+(.+?)\s+to\s+(.+)$/i);
  if (genericSendTo) {
    const message = cleanMessageBody(genericSendTo[1]);
    const recipient = validRecipient(genericSendTo[2]);
    if (recipient && message) return { type: 'send_message', app: 'WhatsApp', recipient, message, raw };
  }

  const genericMsgSaying = text.match(
    /^(?:whatsapp|message|msg|text|tell|ping)\s+(?:to\s+)?(.+?)\s+(?:saying|that|:)\s+(.+)$/i,
  );
  if (genericMsgSaying) {
    const recipient = validRecipient(genericMsgSaying[1]);
    const message = cleanMessageBody(genericMsgSaying[2]);
    if (recipient && message) return { type: 'send_message', app: 'WhatsApp', recipient, message, raw };
  }

  const genericMsgDirect = text.match(/^(?:whatsapp|message|msg|text)\s+(?:to\s+)?([^\s]+)\s+(.+)$/i);
  if (genericMsgDirect) {
    const recipient = validRecipient(genericMsgDirect[1]);
    const message = cleanMessageBody(genericMsgDirect[2]);
    if (recipient && message) return { type: 'send_message', app: 'WhatsApp', recipient, message, raw };
  }

  // 3b. Open a specific person's WhatsApp chat with no message yet (e.g. "open Kiran on WhatsApp", "open WhatsApp chat with Kiran")
  const openPersonWa = text.match(
    /^(?:open|chat\s+with|message)\s+(?:the\s+)?(.+?)\s+(?:on|in)\s+(?:the\s+)?whatsapp$/i,
  );
  if (openPersonWa) {
    const recipient = validRecipient(openPersonWa[1]);
    if (recipient) return { type: 'send_message', app: 'WhatsApp', recipient, message: '', raw };
  }

  const openWaChatWith = text.match(
    /^(?:open|start)\s+(?:the\s+)?whatsapp\s+(?:chat\s+(?:with|for)|message\s+(?:to|for))\s+(.+)$/i,
  );
  if (openWaChatWith) {
    const recipient = validRecipient(openWaChatWith[1]);
    if (recipient) return { type: 'send_message', app: 'WhatsApp', recipient, message: '', raw };
  }

  // 4. "open <app>" / "launch <app>" / "start <app>" / "go to <app>"
  const openApp = text.match(/^(?:open|launch|start|go to|run)\s+(?:the\s+)?(.+?)(?:\s+app(?:lication)?)?$/i);
  if (openApp) {
    const appName = cleanFragment(openApp[1]);
    if (appName && !/\b(?:and|send|message)\b/i.test(appName)) {
      return { type: 'open_app', appName, raw };
    }
  }

  return null;
}

/** Normalizes a phone number into digits suitable for wa.me / WhatsApp intents. */
export function normalizePhoneForWhatsApp(rawPhone: string, defaultCountryCode = '91'): string {
  const trimmed = rawPhone.trim();
  const country = defaultCountryCode.replace(/\D/g, '') || '91';
  if (trimmed.startsWith('+')) {
    return trimmed.replace(/\D/g, '');
  }
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00') && digits.length > 10) {
    return digits.slice(2);
  }
  if (digits.length === 10) {
    return `${country}${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `${country}${digits.slice(1)}`;
  }
  return digits;
}

function normalizeNameForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function phoneticNameKey(value: string): string {
  return normalizeNameForMatch(value)
    .replace(/\s+/g, '')
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/bh/g, 'b')
    .replace(/w/g, 'v')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/(.)\1+/g, '$1');
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, idx) => idx);
  const curr = new Array<number>(b.length + 1);
  for (let i = 0; i < a.length; i += 1) {
    curr[0] = i + 1;
    for (let j = 0; j < b.length; j += 1) {
      const cost = a[i] === b[j] ? 0 : 1;
      curr[j + 1] = Math.min(curr[j] + 1, prev[j + 1] + 1, prev[j] + cost);
    }
    for (let j = 0; j < prev.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function matchScore(contactName: string, query: string): number {
  const name = normalizeNameForMatch(contactName);
  const target = normalizeNameForMatch(query);
  if (!name || !target) return -1;
  const compactName = name.replace(/\s+/g, '');
  const compactTarget = target.replace(/\s+/g, '');
  if (name === target || compactName === compactTarget) return 0;
  const words = name.split(' ').filter(Boolean);
  const targetWords = target.split(' ').filter(Boolean);
  const allWordsMatch = targetWords.length > 0 && targetWords.every((tw) => words.some((w) => w === tw));
  if (allWordsMatch || words.some((part) => part === target)) return 1;
  if (name.startsWith(target) || compactName.startsWith(compactTarget)) return 2;
  if (name.includes(target) || compactName.includes(compactTarget)) return 3;
  const targetPhonetic = phoneticNameKey(target);
  const wordPhonetics = words.map((w) => phoneticNameKey(w));
  const targetWordPhonetics = targetWords.map((w) => phoneticNameKey(w));
  const allWordsPhonetic =
    targetWordPhonetics.length > 0 && targetWordPhonetics.every((tp) => wordPhonetics.some((wp) => wp === tp));
  if (
    phoneticNameKey(name) === targetPhonetic ||
    allWordsPhonetic ||
    wordPhonetics.some((p) => p === targetPhonetic)
  ) {
    return 4;
  }
  const maxDist = compactTarget.length >= 6 ? 2 : 1;
  if (
    compactTarget.length >= 3 &&
    (editDistance(compactName, compactTarget) <= maxDist ||
      words.some((w) => w.length >= 3 && editDistance(w, compactTarget) <= maxDist) ||
      wordPhonetics.some((p) => p.length >= 3 && editDistance(p, targetPhonetic) <= 1))
  ) {
    return 4;
  }
  return -1;
}

/** Merges saved quick contacts and Android device contacts with strict person-only scoring. */
export function lookupVoiceContacts(recipient: string): {
  matches: NativeContactMatch[];
  exactMatchOnly: boolean;
  permissionRequired: boolean;
} {
  const { voiceContacts, defaultCountryCode } = useAmmaStore.getState();
  const scored: Array<{ score: number; contact: NativeContactMatch }> = [];
  const seenPhones = new Set<string>();

  for (const saved of voiceContacts) {
    const score = matchScore(saved.name, recipient);
    if (score < 0) continue;
    const norm = normalizePhoneForWhatsApp(saved.phone, defaultCountryCode);
    if (norm.length < 7) continue;
    const key = `${saved.name.toLowerCase()}|${norm.slice(-10)}`;
    if (!seenPhones.has(key)) {
      seenPhones.add(key);
      scored.push({ score, contact: { name: saved.name, phone: saved.phone } });
    }
  }

  let permissionRequired = false;
  const nativeResult = findNativeContacts(recipient);
  if (nativeResult) {
    if (nativeResult.permissionRequired) {
      permissionRequired = true;
    } else if (nativeResult.ok) {
      for (const item of nativeResult.matches) {
        const score = matchScore(item.name, recipient);
        if (score < 0) continue;
        const norm = normalizePhoneForWhatsApp(item.phone, defaultCountryCode);
        if (norm.length < 7) continue;
        const key = `${item.name.toLowerCase()}|${norm.slice(-10)}`;
        if (!seenPhones.has(key)) {
          seenPhones.add(key);
          scored.push({ score, contact: item });
        }
      }
    }
  }

  scored.sort((a, b) => a.score - b.score || a.contact.name.localeCompare(b.contact.name));
  const bestScore = scored[0]?.score ?? -1;

  // Prefer exact full-name matches if present, otherwise exact word matches, otherwise partials.
  const filtered =
    bestScore === 0
      ? scored.filter((entry) => entry.score === 0)
      : bestScore === 1
        ? scored.filter((entry) => entry.score <= 1)
        : scored;

  return {
    matches: filtered.map((entry) => entry.contact),
    exactMatchOnly: filtered.length === 1 && bestScore <= 1,
    permissionRequired,
  };
}

/** Opens an external deep link, falling back to direct navigation when WebView blocks window.open. */
function openExternalLink(url: string): void {
  if (typeof window === 'undefined') return;
  if (isWebViewLike()) {
    window.location.assign(url);
    return;
  }
  const opened = typeof window.open === 'function' ? window.open(url, '_blank', 'noopener,noreferrer') : null;
  if (!opened && typeof window.location?.assign === 'function') {
    window.location.assign(url);
  }
}

/** Imports contacts from the native Android phonebook or Chrome's Contact Picker API into Quick Contacts. */
export async function importPhoneContactsToStore(): Promise<{ ok: boolean; added: number; message: string }> {
  const store = useAmmaStore.getState();
  const existing = new Set(
    store.voiceContacts.map(
      (c) => `${c.name.trim().toLowerCase()}|${normalizePhoneForWhatsApp(c.phone, store.defaultCountryCode).slice(-10)}`,
    ),
  );

  // 1. Native Android APK path
  const nativeList = listNativeContacts();
  if (nativeList) {
    if (nativeList.permissionRequired) {
      return { ok: false, added: 0, message: 'Allow Android Contacts access first, then tap Import again.' };
    }
    let added = 0;
    for (const item of nativeList.contacts) {
      const digits = normalizePhoneForWhatsApp(item.phone, store.defaultCountryCode);
      const key = `${item.name.trim().toLowerCase()}|${digits.slice(-10)}`;
      if (digits.length >= 7 && !existing.has(key)) {
        existing.add(key);
        store.addVoiceContact({ name: item.name, phone: item.phone });
        added += 1;
      }
    }
    return {
      ok: true,
      added,
      message: added > 0 ? `Imported ${added} phone contacts.` : 'Your phone contacts are already synced.',
    };
  }

  // 2. Chrome Android / WebView Contact Picker API path
  const contactsApi = (navigator as Navigator & {
    contacts?: { select: (props: string[], opts?: { multiple?: boolean }) => Promise<Array<{ name?: string[]; tel?: string[] }>> };
  }).contacts;
  if (contactsApi?.select) {
    try {
      const picked = await contactsApi.select(['name', 'tel'], { multiple: true });
      let added = 0;
      for (const entry of picked) {
        const name = entry.name?.[0]?.trim() || '';
        const phone = entry.tel?.[0]?.trim() || '';
        const digits = normalizePhoneForWhatsApp(phone, store.defaultCountryCode);
        const key = `${name.toLowerCase()}|${digits.slice(-10)}`;
        if (name && digits.length >= 7 && !existing.has(key)) {
          existing.add(key);
          store.addVoiceContact({ name, phone });
          added += 1;
        }
      }
      return {
        ok: true,
        added,
        message: added > 0 ? `Imported ${added} selected contacts.` : 'No new contacts were added.',
      };
    } catch {
      return { ok: false, added: 0, message: 'Contact selection was cancelled.' };
    }
  }

  return {
    ok: false,
    added: 0,
    message: 'Automatic contact picker is not supported in this browser/WebView. Use "Import .vcf contacts file" or add contacts below.',
  };
}

/** Parses standard vCard (.vcf) contact exports so Appilix/browser users can bulk-import phone contacts. */
export function parseVcfContacts(vcfText: string): NativeContactMatch[] {
  const unfolded = vcfText.replace(/\r\n[ \t]/g, '').replace(/\r/g, '\n');
  const cards = unfolded.split(/BEGIN:VCARD/i);
  const parsed: NativeContactMatch[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    if (!/END:VCARD/i.test(card)) continue;
    let name = '';
    const phones: string[] = [];
    for (const line of card.split('\n')) {
      const fnMatch = line.match(/^FN(?:;[^:]*)?:(.+)$/i);
      if (fnMatch && !name) {
        name = fnMatch[1].trim();
        continue;
      }
      if (!name) {
        const nMatch = line.match(/^N(?:;[^:]*)?:([^;]*);([^;]*)/i);
        if (nMatch) {
          name = `${nMatch[2].trim()} ${nMatch[1].trim()}`.trim();
        }
      }
      const telMatch = line.match(/^TEL(?:;[^:]*)?:(.+)$/i);
      if (telMatch) {
        const rawTel = telMatch[1].trim();
        if (rawTel.replace(/\D/g, '').length >= 7) phones.push(rawTel);
      }
    }
    if (!name || phones.length === 0) continue;
    for (const phone of phones) {
      const key = `${name.toLowerCase()}|${phone.replace(/\D/g, '').slice(-10)}`;
      if (!seen.has(key)) {
        seen.add(key);
        parsed.push({ name, phone });
      }
    }
  }
  return parsed;
}

/** Imports contacts from a user-selected .vcf file into Quick Contacts. */
export function importVcfTextToStore(vcfText: string): { added: number; message: string } {
  const store = useAmmaStore.getState();
  const entries = parseVcfContacts(vcfText);
  const existing = new Set(
    store.voiceContacts.map(
      (c) => `${c.name.trim().toLowerCase()}|${normalizePhoneForWhatsApp(c.phone, store.defaultCountryCode).slice(-10)}`,
    ),
  );
  let added = 0;
  for (const item of entries) {
    const digits = normalizePhoneForWhatsApp(item.phone, store.defaultCountryCode);
    const key = `${item.name.trim().toLowerCase()}|${digits.slice(-10)}`;
    if (digits.length >= 7 && !existing.has(key)) {
      existing.add(key);
      store.addVoiceContact({ name: item.name, phone: item.phone });
      added += 1;
    }
  }
  return {
    added,
    message:
      entries.length === 0
        ? 'No valid contacts with phone numbers were found in that .vcf file.'
        : added > 0
          ? `Imported ${added} contacts from .vcf file.`
          : 'All contacts from that .vcf file are already saved.',
  };
}

/** Returns merged, deduplicated contacts from saved Quick Contacts and Android Contacts (when permitted). */
export function getSelectableContacts(): {
  contacts: NativeContactMatch[];
  permissionRequired: boolean;
} {
  const { voiceContacts, defaultCountryCode } = useAmmaStore.getState();
  const seen = new Set<string>();
  const contacts: NativeContactMatch[] = [];

  const pushContact = (name: string, phone: string) => {
    const cleanName = name.trim();
    const digits = normalizePhoneForWhatsApp(phone, defaultCountryCode);
    if (!cleanName || digits.length < 7) return;
    const key = `${cleanName.toLowerCase()}|${digits.slice(-10)}`;
    if (!seen.has(key)) {
      seen.add(key);
      contacts.push({ name: cleanName, phone });
    }
  };

  for (const saved of voiceContacts) {
    pushContact(saved.name, saved.phone);
  }

  let permissionRequired = false;
  const nativeList = listNativeContacts();
  if (nativeList) {
    if (nativeList.permissionRequired) {
      permissionRequired = true;
    } else if (nativeList.ok) {
      for (const entry of nativeList.contacts) {
        pushContact(entry.name, entry.phone);
      }
    }
  }

  contacts.sort((a, b) => a.name.localeCompare(b.name));
  return { contacts, permissionRequired };
}

/**
 * Lets the user pick a single contact from Android's Contact Picker API (Chrome/Android)
 * or returns the in-app selectable contacts list for native Android / Appilix / browsers.
 */
export async function pickSingleContactFromDevice(): Promise<{
  ok: boolean;
  contact?: NativeContactMatch;
  contacts: NativeContactMatch[];
  permissionRequired?: boolean;
  cancelled?: boolean;
  message?: string;
}> {
  const { contacts, permissionRequired } = getSelectableContacts();
  const nativeBridge = nativeUsageBridge();

  if (nativeBridge?.getAllContacts) {
    return { ok: true, contacts, permissionRequired };
  }

  const contactsApi = (navigator as Navigator & {
    contacts?: {
      select: (props: string[], opts?: { multiple?: boolean }) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
    };
  }).contacts;

  if (contactsApi?.select) {
    try {
      const picked = await contactsApi.select(['name', 'tel'], { multiple: false });
      const first = picked[0];
      const name = first?.name?.[0]?.trim() || '';
      const phone = first?.tel?.[0]?.trim() || '';
      const store = useAmmaStore.getState();
      const digits = normalizePhoneForWhatsApp(phone, store.defaultCountryCode);
      if (name && digits.length >= 7) {
        const exists = store.voiceContacts.some(
          (c) =>
            c.name.trim().toLowerCase() === name.toLowerCase() &&
            normalizePhoneForWhatsApp(c.phone, store.defaultCountryCode).slice(-10) === digits.slice(-10),
        );
        if (!exists) store.addVoiceContact({ name, phone });
        return { ok: true, contact: { name, phone }, contacts };
      }
      if (!picked.length) {
        return { ok: false, cancelled: true, contacts, message: 'No contact selected.' };
      }
      return { ok: false, contacts, message: 'The selected contact does not have a valid phone number.' };
    } catch {
      return { ok: false, cancelled: true, contacts, message: 'Contact picker was closed.' };
    }
  }

  return { ok: true, contacts, permissionRequired: false };
}

/** Opens WhatsApp's own "Send to..." contact picker with the spoken message already typed. */
export function openWhatsAppContactPicker(message: string, app = 'WhatsApp'): VoiceCommandResult {
  const command: ParsedVoiceCommand = {
    type: 'send_message',
    app,
    recipient: 'Choose in WhatsApp',
    message,
    raw: `Open WhatsApp with "${message}"`,
  };
  const nativeBridge = nativeUsageBridge();
  if (nativeBridge?.openWhatsAppChat) {
    const res = openNativeWhatsAppChat('', message);
    if (res?.ok) {
      return {
        status: 'executed',
        command,
        spokenReply: 'Opening WhatsApp. Select the person in WhatsApp and tap Send.',
        detail: message
          ? `Opened WhatsApp contact picker with "${message}" ready—select the person in WhatsApp and tap Send.`
          : 'Opened WhatsApp.',
      };
    }
    return {
      status: 'error',
      command,
      spokenReply: res?.error || 'Could not open WhatsApp on this phone.',
      detail: res?.error || 'Could not open WhatsApp on this phone.',
    };
  }

  const url = message ? `https://wa.me/?text=${encodeURIComponent(message)}` : 'https://wa.me/';
  openExternalLink(url);
  return {
    status: 'executed',
    command,
    openedUrl: url,
    spokenReply: 'Opening WhatsApp. Select the person in WhatsApp and tap Send.',
    detail: message
      ? `Opened WhatsApp with "${message}" ready—choose the contact inside WhatsApp and tap Send.`
      : 'Opened WhatsApp.',
  };
}

/** Opens the requested messaging app pre-filled for the exact chosen contact only. */
export function launchMessageToContact(
  contact: NativeContactMatch,
  message: string,
  app = 'WhatsApp',
): VoiceCommandResult {
  const { defaultCountryCode } = useAmmaStore.getState();
  const digits = normalizePhoneForWhatsApp(contact.phone, defaultCountryCode);
  const command: ParsedVoiceCommand = {
    type: 'send_message',
    app,
    recipient: contact.name,
    message,
    raw: `Send "${message}" to ${contact.name} on ${app}`,
  };

  if ((isSmsApp(app) || isWhatsAppApp(app)) && digits.length < 7) {
    return {
      status: 'error',
      command,
      spokenReply: `${contact.name}'s saved phone number looks incomplete.`,
      detail: `Update the phone number for ${contact.name} (found "${contact.phone}").`,
    };
  }

  const nativeBridge = nativeUsageBridge();

  if (isSmsApp(app)) {
    if (nativeBridge?.openSmsChat) {
      const res = openNativeSmsChat(digits, message);
      if (res?.ok) {
        return {
          status: 'executed',
          command,
          spokenReply: `Opening Messages for ${contact.name}. Tap Send to deliver your message.`,
          detail: `Opened SMS composer for ${contact.name} (${contact.phone}) with message: "${message}".`,
        };
      }
      return {
        status: 'error',
        command,
        spokenReply: res?.error || 'Could not open Messages on this phone.',
        detail: res?.error || 'Could not open Messages on this phone.',
      };
    }
    const smsUrl = message ? `sms:${digits}?body=${encodeURIComponent(message)}` : `sms:${digits}`;
    openExternalLink(smsUrl);
    return {
      status: 'executed',
      command,
      openedUrl: smsUrl,
      spokenReply: `Opening Messages for ${contact.name}.`,
      detail: `Opened SMS link for ${contact.name} (${contact.phone})${message ? ` with message: "${message}"` : ''}.`,
    };
  }

  if (isWhatsAppApp(app)) {
    if (nativeBridge?.openWhatsAppChat) {
      const res = openNativeWhatsAppChat(digits, message);
      if (res?.ok) {
        return {
          status: 'executed',
          command,
          spokenReply: message
            ? `Opening WhatsApp chat with ${contact.name} only. Tap Send to deliver your message.`
            : `Opening WhatsApp chat with ${contact.name}.`,
          detail: `Opened WhatsApp chat for ${contact.name} (${contact.phone})${message ? ` with message: "${message}"` : ''}.`,
        };
      }
      return {
        status: 'error',
        command,
        spokenReply: res?.error || 'Could not open WhatsApp on this phone.',
        detail: res?.error || 'Could not open WhatsApp on this phone.',
      };
    }

    const url = message
      ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/${digits}`;
    openExternalLink(url);
    return {
      status: 'executed',
      command,
      openedUrl: url,
      spokenReply: message
        ? `Opening WhatsApp chat with ${contact.name} only. Tap Send in WhatsApp to deliver your message.`
        : `Opening WhatsApp chat with ${contact.name}.`,
      detail: `Opened WhatsApp link for ${contact.name} (${contact.phone})${message ? ` with message: "${message}"` : ''}.`,
    };
  }

  // Other messaging apps (Telegram, Instagram, Gmail, etc.)
  if (nativeBridge?.shareTextToApp) {
    const res = shareNativeTextToApp(app, message);
    if (res?.ok) {
      const label = res.appLabel || app;
      return {
        status: 'executed',
        command,
        spokenReply:
          res.mode === 'share'
            ? `Opening ${label} with your message. Pick ${contact.name} in ${label} to send.`
            : `Opening ${label}. ${label} does not allow outside apps to pre-select ${contact.name}.`,
        detail:
          res.mode === 'share'
            ? `Opened ${label} with "${message}" ready—select ${contact.name} (${contact.phone}) inside ${label}.`
            : `Launched ${label}. Android does not allow external apps to pre-fill a specific recipient in ${label}.`,
      };
    }
    return {
      status: 'not_found',
      command,
      spokenReply: res?.error || `Could not find ${app} on this phone.`,
      detail: res?.error || `Could not find ${app} on this phone.`,
    };
  }

  return {
    status: 'browser_limited',
    command,
    spokenReply: `Sending via ${app} requires the GodsI Android app.`,
    detail: `Browser security only supports WhatsApp (wa.me) and SMS links directly. Use the Android app for ${app}.`,
  };
}

/** Backwards-compatible helper for launching WhatsApp to a selected contact. */
export function launchWhatsAppToContact(contact: NativeContactMatch, message: string): VoiceCommandResult {
  return launchMessageToContact(contact, message, 'WhatsApp');
}

/** Executes a spoken or typed voice command for opening apps or messaging a specific person. */
export async function executeVoiceCommand(transcript: string): Promise<VoiceCommandResult> {
  const command = parseVoiceCommand(transcript);
  if (!command) {
    return {
      status: 'unrecognized',
      command: null,
      spokenReply: 'I did not recognize that command. Say an app name to open it, or say send a message to a contact name.',
      detail: 'Could not recognize an app-launch or message command from that phrase.',
    };
  }

  if (command.type === 'open_app') {
    const bridge = nativeUsageBridge();
    const native = openNativeApp(command.appName);
    if (native) {
      if (native.ok) {
        const label = native.appLabel || command.appName;
        return {
          status: 'executed',
          command,
          spokenReply: `Opening ${label}.`,
          detail: `Launched ${label}${native.packageName ? ` (${native.packageName})` : ''}.`,
        };
      }
      return {
        status: 'not_found',
        command,
        spokenReply: native.error || `I could not find ${command.appName} on this phone.`,
        detail: native.error || `No installed app matched "${command.appName}".`,
      };
    }

    if (bridge && !bridge.openAppByName) {
      return {
        status: 'error',
        command,
        spokenReply: 'Please rebuild and reinstall the Android app in Android Studio to update native voice actions.',
        detail: 'Running inside an older Android APK build that does not include native app launching yet. Rebuild in Android Studio.',
      };
    }

    const lower = command.appName.toLowerCase();
    if (lower === 'whatsapp' || lower === 'whats app') {
      const url = 'https://web.whatsapp.com';
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      return {
        status: 'executed',
        command,
        openedUrl: url,
        spokenReply: 'Opening WhatsApp Web.',
        detail: 'Browsers cannot launch installed phone apps directly, so WhatsApp Web was opened instead.',
      };
    }

    return {
      status: 'browser_limited',
      command,
      spokenReply: `Opening ${command.appName} directly requires the GodsI Android app.`,
      detail: `Browser security blocks launching installed apps like "${command.appName}". Run this inside the Android app to launch it automatically.`,
    };
  }

  // send_message: strictly target ONLY the spoken person
  const directDigits = normalizePhoneForWhatsApp(command.recipient, useAmmaStore.getState().defaultCountryCode);
  if (/^[+\d\s()-]{7,}$/.test(command.recipient) && directDigits.length >= 7) {
    return launchMessageToContact({ name: command.recipient, phone: command.recipient }, command.message, command.app);
  }

  if (!isWhatsAppApp(command.app) && !isSmsApp(command.app)) {
    const { matches } = lookupVoiceContacts(command.recipient);
    const chosen = matches[0] || { name: command.recipient, phone: 'not required' };
    return launchMessageToContact(chosen, command.message, command.app);
  }

  const { matches, exactMatchOnly, permissionRequired } = lookupVoiceContacts(command.recipient);
  if (exactMatchOnly && matches.length === 1) {
    return launchMessageToContact(matches[0], command.message, command.app);
  }
  if (matches.length >= 1) {
    return {
      status: 'needs_selection',
      command,
      candidates: matches,
      spokenReply:
        matches.length === 1
          ? `Did you mean ${matches[0].name}? Tap to confirm so I only send to the right person.`
          : `I found ${matches.length} contacts matching ${command.recipient}. Tap the exact person you want to message.`,
      detail: `Confirm the exact recipient for "${command.recipient}" below so the message is never sent to someone else.`,
    };
  }
  if (permissionRequired) {
    return {
      status: 'needs_contacts_permission',
      command,
      spokenReply: `Allow Contacts access or add ${command.recipient} to Quick Contacts so I only message ${command.recipient}.`,
      detail: `Android Contacts permission is needed to find "${command.recipient}", or save them under Quick Contacts below.`,
    };
  }

  const hasNativeContacts = Boolean(nativeUsageBridge()?.findContacts);
  return {
    status: 'not_found',
    command,
    spokenReply: `I recognized the name ${command.recipient}, but I do not have their phone number yet.`,
    detail: hasNativeContacts
      ? `No phone contact matched "${command.recipient}". Enter their number below once to save & open ${command.app}.`
      : `Recognized "${command.recipient}", but ${isWebViewLike() ? 'an Appilix/WebView APK' : 'a browser'} cannot read your phone's Contacts automatically. Enter their number below once (or import a .vcf file) to open ${command.app}.`,
  };
}
