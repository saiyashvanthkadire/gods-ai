import { evaluateGeofence, impossibleSpeed, type Coordinates } from '@amma/engine';
import { useAmmaStore } from '../state/store';
import { readNativeLastLocation } from './androidUsage';
import { recordLocalEvent } from './offlineDb';
import { getClassLocation } from './classLocations';

export type SavedPlace = { latitude: number; longitude: number; label: string; radius: number };
const STORAGE = 'amma-geofence-v1';

export function getPlaces(): { home?: SavedPlace; college?: SavedPlace } {
  try {
    return JSON.parse(localStorage.getItem(STORAGE) || '{}');
  } catch {
    return {};
  }
}

export function savePlaces(places: { home?: SavedPlace; college?: SavedPlace }) {
  localStorage.setItem(STORAGE, JSON.stringify(places));
}

function getPositionOnce(options: PositionOptions): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(Object.assign(new Error('Location is not available in this browser.'), { code: 0 }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
          timestamp: p.timestamp,
        }),
      (e) => reject(e),
      options,
    );
  });
}

function formatGeoError(err: unknown): Error {
  const code = typeof err === 'object' && err && 'code' in err ? Number((err as { code?: unknown }).code) : 0;
  if (code === 1) {
    return new Error(
      'Location permission was denied. Enable Location in browser/App Info settings (and in Appilix Permissions if using an Appilix APK).',
    );
  }
  if (code === 3) {
    return new Error('Location check timed out. Turn on phone GPS/Location and try near a window or open area.');
  }
  return new Error('Could not read location. Check phone GPS settings or confirm manually.');
}

