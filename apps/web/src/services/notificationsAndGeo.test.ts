// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { locate } from './geo';
import {
  canDeliverNotifications,
  getNotificationStatusSummary,
  requestWebPush,
  showAppNotification,
} from './notifications';

describe('WebView / Appilix notifications & GPS fallbacks', () => {
  const originalNotification = globalThis.Notification;

  beforeEach(() => {
    localStorage.clear();
    delete window.AmmaNative;
  });

  it('enables in-app alerts cleanly when window.Notification is absent (WebView/Appilix)', async () => {
    // @ts-expect-error simulating Android WebView without Notification global
    delete globalThis.Notification;

    expect(canDeliverNotifications()).toBe(false);
    const res = await requestWebPush();
    expect(res.ok).toBe(true);
    expect(canDeliverNotifications()).toBe(true);
    expect(getNotificationStatusSummary().allowed).toBe(true);

    const listener = vi.fn();
    window.addEventListener('amma-inapp-notification', listener);
    const shown = await showAppNotification('Amma', 'Time for class');
    expect(shown).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('amma-inapp-notification', listener);

    globalThis.Notification = originalNotification;
  });

  it('uses native Android notification bridge when available', async () => {
    const showNotification = vi.fn();
    window.AmmaNative = {
      getStatus: () => '{}',
      getTodayUsage: () => '{}',
      saveConfig: () => '{}',
      clearConfig: () => undefined,
      openUsageAccessSettings: () => undefined,
      requestNotificationPermission: () => undefined,
      openNotificationSettings: () => undefined,
      startSpeechRecognition: () => undefined,
      stopSpeechRecognition: () => undefined,
      speak: () => undefined,
      stopSpeaking: () => undefined,
      notificationsAllowed: () => true,
      showNotification,
    };

    expect(canDeliverNotifications()).toBe(true);
    const shown = await showAppNotification('GodsI AI', 'Wake up', { tag: 'wake-1' });
    expect(shown).toBe(true);
    expect(showNotification).toHaveBeenCalledWith('GodsI AI', 'Wake up', 'wake-1');
  });

  it('falls back from high-accuracy timeout to coarse geolocation', async () => {
    const getCurrentPosition = vi
      .fn()
      .mockImplementationOnce((_ok, err) => err({ code: 3 }))
      .mockImplementationOnce((ok) =>
        ok({ coords: { latitude: 17.44, longitude: 78.39, accuracy: 45 }, timestamp: 1234 }),
      );
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() },
    });

    const point = await locate();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(point).toEqual({ latitude: 17.44, longitude: 78.39, accuracy: 45, timestamp: 1234 });
  });
});
