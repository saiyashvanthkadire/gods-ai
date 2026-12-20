import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, onSnapshot, writeBatch } from 'firebase/firestore';
import { auth, firestore } from './firebase';
import {
  useAmmaStore,
  type CareItem,
  type ClassEntry,
  type DailyReminder,
  type GmailCandidate,
  type TaskEntry,
} from '../state/store';
import { localDb, queueSync, type AttendanceSession } from './offlineDb';

export type CloudSyncState = {
  status: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  lastSyncedAt: number | null;
  error?: string;
};

let user: User | null = null;
let timer: number | undefined;
let applyingRemote = false;
let liveUnsubscribers: (() => void)[] = [];
let syncState: CloudSyncState = { status: 'idle', lastSyncedAt: null };
const syncListeners = new Set<(state: CloudSyncState) => void>();

function emitSyncState(next: CloudSyncState) {
  syncState = next;
  for (const listener of syncListeners) listener(syncState);
}

export function getCloudSyncStatus(): CloudSyncState {
  return syncState;
}

export function subscribeCloudSync(listener: (state: CloudSyncState) => void): () => void {
  syncListeners.add(listener);
  listener(syncState);
  return () => {
    syncListeners.delete(listener);
  };
}

export async function syncNow(): Promise<void> {
  await flush();
}

export function startCloudSync() {
  if (!auth || !firestore) return () => {};

  const unsubscribeAuth = onAuthStateChanged(auth, (next) => {
    liveUnsubscribers.forEach((fn) => fn());
    liveUnsubscribers = [];
    user = next;
    if (user) {
      void hydrateAndListen(user);
    } else {
      emitSyncState({ status: 'idle', lastSyncedAt: null });
    }
  });

  const scheduleFlush = () => {
    if (!user || applyingRemote) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), 900);
  };

  const unsubscribeStore = useAmmaStore.subscribe(scheduleFlush);
  const onOnline = () => {
    if (user) void flush();
  };
  const onSessionChange = () => scheduleFlush();

  window.addEventListener('online', onOnline);
  window.addEventListener('amma-class-present', onSessionChange);
  window.addEventListener('amma-class-absent', onSessionChange);
  window.addEventListener('amma-attendance-changed', onSessionChange);

  return () => {
    unsubscribeAuth();
    unsubscribeStore();
    liveUnsubscribers.forEach((fn) => fn());
    liveUnsubscribers = [];
    window.removeEventListener('online', onOnline);
    window.removeEventListener('amma-class-present', onSessionChange);
    window.removeEventListener('amma-class-absent', onSessionChange);
    window.removeEventListener('amma-attendance-changed', onSessionChange);
    user = null;
    window.clearTimeout(timer);
  };
}

