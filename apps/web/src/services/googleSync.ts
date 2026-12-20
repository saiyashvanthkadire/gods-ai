import { httpsCallable } from 'firebase/functions';
import type { GmailCandidate } from '../state/store';
import { auth, functions } from './firebase';

export type ClassroomSyncItem = { title: string; due: string; course: string };

const EMAIL_SENDER_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$|^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i;

function extractAddress(value: string): string {
  const match = value.match(/<([^>]+)>/);
  return (match?.[1] || value).trim();
}

function validSender(value: string): boolean {
  return value.length <= 140 && EMAIL_SENDER_RE.test(value);
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function formatLocalYmd(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Classifies a college email subject/snippet and extracts any due date. */
export function extractEmailTask(
  subject: string,
  snippet: string,
): { type: string; dueDate: string | null; confidence: number } | null {
  const text = `${subject} ${snippet}`.toLowerCase();
  const type =
    text.includes('exam') || text.includes('test') || text.includes('quiz') || text.includes('viva')
      ? 'Exam'
      : text.includes('holiday') || text.includes('cancelled')
        ? 'Notice'
        : text.includes('assignment') ||
            text.includes('submit') ||
            text.includes('submission') ||
            text.includes('homework') ||
            text.includes('project') ||
            text.includes('lab') ||
            text.includes('deadline') ||
            text.includes('task') ||
            text.includes('due')
          ? 'Assignment'
          : text.includes('class') || text.includes('lecture') || text.includes('syllabus')
            ? 'Class update'
            : '';
  if (!type) return null;

  let dueDate: string | null = null;
  const iso = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  const slash = text.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  const dayMonth = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*(20\d{2}))?\b/);
  const monthDay = text.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(20\d{2}))?\b/);

  if (iso) {
    dueDate = `${iso[1]}-${String(+iso[2]).padStart(2, '0')}-${String(+iso[3]).padStart(2, '0')}`;
  } else if (dayMonth) {
    const year = dayMonth[3] ? Number(dayMonth[3]) : new Date().getFullYear();
    const month = MONTHS[dayMonth[2]];
    const day = Number(dayMonth[1]);
    const date = new Date(year, month - 1, day);
    if (date.getMonth() === month - 1 && date.getDate() === day) dueDate = formatLocalYmd(date);
  } else if (monthDay) {
    const year = monthDay[3] ? Number(monthDay[3]) : new Date().getFullYear();
    const month = MONTHS[monthDay[1]];
    const day = Number(monthDay[2]);
    const date = new Date(year, month - 1, day);
    if (date.getMonth() === month - 1 && date.getDate() === day) dueDate = formatLocalYmd(date);
  } else if (slash) {
    const year = slash[3]
      ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3])
      : new Date().getFullYear();
    const month = Number(slash[2]);
    const day = Number(slash[1]);
    const date = new Date(year, month - 1, day);
    if (date.getMonth() === month - 1 && date.getDate() === day) {
      dueDate = formatLocalYmd(date);
    }
  } else if (/\btomorrow\b/.test(text)) {
    dueDate = formatLocalYmd(new Date(Date.now() + 86_400_000));
  } else if (/\btoday\b/.test(text)) {
    dueDate = formatLocalYmd(new Date());
  }
  return { type, dueDate, confidence: dueDate ? 0.82 : 0.6 };
}

function shouldTryCloudFunction(): boolean {
  return Boolean(functions && auth?.currentUser && import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY);
}

