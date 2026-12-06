// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AndroidUsageCard } from './AndroidUsageCard';

describe('AndroidUsageCard', () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.AmmaNative;
  });

  afterEach(() => {
    cleanup();
    delete window.AmmaNative;
  });

  it('explains Android requirement when running in a standard browser', () => {
    render(<AndroidUsageCard />);
    expect(screen.getByText(/Other-app usage needs the installed Android version of Amma/i)).toBeInTheDocument();
  });

  it('displays native usage totals and saves selected app settings through AmmaNative', () => {
    const saveConfig = vi.fn((raw: string) => {
      const parsed = JSON.parse(raw) as { enabled: boolean; dailyLimitMinutes: number; selectedPackages: string[] };
      return JSON.stringify({
        native: true,
        usageAccess: true,
        notifications: true,
        enabled: parsed.enabled,
        dailyLimitMinutes: parsed.dailyLimitMinutes,
        selectedPackages: parsed.selectedPackages,
        saved: true,
      });
    });

    window.AmmaNative = {
      getStatus: () =>
        JSON.stringify({
          native: true,
          usageAccess: true,
          notifications: true,
          enabled: false,
          dailyLimitMinutes: 90,
          selectedPackages: [],
        }),
      getTodayUsage: () =>
        JSON.stringify({
          usageAccess: true,
          dailyLimitMinutes: 90,
          totalMinutes: 35,
          apps: [{ packageName: 'com.instagram.android', minutes: 35 }],
        }),
      saveConfig,
      clearConfig: vi.fn(),
      openUsageAccessSettings: vi.fn(),
      requestNotificationPermission: vi.fn(),
      openNotificationSettings: vi.fn(),
      startSpeechRecognition: vi.fn(),
      stopSpeechRecognition: vi.fn(),
      speak: vi.fn(),
      stopSpeaking: vi.fn(),
    };

    render(<AndroidUsageCard />);

    expect(screen.getByText('35 / 90 min')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Instagram/i));
    expect(saveConfig).toHaveBeenCalledTimes(1);
    expect(JSON.parse(saveConfig.mock.calls[0][0])).toMatchObject({
      selectedPackages: ['com.instagram.android'],
      dailyLimitMinutes: 90,
    });
  });
});