async function hydrateAndListen(active: User) {
  if (!firestore) return;
  emitSyncState({ ...syncState, status: 'syncing', error: undefined });
  try {
    const root = `users/${active.uid}`;
    const settingsRef = doc(firestore, `${root}/settings/main`);
    const [settings, classSnap, attendanceSnap, taskSnap, sessionSnap] = await Promise.all([
      getDoc(settingsRef),
      getDocs(collection(firestore, `${root}/timetable`)),
      getDocs(collection(firestore, `${root}/attendance`)),
      getDocs(collection(firestore, `${root}/tasks`)),
      getDocs(collection(firestore, `${root}/attendanceSessions`)),
    ]);

    const hasRemoteData = settings.exists() || !classSnap.empty || !taskSnap.empty || !attendanceSnap.empty;

    if (hasRemoteData) {
      applyingRemote = true;
      try {
        const data = settings.data() || {};
        const remoteClasses = classSnap.docs.map((d) => d.data() as ClassEntry);
        const remoteTasks = taskSnap.docs.map((d) => d.data() as TaskEntry);
        const remoteAttendance = Object.fromEntries(
          attendanceSnap.docs.map((d) => {
            const v = d.data();
            return [String(v.subject || d.id), { held: Number(v.held) || 0, attended: Number(v.attended) || 0 }];
          }),
        );
        const remoteSessions = sessionSnap.docs.map((d) => d.data() as AttendanceSession);
        if (remoteSessions.length) {
          await localDb.attendanceSessions.bulkPut(remoteSessions);
        }

        useAmmaStore.setState((s) => ({
          ...s,
          profile: {
            ...s.profile,
            ...((data.profile || {}) as Partial<typeof s.profile>),
            name: String((data.profile as { name?: string } | undefined)?.name || s.profile.name || active.displayName || ''),
          },
          wakeTime: typeof data.wakeTime === 'string' ? data.wakeTime : s.wakeTime,
          leaveTime: typeof data.leaveTime === 'string' ? data.leaveTime : s.leaveTime,
          reachTime: typeof data.reachTime === 'string' ? data.reachTime : s.reachTime,
          quietStart: typeof data.quietStart === 'string' ? data.quietStart : s.quietStart,
          quietEnd: typeof data.quietEnd === 'string' ? data.quietEnd : s.quietEnd,
          sickModeUntil: Number.isFinite(Number(data.sickModeUntil)) ? Number(data.sickModeUntil) : s.sickModeUntil,
          collegeHolidays: Array.isArray(data.collegeHolidays) ? (data.collegeHolidays as string[]) : s.collegeHolidays,
          careItems: Array.isArray(data.careItems) ? (data.careItems as CareItem[]) : s.careItems,
          dailyReminders: Array.isArray(data.dailyReminders) ? (data.dailyReminders as DailyReminder[]) : s.dailyReminders,
          focusRules: Array.isArray(data.focusRules) ? (data.focusRules as string[]) : s.focusRules,
          focusLog: Array.isArray(data.focusLog) ? (data.focusLog as { day: string; minutes: number }[]) : s.focusLog,
          moodLog: Array.isArray(data.moodLog) ? (data.moodLog as { day: string; mood: string }[]) : s.moodLog,
          gmailItems: Array.isArray(data.gmailItems) ? (data.gmailItems as GmailCandidate[]) : s.gmailItems,
          emergencyPasses:
            typeof data.emergencyPasses === 'number' ? data.emergencyPasses : s.emergencyPasses,
          guardianEnabled:
            typeof data.guardianEnabled === 'boolean' ? data.guardianEnabled : s.guardianEnabled,
          attendanceSources:
            data.attendanceSources && typeof data.attendanceSources === 'object'
              ? (data.attendanceSources as Record<string, 'manual' | 'location' | 'mixed'>)
              : s.attendanceSources,
          classes: classSnap.empty ? s.classes : remoteClasses,
          tasks: taskSnap.empty ? s.tasks : remoteTasks,
          attendance: attendanceSnap.empty ? s.attendance : remoteAttendance,
        }));
      } finally {
        applyingRemote = false;
      }
    }

    liveUnsubscribers.push(
      onSnapshot(settingsRef, (snap) => {
        const remote = snap.data();
        if (!remote) return;
        applyingRemote = true;
        try {
          useAmmaStore.setState((s) => ({
            ...s,
            profile: { ...s.profile, ...((remote.profile || {}) as Partial<typeof s.profile>) },
            wakeTime: typeof remote.wakeTime === 'string' ? remote.wakeTime : s.wakeTime,
            leaveTime: typeof remote.leaveTime === 'string' ? remote.leaveTime : s.leaveTime,
            reachTime: typeof remote.reachTime === 'string' ? remote.reachTime : s.reachTime,
            quietStart: typeof remote.quietStart === 'string' ? remote.quietStart : s.quietStart,
            quietEnd: typeof remote.quietEnd === 'string' ? remote.quietEnd : s.quietEnd,
            sickModeUntil: Number.isFinite(Number(remote.sickModeUntil))
              ? Number(remote.sickModeUntil)
              : s.sickModeUntil,
            collegeHolidays: Array.isArray(remote.collegeHolidays)
              ? (remote.collegeHolidays as string[])
              : s.collegeHolidays,
            careItems: Array.isArray(remote.careItems) ? (remote.careItems as CareItem[]) : s.careItems,
            dailyReminders: Array.isArray(remote.dailyReminders)
              ? (remote.dailyReminders as DailyReminder[])
              : s.dailyReminders,
            focusRules: Array.isArray(remote.focusRules) ? (remote.focusRules as string[]) : s.focusRules,
            focusLog: Array.isArray(remote.focusLog)
              ? (remote.focusLog as { day: string; minutes: number }[])
              : s.focusLog,
            moodLog: Array.isArray(remote.moodLog)
              ? (remote.moodLog as { day: string; mood: string }[])
              : s.moodLog,
            gmailItems: Array.isArray(remote.gmailItems)
              ? (remote.gmailItems as GmailCandidate[])
              : s.gmailItems,
            attendanceSources:
              remote.attendanceSources && typeof remote.attendanceSources === 'object'
                ? (remote.attendanceSources as Record<string, 'manual' | 'location' | 'mixed'>)
                : s.attendanceSources,
          }));
        } finally {
          applyingRemote = false;
        }
      }),
    );

    liveUnsubscribers.push(
      onSnapshot(collection(firestore, `${root}/timetable`), (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        applyingRemote = true;
        try {
          useAmmaStore.setState({ classes: snap.docs.map((d) => d.data() as ClassEntry) });
        } finally {
          applyingRemote = false;
        }
      }),
    );

    liveUnsubscribers.push(
      onSnapshot(collection(firestore, `${root}/attendance`), (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        applyingRemote = true;
        try {
          useAmmaStore.setState({
            attendance: Object.fromEntries(
              snap.docs.map((d) => {
                const v = d.data();
                return [String(v.subject || d.id), { held: Number(v.held) || 0, attended: Number(v.attended) || 0 }];
              }),
            ),
          });
        } finally {
          applyingRemote = false;
        }
      }),
    );

    liveUnsubscribers.push(
      onSnapshot(collection(firestore, `${root}/tasks`), (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        applyingRemote = true;
        try {
          useAmmaStore.setState({ tasks: snap.docs.map((d) => d.data() as TaskEntry) });
        } finally {
          applyingRemote = false;
        }
      }),
    );

    liveUnsubscribers.push(
      onSnapshot(collection(firestore, `${root}/attendanceSessions`), (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const remote = snap.docs.map((d) => d.data() as AttendanceSession);
        if (remote.length) void localDb.attendanceSessions.bulkPut(remote);
      }),
    );

    await flush();
  } catch (error) {
    emitSyncState({
      ...syncState,
      status: navigator.onLine ? 'error' : 'offline',
      error: error instanceof Error ? error.message : 'Cloud sync unavailable.',
    });
  }
}

