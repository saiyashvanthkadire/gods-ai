// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAmmaStore } from '../state/store';
import { VoiceActionsPage } from './VoiceActionsPage';

describe('VoiceActionsPage Select Contact flow', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    localStorage.clear();
    useAmmaStore.getState().resetAll();
    delete window.AmmaNative;
    Object.defineProperty(navigator, 'contacts', { configurable: true, value: undefined });
  });

  it('shows Select Contact after a command and sends immediately when picking from saved contacts', async () => {
    useAmmaStore.getState().addVoiceContact({ name: 'Kiran Kumar', phone: '9876543210' });
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => ({} as Window));

    render(<VoiceActionsPage />);

    const input = screen.getByLabelText('Type a voice command');
    fireEvent.change(input, { target: { value: 'Open WhatsApp and send hello to Unknown' } });
    fireEvent.click(screen.getByRole('button', { name: /Run/i }));

    const selectBtn = await screen.findByRole('button', { name: /Select Contact/i });
    fireEvent.click(selectBtn);

    await screen.findByPlaceholderText(/Search contact name/i);
    const contactOption = await screen.findByRole('button', { name: /Kiran Kumar\s*9876543210/i });
    fireEvent.click(contactOption);

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        'https://wa.me/919876543210?text=hello',
        '_blank',
        'noopener,noreferrer',
      );
    });
  });

  it('uses Chrome Contact Picker when available and immediately opens WhatsApp for picked person', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => ({} as Window));
    Object.defineProperty(navigator, 'contacts', {
      configurable: true,
      value: {
        select: vi.fn(async () => [{ name: ['Priya'], tel: ['9876509999'] }]),
      },
    });

    render(<VoiceActionsPage />);

    const input = screen.getByLabelText('Type a voice command');
    fireEvent.change(input, { target: { value: 'Send reached safely to Priya' } });
    fireEvent.click(screen.getByRole('button', { name: /Run/i }));

    const selectBtn = await screen.findByRole('button', { name: /Select Contact/i });
    fireEvent.click(selectBtn);

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        'https://wa.me/919876509999?text=reached%20safely',
        '_blank',
        'noopener,noreferrer',
      );
    });
  });

  it('opens WhatsApp built-in contact picker when clicking Choose directly in WhatsApp', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => ({} as Window));

    render(<VoiceActionsPage />);

    const input = screen.getByLabelText('Type a voice command');
    fireEvent.change(input, { target: { value: 'Open WhatsApp and send hello to Mom' } });
    fireEvent.click(screen.getByRole('button', { name: /Run/i }));

    const waPickerBtn = await screen.findByRole('button', { name: /Choose directly in WhatsApp/i });
    fireEvent.click(waPickerBtn);

    expect(openSpy).toHaveBeenCalledWith(
      'https://wa.me/?text=hello',
      '_blank',
      'noopener,noreferrer',
    );
  });
});
