import { useEffect, useMemo, useState } from 'react';
import { Download, Info, Pencil, Plus, ShieldAlert, Trash2, TrendingUp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAmmaStore } from '../state/store';
import { Badge, Button, Card, EmptyState, PageHeader, SectionTitle, Stat } from '../components/ui';
import { attendanceDateNow, deleteAttendanceSession, listAttendanceSessions, saveAttendanceSession } from '../services/attendance';
import type { AttendanceSession } from '../services/offlineDb';

export function AttendancePage() {
  const timetable = useAmmaStore((s) => s.classes);
  const updateClass = useAmmaStore((s) => s.updateClass);
  const attendance = useAmmaStore((s) => s.attendance);
  const attendanceSources = useAmmaStore((s) => s.attendanceSources);
  const update = useAmmaStore((s) => s.updateAttendance);

  const classes = useMemo(() => {
    const seen = new Set<string>();
    const rows: [string, { held: number; attended: number }][] = [];
    for (const entry of timetable) {
      const subject = entry.subject.trim();
      if (!subject || seen.has(subject)) continue;
      seen.add(subject);
      rows.push([subject, attendance[subject] || { held: 0, attended: 0 }]);
    }
    return rows;
  }, [timetable, attendance]);

  const timetableSubjects = useMemo(() => new Set(classes.map(([subject]) => subject)), [classes]);
  const totals = classes.reduce((a, [, v]) => ({ held: a.held + v.held, attended: a.attended + v.attended }), { held: 0, attended: 0 });
  const overall = totals.held ? Math.round((totals.attended / totals.held) * 100) : 0;
  const chart = classes.map(([subject, v]) => ({
    subject: subject.length > 14 ? `${subject.slice(0, 12)}…` : subject,
    percentage: v.held ? Math.round((v.attended / v.held) * 100) : 0,
  }));

  const [editing, setEditing] = useState<string | null>(null);
  const [tableEditing, setTableEditing] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sortLowFirst, setSortLowFirst] = useState(true);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [sessionDraft, setSessionDraft] = useState<AttendanceSession | null>(null);
  const [sessionError, setSessionError] = useState('');

  const refreshSessions = () => {
    void listAttendanceSessions().then(setSessions);
  };
  useEffect(() => {
    refreshSessions();
    const onAttendanceChanged = () => refreshSessions();
    window.addEventListener('amma-class-present', onAttendanceChanged);
    window.addEventListener('amma-class-absent', onAttendanceChanged);
    return () => {
      window.removeEventListener('amma-class-present', onAttendanceChanged);
      window.removeEventListener('amma-class-absent', onAttendanceChanged);
    };
  }, []);

  const visibleSessions = useMemo(
    () =>
      sessions.filter(
        (item) => timetable.some((entry) => entry.id === item.classId) || timetableSubjects.has(item.subject.trim()),
      ),
    [sessions, timetable, timetableSubjects],
  );

  const newSession = () => {
    const today = attendanceDateNow();
    const weekday = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;
    const entry = timetable.find((item) => item.weekday === weekday) || timetable[0];
    if (!entry) return;
    setSessionError('');
    setSessionDraft({
      id: crypto.randomUUID(),
      classId: entry.id,
      subject: entry.subject,
      date: today,
      start: entry.start,
      end: entry.end,
      status: 'attended',
      source: 'manual',
      updatedAt: Date.now(),
    });
  };

  const editSession = (entry: AttendanceSession) => {
    setSessionError('');
    setSessionDraft({ ...entry });
  };

  const saveSession = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sessionDraft) return;
    try {
      await saveAttendanceSession(sessionDraft);
      if (sessionDraft.classId && timetable.some((item) => item.id === sessionDraft.classId)) {
        const weekday = (new Date(`${sessionDraft.date}T12:00:00`).getDay() + 6) % 7;
        updateClass(sessionDraft.classId, {
          subject: sessionDraft.subject.trim(),
          start: sessionDraft.start,
          end: sessionDraft.end,
          weekday: weekday > 5 ? 0 : weekday,
        });
      }
      setSessionDraft(null);
      refreshSessions();
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Could not save attendance record.');
    }
  };

  const exportCsv = () => {
    const content = [
      'Subject,Held,Attended,Rate',
      ...classes.map(([s, v]) => `${JSON.stringify(s)},${v.held},${v.attended},${v.held ? Math.round((v.attended / v.held) * 100) : 0}%`),
    ].join('\n');
    download('amma-attendance.csv', content, 'text/csv');
  };

  const risk = classes.filter(([, v]) => v.held && v.attended / v.held < 0.8);
  const lowest = [...risk].sort((a, b) => a[1].attended / a[1].held - b[1].attended / b[1].held)[0];
  const recovery = lowest ? Math.max(0, Math.ceil((0.8 * lowest[1].held - lowest[1].attended) / 0.2)) : 0;

  const tableRows = useMemo(
    () =>
      classes
        .filter(([name]) => name.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => {
          const x = a[1].held ? a[1].attended / a[1].held : 0;
          const y = b[1].held ? b[1].attended / b[1].held : 0;
          return sortLowFirst ? x - y : y - x;
        }),
    [classes, query, sortLowFirst],
  );

  return (
    <div className="page">
      <PageHeader
        eyebrow="A CLEAR PICTURE, NO SURPRISES"
        title="Attendance guardian"
        description="Synced automatically with the subjects in your Timetable."
        action={
          <div className="header-actions">
            <Button variant="secondary" onClick={() => window.print()}>
              <Download size={17} />
              Export PDF
            </Button>
            <Button variant="secondary" onClick={exportCsv}>
              <Download size={17} />
              Export CSV
            </Button>
          </div>
        }
      />

      <div className="kpi-grid">
        <Stat icon={<TrendingUp size={19} />} value={`${overall}%`} label="Overall attendance" sub={`${totals.attended} of ${totals.held} classes attended`} />
        <Stat
          icon={<ShieldAlert size={19} />}
          value={`${risk.length}`}
          label="Subjects to watch"
          sub="Below your 80% target"
          color={risk.length ? 'terracotta' : 'green'}
        />
        <Stat icon={<Info size={19} />} value="GPS + manual" label="Data source" sub="Campus presence or your edits" color="lavender" />
      </div>

      {lowest && (
        <div className="warning-card">
          <span className="warning-icon">
            <ShieldAlert size={20} />
          </span>
          <div>
            <b>{lowest[0]} is below your 80% target</b>
            <p>
              If you attend the next <strong>{recovery}</strong> classes in a row, your estimate can recover to 80%. This assumes no additional classes are missed.
            </p>
            <small>Calculation: ceil((0.80 × classes held − classes attended) ÷ 0.20)</small>
          </div>
          <Badge tone="warning">Needs attention</Badge>
        </div>
      )}

      <div className="attendance-layout">
        <Card>
          <SectionTitle title="By subject" />
          {classes.length ? (
            <div className="attendance-list">
              {classes.map(([name, values]) => (
                <AttendanceSubject
                  key={name}
                  name={name}
                  held={values.held}
                  attended={values.attended}
                  editing={editing === name}
                  onEdit={() => setEditing(editing === name ? null : name)}
                  onSave={(held, attended) => {
                    update(name, held, attended);
                    setEditing(null);
                  }}
                />
              ))}
            </div>
          ) : (
            <EmptyState title="No subjects in Timetable yet" body="Add classes in your Timetable and they will appear here automatically." />
          )}
          <div className="data-note">
            <Info size={16} /> During scheduled classes (Mon–Sat) with live location on, confirmed presence in your college or class radius marks Present automatically; if live GPS confirms you stayed outside until class ends, it marks Absent.
          </div>
        </Card>

        <Card className="attendance-chart-card">
          <SectionTitle title="Subject comparison" />
          <div className="chart-legend">
            <span>
              <i className="legend-dot terracotta-dot" /> Attendance
            </span>
            <span>
              <i className="legend-line" /> 80% target
            </span>
          </div>
          {chart.length ? (
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 12, right: 8, left: -20, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eadbd0" />
                  <XAxis dataKey="subject" tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
                  <Tooltip formatter={(v) => [`${v}%`, 'Attendance']} />
                  <Bar dataKey="percentage" fill="#B8452E" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No chart data yet" body="Subjects added to your Timetable will compare here." />
          )}
        </Card>
      </div>

      <Card className="attendance-table-card">
        <div className="table-controls">
          <SectionTitle title="Attendance records" />
          <label className="sr-only" htmlFor="attendance-filter">
            Filter subjects
          </label>
          <input id="attendance-filter" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter subjects" />
          <Button variant="ghost" onClick={() => setSortLowFirst((v) => !v)}>
            Sort {sortLowFirst ? 'lowest first' : 'highest first'}
          </Button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Subject</th>
                <th>Attended</th>
                <th>Held</th>
                <th>Estimate</th>
                <th>Source</th>
                <th>Update</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.length ? (
                tableRows.map(([name, v]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>{v.attended}</td>
                    <td>{v.held}</td>
                    <td>
                      <span className={v.held && v.attended / v.held < 0.8 ? 'table-risk' : 'table-good'}>
                        {v.held ? Math.round((v.attended / v.held) * 100) : 0}%
                      </span>
                    </td>
                    <td>
                      {attendanceSources[name] === 'location'
                        ? 'GPS-confirmed'
                        : attendanceSources[name] === 'mixed'
                          ? 'Mixed: GPS + manual'
                          : 'Manual'}
                    </td>
                    <td>
                      <button className="table-edit" onClick={() => setTableEditing(tableEditing === name ? null : name)}>
                        Edit
                      </button>
                      {tableEditing === name && (
                        <AttendanceSubject
                          name={name}
                          held={v.held}
                          attended={v.attended}
                          editing
                          onEdit={() => setTableEditing(null)}
                          onSave={(h, a) => {
                            update(name, h, a);
                            setTableEditing(null);
                          }}
                        />
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6}>No matching Timetable subjects found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="attendance-table-card">
        <div className="table-controls">
          <div>
            <SectionTitle title="Class attendance by date" />
            <p className="field-hint">Edit a specific class date, subject, and scheduled time. Editing a linked class also updates its timetable entry.</p>
          </div>
          <Button disabled={!timetable.length} onClick={newSession}>
            <Plus size={16} />
            Add class record
          </Button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Subject</th>
                <th>Class time</th>
                <th>Status</th>
                <th>Source</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleSessions.length ? (
                visibleSessions.map((item) => (
                  <tr key={item.id}>
                    <td>{item.date}</td>
                    <td>{item.subject}</td>
                    <td>
                      {item.start}–{item.end}
                    </td>
                    <td>{item.status === 'attended' ? 'Attended' : 'Absent'}</td>
                    <td>{item.source === 'location' ? 'GPS-confirmed' : 'Manual'}</td>
                    <td>
                      <button className="table-edit" onClick={() => editSession(item)}>
                        Edit
                      </button>{' '}
                      <button
                        className="table-edit"
                        aria-label={`Delete ${item.subject} on ${item.date}`}
                        onClick={() => {
                          void deleteAttendanceSession(item).then(refreshSessions);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6}>No date-specific class records yet for your Timetable subjects.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {sessionDraft && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSessionDraft(null);
          }}
        >
          <form className="dialog" role="dialog" aria-modal="true" aria-labelledby="attendance-session-title" onSubmit={saveSession}>
            <div className="dialog-head">
              <div>
                <span className="eyebrow">ATTENDANCE RECORD</span>
                <h2 id="attendance-session-title">{sessions.some((item) => item.id === sessionDraft.id) ? 'Edit class record' : 'Add class record'}</h2>
              </div>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setSessionDraft(null)}>
                ×
              </button>
            </div>
            <label>
              Timetable class
              <select
                value={sessionDraft.classId}
                onChange={(event) => {
                  const item = timetable.find((entry) => entry.id === event.target.value);
                  if (item) {
                    setSessionDraft({ ...sessionDraft, classId: item.id, subject: item.subject, start: item.start, end: item.end });
                  }
                }}
              >
                {timetable.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.subject} ({item.start}–{item.end})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subject
              <input
                required
                value={sessionDraft.subject}
                onChange={(e) => setSessionDraft({ ...sessionDraft, subject: e.target.value })}
              />
            </label>
            <label>
              Class date
              <input
                type="date"
                required
                value={sessionDraft.date}
                onChange={(e) => setSessionDraft({ ...sessionDraft, date: e.target.value })}
              />
            </label>
            <div className="form-row">
              <label>
                Starts
                <input
                  type="time"
                  required
                  value={sessionDraft.start}
                  onChange={(e) => setSessionDraft({ ...sessionDraft, start: e.target.value })}
                />
              </label>
              <label>
                Ends
                <input
                  type="time"
                  required
                  value={sessionDraft.end}
                  onChange={(e) => setSessionDraft({ ...sessionDraft, end: e.target.value })}
                />
              </label>
            </div>
            <label>
              Attendance status
              <select
                value={sessionDraft.status}
                onChange={(e) =>
                  setSessionDraft({ ...sessionDraft, status: e.target.value as AttendanceSession['status'], source: 'manual' })
                }
              >
                <option value="attended">Attended</option>
                <option value="absent">Absent</option>
              </select>
            </label>
            {sessionDraft.classId && (
              <small className="field-hint">Saving also updates this timetable class’s subject, time, and weekday to match this date.</small>
            )}
            {sessionError && (
              <p className="inline-status" role="alert">
                {sessionError}
              </p>
            )}
            <div className="dialog-actions">
              <Button type="button" variant="ghost" onClick={() => setSessionDraft(null)}>
                Cancel
              </Button>
              <Button type="submit">Save record</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function AttendanceSubject({
  name,
  held,
  attended,
  editing,
  onEdit,
  onSave,
}: {
  name: string;
  held: number;
  attended: number;
  editing: boolean;
  onEdit: () => void;
  onSave: (h: number, a: number) => void;
}) {
  const [h, setH] = useState(held);
  const [a, setA] = useState(attended);
  useEffect(() => {
    setH(held);
    setA(attended);
  }, [held, attended]);
  const pct = held ? Math.round((attended / held) * 100) : 0;
  return (
    <div className="attendance-subject">
      <div className="attendance-subject-head">
        <div>
          <b>{name}</b>
          <small>
            {attended} attended · {held} held
          </small>
        </div>
        <div className="attendance-actions">
          <strong className={pct < 80 ? 'below' : ''}>{pct}%</strong>
          <button className="icon-button" aria-label={`Edit ${name} attendance`} onClick={onEdit}>
            <Pencil size={15} />
          </button>
        </div>
      </div>
      <div className="attendance-track">
        <span className={pct >= 80 ? 'good' : ''} style={{ width: `${pct}%` }} />
      </div>
      {editing && (
        <div className="inline-editor">
          <label>
            Held
            <input type="number" min="0" value={h} onChange={(e) => setH(+e.target.value)} />
          </label>
          <label>
            Attended
            <input type="number" min="0" max={h} value={a} onChange={(e) => setA(+e.target.value)} />
          </label>
          <Button onClick={() => onSave(h, Math.min(a, h))}>Save</Button>
        </div>
      )}
    </div>
  );
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