/** Scans Gmail via Cloud Function when available, otherwise directly via Gmail REST API with the OAuth token. */
export async function scanGmailInboxWithFallback(
  accessToken: string,
  senderAllowList: string,
): Promise<{ items: GmailCandidate[]; checked: number }> {
  const senders = senderAllowList
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(validSender)
    .slice(0, 20);

  if (shouldTryCloudFunction() && senders.length > 0 && functions) {
    try {
      const callable = httpsCallable<
        { accessToken: string; senders: string[] },
        { items: GmailCandidate[]; checked: number }
      >(functions, 'scanGmailInbox');
      const result = await callable({ accessToken, senders });
      return result.data;
    } catch {
      /* Fall back to direct read-only Gmail API call using the session token. */
    }
  }

  const q =
    senders.length > 0
      ? `newer_than:30d {${senders.map((v) => `from:${v.includes('@') ? v : `@${v}`}`).join(' OR ')}}`
      : 'newer_than:30d (exam OR assignment OR deadline OR submit OR syllabus OR lecture OR holiday OR quiz OR project OR viva OR lab OR due OR test OR task)';

  const listResponse = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=25&q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!listResponse.ok) {
    let apiDetail = '';
    try {
      const errBody = (await listResponse.json()) as { error?: { message?: string } };
      apiDetail = errBody.error?.message ? ` (${errBody.error.message})` : '';
    } catch {
      /* Ignore non-JSON error bodies. */
    }
    if (listResponse.status === 401) {
      throw new Error('Google session expired. Tap Disconnect and Connect Gmail again.');
    }
    throw new Error(
      `Gmail could not be read (${listResponse.status})${apiDetail}. Make sure Gmail API is enabled and reconnect read-only access.`,
    );
  }
  const list = (await listResponse.json()) as { messages?: { id: string }[] };
  const items: GmailCandidate[] = [];

  for (const entry of (list.messages || []).slice(0, 25)) {
    const response = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(entry.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!response.ok) continue;
    const message = (await response.json()) as {
      snippet?: string;
      payload?: { headers?: { name: string; value: string }[] };
    };
    const headers = message.payload?.headers || [];
    const get = (name: string) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
    const sender = extractAddress(get('From')).toLowerCase();
    if (
      senders.length > 0 &&
      !senders.some((allowed) => sender === allowed || (!allowed.includes('@') && sender.endsWith(`@${allowed}`)))
    ) {
      continue;
    }
    const subject = get('Subject').trim().slice(0, 180);
    if (!subject) continue;
    const extracted = extractEmailTask(subject, (message.snippet || '').trim().slice(0, 300));
    if (!extracted) continue;
    items.push({
      id: entry.id,
      sender,
      subject,
      type: extracted.type,
      dueDate: extracted.dueDate,
      confidence: extracted.confidence,
      sourceUrl: `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(entry.id)}`,
      state: 'pending',
    });
  }

  return { items, checked: list.messages?.length || 0 };
}

/** Syncs Google Classroom coursework & Calendar events via Cloud Function or directly via Google REST APIs. */
export async function syncClassroomWithFallback(accessToken: string): Promise<{ items: ClassroomSyncItem[] }> {
  if (shouldTryCloudFunction() && functions) {
    try {
      const call = httpsCallable<{ accessToken: string }, { items: ClassroomSyncItem[] }>(
        functions,
        'syncClassroom',
      );
      const result = await call({ accessToken });
      return result.data;
    } catch {
      /* Fall back to direct read-only Google Classroom / Calendar API calls. */
    }
  }

  const items: ClassroomSyncItem[] = [];
  const courseResponse = await fetch('https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=100', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (courseResponse.ok) {
    const courses = ((await courseResponse.json()) as { courses?: { id: string; name: string }[] }).courses || [];
    for (const course of courses.slice(0, 30)) {
      const res = await fetch(
        `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(course.id)}/courseWork?courseWorkStates=PUBLISHED&pageSize=100`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!res.ok) continue;
      const body = (await res.json()) as {
        courseWork?: { title: string; dueDate?: { year: number; month: number; day: number } }[];
      };
      for (const work of body.courseWork || []) {
        if (!work.dueDate) continue;
        const due = `${work.dueDate.year}-${String(work.dueDate.month).padStart(2, '0')}-${String(work.dueDate.day).padStart(2, '0')}`;
        items.push({ title: work.title.slice(0, 150), due, course: course.name.slice(0, 100) });
      }
    }
  }

  const timeMin = new Date().toISOString();
  const timeMax = new Date(Date.now() + 120 * 86400000).toISOString();
  const calResponse = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=100&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (calResponse.ok) {
    const calendar = (await calResponse.json()) as {
      items?: { summary?: string; start?: { date?: string; dateTime?: string }; status?: string }[];
    };
    for (const event of calendar.items || []) {
      if (!event.summary || event.status === 'cancelled') continue;
      const due = (event.start?.date || event.start?.dateTime || '').slice(0, 10);
      if (due) items.push({ title: event.summary.slice(0, 150), due, course: 'Google Calendar' });
    }
  }

  if (!courseResponse.ok && !calResponse.ok) {
    throw new Error('Could not access Google Classroom or Calendar. Check that the APIs are enabled and permissions were granted.');
  }

  return { items: items.slice(0, 100) };
}
