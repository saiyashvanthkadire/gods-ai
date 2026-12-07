// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('leaflet', () => {
  const layerMock = () => ({
    addTo: vi.fn().mockReturnThis(),
    bindTooltip: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    remove: vi.fn(),
  });
  const mapInstance = {
    setView: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    invalidateSize: vi.fn(),
    remove: vi.fn(),
  };
  return {
    default: {
      map: vi.fn(() => mapInstance),
      tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
      circle: vi.fn(layerMock),
      circleMarker: vi.fn(layerMock),
      DomEvent: { stopPropagation: vi.fn() },
    },
  };
});

import { getPlaces, savePlaces } from '../services/geo';
import { GeofencePage } from './GeofencePage';

describe('GeofencePage radius switching', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    localStorage.clear();
    savePlaces({
      home: { latitude: 17.4, longitude: 78.4, label: 'Home', radius: 200 },
      college: { latitude: 17.5, longitude: 78.5, label: 'College', radius: 450 },
    });
  });

  it('switches between Home radius and College radius when selecting each place', () => {
    render(<GeofencePage />);

    expect(screen.getByText('College radius')).toBeTruthy();
    const collegeSlider = screen.getByLabelText('College geofence radius') as HTMLInputElement;
    expect(collegeSlider.value).toBe('450');

    fireEvent.click(screen.getByRole('button', { name: /Home/i }));
    expect(screen.getByText('Home radius')).toBeTruthy();
    const homeSlider = screen.getByLabelText('Home geofence radius') as HTMLInputElement;
    expect(homeSlider.value).toBe('200');

    fireEvent.change(homeSlider, { target: { value: '350' } });
    expect(getPlaces().home?.radius).toBe(350);
    expect(getPlaces().college?.radius).toBe(450);

    fireEvent.click(screen.getByRole('button', { name: /College/i }));
    expect(screen.getByText('College radius')).toBeTruthy();
    const updatedCollegeSlider = screen.getByLabelText('College geofence radius') as HTMLInputElement;
    expect(updatedCollegeSlider.value).toBe('450');

    fireEvent.change(updatedCollegeSlider, { target: { value: '600' } });
    expect(getPlaces().college?.radius).toBe(600);
    expect(getPlaces().home?.radius).toBe(350);
  });
});
