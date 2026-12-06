import type { ClassEntry } from '../state/store';
import { useAmmaStore } from '../state/store';
import { localDb } from './offlineDb';
import { playAmmaVoice } from './ammaVoice';
import { checkClassPresence } from './geo';
import { recordClassAttendance } from './attendance';

export type ClassOutsideAlertDetail = {
  subject: string;
  venue: string;
  body: string;
  target: 'class' | 'college';
};

export function normalizeHHMM(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return value.trim();
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function findActiveClassNow(classes: ClassEntry[], now = new Date()): ClassEntry | undefined {
  const weekday = (now.getDay() + 6) % 7;
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return classes.find((item) => {
    if (item.weekday !== weekday) return false;
    const start = normalizeHHMM(item.start);
    const end = normalizeHHMM(item.end);
    return start <= nowTime && end >= nowTime;
  });
}

function buildOutsideClassMessage(item: ClassEntry, target: 'class' | 'college', language: string, name: string): string {
  const venue = item.room || (target === 'class' ? 'your saved class location' : 'your college classroom');
  if (language === 'te') {
    return `${name}, మీరు ఇప్పుడు కాలేజీ ప్రాంతం బయట ఉన్నారు. ${item.subject} క్లాస్ ${venue} వద్ద జరుగుతోంది. దయచేసి వెంటనే వెళ్లి క్లాస్‌కు హాజరవండి.`;
  }
  if (language === 'hi') {
    return `${name}, आप अभी कॉलेज क्षेत्र से बाहर हैं। ${item.subject} की क्लास ${venue} में चल रही है। कृपया अभी जाकर क्लास अटेंड करें।`;
  }
  if (language === 'tenglish') {
    return `${name}, meeru ippudu college area bayata unnaru. ${item.subject} class ${venue} lo jarugutondi. Dayachesi velli class attend avvandi.`;
  }
  const area = target === 'class' ? 'your saved class location' : 'your saved college area';
  return `${name}, you are outside ${area}. ${item.subject} is scheduled now at ${venue}. Please go and attend the class.`;
}

export async function alertClassWhileOutside(
  item: ClassEntry,
  source: 'class_time' | 'live_geofence',
  target: 'class' | 'college' = 'college',
  options?: { force?: boolean },
) {
  const date = new Date();
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const id = `class-outside-${item.id}-${day}`;
  const state = useAmmaStore.getState();
  const name = state.profile.name.trim() || 'kanna';
  const venue = item.room || 'the saved class location';
  const body = buildOutsideClassMessage(item, target, state.profile.language, name);

  if (!options?.force) {
    const claimed = await localDb.transaction('rw', localDb.events, async () => {
      if (await localDb.events.get(id)) return false;
      await localDb.events.add({
        id,
        type: 'class_outside_alert',
        state: 'confirmed_outside',
        at: Date.now(),
        reason: source,
        details: item.id,
      });
      return true;
    });
    if (!claimed) return true;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<ClassOutsideAlertDetail>('amma-class-alert', {
        detail: { subject: item.subject, venue, body, target },
      }),
    );
  }

  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      const notificationOptions = {
        body,
        icon: '/icon.svg',
        badge: '/icon.svg',
        tag: id,
        requireInteraction: true,
        data: { route: '/timetable', classId: item.id },
      };
      if (registration?.active) await registration.showNotification('Amma: attend your class', notificationOptions);
      else new Notification('Amma: attend your class', { body, icon: '/icon.svg', tag: id, requireInteraction: true });
    } catch {
      /* Keep the on-device alert log if browser notifications are unavailable. */
    }
  }

  if ((state.profile.autoSpeakReminders || options?.force) && document.visibilityState === 'visible') {
    await playAmmaVoice(body, state.profile.language, 'other');
  }
  return true;
}

export async function isClassAttendanceRecordedToday(item: ClassEntry, now = new Date()): Promise<boolean> {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const [session, event] = await Promise.all([
    localDb.attendanceSessions.get(`attendance-class-${item.id}-${day}`),
    localDb.events.get(`attendance-class-${item.id}-${day}`),
  ]);
  return Boolean(session || event);
}

export async function finalizeEndedClassesToday(now = new Date()): Promise<number> {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const state = useAmmaStore.getState();
  if (!state.locationEnabled || state.sickModeUntil > Date.now() || state.collegeHolidays.includes(day)) {
    return 0;
  }
  const weekday = (now.getDay() + 6) % 7;
  if (weekday > 5) return 0; // Monday (0) to Saturday (5) only
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  let markedAbsent = 0;

  for (const item of state.classes) {
    if (item.weekday !== weekday) continue;
    if (normalizeHHMM(item.end) >= nowTime) continue;
    if (await isClassAttendanceRecordedToday(item, now)) continue;
    const confirmedOutside = await localDb.events.get(`class-outside-${item.id}-${day}`);
    if (!confirmedOutside) continue;
    const added = await recordClassAttendance(item, 'location', day, 'absent');
    if (added) {
      markedAbsent += 1;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('amma-class-absent', {
            detail: {
              subject: item.subject,
              message: `${item.subject} marked absent — live location stayed outside college during class.`,
            },
          }),
        );
      }
    }
  }
  return markedAbsent;
}

export async function checkActiveClassLocationNow(options?: { forceAlert?: boolean }): Promise<{
  status: 'no_class' | 'inside' | 'outside' | 'uncertain' | 'no_pin';
  subject?: string;
  distanceM?: number | null;
  message: string;
}> {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const state = useAmmaStore.getState();
  if (state.sickModeUntil > Date.now() || state.collegeHolidays.includes(today)) {
    return { status: 'no_class', message: 'Class checks are paused for a holiday or sick mode today.' };
  }
  const currentClass = findActiveClassNow(state.classes, now);
  if (!currentClass) {
    return { status: 'no_class', message: 'No class is scheduled right now.' };
  }
  try {
    const place = await checkClassPresence(currentClass);
    if (place.inside === false && place.confidence === 'confirmed') {
      await alertClassWhileOutside(currentClass, 'class_time', place.target, { force: options?.forceAlert });
      return {
        status: 'outside',
        subject: currentClass.subject,
        distanceM: place.distanceM,
        message: `You are outside your saved ${place.target} area during ${currentClass.subject}. Notification and voice alert triggered.`,
      };
    }
    if (place.inside === true && place.confidence === 'confirmed') {
      const newlyRecorded = await recordClassAttendance(currentClass, 'location');
      if (newlyRecorded && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('amma-class-present', {
            detail: {
              subject: currentClass.subject,
              message: `You are at your ${place.target} location — ${currentClass.subject} marked present.`,
            },
          }),
        );
      }
      return {
        status: 'inside',
        subject: currentClass.subject,
        distanceM: place.distanceM,
        message: `You are inside your saved ${place.target} area for ${currentClass.subject}.`,
      };
    }
    return {
      status: 'uncertain',
      subject: currentClass.subject,
      distanceM: place.distanceM,
      message: 'GPS signal is uncertain right now. Move near an open window or wait a moment.',
    };
  } catch (error) {
    return {
      status: 'no_pin',
      subject: currentClass.subject,
      message: error instanceof Error ? error.message : 'Set your college location first.',
    };
  }
}
