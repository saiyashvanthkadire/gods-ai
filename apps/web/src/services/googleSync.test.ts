// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractEmailTask, scanGmailInboxWithFallback, syncClassroomWithFallback } from './googleSync';

describe('googleSync fallback', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('extracts assignment/exam types and ISO, month-name, or slash dates from subjects', () => {
    expect(extractEmailTask('Physics assignment due 2026-12-15', 'Please submit')).toEqual({
      type: 'Assignment',
      dueDate: '2026-12-15',
      confidence: 0.82,
    });
    expect(extractEmailTask('Mid-semester exam on 20/12/2026', '')).toEqual({
      type: 'Exam',
      dueDate: '2026-12-20',
      confidence: 0.82,
    });
    expect(extractEmailTask('DBMS Quiz 2 on 18 Dec 2026', '')).toEqual({
      type: 'Exam',
      dueDate: '2026-12-18',
      confidence: 0.82,
    });
  });

  it('scans Gmail directly via REST API even when sender allow-list is blank', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ messages: [{ id: 'm1' }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          snippet: 'Submit lab report by 2026-12-14',
          payload: {
            headers: [
              { name: 'From', value: 'Faculty <faculty@college.edu>' },
              { name: 'Subject', value: 'Physics Assignment Submission' },
            ],
          },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const res = await scanGmailInboxWithFallback('ya29.test', '');
    expect(res.checked).toBe(1);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      id: 'm1',
      sender: 'faculty@college.edu',
      type: 'Assignment',
      dueDate: '2026-12-14',
    });
  });

  it('syncs Classroom coursework and Calendar events directly via REST API', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ courses: [{ id: 'c1', name: 'Maths II' }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          courseWork: [{ title: 'Problem Set 4', dueDate: { year: 2026, month: 12, day: 18 } }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [{ summary: 'Seminar', start: { dateTime: '2026-12-16T10:00:00Z' } }],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const res = await syncClassroomWithFallback('ya29.test');
    expect(res.items).toEqual([
      { title: 'Problem Set 4', due: '2026-12-18', course: 'Maths II' },
      { title: 'Seminar', due: '2026-12-16', course: 'Google Calendar' },
    ]);
  });
});