/** Reads device coordinates, falling back to network/coarse GPS and native last-known location in WebView APKs. */
export async function locate(): Promise<Coordinates> {
  if (!navigator.geolocation) {
    const native = readNativeLastLocation();
    if (native?.ok && native.latitude != null && native.longitude != null) {
      return {
        latitude: native.latitude,
        longitude: native.longitude,
        accuracy: native.accuracy ?? 50,
        timestamp: native.timestamp ?? Date.now(),
      };
    }
    throw new Error('Location is not available in this browser or APK.');
  }

  try {
    return await getPositionOnce({ enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 });
  } catch (firstErr) {
    const code = typeof firstErr === 'object' && firstErr && 'code' in firstErr ? Number((firstErr as { code?: unknown }).code) : 0;
    if (code === 1) {
      throw formatGeoError(firstErr);
    }
    try {
      return await getPositionOnce({ enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
    } catch (secondErr) {
      const native = readNativeLastLocation();
      if (native?.ok && native.latitude != null && native.longitude != null) {
        return {
          latitude: native.latitude,
          longitude: native.longitude,
          accuracy: native.accuracy ?? 50,
          timestamp: native.timestamp ?? Date.now(),
        };
      }
      throw formatGeoError(secondErr);
    }
  }
}

let previous: Coordinates | undefined;
let identicalCount = 0;

export async function checkCollegeArrival() {
  const place = getPlaces().college;
  if (!place) throw new Error('Set your college location first.');
  const point = await locate();
  const same = previous && previous.latitude === point.latitude && previous.longitude === point.longitude;
  const suspicious = previous && impossibleSpeed(previous, point);
  identicalCount = same ? identicalCount + 1 : 0;
  previous = point;
  const result = evaluateGeofence(point, place, place.radius);
  if (suspicious || identicalCount >= 3 || point.accuracy <= 0) {
    const reason =
      point.accuracy <= 0 ? 'invalid_accuracy' : suspicious ? 'impossible_speed_jump' : 'repeated_coordinates';
    await recordLocalEvent({ type: 'location_check', state: 'unverified', reason });
    return {
      ...result,
      inside: null,
      confidence: 'unverified' as const,
      reason: 'Location signals look inconsistent. Arrival is unverified; you can confirm manually.',
    };
  }
  await recordLocalEvent({ type: 'location_check', state: result.confidence, reason: result.reason });
  return result;
}

export async function checkCollegePresence() {
  const place = getPlaces().college;
  if (!place) throw new Error('Set your college location first.');
  const point = await locate();
  const result = evaluateGeofence(point, place, place.radius);
  await recordLocalEvent({
    type: 'class_location_check',
    state: result.confidence,
    reason:
      result.inside === false && result.confidence === 'confirmed'
        ? 'outside_college'
        : result.inside === true && result.confidence === 'confirmed'
          ? 'inside_college'
          : result.reason,
  });
  return result;
}

export async function checkClassPresence(item: { id: string }) {
  const pin = getClassLocation(item.id);
  if (!pin) return { ...(await checkCollegePresence()), target: 'college' as const };
  const point = await locate();
  const result = evaluateGeofence(point, { latitude: pin.latitude, longitude: pin.longitude }, 100);
  await recordLocalEvent({
    type: 'class_location_check',
    state: result.confidence,
    reason:
      result.inside === false && result.confidence === 'confirmed'
        ? 'outside_saved_class_pin'
        : result.inside === true && result.confidence === 'confirmed'
          ? 'at_saved_class_pin'
          : result.reason,
  });
  return { ...result, target: 'class' as const };
}

export function startCollegeWatch(
  onChange: (event: 'entered' | 'exited' | 'uncertain', message: string) => void,
) {
  if (!navigator.geolocation) return () => {};
  let previousPoint: Coordinates | undefined;
  let previousLat = 0;
  let previousLon = 0;
  let repeated = 0;
  let insideState: boolean | null = null;
  let targetId = '';
  const watch = navigator.geolocation.watchPosition(
    async (position) => {
      const now = new Date();
      const state = useAmmaStore.getState();
      const weekday = (now.getDay() + 6) % 7;
      const time = now.toTimeString().slice(0, 5);
      const activeClass = state.classes.find((item) => item.weekday === weekday && item.start <= time && item.end >= time);
      const pin = activeClass ? getClassLocation(activeClass.id) : undefined;
      const college = getPlaces().college;
      const target = pin
        ? { id: `class-${activeClass!.id}`, latitude: pin.latitude, longitude: pin.longitude, radius: 100, label: 'class' as const }
        : college
          ? { id: 'college', latitude: college.latitude, longitude: college.longitude, radius: college.radius, label: 'college' as const }
          : undefined;
      if (!target) return;
      if (target.id !== targetId) {
        targetId = target.id;
        insideState = null;
        previousPoint = undefined;
        repeated = 0;
      }
      const point: Coordinates = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        timestamp: position.timestamp,
      };
      if (point.latitude === previousLat && point.longitude === previousLon) repeated++;
      else repeated = 0;
      previousLat = point.latitude;
      previousLon = point.longitude;
      const jumped = previousPoint && impossibleSpeed(previousPoint, point);
      previousPoint = point;
      if (point.accuracy <= 0 || jumped || repeated >= 3) {
        await recordLocalEvent({
          type: 'location_check',
          state: 'unverified',
          reason: point.accuracy <= 0 ? 'invalid_accuracy' : jumped ? 'impossible_speed_jump' : 'repeated_coordinates',
        });
        onChange('uncertain', 'Location signals look uncertain. Amma will not mark attendance from this check.');
        return;
      }
      const result = evaluateGeofence(point, target, target.radius);
      if (result.confidence === 'uncertain' || result.inside === null) return;
      if (insideState !== result.inside) {
        insideState = result.inside;
        await recordLocalEvent({
          type: result.inside ? 'geofence_enter' : 'geofence_exit',
          state: 'confirmed',
          reason: target.label === 'class' ? (result.inside ? 'at_class_pin' : 'outside_class_pin') : result.reason,
        });
        onChange(
          result.inside ? 'entered' : 'exited',
          target.label === 'class'
            ? result.inside
              ? 'You reached the saved class location. Attendance can be marked present.'
              : 'You are outside the saved class location during class time.'
            : result.inside
              ? 'You reached your saved college area. Attendance can be marked present.'
              : 'You left the saved college area during a class window.',
        );
      }
    },
    (error) =>
      onChange(
        'uncertain',
        error.code === 1
          ? 'Location permission was denied. Enable Location in App Info or Appilix settings.'
          : 'Location is temporarily unavailable. Amma will keep checking.',
      ),
    { enableHighAccuracy: false, timeout: 20000, maximumAge: 15000 },
  );
  return () => navigator.geolocation.clearWatch(watch);
}
