// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  httpsCallable: vi.fn(),
  auth: { currentUser: { uid: 'u1' } } as { currentUser: { uid: string } | null },
  functions: {} as object | undefined,
  firebaseConfigured: true,
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: mocks.httpsCallable,
}));

vi.mock('./firebase', () => ({
  get auth() {
    return mocks.auth;
  },
  get functions() {
    return mocks.functions;
  },
  get firebaseConfigured() {
    return mocks.firebaseConfigured;
  },
}));

vi.mock('./offlineDb', () => {
  const noop = () => Promise.resolve(undefined);
  const table = () => ({ put: noop, bulkPut: noop, delete: noop, get: () => Promise.resolve(undefined) });
  return { localDb: { classes: table(), tasks: table(), attendance: table(), moods: table() } };
});

import { useAmmaStore } from '../state/store';
import { askAmmaConversation } from './ammaChat';

describe('askAmmaConversation', () => {
  beforeEach(() => {
    localStorage.clear();
    useAmmaStore.getState().resetAll();
    useAmmaStore.getState().saveProfile({ name: 'sai', language: 'en', style: 'Soft Amma' });
    mocks.firebaseConfigured = true;
    mocks.auth.currentUser = { uid: 'u1' };
    mocks.functions = {};
    mocks.httpsCallable.mockReset();
  });

  it('returns cloud reply when chatWithAmma succeeds', async () => {
    mocks.httpsCallable.mockReturnValue(async () => ({ data: { reply: 'Hello sai, I am here.' } }));

    const res = await askAmmaConversation({
      messages: [{ role: 'user', content: 'hi' }],
      language: 'en',
      style: 'Soft Amma',
    });

    expect(res).toEqual({ reply: 'Hello sai, I am here.', mode: 'cloud' });
  });

  it('falls back cleanly to local mode when Firebase returns functions/internal', async () => {
    const internalError = Object.assign(new Error('internal'), { code: 'functions/internal' });
    mocks.httpsCallable.mockReturnValue(async () => {
      throw internalError;
    });

    const res = await askAmmaConversation({
      messages: [{ role: 'user', content: 'hi' }],
      language: 'en',
      style: 'Soft Amma',
    });

    expect(res.mode).toBe('local');
    expect(res.reply).toContain('sai');
    expect(res.notice).toContain('chatWithAmma');
  });

  it('rethrows actionable auth error on functions/unauthenticated', async () => {
    const authError = Object.assign(new Error('unauthenticated'), { code: 'functions/unauthenticated' });
    mocks.httpsCallable.mockReturnValue(async () => {
      throw authError;
    });

    await expect(
      askAmmaConversation({
        messages: [{ role: 'user', content: 'hi' }],
        language: 'en',
        style: 'Soft Amma',
      }),
    ).rejects.toThrow(/Reconnect your account in Settings/i);
  });

  it('supports Tenglish local companion replies when signed out', async () => {
    mocks.auth.currentUser = null;

    const res = await askAmmaConversation({
      messages: [{ role: 'user', content: 'Help me plan my day' }],
      language: 'tenglish',
      style: 'Soft Amma',
    });

    expect(res.mode).toBe('local');
    expect(res.reply).toContain('sai');
    expect(res.reply).toContain('one step at a time');
  });
});
