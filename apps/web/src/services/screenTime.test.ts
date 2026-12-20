// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatScreenDuration,
  getTodayScreenTimeSnapshot,
  purgeStaleScreenTime,
  recordWebActiveSeconds,
  todayDateKey,
} from './screenTime';

describe('daily screen time tracker', () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.AmmaNative;
  });

  it('tracks web foreground usage for today only and resets when the day changes', () => {
    const day1 = new Date('2026-12-08T23:59:30');
    const day2 = new Date('2026-12-09T00:00:05');

    recordWebActiveSeconds(125, day1);
    const snap1 = getTodayScreenTimeSnapshot(day1);
    expect(snap1.date).toBe('2026-12-08');
    expect(snap1.totalMinutes).toBe(2);
    expect(snap1.apps).toEqual([
      { packageName: 'web.godsi.ai', label: 'GodsI AI (Web)', minutes: 2, seconds: 125 },
    ]);

    // After midnight, yesterday's totals reset to 0 for the new day.
    purgeStaleScreenTime(day2);
    const snap2 = getTodayScreenTimeSnapshot(day2);
    expect(snap2.date).toBe('2026-12-09');
    expect(snap2.totalMinutes).toBe(0);
    expect(snap2.totalSeconds).toBe(0);
    expect(snap2.apps).toEqual([]);
  });

  it('reads every app used today from native Android bridge when date matches today', () => {
    const today = todayDateKey();
    window.AmmaNative = {
      getStatus: () => '{}',
      getTodayUsage: () => '{}',
      getAllTodayUsage: () =>
        JSON.stringify({
          usageAccess: true,
          date: today,
          totalMinutes: 75,
          totalSeconds: 4500,
          apps: [
            { packageName: 'com.whatsapp', label: 'WhatsApp', minutes: 45, seconds: 2700 },
            { packageName: 'com.google.android.youtube', label: 'YouTube', minutes: 30, seconds: 1800 },
          ],
        }),
      saveConfig: () => '{}',
      clearConfig: vi.fn(),
      openUsageAccessSettings: vi.fn(),
      requestNotificationPermission: vi.fn(),
      openNotificationSettings: vi.fn(),
      startSpeechRecognition: vi.fn(),
      stopSpeechRecognition: vi.fn(),
      speak: vi.fn(),
      stopSpeaking: vi.fn(),
    };

    const snap = getTodayScreenTimeSnapshot();
    expect(snap.source).toBe('android');
    expect(snap.totalMinutes).toBe(75);
    expect(snap.apps).toHaveLength(2);
    expect(snap.apps[0].label).toBe('WhatsApp');
  });

  it('formats hours and minutes only without seconds', () => {
    expect(formatScreenDuration(0)).toBe('0m');
    expect(formatScreenDuration(40)).toBe('0m');
    expect(formatScreenDuration(125)).toBe('2m');
    expect(formatScreenDuration(900)).toBe('15m');
    expect(formatScreenDuration(3600)).toBe('1h');
    expect(formatScreenDuration(5400)).toBe('1h 30m');
    expect(formatScreenDuration(5423)).toBe('1h 30m');
  });
});
