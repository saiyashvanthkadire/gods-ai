import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { readAllNativeTodayUsage, nativeUsageBridge } from './androidUsage';
import { auth, firestore } from './firebase';

export type DailyAppUsageItem = {
  packageName: string;
  label: string;
  minutes: number;
  seconds: number;
};

export type DailyScreenTimeSnapshot = {
  date: string;
  source: 'android' | 'synced' | 'web';
  usageAccess: boolean;
  totalMinutes: number;
  totalSeconds: number;
  apps: DailyAppUsageItem[];
  updatedAtMs: number;
};

const STORAGE_KEY = 'amma-daily-screentime-v1';
const CLOUD_CACHE_KEY = 'amma-daily-screentime-cloud-v1';

/** Returns local calendar date as YYYY-MM-DD (used to reset screen time every day at midnight). */
export function todayDateKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Formats hours and minutes only (e.g. "1h 30m", "15m", "0m"). */
export function formatScreenDuration(seconds: number): string {
  const totalSec = Math.max(0, Math.round(seconds));
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin === 0) return '0m';
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

type StoredWebCounter = { date: string; webSeconds: number; updatedAtMs: number };

function readWebCounter(now = new Date()): StoredWebCounter {
  const today = todayDateKey(now);
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Partial<StoredWebCounter>;
    if (raw.date === today && typeof raw.webSeconds === 'number' && raw.webSeconds >= 0) {
      return { date: today, webSeconds: raw.webSeconds, updatedAtMs: Number(raw.updatedAtMs) || Date.now() };
    }
  } catch {
    /* Reset cleanly on corrupt storage. */
  }
  const fresh: StoredWebCounter = { date: today, webSeconds: 0, updatedAtMs: Date.now() };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    /* Ignore storage quota issues. */
  }
  return fresh;
}

/** Increments today's foreground GodsI AI web usage seconds and resets automatically at local midnight. */
export function recordWebActiveSeconds(deltaSeconds: number, now = new Date()): StoredWebCounter {
  const current = readWebCounter(now);
  const next: StoredWebCounter = {
    date: current.date,
    webSeconds: current.webSeconds + Math.max(0, Math.round(deltaSeconds)),
    updatedAtMs: now.getTime(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Ignore storage quota issues. */
  }
  return next;
}

function readCachedCloudSnapshot(now = new Date()): DailyScreenTimeSnapshot | null {
  const today = todayDateKey(now);
  try {
    const raw = JSON.parse(localStorage.getItem(CLOUD_CACHE_KEY) || '{}') as Partial<DailyScreenTimeSnapshot>;
    if (raw.date !== today || !Array.isArray(raw.apps)) return null;
    return {
      date: today,
      source: 'synced',
      usageAccess: Boolean(raw.usageAccess),
      totalMinutes: Number(raw.totalMinutes) || 0,
      totalSeconds: Number(raw.totalSeconds) || 0,
      apps: raw.apps,
      updatedAtMs: Number(raw.updatedAtMs) || Date.now(),
    };
  } catch {
    return null;
  }
}

function saveCachedCloudSnapshot(snapshot: DailyScreenTimeSnapshot | null): void {
  try {
    if (!snapshot) {
      localStorage.removeItem(CLOUD_CACHE_KEY);
    } else {
      localStorage.setItem(CLOUD_CACHE_KEY, JSON.stringify(snapshot));
    }
  } catch {
    /* Ignore storage quota issues. */
  }
}

/** Returns today-only screen time snapshot for Android APK or Web, resetting automatically every day. */
export function getTodayScreenTimeSnapshot(now = new Date()): DailyScreenTimeSnapshot {
  const today = todayDateKey(now);
  const isNative = Boolean(nativeUsageBridge());
  if (isNative) {
    const nativeUsage = readAllNativeTodayUsage();
    if (nativeUsage && nativeUsage.date === today) {
      return {
        date: today,
        source: 'android',
        usageAccess: nativeUsage.usageAccess,
        totalMinutes: nativeUsage.totalMinutes,
        totalSeconds: nativeUsage.totalSeconds,
        apps: nativeUsage.apps,
        updatedAtMs: now.getTime(),
      };
    }
  }

  const synced = readCachedCloudSnapshot(now);
  if (synced && synced.apps.length > 0) {
    return synced;
  }

  const webCounter = readWebCounter(now);
  const webMinutes = Math.floor(webCounter.webSeconds / 60);
  const apps: DailyAppUsageItem[] =
    webCounter.webSeconds > 0
      ? [{ packageName: 'web.godsi.ai', label: 'GodsI AI (Web)', minutes: webMinutes, seconds: webCounter.webSeconds }]
      : [];
  return {
    date: today,
    source: 'web',
    usageAccess: false,
    totalMinutes: webMinutes,
    totalSeconds: webCounter.webSeconds,
    apps,
    updatedAtMs: webCounter.updatedAtMs,
  };
}

/** Uploads today's Android per-app screen-time summary to Firestore so the web app shows today's phone usage too. */
export async function syncAndroidScreenTimeToCloud(snapshot: DailyScreenTimeSnapshot): Promise<void> {
  if (snapshot.source !== 'android' || !snapshot.usageAccess) return;
  const uid = auth?.currentUser?.uid;
  if (!uid || !firestore) return;
  try {
    await setDoc(
      doc(firestore, `users/${uid}/screenTime/${snapshot.date}`),
      {
        date: snapshot.date,
        usageAccess: true,
        totalMinutes: snapshot.totalMinutes,
        totalSeconds: snapshot.totalSeconds,
        apps: snapshot.apps.slice(0, 40),
        updatedAtMs: snapshot.updatedAtMs,
      },
      { merge: true },
    );
  } catch {
    /* Ignore offline or temporary sync errors. */
  }
}

/** Fetches or listens to today's synced phone screen-time document on the web app (resets each day by date key). */
export function subscribeTodayCloudScreenTime(onUpdate: (snapshot: DailyScreenTimeSnapshot) => void): () => void {
  const uid = auth?.currentUser?.uid;
  const today = todayDateKey();
  if (!uid || !firestore || nativeUsageBridge()) return () => {};
  const ref = doc(firestore, `users/${uid}/screenTime/${today}`);
  const applyDoc = (data: Record<string, unknown> | undefined) => {
    if (!data || data.date !== today || !Array.isArray(data.apps)) return;
    const snap: DailyScreenTimeSnapshot = {
      date: today,
      source: 'synced',
      usageAccess: Boolean(data.usageAccess),
      totalMinutes: Number(data.totalMinutes) || 0,
      totalSeconds: Number(data.totalSeconds) || 0,
      apps: data.apps as DailyAppUsageItem[],
      updatedAtMs: Number(data.updatedAtMs) || Date.now(),
    };
    saveCachedCloudSnapshot(snap);
    onUpdate(snap);
  };
  void getDoc(ref)
    .then((docSnap) => applyDoc(docSnap.data()))
    .catch(() => undefined);
  return onSnapshot(
    ref,
    (docSnap) => applyDoc(docSnap.data()),
    () => undefined,
  );
}

/** Clears cached screen-time entries from local storage if their date does not match today. */
export function purgeStaleScreenTime(now = new Date()): void {
  readWebCounter(now);
  const synced = readCachedCloudSnapshot(now);
  if (!synced) saveCachedCloudSnapshot(null);
}
