// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/offlineDb', () => {
  const noop = () => Promise.resolve(undefined);
  const table = () => ({ put: noop, bulkPut: noop, delete: noop, get: () => Promise.resolve(undefined) });
  return {
    localDb: {
      classes: table(),
      tasks: table(),
      attendance: table(),
      moods: table(),
      events: table(),
      reminders: table(),
    },
    recordLocalEvent: noop,
  };
});

import { useAmmaStore } from './store';

describe('useAmmaStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useAmmaStore.getState().resetAll();
  });

  it('adds, updates, and removes classes sorted by start time', () => {
    const id = useAmmaStore.getState().addClass({
      subject: 'Algorithms',
      start: '08:00',
      end: '09:00',
      room: 'A-101',
      professor: 'Dr. Sen',
      weekday: 1,
    });
    expect(useAmmaStore.getState().classes[0].id).toBe(id);

    useAmmaStore.getState().updateClass(id, { room: 'A-202' });
    expect(useAmmaStore.getState().classes.find((c) => c.id === id)?.room).toBe('A-202');
    expect(useAmmaStore.getState().attendance['Algorithms']).toEqual({ held: 0, attended: 0 });

    useAmmaStore.getState().updateAttendance('Algorithms', 10, 9, 'manual');
    useAmmaStore.getState().updateClass(id, { subject: 'Data Structures' });
    expect(useAmmaStore.getState().attendance['Algorithms']).toBeUndefined();
    expect(useAmmaStore.getState().attendance['Data Structures']).toEqual({ held: 10, attended: 9 });

    useAmmaStore.getState().removeClass(id);
    expect(useAmmaStore.getState().classes.some((c) => c.id === id)).toBe(false);
    expect(useAmmaStore.getState().attendance['Data Structures']).toBeUndefined();
  });

  it('clamps attended count to held and tracks attendance source transitions', () => {
    useAmmaStore.getState().updateAttendance('Chemistry', 10, 15, 'location');
    expect(useAmmaStore.getState().attendance['Chemistry']).toEqual({ held: 10, attended: 10 });
    expect(useAmmaStore.getState().attendanceSources['Chemistry']).toBe('location');

    useAmmaStore.getState().updateAttendance('Physics Lab', 17, 12, 'location');
    expect(useAmmaStore.getState().attendanceSources['Physics Lab']).toBe('mixed');
  });

  it('caps emergency passes at two and approves gmail items without duplicating tasks', () => {
    expect(useAmmaStore.getState().usePass()).toBe(true);
    expect(useAmmaStore.getState().usePass()).toBe(true);
    expect(useAmmaStore.getState().usePass()).toBe(false);

    useAmmaStore.getState().setGmailItems([
      {
        id: 'g1',
        sender: 'notices@college.edu',
        subject: 'OS Assignment 3',
        type: 'Assignment',
        dueDate: '2026-12-15',
        confidence: 0.9,
        state: 'pending',
      },
    ]);
    useAmmaStore.getState().reviewGmailItem('g1', 'approved');
    useAmmaStore.getState().reviewGmailItem('g1', 'approved');

    const matching = useAmmaStore.getState().tasks.filter((t) => t.title === 'OS Assignment 3');
    expect(matching).toHaveLength(1);
    expect(useAmmaStore.getState().gmailItems[0].state).toBe('approved');

    // Items without a detected due date still create a task when approved.
    useAmmaStore.getState().setGmailItems([
      {
        id: 'g2',
        sender: 'lab@college.edu',
        subject: 'Chemistry Lab Viva',
        type: 'Exam',
        dueDate: null,
        confidence: 0.6,
        state: 'pending',
      },
    ]);
    useAmmaStore.getState().reviewGmailItem('g2', 'approved');
    const noDateTask = useAmmaStore.getState().tasks.find((t) => t.title === 'Chemistry Lab Viva');
    expect(noDateTask).toBeTruthy();
    expect(noDateTask?.due).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
