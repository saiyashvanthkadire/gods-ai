// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkClassPresence: vi.fn(),
  playAmmaVoice: vi.fn(async () => ({ spoken: true })),
  recordClassAttendance: vi.fn(async () => true),
  eventStore: new Map<string, unknown>(),
  sessionStore: new Map<string, unknown>(),
}));

vi.mock('./geo', () => ({
  checkClassPresence: mocks.checkClassPresence,
}));

vi.mock('./ammaVoice', () => ({
  playAmmaVoice: mocks.playAmmaVoice,
}));

vi.mock('./attendance', () => ({
  recordClassAttendance: mocks.recordClassAttendance,
}));

vi.mock('./offlineDb', () => ({
  localDb: {
    events: {
      get: async (id: string) => mocks.eventStore.get(id),
      add: async (entry: { id: string }) => {
        mocks.eventStore.set(entry.id, entry);
      },
    },
    attendanceSessions: {
      get: async (id: string) => mocks.sessionStore.get(id),
    },
    reminders: {
      where: () => ({ equals: () => ({ and: () => ({ toArray: async () => [] }) }) }),
    },
    transaction: async (_mode: string, _table: unknown, fn: () => Promise<boolean>) => fn(),
  },
}));

import { useAmmaStore } from '../state/store';
import {
  checkActiveClassLocationNow,
  finalizeEndedClassesToday,
  findActiveClassNow,
  normalizeHHMM,
} from './classLocationAlerts';
import { checkActiveClassIfNeeded } from './localScheduler';

describe('class-time location detection', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.eventStore.clear();
    mocks.sessionStore.clear();
    mocks.checkClassPresence.mockReset();
    mocks.playAmmaVoice.mockClear();
    mocks.recordClassAttendance.mockClear();
    useAmmaStore.getState().resetAll();
    useAmmaStore.getState().saveProfile({ name: 'sai', language: 'en', autoSpeakReminders: true });
    useAmmaStore.getState().setLocationEnabled(true);
  });

  it('normalizes single-digit hours and finds active scheduled class', () => {
    expect(normalizeHHMM('9:05')).toBe('09:05');
    const sampleDate = new Date(2026, 11, 5, 9, 30, 0); // Saturday 09:30 -> weekday 5
    const active = findActiveClassNow(
      [{ id: 'c-sat', subject: 'Chemistry', start: '9:00', end: '10:00', room: 'Lab 1', professor: '', weekday: 5 }],
      sampleDate,
    );
    expect(active?.id).toBe('c-sat');
  });

  it('triggers in-app event, notification, and voice when outside college during an active class', async () => {
    const now = new Date();
    const weekday = (now.getDay() + 6) % 7;
    const start = new Date(now.getTime() - 15 * 60_000).toTimeString().slice(0, 5);
    const end = new Date(now.getTime() + 45 * 60_000).toTimeString().slice(0, 5);
    useAmmaStore.setState({
      classes: [{ id: 'cls-1', subject: 'Physics', start, end, room: 'Room 201', professor: 'Dr. Rao', weekday }],
    });

    mocks.checkClassPresence.mockResolvedValue({
      inside: false,
      distanceM: 1200,
      confidence: 'confirmed',
      reason: 'outside_radius',
      target: 'college',
    });

    const alerts: string[] = [];
    const listener = (e: Event) => alerts.push((e as CustomEvent<{ body: string }>).detail.body);
    window.addEventListener('amma-class-alert', listener);

    const res = await checkActiveClassLocationNow();
    window.removeEventListener('amma-class-alert', listener);

    expect(res.status).toBe('outside');
    expect(alerts[0]).toMatch(/outside your saved college area/i);
    expect(alerts[0]).toMatch(/go and attend the class/i);
    expect(mocks.playAmmaVoice).toHaveBeenCalledTimes(1);
    expect(mocks.recordClassAttendance).not.toHaveBeenCalled();
  });

  it('records attendance and emits confirmation event when inside class/college location', async () => {
    const now = new Date();
    const weekday = (now.getDay() + 6) % 7;
    const start = new Date(now.getTime() - 10 * 60_000).toTimeString().slice(0, 5);
    const end = new Date(now.getTime() + 40 * 60_000).toTimeString().slice(0, 5);
    useAmmaStore.setState({
      classes: [{ id: 'cls-2', subject: 'Maths', start, end, room: 'Room 101', professor: '', weekday }],
    });

    mocks.checkClassPresence.mockResolvedValue({
      inside: true,
      distanceM: 35,
      confidence: 'confirmed',
      reason: 'inside_radius',
      target: 'class',
    });

    const presentMsgs: string[] = [];
    const listener = (e: Event) => presentMsgs.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('amma-class-present', listener);

    await checkActiveClassIfNeeded();
    window.removeEventListener('amma-class-present', listener);

    expect(mocks.recordClassAttendance).toHaveBeenCalledWith(expect.objectContaining({ id: 'cls-2' }), 'location');
    expect(presentMsgs[0]).toMatch(/Maths marked present/i);
    expect(mocks.playAmmaVoice).not.toHaveBeenCalled();
  });

  it('marks ended class absent when live GPS confirmed outside and student never arrived', async () => {
    const sampleNow = new Date(2026, 11, 5, 11, 5, 0); // Saturday 11:05 (weekday 5)
    const day = '2026-12-05';
    useAmmaStore.setState({
      classes: [
        { id: 'cls-3', subject: 'Biology', start: '09:00', end: '10:00', room: 'Room 12', professor: '', weekday: 5 },
        { id: 'cls-4', subject: 'English', start: '10:00', end: '11:00', room: 'Room 14', professor: '', weekday: 5 },
      ],
    });

    // cls-3 was confirmed outside and never marked attended -> should become absent
    mocks.eventStore.set(`class-outside-cls-3-${day}`, { id: `class-outside-cls-3-${day}` });
    // cls-4 had no GPS reading at all -> should NOT be falsely marked absent

    const count = await finalizeEndedClassesToday(sampleNow);
    expect(count).toBe(1);
    expect(mocks.recordClassAttendance).toHaveBeenCalledTimes(1);
    expect(mocks.recordClassAttendance).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cls-3' }),
      'location',
      day,
      'absent',
    );
  });
});
