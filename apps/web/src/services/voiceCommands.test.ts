// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAmmaStore } from '../state/store';
import {
  executeVoiceCommand,
  importVcfTextToStore,
  launchMessageToContact,
  normalizePhoneForWhatsApp,
  parseVcfContacts,
  parseVoiceCommand,
} from './voiceCommands';

describe('parseVoiceCommand', () => {
  it('parses open-app commands across phrasings', () => {
    expect(parseVoiceCommand('Open WhatsApp')).toEqual({
      type: 'open_app',
      appName: 'WhatsApp',
      raw: 'Open WhatsApp',
    });
    expect(parseVoiceCommand('Please launch the YouTube app.')).toEqual({
      type: 'open_app',
      appName: 'YouTube',
      raw: 'Please launch the YouTube app.',
    });
    expect(parseVoiceCommand('Hey Amma start Instagram')).toEqual({
      type: 'open_app',
      appName: 'Instagram',
      raw: 'Hey Amma start Instagram',
    });
  });

  it('parses WhatsApp, SMS, and other app send commands cleanly', () => {
    expect(parseVoiceCommand('Open WhatsApp and send hello how are you to Kiran')).toEqual({
      type: 'send_message',
      app: 'WhatsApp',
      recipient: 'Kiran',
      message: 'hello how are you',
      raw: 'Open WhatsApp and send hello how are you to Kiran',
    });

    expect(parseVoiceCommand('Send hlo to Kiran')).toEqual({
      type: 'send_message',
      app: 'WhatsApp',
      recipient: 'Kiran',
      message: 'hlo',
      raw: 'Send hlo to Kiran',
    });

    expect(parseVoiceCommand('Open Messages and send I reached college to Mom')).toEqual({
      type: 'send_message',
      app: 'Messages',
      recipient: 'Mom',
      message: 'I reached college',
      raw: 'Open Messages and send I reached college to Mom',
    });

    expect(parseVoiceCommand('Send hi to Priya on Telegram')).toEqual({
      type: 'send_message',
      app: 'Telegram',
      recipient: 'Priya',
      message: 'hi',
      raw: 'Send hi to Priya on Telegram',
    });

    expect(parseVoiceCommand('Open Instagram and send good morning to Ananya')).toEqual({
      type: 'send_message',
      app: 'Instagram',
      recipient: 'Ananya',
      message: 'good morning',
      raw: 'Open Instagram and send good morning to Ananya',
    });

    expect(parseVoiceCommand('Send hlo to my friend Yashvanth')).toEqual({
      type: 'send_message',
      app: 'WhatsApp',
      recipient: 'Yashvanth',
      message: 'hlo',
      raw: 'Send hlo to my friend Yashvanth',
    });

    expect(parseVoiceCommand('WhatsApp Mom reached safely')).toEqual({
      type: 'send_message',
      app: 'WhatsApp',
      recipient: 'Mom',
      message: 'reached safely',
      raw: 'WhatsApp Mom reached safely',
    });

    expect(parseVoiceCommand('Open Kiran on WhatsApp')).toEqual({
      type: 'send_message',
      app: 'WhatsApp',
      recipient: 'Kiran',
      message: '',
      raw: 'Open Kiran on WhatsApp',
    });

    expect(parseVoiceCommand('WhatsApp and send hlo to Kiran')).toEqual({
      type: 'send_message',
      app: 'WhatsApp',
      recipient: 'Kiran',
      message: 'hlo',
      raw: 'WhatsApp and send hlo to Kiran',
    });
  });

  it('returns null for normal chat messages', () => {
    expect(parseVoiceCommand('Help me plan my day')).toBeNull();
    expect(parseVoiceCommand('I feel distracted today')).toBeNull();
  });
});

describe('normalizePhoneForWhatsApp', () => {
  it('normalizes 10-digit and international numbers', () => {
    expect(normalizePhoneForWhatsApp('9876543210', '91')).toBe('919876543210');
    expect(normalizePhoneForWhatsApp('09876543210', '91')).toBe('919876543210');
    expect(normalizePhoneForWhatsApp('+1 (415) 555-0199', '91')).toBe('14155550199');
  });
});