async function flush() {
  if (!user || !firestore) return;
  if (!navigator.onLine) {
    emitSyncState({ ...syncState, status: 'offline' });
    return;
  }

  emitSyncState({ ...syncState, status: 'syncing', error: undefined });
  const state = useAmmaStore.getState();
  const profile = {
    name: state.profile.name,
    language: state.profile.language,
    style: state.profile.style,
    onboarded: state.profile.onboarded,
    recordedVoiceEnabled: state.profile.recordedVoiceEnabled,
    autoSpeakReminders: state.profile.autoSpeakReminders,
    updatedAt: Date.now(),
  };

  try {
    const root = `users/${user.uid}`;
    const [existingClasses, existingAttendance, existingTasks, existingSessions, localSessions] = await Promise.all([
      getDocs(collection(firestore, `${root}/timetable`)),
      getDocs(collection(firestore, `${root}/attendance`)),
      getDocs(collection(firestore, `${root}/tasks`)),
      getDocs(collection(firestore, `${root}/attendanceSessions`)),
      localDb.attendanceSessions.toArray(),
    ]);

    const batch = writeBatch(firestore);
    batch.set(
      doc(firestore, `${root}/settings/main`),
      {
        profile,
        wakeTime: state.wakeTime,
        leaveTime: state.leaveTime,
        reachTime: state.reachTime,
        quietStart: state.quietStart,
        quietEnd: state.quietEnd,
        sickModeUntil: state.sickModeUntil,
        collegeHolidays: state.collegeHolidays,
        careItems: state.careItems,
        dailyReminders: state.dailyReminders,
        focusRules: state.focusRules,
        focusLog: state.focusLog,
        moodLog: state.moodLog,
        gmailItems: state.gmailItems.slice(0, 40),
        emergencyPasses: state.emergencyPasses,
        guardianEnabled: state.guardianEnabled,
        attendanceSources: state.attendanceSources,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        updatedAt: Date.now(),
      },
      { merge: true },
    );

    const classIds = new Set(state.classes.map((item) => item.id));
    for (const oldDoc of existingClasses.docs) {
      if (!classIds.has(oldDoc.id)) batch.delete(oldDoc.ref);
    }
    for (const item of state.classes) {
      batch.set(doc(firestore, `${root}/timetable/${item.id}`), item, { merge: true });
    }

    const attendanceIds = new Set(Object.keys(state.attendance).map((subject) => safeId(subject)));
    for (const oldDoc of existingAttendance.docs) {
      if (!attendanceIds.has(oldDoc.id)) batch.delete(oldDoc.ref);
    }
    for (const [subject, data] of Object.entries(state.attendance)) {
      batch.set(
        doc(firestore, `${root}/attendance/${safeId(subject)}`),
        { subject, ...data, source: state.attendanceSources[subject] || 'manual', updatedAt: Date.now() },
        { merge: true },
      );
    }

    const taskIds = new Set(state.tasks.map((task) => task.id));
    for (const oldDoc of existingTasks.docs) {
      if (!taskIds.has(oldDoc.id)) batch.delete(oldDoc.ref);
    }
    for (const task of state.tasks) {
      batch.set(doc(firestore, `${root}/tasks/${task.id}`), task, { merge: true });
    }

    const sessionIds = new Set(localSessions.map((session) => session.id));
    for (const oldDoc of existingSessions.docs) {
      if (!sessionIds.has(oldDoc.id)) batch.delete(oldDoc.ref);
    }
    for (const session of localSessions) {
      batch.set(doc(firestore, `${root}/attendanceSessions/${session.id}`), session, { merge: true });
    }

    await batch.commit();
    await localDb.syncQueue.clear().catch(() => undefined);
    emitSyncState({ status: 'synced', lastSyncedAt: Date.now() });
  } catch (error) {
    await queueSync('snapshot', user.uid, 'upsert', {
      profile,
      classes: state.classes,
      attendance: state.attendance,
      tasks: state.tasks,
    }).catch(() => undefined);
    emitSyncState({
      ...syncState,
      status: navigator.onLine ? 'error' : 'offline',
      error: error instanceof Error ? error.message : 'Could not sync to Firebase.',
    });
  }
}

function safeId(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 80) || crypto.randomUUID();
}
