import type { ClassEntry } from '../state/store';
import { useAmmaStore } from '../state/store';
import { localDb, type AttendanceSession } from './offlineDb';

function localDate(date=new Date()){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}

export async function listAttendanceSessions(){return localDb.attendanceSessions.orderBy('date').reverse().toArray();}

export async function recordClassAttendance(
  item: ClassEntry,
  source: 'manual' | 'location',
  date = localDate(),
  status: 'attended' | 'absent' = 'attended',
) {
  const id = `attendance-class-${item.id}-${date}`;
  const previous = await localDb.attendanceSessions.get(id);
  const event = await localDb.events.get(id);
  const session: AttendanceSession = {
    id,
    classId: item.id,
    subject: item.subject,
    date,
    start: item.start,
    end: item.end,
    status,
    source,
    updatedAt: Date.now(),
  };
  if (previous) return false;
  await localDb.attendanceSessions.put(session);
  if (!event) {
    await localDb.events.put({
      id,
      type: 'attendance_class',
      state:
        status === 'absent'
          ? source === 'location'
            ? 'location_absent'
            : 'manual_absent'
          : source === 'location'
            ? 'location_confirmed'
            : 'manual_confirmed',
      at: Date.now(),
      reason:
        status === 'absent'
          ? source === 'location'
            ? 'outside_college_during_class'
            : 'student_marked_absent'
          : source === 'location'
            ? 'college_geofence_during_class'
            : 'student_confirmed',
      details: item.subject,
    });
  }
  // Existing event means this is a pre-session legacy record; its totals were already counted.
  if (!event) {
    const store = useAmmaStore.getState();
    const current = store.attendance[item.subject] || { held: 0, attended: 0 };
    store.updateAttendance(item.subject, current.held + 1, current.attended + (status === 'attended' ? 1 : 0), source);
  }
  return true;
}

export async function saveAttendanceSession(session:AttendanceSession){
  const prior=await localDb.attendanceSessions.get(session.id);
  const next={...session,subject:session.subject.trim(),updatedAt:Date.now()};
  if(!next.subject||!/^\d{4}-\d{2}-\d{2}$/.test(next.date)||!/^\d{2}:\d{2}$/.test(next.start)||!/^\d{2}:\d{2}$/.test(next.end)||next.end<=next.start)throw new Error('Enter a subject, valid date, and end time after start time.');
  await localDb.attendanceSessions.put(next);
  const store=useAmmaStore.getState();
  if(prior){
    const old=store.attendance[prior.subject]||{held:0,attended:0};
    const oldAttended=prior.status==='attended'?1:0;
    if(prior.subject===next.subject){store.updateAttendance(prior.subject,Math.max(0,old.held),Math.max(0,old.attended-oldAttended+(next.status==='attended'?1:0)),next.source);}
    else{
      store.updateAttendance(prior.subject,Math.max(0,old.held-1),Math.max(0,old.attended-oldAttended),'manual');
      const target=store.attendance[next.subject]||{held:0,attended:0};store.updateAttendance(next.subject,target.held+1,target.attended+(next.status==='attended'?1:0),next.source);
    }
  }else{
    const current=store.attendance[next.subject]||{held:0,attended:0};store.updateAttendance(next.subject,current.held+1,current.attended+(next.status==='attended'?1:0),next.source);
  }
  await localDb.events.put({id:next.id,type:'attendance_class',state:next.status==='attended'?(next.source==='location'?'location_confirmed':'manual_confirmed'):'absent',at:new Date(`${next.date}T${next.start}:00`).getTime(),reason:'attendance_record_edited',details:JSON.stringify({classId:next.classId,subject:next.subject,start:next.start,end:next.end,date:next.date})});
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('amma-attendance-changed'));
}

export async function deleteAttendanceSession(session:AttendanceSession){
  await localDb.attendanceSessions.delete(session.id);
  const current=useAmmaStore.getState().attendance[session.subject]||{held:0,attended:0};
  useAmmaStore.getState().updateAttendance(session.subject,Math.max(0,current.held-1),Math.max(0,current.attended-(session.status==='attended'?1:0)),'manual');
  await localDb.events.delete(session.id);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('amma-attendance-changed'));
}

export function attendanceDateNow(){return localDate();}
