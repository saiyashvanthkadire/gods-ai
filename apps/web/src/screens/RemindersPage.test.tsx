// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/offlineDb', () => {
  const noop = () => Promise.resolve(undefined);
  const table = () => ({ put: noop, bulkPut: noop, delete: noop, get: () => Promise.resolve(undefined) });
  return {
    localDb: { classes: table(), tasks: table(), attendance: table(), moods: table() },
  };
});

import { useAmmaStore } from '../state/store';
import { RemindersPage } from './RemindersPage';

describe('RemindersPage', () => {
  beforeEach(() => {
    localStorage.clear();
    useAmmaStore.getState().resetAll();
  });

  afterEach(() => {
    cleanup();
  });

  it('creates and removes a daily reminder and shows accurate spoken reminder guidance', () => {
    render(<RemindersPage />);

    expect(screen.getByText(/Spoken reminders play automatically while Amma is open/i)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Pack your lab coat'), {
      target: { value: 'Take water bottle' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add reminder/i }));

    expect(screen.getByText('Take water bottle')).toBeInTheDocument();
    expect(useAmmaStore.getState().dailyReminders).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Delete reminder Take water bottle' }));
    expect(screen.queryByText('Take water bottle')).not.toBeInTheDocument();
    expect(useAmmaStore.getState().dailyReminders).toHaveLength(0);
  });
});
