// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('recharts', () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Box,
    BarChart: ({ data, children }: { data?: { subject: string }[]; children?: React.ReactNode }) => (
      <div data-testid="subject-chart" data-subjects={(data || []).map((d) => d.subject).join(',')}>
        {children}
      </div>
    ),
    Bar: Box,
    CartesianGrid: Box,
    Tooltip: Box,
    XAxis: Box,
    YAxis: Box,
  };
});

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
      attendanceSessions: {
        orderBy: () => ({ reverse: () => ({ toArray: async () => [] }) }),
      },
    },
  };
});

import { useAmmaStore } from '../state/store';
import { AttendancePage } from './AttendancePage';

describe('AttendancePage timetable sync', () => {
  beforeEach(() => {
    localStorage.clear();
    useAmmaStore.getState().resetAll();
  });

  afterEach(() => {
    cleanup();
  });

  it('displays only timetable subjects across sections and updates automatically when timetable changes', () => {
    render(<AttendancePage />);

    // Initial timetable subjects are shown
    expect(screen.getAllByText('Mathematics II').length).toBeGreaterThan(0);
    expect(screen.getByTestId('subject-chart').getAttribute('data-subjects')).toContain('Mathematics II');

    let addedId = '';
    act(() => {
      addedId = useAmmaStore.getState().addClass({
        subject: 'Operating Systems',
        start: '15:00',
        end: '16:00',
        room: 'C-101',
        professor: '',
        weekday: 3,
      });
    });

    expect(screen.getAllByText('Operating Systems').length).toBeGreaterThan(0);
    expect(screen.getByTestId('subject-chart').getAttribute('data-subjects')).toContain('Operating Sy…');

    act(() => {
      useAmmaStore.getState().removeClass(addedId);
    });

    expect(screen.queryByText('Operating Systems')).not.toBeInTheDocument();
    expect(screen.getByTestId('subject-chart').getAttribute('data-subjects')).not.toContain('Operating Sy…');
  });
});
