import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Crosshair, FileUp, LocateFixed, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAmmaStore, type ClassEntry } from '../state/store';
import { Badge, Button, Card, EmptyState, PageHeader } from '../components/ui';
import { locate } from '../services/geo';
import { getClassLocation, removeClassLocation, saveClassLocation, type ClassLocationPin } from '../services/classLocations';
import { checkActiveClassLocationNow, finalizeEndedClassesToday, normalizeHHMM } from '../services/classLocationAlerts';
import { attendanceDateNow } from '../services/attendance';
import { localDb } from '../services/offlineDb';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
type ClassDraft = { subject: string; start: string; end: string; room: string; professor: string; pin?: ClassLocationPin };
type TodayClassStatus = 'attended' | 'absent' | 'outside';

export function TimetablePage() {
  const { t } = useTranslation();
  const classes = useAmmaStore((s) => s.classes);
  const locationEnabled = useAmmaStore((s) => s.locationEnabled);
  const setLocationEnabled = useAmmaStore((s) => s.setLocationEnabled);
  const addClass = useAmmaStore((s) => s.addClass);
  const removeClass = useAmmaStore((s) => s.removeClass);
  const updateClass = useAmmaStore((s) => s.updateClass);

  const todayWeekday = (new Date().getDay() + 6) % 7;
  const [day, setDay] = useState(todayWeekday > 5 ? 0 : todayWeekday);
  const [modal, setModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ClassDraft>({ subject: '', start: '09:00', end: '10:00', room: '', professor: '' });
  const [locationStatus, setLocationStatus] = useState('');
  const [checkMessage, setCheckMessage] = useState('');
  const [todayStatuses, setTodayStatuses] = useState<Record<string, TodayClassStatus>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshTodayStatuses = useCallback(async () => {
    const today = attendanceDateNow();
    const [sessions, events] = await Promise.all([
      localDb.attendanceSessions.where('date').equals(today).toArray(),
      localDb.events.where('type').equals('class_outside_alert').toArray(),
    ]);
    const next: Record<string, TodayClassStatus> = {};
    for (const ev of events) {
      if (ev.id.endsWith(`-${today}`) && ev.details) next[ev.details] = 'outside';
    }
    for (const session of sessions) {
      if (session.classId) next[session.classId] = session.status;
    }
    setTodayStatuses(next);
  }, []);

  useEffect(() => {
    void refreshTodayStatuses();
    const onUpdate = () => void refreshTodayStatuses();
    window.addEventListener('amma-class-present', onUpdate);
    window.addEventListener('amma-class-absent', onUpdate);
    window.addEventListener('amma-class-alert', onUpdate);
    return () => {
      window.removeEventListener('amma-class-present', onUpdate);
      window.removeEventListener('amma-class-absent', onUpdate);
      window.removeEventListener('amma-class-alert', onUpdate);
    };
  }, [classes, refreshTodayStatuses]);

  const visible = useMemo(
    () => classes.filter((c) => c.weekday === day).sort((a, b) => a.start.localeCompare(b.start)),
    [classes, day],
  );

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.subject.trim()) return;
    const { pin, ...rawFields } = draft;
    const fields = { ...rawFields, start: normalizeHHMM(rawFields.start), end: normalizeHHMM(rawFields.end) };
    if (editingId) {
      updateClass(editingId, { ...fields, weekday: day });
      if (pin) saveClassLocation(editingId, pin);
      else removeClassLocation(editingId);
    } else {
      const id = addClass({ ...fields, weekday: day });
      if (pin) saveClassLocation(id, pin);
    }
    setEditingId(null);
    setDraft({ subject: '', start: '09:00', end: '10:00', room: '', professor: '' });
    setLocationStatus('');
    setModal(false);
  };

  const editClass = (item: ClassEntry) => {
    setDay(item.weekday);
    setEditingId(item.id);
    const pin = getClassLocation(item.id);
    setDraft({ subject: item.subject, start: item.start, end: item.end, room: item.room, professor: item.professor, pin });
    setLocationStatus(pin ? 'Live GPS pin is saved privately on this device.' : '');
    setModal(true);
  };

  const pinCurrentLocation = async () => {
    try {
      setLocationStatus('Getting the device location…');
      const point = await locate();
      setLocationEnabled(true);
      setDraft((current) => ({
        ...current,
        pin: { latitude: point.latitude, longitude: point.longitude, accuracy: point.accuracy, savedAt: Date.now() },
      }));
      setLocationStatus(`Current location pinned (±${Math.round(point.accuracy)} m). Live class-time checks enabled.`);
    } catch (error) {
      setLocationStatus(error instanceof Error ? error.message : 'Location could not be read.');
    }
  };

  const runCheckNow = async () => {
    try {
      await locate();
      setLocationEnabled(true);
      await finalizeEndedClassesToday();
      const result = await checkActiveClassLocationNow({ forceAlert: true });
      setCheckMessage(result.message);
      await refreshTodayStatuses();
    } catch (error) {
      setCheckMessage(error instanceof Error ? error.message : 'Could not check device location.');
    }
  };

  const importCsv = async (file?: File) => {
    if (!file) return;
    const rows = parseCsv(await file.text());
    const headers = (rows.shift() || []).map((value) => value.toLowerCase().trim());
    rows.forEach((row) => {
      const at = (names: string[], fallback: number) => {
        const index = headers.findIndex((header) => names.includes(header));
        return index < 0 ? row[fallback] || '' : row[index] || '';
      };
      const subject = at(['subject', 'course', 'class'], 0);
      const start = normalizeHHMM(at(['start', 'start time', 'from'], 1));
      const end = normalizeHHMM(at(['end', 'end time', 'to'], 2));
      if (!subject || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return;
      const room = at(['room', 'location'], 3);
      const professor = at(['professor', 'teacher', 'instructor'], 4);
      const weekdayRaw = at(['weekday', 'day'], 5).toLowerCase();
      const weekday = weekdays.findIndex(
        (name) => name.toLowerCase() === weekdayRaw || name.slice(0, 3).toLowerCase() === weekdayRaw,
      );
      addClass({ subject, start, end, room, professor, weekday: weekday < 0 ? day : weekday });
    });
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="YOUR WEEK, AT A GLANCE"
        title={t('timetable')}
        description="Keep your Monday–Saturday class times, live attendance checks, and reminders together."
        action={
          <div className="header-actions">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => void importCsv(e.target.files?.[0])}
            />
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <FileUp size={17} />
              Import CSV
            </Button>
            <Button
              onClick={() => {
                setEditingId(null);
                setDraft({ subject: '', start: '09:00', end: '10:00', room: '', professor: '' });
                setModal(true);
              }}
            >
              <Plus size={17} />
              Add class
            </Button>
          </div>
        }
      />

      <Card className="schedule-card mobile-schedule-card">
        <div className="day-tabs" role="tablist" aria-label="Weekday">
          {weekdays.map((name, i) => (
            <button
              key={name}
              role="tab"
              aria-selected={day === i}
              className={day === i ? 'selected' : ''}
              onClick={() => setDay(i)}
            >
              <span>{name.slice(0, 3)}</span>
              <small>{i + 1}</small>
            </button>
          ))}
        </div>
        <div className="schedule-day-head">
          <div>
            <h2>{weekdays[day]}</h2>
            <p>{visible.length} classes scheduled</p>
          </div>
          <Badge tone="soft">
            <CalendarDays size={14} /> Weekly schedule
          </Badge>
        </div>
        {visible.length ? (
          <div className="class-list">
            {visible.map((item) => (
              <ClassRow
                key={item.id}
                item={item}
                liveStatus={day === todayWeekday ? todayStatuses[item.id] : undefined}
                onEdit={() => editClass(item)}
                onDelete={() => removeClass(item.id)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            title={t('noClasses')}
            body="Add a class or choose another day to see your schedule."
            action={
              <Button
                onClick={() => {
                  setEditingId(null);
                  setModal(true);
                }}
              >
                <Plus size={16} />
                Add your first class
              </Button>
            }
          />
        )}
        <div className="schedule-note">
          <span className="note-icon">i</span>
          <span>
            {locationEnabled
              ? 'Automatic Mon–Sat class-time detection is ON: in class radius = Present automatically; outside during class = alert to attend, and Absent if you do not arrive before class ends.'
              : 'Automatic class-time location detection is OFF. Enable live location to check presence and mark Present/Absent automatically.'}
          </span>
          <Button variant="secondary" onClick={() => void runCheckNow()}>
            <LocateFixed size={14} />
            {locationEnabled ? 'Check now' : 'Enable & check'}
          </Button>
        </div>
        {checkMessage && (
          <p className="inline-status" role="status" style={{ margin: '10px 14px 14px' }}>
            {checkMessage}
          </p>
        )}
      </Card>

      <Card className="desktop-week-card">
        <div className="schedule-day-head">
          <div>
            <h2>Weekly timetable</h2>
            <p>Drag a class card’s lower edge to adjust its end time. Keyboard resize controls are included.</p>
          </div>
          <div className="header-actions">
            <Button variant="secondary" onClick={() => void runCheckNow()}>
              <LocateFixed size={15} />
              {locationEnabled ? 'Check class location now' : 'Enable live class checks'}
            </Button>
            <Badge tone="soft">
              <CalendarDays size={14} /> Mon – Sat
            </Badge>
          </div>
        </div>
        <WeeklyGrid
          classes={classes}
          todayWeekday={todayWeekday}
          todayStatuses={todayStatuses}
          onResize={(item, end) => updateClass(item.id, { end })}
          onSelectDay={setDay}
        />
        <div className="schedule-note">
          <span className="note-icon">i</span>
          <span>
            {locationEnabled
              ? 'Live Mon–Sat class checks are ON: Amma detects your GPS at class time, alerts if outside college, and automatically marks Present (or Absent if confirmed outside all class).'
              : 'Enable live class checks to automatically detect attendance (Present / Absent) at each scheduled class time.'}
          </span>
        </div>
        {checkMessage && (
          <p className="inline-status" role="status" style={{ marginTop: '10px' }}>
            {checkMessage}
          </p>
        )}
      </Card>

      {modal && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(false);
          }}
        >
          <form
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="class-dialog-title"
            onSubmit={save}
          >
            <div className="dialog-head">
              <div>
                <span className="eyebrow">{weekdays[day]}</span>
                <h2 id="class-dialog-title">{editingId ? 'Edit class' : 'Add a class'}</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Close"
                onClick={() => {
                  setModal(false);
                  setEditingId(null);
                }}
              >
                <X />
              </button>
            </div>
            <label>
              Subject
              <input
                autoFocus
                required
                value={draft.subject}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                placeholder="e.g. Mathematics II"
              />
            </label>
            <div className="form-row">
              <label>
                Starts
                <input
                  type="time"
                  required
                  value={draft.start}
                  onChange={(e) => setDraft({ ...draft, start: e.target.value })}
                />
              </label>
              <label>
                Ends
                <input
                  type="time"
                  required
                  value={draft.end}
                  onChange={(e) => setDraft({ ...draft, end: e.target.value })}
                />
              </label>
            </div>
            <label>
              Room or venue name
              <input
                value={draft.room}
                onChange={(e) => setDraft({ ...draft, room: e.target.value })}
                placeholder="Building and room (optional if you pin the location)"
              />
            </label>
            <div className="class-location-pin">
              <Button type="button" variant="secondary" onClick={() => void pinCurrentLocation()}>
                <Crosshair size={16} />
                Use current device location
              </Button>
              {Boolean(draft.pin) && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setDraft((current) => ({ ...current, pin: undefined }));
                    setLocationStatus('Class GPS pin removed.');
                  }}
                >
                  Remove GPS pin
                </Button>
              )}
            </div>
            {locationStatus && (
              <p className="inline-status" role="status">
                {locationStatus}
              </p>
            )}
            <small className="field-hint">
              The GPS pin is used only on this device to check class arrival. It cannot identify a room number.{' '}
              {locationEnabled
                ? 'Live location checks are enabled.'
                : 'Pinning a location enables live checks automatically.'}
            </small>
            <label>
              Professor
              <input
                value={draft.professor}
                onChange={(e) => setDraft({ ...draft, professor: e.target.value })}
                placeholder="Optional"
              />
            </label>
            <div className="dialog-actions">
              <Button type="button" variant="ghost" onClick={() => setModal(false)}>
                {t('cancel')}
              </Button>
              <Button type="submit">Save class</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function ClassRow({
  item,
  liveStatus,
  onEdit,
  onDelete,
}: {
  item: ClassEntry;
  liveStatus?: TodayClassStatus;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const badgeText =
    liveStatus === 'attended'
      ? 'Present'
      : liveStatus === 'absent'
        ? 'Absent'
        : liveStatus === 'outside'
          ? 'Outside'
          : 'At class time';
  const badgeTone =
    liveStatus === 'absent' || liveStatus === 'outside' ? 'warning' : 'success';

  return (
    <article className="class-row">
      <div className="class-hour">
        <b>{item.start}</b>
        <span>{item.end}</span>
      </div>
      <span className="class-accent" />
      <div className="class-details">
        <h3>{item.subject}</h3>
        <p>
          {item.room || (getClassLocation(item.id) ? 'Saved live GPS location' : 'Room not set')}
          {item.professor && ` · ${item.professor}`}
        </p>
      </div>
      <Badge tone={badgeTone}>{badgeText}</Badge>
      <button className="icon-button" aria-label={`Edit ${item.subject}`} onClick={onEdit}>
        <Pencil size={16} />
      </button>
      <button className="icon-button delete-button" aria-label={`Delete ${item.subject}`} onClick={onDelete}>
        <Trash2 size={17} />
      </button>
    </article>
  );
}

function WeeklyGrid({
  classes,
  todayWeekday,
  todayStatuses,
  onResize,
  onSelectDay,
}: {
  classes: ClassEntry[];
  todayWeekday: number;
  todayStatuses: Record<string, TodayClassStatus>;
  onResize: (item: ClassEntry, end: string) => void;
  onSelectDay: (day: number) => void;
}) {
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const hours = Array.from({ length: 9 }, (_, i) => 8 + i);
  return (
    <div className="week-grid" role="grid" aria-label="Weekly class timetable">
      <div className="week-corner" />
      <div className="week-days" style={{ gridColumn: '2/8', gridRow: '1' }}>
        {dayNames.map((name, i) => (
          <button key={name} onClick={() => onSelectDay(i)}>
            {name}
          </button>
        ))}
      </div>
      {hours.map((hour, index) => (
        <div key={hour} className="week-hour" style={{ gridColumn: '1', gridRow: `${2 + index * 4}/span 4` }}>
          {`${String(hour).padStart(2, '0')}:00`}
        </div>
      ))}
      {dayNames.map((_, day) =>
        hours.map((hour, index) => (
          <div
            key={`${day}-${hour}`}
            className="week-cell"
            style={{ gridColumn: String(day + 2), gridRow: `${2 + index * 4}/span 4` }}
          />
        )),
      )}
      {classes.map((item) => (
        <ResizeClassBlock
          key={item.id}
          item={item}
          liveStatus={item.weekday === todayWeekday ? todayStatuses[item.id] : undefined}
          onResize={onResize}
        />
      ))}
    </div>
  );
}

function ResizeClassBlock({
  item,
  liveStatus,
  onResize,
}: {
  item: ClassEntry;
  liveStatus?: TodayClassStatus;
  onResize: (item: ClassEntry, end: string) => void;
}) {
  const start = minuteOf(item.start);
  const end = minuteOf(item.end);
  const startRow = 2 + Math.max(0, Math.floor((start - 8 * 60) / 15));
  const span = Math.max(2, Math.round((end - start) / 15));
  const pointerStart = useRef(0);
  const endStart = useRef(0);
  const resize = (delta: number) => {
    const next = Math.max(start + 30, Math.round((endStart.current + delta) / 15) * 15);
    onResize(item, asTime(next));
  };
  return (
    <div className="week-class" style={{ gridColumn: String(item.weekday + 2), gridRow: `${startRow}/span ${span}` }}>
      <b>{item.subject}</b>
      <small>
        {item.start}–{item.end}
        {liveStatus ? ` · ${liveStatus === 'attended' ? 'Present' : liveStatus === 'absent' ? 'Absent' : 'Outside'}` : ''}
      </small>
      <small>{item.room || (getClassLocation(item.id) ? 'GPS pin saved' : 'Room not set')}</small>
      <div className="resize-tools">
        <button
          aria-label={`Shorten ${item.subject} by 15 minutes`}
          onClick={() => {
            endStart.current = end;
            resize(-15);
          }}
        >
          −
        </button>
        <button
          aria-label={`Extend ${item.subject} by 15 minutes`}
          onClick={() => {
            endStart.current = end;
            resize(15);
          }}
        >
          +
        </button>
      </div>
      <button
        className="resize-handle"
        aria-label={`Drag to resize ${item.subject}`}
        onPointerDown={(e) => {
          pointerStart.current = e.clientY;
          endStart.current = end;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) resize(((e.clientY - pointerStart.current) / 20) * 15);
        }}
        onPointerUp={() => (pointerStart.current = 0)}
      />
    </div>
  );
}

function minuteOf(value: string) {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}
function asTime(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && text[i + 1] === '"' && quoted) {
      cell += '"';
      i++;
      continue;
    }
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (char === ',' && !quoted) {
      row.push(cell.trim());
      cell = '';
      continue;
    }
    if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((v) => v)) rows.push(row);
      row = [];
      cell = '';
      continue;
    }
    cell += char;
  }
  row.push(cell.trim());
  if (row.some((v) => v)) rows.push(row);
  return rows;
}
