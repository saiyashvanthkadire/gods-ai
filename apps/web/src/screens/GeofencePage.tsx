import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Bell, CheckCircle2, Crosshair, Home, LocateFixed, MapPin, Search, ShieldCheck, Volume2 } from 'lucide-react';
import { evaluateGeofence, type Coordinates } from '@amma/engine';
import { useAmmaStore } from '../state/store';
import { getPlaces, locate, savePlaces } from '../services/geo';
import { alertClassWhileOutside, checkActiveClassLocationNow } from '../services/classLocationAlerts';
import { canDeliverNotifications, requestWebPush } from '../services/notifications';
import { Badge, Button, Card, PageHeader } from '../components/ui';

type PlaceKey = 'home' | 'college';
const defaultCenter: L.LatLngExpression = [20.5937, 78.9629];

export function GeofencePage() {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<Record<PlaceKey, { marker: L.CircleMarker; circle: L.Circle }>>(
    {} as Record<PlaceKey, { marker: L.CircleMarker; circle: L.Circle }>,
  );
  const liveLayer = useRef<{ marker: L.CircleMarker; circle: L.Circle } | null>(null);

  const [places, setPlaces] = useState(getPlaces);
  const [selected, setSelected] = useState<PlaceKey>('college');
  const selectedRef = useRef<PlaceKey>(selected);
  selectedRef.current = selected;

  const [radii, setRadii] = useState<Record<PlaceKey, number>>(() => ({
    home: places.home?.radius || 300,
    college: places.college?.radius || 300,
  }));
  const radiiRef = useRef(radii);
  radiiRef.current = radii;
  const activeRadius = radii[selected];

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [livePoint, setLivePoint] = useState<Coordinates | null>(null);
  const [checkingNow, setCheckingNow] = useState(false);

  const reachTime = useAmmaStore((s) => s.reachTime);
  const classes = useAmmaStore((s) => s.classes);
  const locationEnabled = useAmmaStore((s) => s.locationEnabled);
  const setRoutine = useAmmaStore((s) => s.setRoutine);
  const setLocationEnabled = useAmmaStore((s) => s.setLocationEnabled);
  const [reachDraft, setReachDraft] = useState(reachTime);
  const [notificationsOn, setNotificationsOn] = useState(() => canDeliverNotifications());

  const setPlace = useCallback((key: PlaceKey, latitude: number, longitude: number) => {
    setPlaces((prev) => {
      const next = {
        ...prev,
        [key]: {
          latitude,
          longitude,
          label: key === 'home' ? 'Home' : 'College',
          radius: radiiRef.current[key],
        },
      };
      savePlaces(next);
      return next;
    });
    setStatus(`${key === 'home' ? 'Home' : 'College'} pin saved on this device.`);
  }, []);

  useEffect(() => {
    if (!container.current || map.current) return;
    const initialCollege = getPlaces().college;
    const current = L.map(container.current, { scrollWheelZoom: false }).setView(
      initialCollege ? [initialCollege.latitude, initialCollege.longitude] : defaultCenter,
      initialCollege ? 15 : 5,
    );
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(current);
    current.on('click', (event) => setPlace(selectedRef.current, event.latlng.lat, event.latlng.lng));
    map.current = current;
    const resizeTimer = window.setTimeout(() => current.invalidateSize(), 150);
    return () => {
      window.clearTimeout(resizeTimer);
      current.remove();
      map.current = null;
      liveLayer.current = null;
    };
  }, [setPlace]);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    for (const key of ['home', 'college'] as const) {
      layers.current[key]?.marker.remove();
      layers.current[key]?.circle.remove();
      const value = places[key];
      if (!value) continue;
      const color = key === 'college' ? '#b8452e' : '#39785f';
      const placeRadius = radii[key];
      const circle = L.circle([value.latitude, value.longitude], {
        radius: placeRadius,
        color,
        weight: 2,
        fillColor: color,
        fillOpacity: 0.12,
      }).addTo(current);
      const marker = L.circleMarker([value.latitude, value.longitude], {
        radius: 9,
        color: '#fff',
        weight: 3,
        fillColor: color,
        fillOpacity: 1,
      })
        .bindTooltip(`${key === 'home' ? 'Home' : 'College'} · ${placeRadius} m`)
        .on('click', (event) => {
          L.DomEvent.stopPropagation(event);
          setSelected(key);
        })
        .addTo(current);
      layers.current[key] = { circle, marker };
    }
  }, [places, radii]);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    liveLayer.current?.marker.remove();
    liveLayer.current?.circle.remove();
    if (!livePoint) {
      liveLayer.current = null;
      return;
    }
    const circle = L.circle([livePoint.latitude, livePoint.longitude], {
      radius: Math.min(Math.max(livePoint.accuracy, 15), 500),
      color: '#2563eb',
      weight: 1.5,
      fillColor: '#3b82f6',
      fillOpacity: 0.12,
    }).addTo(current);
    const marker = L.circleMarker([livePoint.latitude, livePoint.longitude], {
      radius: 8,
      color: '#fff',
      weight: 3,
      fillColor: '#2563eb',
      fillOpacity: 1,
    })
      .bindTooltip(`Your device (±${Math.round(livePoint.accuracy)} m)`)
      .addTo(current);
    liveLayer.current = { circle, marker };
  }, [livePoint]);

  useEffect(() => {
    const refresh = () => setNotificationsOn(canDeliverNotifications());
    window.addEventListener('amma-notification-permission', refresh);
    window.addEventListener('amma-native-resume', refresh);
    return () => {
      window.removeEventListener('amma-notification-permission', refresh);
      window.removeEventListener('amma-native-resume', refresh);
    };
  }, []);

  useEffect(() => {
    if (!locationEnabled || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setLivePoint({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp,
        });
      },
      () => undefined,
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [locationEnabled]);

  const useCurrentForSelected = async () => {
    try {
      setStatus('Reading live device location…');
      const point = await locate();
      setLivePoint(point);
      setLocationEnabled(true);
      setPlace(selected, point.latitude, point.longitude);
      map.current?.setView([point.latitude, point.longitude], 16);
      setStatus(
        `${selected === 'home' ? 'Home' : 'College'} pin saved at your live location (±${Math.round(point.accuracy)} m). Live class-time checks are enabled.`,
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Location could not be read.');
    }
  };

  const trackDeviceOnly = async () => {
    try {
      setStatus('Checking your device location…');
      const point = await locate();
      setLivePoint(point);
      setLocationEnabled(true);
      map.current?.setView([point.latitude, point.longitude], 16);
      setStatus(`Live device location updated (±${Math.round(point.accuracy)} m).`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Location could not be read.');
    }
  };

  const enableClassChecks = async () => {
    if (!locationEnabled) {
      try {
        const point = await locate();
        setLivePoint(point);
        setLocationEnabled(true);
        if (!places.college) {
          map.current?.setView([point.latitude, point.longitude], 15);
        }
        setStatus('Live class-time location checks enabled while Amma is open.');
      } catch (e) {
        setStatus(e instanceof Error ? e.message : 'Location permission is required for live checks.');
      }
    } else {
      setLocationEnabled(false);
      setStatus('Live class-time location checks paused.');
    }
  };

  const enableAlerts = async () => {
    const res = await requestWebPush();
    setNotificationsOn(canDeliverNotifications());
    setStatus(res.message);
  };

  const runLiveClassCheck = async () => {
    setCheckingNow(true);
    try {
      const point = await locate();
      setLivePoint(point);
      setLocationEnabled(true);
      const res = await checkActiveClassLocationNow({ forceAlert: true });
      setStatus(res.message);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not run class location check.');
    } finally {
      setCheckingNow(false);
    }
  };

  const testOutsideAlert = async () => {
    const sample = classes[0] || {
      id: 'preview-class',
      subject: 'Your scheduled class',
      start: '09:00',
      end: '10:00',
      room: 'Classroom',
      professor: '',
      weekday: (new Date().getDay() + 6) % 7,
    };
    await alertClassWhileOutside(sample, 'class_time', 'college', { force: true });
    setStatus(`Previewed outside-college notification and voice alert for ${sample.subject}.`);
  };

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
      );
      if (!response.ok) throw new Error('Address search is unavailable.');
      const results = (await response.json()) as { lat: string; lon: string; display_name: string }[];
      if (!results.length) {
        setStatus('No matching place found. Try a nearby landmark.');
        return;
      }
      const point = results[0];
      map.current?.setView([+point.lat, +point.lon], 16);
      setPlace(selected, +point.lat, +point.lon);
      setStatus(`Pin placed near ${point.display_name.split(',').slice(0, 2).join(',')}.`);
    } catch {
      setStatus('Address search needs an internet connection. You can tap the map to place a pin.');
    }
  };

  const collegeCheck =
    livePoint && places.college
      ? evaluateGeofence(livePoint, places.college, radii.college)
      : null;

  return (
    <div className="page">
      <PageHeader
        eyebrow="OPTIONAL · STORED ON THIS DEVICE"
        title="College geofence map"
        description="Set your college boundary, view your live device location, and get voice + notification alerts if you are outside during class."
        action={
          <Badge tone={locationEnabled ? 'success' : 'neutral'}>
            <ShieldCheck size={14} /> {locationEnabled ? 'Live check on' : 'Location off'}
          </Badge>
        }
      />
      <div className="map-layout">
        <Card className="map-panel">
          <div className="map-controls">
            <div className="map-control-row">
              <div className="place-chooser" role="group" aria-label="Choose map pin">
                <button
                  type="button"
                  className={selected === 'home' ? 'selected' : ''}
                  onClick={() => setSelected('home')}
                >
                  <Home size={15} />
                  Home {places.home ? '✓' : ''}
                </button>
                <button
                  type="button"
                  className={selected === 'college' ? 'selected' : ''}
                  onClick={() => setSelected('college')}
                >
                  <MapPin size={15} />
                  College {places.college ? '✓' : ''}
                </button>
              </div>
              <Button type="button" variant="secondary" className="locate-me-btn" onClick={() => void trackDeviceOnly()}>
                <LocateFixed size={15} />
                Locate my device
              </Button>
            </div>
            <form className="map-search" onSubmit={search}>
              <Search size={15} />
              <input
                aria-label="Search an address or landmark"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search college address or landmark"
              />
              <button type="submit">Search</button>
            </form>
          </div>
          <div
            ref={container}
            className="leaflet-map"
            role="application"
            aria-label="Map: tap to place the selected home or college pin"
          />
          <div className="map-foot">
            <span>
              <i className="map-dot home-dot" />
              Home
            </span>
            <span>
              <i className="map-dot college-dot" />
              College
            </span>
            <span>
              <i className="map-dot live-dot" />
              You
            </span>
            <span>Tap map to place {selected} pin</span>
          </div>
        </Card>

        <Card className="map-form">
          <div className="map-form-title">
            <span className="settings-icon">
              <MapPin />
            </span>
            <div>
              <h2>Live class-time checks</h2>
              <p>Checks your device location against your college pin while Amma is open.</p>
            </div>
          </div>

          <div className="live-geo-card" aria-live="polite">
            <div className="live-geo-head">
              <b>{livePoint ? 'Device location detected' : 'Live location not checked yet'}</b>
              {collegeCheck && (
                <Badge tone={collegeCheck.inside ? 'success' : collegeCheck.inside === false ? 'warning' : 'neutral'}>
                  {collegeCheck.inside === true
                    ? 'Inside college'
                    : collegeCheck.inside === false
                      ? 'Outside college'
                      : 'Signal uncertain'}
                </Badge>
              )}
            </div>
            <p>
              {livePoint
                ? collegeCheck?.distanceM != null
                  ? `${Math.round(collegeCheck.distanceM)} m from College pin · GPS ±${Math.round(livePoint.accuracy)} m`
                  : `GPS accuracy ±${Math.round(livePoint.accuracy)} m · Set a College pin on the map`
                : 'Tap "Locate my device" or enable live checks below.'}
            </p>
          </div>

          <label className="map-label">
            Pin to place on map click
            <select value={selected} onChange={(e) => setSelected(e.target.value as PlaceKey)}>
              <option value="home">Home</option>
              <option value="college">College</option>
            </select>
          </label>

          <Button type="button" variant="secondary" onClick={() => void useCurrentForSelected()}>
            <Crosshair size={16} />
            Set {selected} pin to my live location
          </Button>

          <div className="radius-setting">
            <div>
              <b>{selected === 'home' ? 'Home radius' : 'College radius'}</b>
              <strong>{activeRadius} m</strong>
            </div>
            <input
              type="range"
              min="100"
              max="1000"
              step="50"
              value={activeRadius}
              aria-label={selected === 'home' ? 'Home geofence radius' : 'College geofence radius'}
              onChange={(e) => {
                const next = +e.target.value;
                setRadii((prev) => ({ ...prev, [selected]: next }));
                if (places[selected]) {
                  const updated = {
                    ...places,
                    [selected]: { ...places[selected]!, radius: next },
                  };
                  setPlaces(updated);
                  savePlaces(updated);
                }
              }}
            />
            <div className="range-labels">
              <span>100 m</span>
              <span>1 km</span>
            </div>
            <small>
              Editing {selected === 'home' ? 'Home' : 'College'} boundary (default 300 m). GPS accuracy may vary indoors.
            </small>
          </div>

          <label className="map-label">
            College reach-by time
            <input
              type="time"
              value={reachDraft}
              onChange={(e) => {
                setReachDraft(e.target.value);
                setRoutine('reachTime', e.target.value);
              }}
            />
          </label>

          <div className="map-action-stack">
            <Button type="button" variant={locationEnabled ? 'secondary' : 'primary'} onClick={() => void enableClassChecks()}>
              <CheckCircle2 size={16} />
              {locationEnabled ? 'Live class checks: On (click to pause)' : 'Enable live class-time location checks'}
            </Button>
            {!notificationsOn && (
              <Button type="button" variant="secondary" onClick={() => void enableAlerts()}>
                <Bell size={16} />
                Allow notifications &amp; alerts
              </Button>
            )}
            <Button type="button" variant="secondary" disabled={checkingNow} onClick={() => void runLiveClassCheck()}>
              <LocateFixed size={16} />
              {checkingNow ? 'Checking class & GPS…' : 'Check current class location now'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => void testOutsideAlert()}>
              <Volume2 size={16} />
              Test class notification & voice alert
            </Button>
          </div>

          <div className="location-warning">
            <ShieldCheck size={17} />
            <span>
              While Amma is open, your location is checked at class start and continuously via GPS watch. If confirmed
              outside college during class, Amma shows an alert, sends a notification, and speaks a reminder to attend.
            </span>
          </div>

          {status && (
            <p className="map-status" role="status">
              {status}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
