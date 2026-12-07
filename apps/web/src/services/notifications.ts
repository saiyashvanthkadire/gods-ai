import { browserMessaging } from './firebase';
import { getToken, onMessage } from 'firebase/messaging';
import { recordLocalEvent } from './offlineDb';
import {
  nativeNotificationsAllowed,
  nativeUsageBridge,
  showNativeNotification,
} from './androidUsage';

const INAPP_NOTIF_KEY = 'amma-inapp-notifications-enabled';

export function isWebViewLike(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /\bwv\b/i.test(ua) || /Appilix/i.test(ua) || Boolean(nativeUsageBridge());
}

export function canDeliverNotifications(): boolean {
  if (nativeNotificationsAllowed() === true) return true;
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    return true;
  }
  return typeof localStorage !== 'undefined' && localStorage.getItem(INAPP_NOTIF_KEY) === 'true';
}

export function getNotificationStatusSummary(): {
  allowed: boolean;
  label: string;
} {
  const nativeAllowed = nativeNotificationsAllowed();
  if (nativeAllowed === true) {
    return { allowed: true, label: 'Android notifications are enabled' };
  }
  if (nativeAllowed === false) {
    return { allowed: false, label: 'Allow Android notifications to receive reminders' };
  }
  if (typeof Notification === 'undefined') {
    const inApp = typeof localStorage !== 'undefined' && localStorage.getItem(INAPP_NOTIF_KEY) === 'true';
    return {
      allowed: inApp,
      label: inApp
        ? 'In-app & voice alerts enabled for this app'
        : 'Enable in-app & voice alerts for this APK/WebView',
    };
  }
  if (Notification.permission === 'granted') {
    return { allowed: true, label: 'Notifications are enabled on this browser' };
  }
  if (Notification.permission === 'denied') {
    const inApp = typeof localStorage !== 'undefined' && localStorage.getItem(INAPP_NOTIF_KEY) === 'true';
    return inApp
      ? { allowed: true, label: 'In-app alerts enabled (browser OS push is blocked)' }
      : { allowed: false, label: 'Notifications are blocked in browser/app settings' };
  }
  return { allowed: false, label: 'Notifications are not enabled' };
}

export async function showAppNotification(
  title: string,
  body: string,
  options?: {
    tag?: string;
    route?: string;
    reminderId?: string;
    classId?: string;
    actions?: { action: string; title: string }[];
  },
): Promise<boolean> {
  const bridge = nativeUsageBridge();
  if (bridge?.showNotification && nativeNotificationsAllowed() === true) {
    showNativeNotification(title, body, options?.tag || options?.reminderId || 'amma-reminder');
    return true;
  }

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      const notifOptions = {
        body,
        icon: '/icon.svg',
        badge: '/icon.svg',
        tag: options?.tag || options?.reminderId || 'amma-push',
        requireInteraction: true,
        data: {
          route: options?.route,
          reminderId: options?.reminderId,
          classId: options?.classId,
        },
        ...(options?.actions ? { actions: options.actions } : {}),
      } as NotificationOptions;
      if (registration?.active) {
        await registration.showNotification(title, notifOptions);
      } else {
        new Notification(title, {
          body,
          icon: '/icon.svg',
          tag: options?.tag || options?.reminderId,
          requireInteraction: true,
        });
      }
      return true;
    } catch {
      /* Fall through to in-app alert banner if WebView Notification constructor fails. */
    }
  }

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && localStorage.getItem(INAPP_NOTIF_KEY) === 'true') {
    window.dispatchEvent(new CustomEvent('amma-inapp-notification', { detail: { title, body } }));
    return true;
  }
  return false;
}

export async function requestWebPush(): Promise<{ ok: boolean; message: string; token?: string }> {
  const bridge = nativeUsageBridge();
  if (bridge?.requestNotificationPermission) {
    if (nativeNotificationsAllowed() === true) {
      return { ok: true, message: 'Android notifications are enabled.' };
    }
    bridge.requestNotificationPermission();
    if (typeof localStorage !== 'undefined') localStorage.setItem(INAPP_NOTIF_KEY, 'true');
    return {
      ok: true,
      message: 'Requested Android notification permission. If prompted, tap Allow.',
    };
  }

  if (!('Notification' in window)) {
    if (typeof localStorage !== 'undefined') localStorage.setItem(INAPP_NOTIF_KEY, 'true');
    return {
      ok: true,
      message: isWebViewLike()
        ? 'In-app & voice alerts enabled for this APK. For closed-app push in Appilix, also enable Push Notifications in your Appilix dashboard.'
        : 'In-app & voice alerts enabled (system web notifications are unavailable in this browser).',
    };
  }

  let permission: NotificationPermission = 'denied';
  try {
    permission = await Notification.requestPermission();
  } catch {
    if (typeof localStorage !== 'undefined') localStorage.setItem(INAPP_NOTIF_KEY, 'true');
    return {
      ok: true,
      message: 'In-app & voice alerts enabled for this app.',
    };
  }

  if (permission !== 'granted') {
    if (isWebViewLike() && typeof localStorage !== 'undefined') {
      localStorage.setItem(INAPP_NOTIF_KEY, 'true');
      return {
        ok: true,
        message: 'In-app & voice alerts enabled. To allow system notifications in your APK, enable Notifications in App Info & Appilix settings.',
      };
    }
    return {
      ok: false,
      message: 'Notifications are not enabled. Allow Notifications in browser/app settings and try again.',
    };
  }

  if (typeof localStorage !== 'undefined') localStorage.setItem(INAPP_NOTIF_KEY, 'true');
  try {
    const messaging = await browserMessaging();
    if (!messaging) {
      return { ok: true, message: 'Notifications allowed. Connect Firebase to enable push while the app is closed.' };
    }
    const vapid = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!vapid) {
      return { ok: true, message: 'Notifications allowed. Add the Firebase web push key to enable closed-tab delivery.' };
    }
    const token = await getToken(messaging, {
      vapidKey: vapid,
      serviceWorkerRegistration: await navigator.serviceWorker.ready,
    });
    return { ok: true, message: 'Push notifications are ready.', token };
  } catch {
    return { ok: true, message: 'Notifications allowed, but push setup needs attention.' };
  }
}

export async function listenForForegroundPush(
  onPush: (title: string, body: string, data: Record<string, string>) => void,
) {
  const messaging = await browserMessaging();
  if (!messaging) return () => {};
  return onMessage(messaging, (payload) => {
    const data = payload.data || {};
    const title = payload.notification?.title || data.title || 'GodsI AI';
    const body = payload.notification?.body || data.body || 'Amma has a reminder for you.';
    onPush(title, body, data);
    void recordLocalEvent({
      type: 'push_received',
      state: 'GENTLE',
      reason: 'foreground_message',
      details: title,
    });
  });
}
