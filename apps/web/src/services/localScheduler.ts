import { advance, type EscalationEvent } from '@amma/engine';
import { localDb } from './offlineDb';
import { auth } from './firebase';
import { useAmmaStore } from '../state/store';
import { playAmmaVoice } from './ammaVoice';
import { checkClassPresence } from './geo';
import {
  alertClassWhileOutside,
  checkActiveClassLocationNow,
  finalizeEndedClassesToday,
  findActiveClassNow,
  isClassAttendanceRecordedToday,
  normalizeHHMM,
} from './classLocationAlerts';
import { recordClassAttendance } from './attendance';

let timer: number | undefined;
let exactClassTimer: number | undefined;
let ticking = false;
let lastActiveClassCheckAt = 0;
let lastCheckedClassKey = '';

export function startLocalScheduler() {
  if (timer) window.clearInterval(timer);
  if (exactClassTimer) window.clearTimeout(exactClassTimer);
  void tick();
  armNextClassTimer();
  timer = window.setInterval(() => void tick(), 10_000);
  const unsubscribe = useAmmaStore.subscribe((state, prev) => {
    if (state.classes !== prev.classes || state.locationEnabled !== prev.locationEnabled) {
      armNextClassTimer();
      if (state.locationEnabled) {
        lastCheckedClassKey = '';
        void checkActiveClassIfNeeded();
      }
    }
  });
  return () => {
    unsubscribe();
    if (timer) window.clearInterval(timer);
    if (exactClassTimer) window.clearTimeout(exactClassTimer);
    timer = undefined;
    exactClassTimer = undefined;
  };
}

function armNextClassTimer() {
  if (exactClassTimer) window.clearTimeout(exactClassTimer);
  exactClassTimer = undefined;
  const state = useAmmaStore.getState();
  if (!state.locationEnabled) return;
  const now = new Date();
  const weekday = (now.getDay() + 6) % 7;
  if (weekday > 5) return;
  const candidates = state.classes
    .filter((item) => item.weekday === weekday)
    .flatMap((item) => [normalizeHHMM(item.start), normalizeHHMM(item.end)])
    .map((hhmm) => {
      const [h, m] = hhmm.split(':').map(Number);
      const boundary = new Date(now);
      boundary.setHours(h, m, 0, 0);
      return boundary.getTime();
    })
    .filter((ms) => ms > Date.now())
    .sort((a, b) => a - b);
  const nextMs = candidates[0];
  if (!nextMs) return;
  const delay = Math.min(nextMs - Date.now() + 200, 12 * 60 * 60_000);
  exactClassTimer = window.setTimeout(() => {
    void tick();
    armNextClassTimer();
  }, delay);
}

export async function checkActiveClassIfNeeded() {
  const state = useAmmaStore.getState();
  if (!state.locationEnabled || state.sickModeUntil > Date.now()) return;
  const now = new Date();
  await finalizeEndedClassesToday(now).catch(() => 0);
  const activeClass = findActiveClassNow(state.classes, now);
  if (!activeClass) return;
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const classKey = `${activeClass.id}:${day}`;
  if (await isClassAttendanceRecordedToday(activeClass, now)) {
    lastCheckedClassKey = classKey;
    return;
  }
  const isNewWindow = lastCheckedClassKey !== classKey;
  if (!isNewWindow && Date.now() - lastActiveClassCheckAt < 30_000) return;
  lastCheckedClassKey = classKey;
  lastActiveClassCheckAt = Date.now();
  await checkActiveClassLocationNow().catch(() => undefined);
}

async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    await deliverDue();
  } finally {
    ticking = false;
  }
}