describe('executeVoiceCommand', () => {
  beforeEach(() => {
    localStorage.clear();
    useAmmaStore.getState().resetAll();
    delete window.AmmaNative;
  });

  it('launches installed app via Android native bridge', async () => {
    const openAppByName = vi.fn(() => JSON.stringify({ ok: true, appLabel: 'YouTube', packageName: 'com.google.android.youtube' }));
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
      openAppByName,
    };

    const res = await executeVoiceCommand('Open YouTube');
    expect(openAppByName).toHaveBeenCalledWith('YouTube');
    expect(res.status).toBe('executed');
    expect(res.spokenReply).toContain('YouTube');
  });

  it('sends strictly to the exact named person only and not others', async () => {
    useAmmaStore.getState().addVoiceContact({ name: 'Rahul', phone: '9000000001' });
    useAmmaStore.getState().addVoiceContact({ name: 'Kiran', phone: '9876543210' });
    const openWhatsAppChat = vi.fn(() => JSON.stringify({ ok: true }));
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
      openWhatsAppChat,
    };

    const res = await executeVoiceCommand('Send hlo to Kiran');
    expect(openWhatsAppChat).toHaveBeenCalledTimes(1);
    expect(openWhatsAppChat).toHaveBeenCalledWith('919876543210', 'hlo');
    expect(res.status).toBe('executed');
  });

  it('requires confirmation on partial name match so it never sends to the wrong person', async () => {
    useAmmaStore.getState().addVoiceContact({ name: 'Ramesh', phone: '9876543210' });
    const openWhatsAppChat = vi.fn(() => JSON.stringify({ ok: true }));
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
      openWhatsAppChat,
    };

    const res = await executeVoiceCommand('Send hlo to Ram');
    expect(openWhatsAppChat).not.toHaveBeenCalled();
    expect(res.status).toBe('needs_selection');
    expect(res.candidates).toEqual([{ name: 'Ramesh', phone: '9876543210' }]);
  });

  it('handles emojis, spacing differences, and phonetic speech-to-text spellings', async () => {
    useAmmaStore.getState().addVoiceContact({ name: 'Mom ❤️', phone: '9876501111' });
    useAmmaStore.getState().addVoiceContact({ name: 'Sai Kiran', phone: '9876502222' });
    useAmmaStore.getState().addVoiceContact({ name: 'Yashvanth Reddy', phone: '9876503333' });
    const openWhatsAppChat = vi.fn(() => JSON.stringify({ ok: true }));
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
      openWhatsAppChat,
    };

    const momRes = await executeVoiceCommand('Send hi to Mom');
    expect(momRes.status).toBe('executed');
    expect(openWhatsAppChat).toHaveBeenCalledWith('919876501111', 'hi');

    const saiRes = await executeVoiceCommand('Send hi to Saikiran');
    expect(saiRes.status).toBe('executed');
    expect(openWhatsAppChat).toHaveBeenCalledWith('919876502222', 'hi');

    const yashRes = await executeVoiceCommand('Send hi to Yashwant');
    expect(yashRes.status).toBe('needs_selection');
    expect(yashRes.candidates).toEqual([{ name: 'Yashvanth Reddy', phone: '9876503333' }]);
  });

  it('asks for disambiguation when multiple contacts share the first name', async () => {
    useAmmaStore.getState().addVoiceContact({ name: 'Kiran Sharma', phone: '9876543210' });
    useAmmaStore.getState().addVoiceContact({ name: 'Kiran Verma', phone: '9123456789' });

    const res = await executeVoiceCommand('Open WhatsApp and send hello to Kiran');
    expect(res.status).toBe('needs_selection');
    expect(res.candidates).toHaveLength(2);
  });

  it('routes SMS and other messaging apps via Android bridge', async () => {
    useAmmaStore.getState().addVoiceContact({ name: 'Mom', phone: '9876501234' });
    const openSmsChat = vi.fn(() => JSON.stringify({ ok: true }));
    const shareTextToApp = vi.fn(() =>
      JSON.stringify({ ok: true, mode: 'share', appLabel: 'Telegram', packageName: 'org.telegram.messenger' }),
    );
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
      openSmsChat,
      shareTextToApp,
    };

    const smsRes = await executeVoiceCommand('Open Messages and send reached safely to Mom');
    expect(openSmsChat).toHaveBeenCalledWith('919876501234', 'reached safely');
    expect(smsRes.status).toBe('executed');

    const tgRes = await executeVoiceCommand('Send hlo to Mom on Telegram');
    expect(shareTextToApp).toHaveBeenCalledWith('Telegram', 'hlo');
    expect(tgRes.status).toBe('executed');
  });

  it('matches reversed first/last word order and imports .vcf contacts cleanly', async () => {
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Reddy Yashvanth',
      'TEL;TYPE=CELL:+91 98765 44444',
      'END:VCARD',
    ].join('\n');

    expect(parseVcfContacts(vcf)).toEqual([{ name: 'Reddy Yashvanth', phone: '+91 98765 44444' }]);
    const imported = importVcfTextToStore(vcf);
    expect(imported.added).toBe(1);

    const openWhatsAppChat = vi.fn(() => JSON.stringify({ ok: true }));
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
      openWhatsAppChat,
    };

    const res = await executeVoiceCommand('Send hi to Yashvanth Reddy');
    expect(res.status).toBe('executed');
    expect(openWhatsAppChat).toHaveBeenCalledWith('919876544444', 'hi');
  });

  it('opens wa.me link in browser fallback when launching WhatsApp contact', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => ({} as Window));
    const res = launchMessageToContact({ name: 'Mom', phone: '9876501234' }, 'Reached college', 'WhatsApp');
    expect(openSpy).toHaveBeenCalledWith(
      'https://wa.me/919876501234?text=Reached%20college',
      '_blank',
      'noopener,noreferrer',
    );
    expect(res.status).toBe('executed');
    openSpy.mockRestore();
  });
});
