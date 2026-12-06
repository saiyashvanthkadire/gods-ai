// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  updateProfile: vi.fn(async () => undefined),
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: unknown) => void) => {
    cb(null);
    return () => {};
  }),
  syncNow: vi.fn(async () => undefined),
}));

vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {
    setCustomParameters() {}
  },
  signInWithEmailAndPassword: mocks.signInWithEmailAndPassword,
  createUserWithEmailAndPassword: mocks.createUserWithEmailAndPassword,
  sendPasswordResetEmail: mocks.sendPasswordResetEmail,
  signInWithPopup: mocks.signInWithPopup,
  signOut: mocks.signOut,
  updateProfile: mocks.updateProfile,
  onAuthStateChanged: mocks.onAuthStateChanged,
}));

vi.mock('../services/firebase', () => ({
  auth: {},
  firebaseConfigured: true,
}));

vi.mock('../services/cloudSync', () => ({
  subscribeCloudSync: (cb: (s: { status: string; lastSyncedAt: number | null }) => void) => {
    cb({ status: 'idle', lastSyncedAt: null });
    return () => {};
  },
  syncNow: mocks.syncNow,
}));

vi.mock('../services/offlineDb', () => {
  const noop = () => Promise.resolve(undefined);
  const table = () => ({ put: noop, bulkPut: noop, delete: noop, get: () => Promise.resolve(undefined) });
  return { localDb: { classes: table(), tasks: table(), attendance: table(), moods: table() } };
});

import { useAmmaStore } from '../state/store';
import { AuthPage } from './AuthPage';

describe('AuthPage', () => {
  beforeEach(() => {
    localStorage.clear();
    useAmmaStore.getState().resetAll();
    mocks.signInWithEmailAndPassword.mockReset();
    mocks.createUserWithEmailAndPassword.mockReset();
    mocks.syncNow.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('creates an account with student name and syncs to Firebase', async () => {
    mocks.createUserWithEmailAndPassword.mockResolvedValue({ user: { uid: 'u1', email: 'sai@example.com' } });

    render(
      <MemoryRouter>
        <AuthPage entryMode />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Sai' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'sai@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create account & save to Firebase/i }));

    await waitFor(() => {
      expect(mocks.createUserWithEmailAndPassword).toHaveBeenCalledWith({}, 'sai@example.com', 'secret123');
      expect(mocks.syncNow).toHaveBeenCalledTimes(1);
    });
    expect(useAmmaStore.getState().profile.name).toBe('Sai');
  });

  it('allows continuing offline without an account', () => {
    const onContinueGuest = vi.fn();
    render(
      <MemoryRouter>
        <AuthPage entryMode onContinueGuest={onContinueGuest} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Continue without account/i }));
    expect(localStorage.getItem('amma-guest-mode')).toBe('true');
    expect(onContinueGuest).toHaveBeenCalledTimes(1);
  });
});
