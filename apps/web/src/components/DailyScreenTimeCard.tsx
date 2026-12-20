import { useCallback, useEffect, useState } from 'react';
import { Clock3, RefreshCw, Smartphone } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { nativeUsageBridge } from '../services/androidUsage';
import { auth } from '../services/firebase';
import {
  formatScreenDuration,
  getTodayScreenTimeSnapshot,
  purgeStaleScreenTime,
  subscribeTodayCloudScreenTime,
  syncAndroidScreenTimeToCloud,
  type DailyScreenTimeSnapshot,
} from '../services/screenTime';
import { Badge, Button, Card, SectionTitle } from './ui';

export function DailyScreenTimeCard({ compact = false }: { compact?: boolean }) {
  const isNative = Boolean(nativeUsageBridge()?.getAllTodayUsage || nativeUsageBridge()?.getTodayUsage);
  const [snapshot, setSnapshot] = useState<DailyScreenTimeSnapshot>(() => getTodayScreenTimeSnapshot());
  const [expanded, setExpanded] = useState(!compact);

  const refresh = useCallback((syncCloud = false) => {
    purgeStaleScreenTime();
    const next = getTodayScreenTimeSnapshot();
    setSnapshot(next);
    if (syncCloud && next.source === 'android' && next.usageAccess) {
      void syncAndroidScreenTimeToCloud(next);
    }
  }, []);

  useEffect(() => {
    refresh(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh(true);
    };
    const onNativeResume = () => refresh(true);
    window.addEventListener('amma-native-resume', onNativeResume);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh(false);
    }, 1_000);
    const cloudInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh(true);
    }, 30_000);

    // Automatically reset at local midnight even if the app stays open across 00:00.
    const nextMidnight = new Date();
    nextMidnight.setHours(24, 0, 2, 0);
    const midnightTimer = window.setTimeout(() => refresh(true), Math.max(1000, nextMidnight.getTime() - Date.now()));

    let stopCloud = subscribeTodayCloudScreenTime((cloudSnap) => setSnapshot(cloudSnap));
    const stopAuth = auth
      ? onAuthStateChanged(auth, () => {
          stopCloud();
          stopCloud = subscribeTodayCloudScreenTime((cloudSnap) => setSnapshot(cloudSnap));
          refresh(true);
        })
      : undefined;

    return () => {
      window.removeEventListener('amma-native-resume', onNativeResume);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
      window.clearInterval(cloudInterval);
      window.clearTimeout(midnightTimer);
      stopCloud();
      stopAuth?.();
    };
  }, [refresh]);

  const apps = expanded ? snapshot.apps : snapshot.apps.slice(0, 5);
  const topSeconds = Math.max(1, snapshot.apps[0]?.seconds || 1);
  const prettyDate = new Date(`${snapshot.date}T12:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

  return (
    <Card className="screentime-card">
      <div className="screentime-head">
        <div className="screentime-title">
          <span className="settings-icon">
            <Clock3 size={18} />
          </span>
          <div>
            <SectionTitle title="Today’s screen time" />
            <small>
              {prettyDate} · Resets daily at midnight
              {snapshot.source === 'synced' ? ' · Synced from phone' : ''}
            </small>
          </div>
        </div>
        <div className="screentime-total">
          <Badge tone={snapshot.totalSeconds > 0 ? 'soft' : 'neutral'}>
            {formatScreenDuration(snapshot.totalSeconds)} today
          </Badge>
          <button type="button" className="icon-button" aria-label="Refresh today's screen time" onClick={() => refresh(true)}>
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {isNative && !snapshot.usageAccess ? (
        <div className="screentime-empty">
          <p className="muted-copy">
            Allow Android Usage Access to see today&apos;s screen time for every app on your phone (resets every day at 12:00 AM).
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => nativeUsageBridge()?.openUsageAccessSettings()}
          >
            <Smartphone size={15} />
            Allow Usage Access
          </Button>
        </div>
      ) : apps.length === 0 ? (
        <p className="muted-copy">
          {isNative
            ? 'No app usage recorded yet for today.'
            : 'Tracking today’s web time. Open the Android APK with Usage Access enabled (and sign in) to see every phone app here too.'}
        </p>
      ) : (
        <>
          <div className="screentime-list">
            {apps.map((app) => {
              const pct = Math.max(4, Math.round((app.seconds / topSeconds) * 100));
              return (
                <div className="screentime-row" key={app.packageName}>
                  <div className="screentime-row-top">
                    <b>{app.label}</b>
                    <span>{formatScreenDuration(app.seconds)}</span>
                  </div>
                  <div className="screentime-track">
                    <span className="screentime-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          {compact && snapshot.apps.length > 5 && (
            <button type="button" className="text-link" onClick={() => setExpanded((v) => !v)}>
              {expanded ? 'Show top 5 apps' : `Show all ${snapshot.apps.length} apps today`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}