async function deliverDue() {
  const state = useAmmaStore.getState();
  const notificationsAllowed = 'Notification' in window && Notification.permission === 'granted';
  const remotePushActive = Boolean(
    auth?.currentUser &&
      navigator.onLine &&
      localStorage.getItem('amma-web-push-enabled') === 'true' &&
      localStorage.getItem('amma-server-push-scheduled') === 'true',
  );
  if (state.sickModeUntil > Date.now()) return;

  await checkActiveClassIfNeeded();

  if (!notificationsAllowed && !state.locationEnabled) return;
  const now = Date.now();
  const due = await localDb.reminders.where('status').equals('scheduled').and((x) => x.nextAt <= now).toArray();
  for (const record of due) {
    if ((!notificationsAllowed || remotePushActive) && record.type !== 'class') continue;
    if (remotePushActive && record.type === 'class' && !state.locationEnabled) continue;
    if (now >= record.expiresAt) {
      await localDb.reminders.update(record.id, { status: 'expired', state: 'IDLE' });
      continue;
    }
    const event: EscalationEvent = {
      id: record.id,
      type: record.type,
      triggerAt: record.triggerAt,
      expiresAt: record.expiresAt,
      maxAttempts: record.stepsAt?.length || 3,
      intervalMs: 300_000,
      snoozes: record.snoozes,
      maxSnoozes: 2,
      attempt: record.attempt,
      state: record.state as EscalationEvent['state'],
      nextAt: record.nextAt,
    };
    const transition = advance(event, now);
    if (!transition.changed) continue;
    if (transition.event.state === 'IDLE') {
      await localDb.reminders.update(record.id, { status: 'sent', state: 'IDLE' });
      continue;
    }
    const index = transition.event.attempt - 1;
    const profile = useAmmaStore.getState().profile;
    const body = record.messages?.[index] || record.pushText;
    const title = record.type === 'class' ? 'Class reminder' : 'GodsI AI';
    let outsideAlertHandled = false;
    if (record.type === 'class' && state.locationEnabled) {
      try {
        const item = state.classes.find((entry) => record.id.startsWith(`class-${entry.id}-`));
        const place = item ? await checkClassPresence(item) : null;
        if (place?.inside === false && place.confidence === 'confirmed' && item) {
          outsideAlertHandled = await alertClassWhileOutside(item, 'class_time', place.target);
        }
        if (place?.inside === true && place.confidence === 'confirmed' && item) {
          await recordClassAttendance(item, 'location');
        }
      } catch {
        /* Missing or uncertain location must never be reported as outside or present. */
      }
    }
    if (!outsideAlertHandled && !remotePushActive) {
      if (notificationsAllowed) {
        try {
          const route =
            record.type === 'wake'
              ? '/alarm'
              : record.type === 'class'
                ? '/timetable'
                : record.type === 'care'
                  ? '/care'
                  : record.type === 'daily'
                    ? '/reminders'
                    : '/calling';
          const registration = await navigator.serviceWorker?.getRegistration();
          const options = {
            body,
            icon: '/icon.svg',
            badge: '/icon.svg',
            tag: record.id,
            requireInteraction: true,
            data: { route, reminderId: record.id },
            actions: [
              { action: 'acknowledge', title: 'I am up' },
              { action: 'snooze', title: 'Snooze' },
            ],
          } as NotificationOptions & { actions: { action: string; title: string }[] };
          if (registration?.active) await registration.showNotification(title, options);
          else new Notification(title, { body, icon: '/icon.svg', tag: record.id, requireInteraction: true });
        } catch {
          /* Notification permission can be revoked between checks. */
        }
      }
      if (profile.autoSpeakReminders && document.visibilityState === 'visible') {
        const voiceEvent = record.type === 'wake' ? 'wake' : record.type === 'leave_college' ? 'leave' : 'other';
        const result = await playAmmaVoice(body, profile.language, voiceEvent);
        if (result.spoken) {
          await localDb.events.add({
            id: crypto.randomUUID(),
            type: 'reminder_spoken',
            state: transition.event.state,
            at: Date.now(),
            reason: 'speech_synthesis',
            details: record.id,
          });
        }
      }
    }
    const steps = record.stepsAt || [];
    const nextTime = steps[transition.event.attempt];
    await localDb.reminders.update(record.id, {
      attempt: transition.event.attempt,
      state: transition.event.state,
      nextAt: nextTime && nextTime > now ? nextTime : now + 300_000,
      status: 'scheduled',
    });
    await localDb.events.add({
      id: crypto.randomUUID(),
      type: 'reminder_sent',
      state: transition.event.state,
      at: now,
      reason: 'local_scheduler',
      details: record.id,
    });
  }
}
