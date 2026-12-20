import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { localDb } from '../services/offlineDb';

export type AmmaProfile = { name: string; language: string; style: string; onboarded: boolean; recordedVoiceEnabled:boolean; autoSpeakReminders:boolean };
export type ClassEntry = { id: string; subject: string; start: string; end: string; room: string; professor: string; weekday: number };
export type CareItem = { id: string; label: string; time: string; done: boolean; enabled: boolean; details?:string };
export type DailyReminder = {id:string;title:string;time:string;details:string;enabled:boolean;weekdays:number[]};
export type TaskEntry = { id: string; title: string; due: string; kind: string; approved: boolean };
export type GmailCandidate = { id:string; sender:string; subject:string; type:string; dueDate:string|null; confidence:number; sourceUrl?:string; state:'pending'|'ignored'|'approved' };
export type VoiceContact = { id: string; name: string; phone: string };

type AmmaState = {
  profile: AmmaProfile;
  wakeTime: string; leaveTime: string; reachTime: string;
  classes: ClassEntry[]; careItems: CareItem[]; dailyReminders:DailyReminder[]; tasks: TaskEntry[];
  attendance: Record<string, { held: number; attended: number }>;
  attendanceSources:Record<string,'manual'|'location'|'mixed'>;
  moodLog: { day: string; mood: string }[];
  focusLog: { day: string; minutes: number }[];
  gmailItems: GmailCandidate[]; focusRules:string[]; focusActive:boolean;
  voiceContacts: VoiceContact[]; defaultCountryCode: string;
  emergencyPasses: number; guardianEnabled: boolean; quietStart: string; quietEnd: string;
  locationEnabled:boolean; collegeHolidays:string[]; sickModeUntil:number;
  saveProfile: (profile: Partial<AmmaProfile>) => void;
  setRoutine: (key: 'wakeTime'|'leaveTime'|'reachTime', value: string) => void;
  addClass: (entry: Omit<ClassEntry, 'id'>) => string;
  updateClass:(id:string,changes:Partial<ClassEntry>)=>void;
  removeClass: (id: string) => void;
  updateAttendance: (subject: string, held: number, attended: number, source?:'manual'|'location') => void;
  toggleCare: (id: string) => void;
  updateCare:(id:string,changes:Partial<CareItem>)=>void;
  addCare:(item:Omit<CareItem,'id'|'done'>)=>void;
  addDailyReminder:(item:Omit<DailyReminder,'id'>)=>void;
  updateDailyReminder:(id:string,changes:Partial<DailyReminder>)=>void;
  removeDailyReminder:(id:string)=>void;
  addTask: (task: Omit<TaskEntry, 'id'|'approved'>) => void;
  approveTask: (id: string) => void;
  setGmailItems: (items:GmailCandidate[])=>void;
  reviewGmailItem: (id:string,state:'ignored'|'approved')=>void;
  setFocusRules:(rules:string[])=>void;
  setFocusActive:(active:boolean)=>void;
  addFocusMinutes:(minutes:number)=>void;
  setMood: (mood: string) => void;
  usePass: () => boolean;
  setQuietHours: (start: string, end: string) => void;
  setGuardianEnabled:(enabled:boolean)=>void;
  setLocationEnabled:(enabled:boolean)=>void;
  setSickModeUntil:(until:number)=>void;
  addCollegeHoliday:(date:string)=>void;
  removeCollegeHoliday:(date:string)=>void;
  addVoiceContact:(contact:Omit<VoiceContact,'id'>)=>void;
  removeVoiceContact:(id:string)=>void;
  setDefaultCountryCode:(code:string)=>void;
  resetAll: () => void;
};

const initialClasses: ClassEntry[] = [
  { id: 'c1', subject: 'Mathematics II', start: '09:00', end: '10:00', room: 'Block B · 204', professor: 'Dr. Rao', weekday: 1 },
  { id: 'c2', subject: 'Physics Lab', start: '10:30', end: '12:00', room: 'Science Lab 2', professor: 'Prof. Iyer', weekday: 1 },
  { id: 'c3', subject: 'Computer Science', start: '13:00', end: '14:00', room: 'Block A · 110', professor: 'Dr. Khan', weekday: 1 },
  { id: 'c4', subject: 'English Literature', start: '09:30', end: '10:30', room: 'Block C · 306', professor: 'Ms. Devi', weekday: 2 },
];
const initialCare: CareItem[] = [
  { id: 'breakfast', label: 'Breakfast', details:'Have breakfast', time: '07:30', done: false, enabled: true },
  { id: 'water', label: 'Water break', details:'Drink some water', time: '09:30', done: false, enabled: true },
  { id: 'lunch', label: 'Lunch', details:'Have lunch', time: '13:00', done: false, enabled: true },
  { id: 'home', label: 'Reached home safely', details:'Let someone know you are home', time: '18:00', done: false, enabled: false },
];
const initialDailyReminders:DailyReminder[]=[];
const base = { profile: { name: '', language: 'en', style: 'Soft Amma', onboarded: false, recordedVoiceEnabled:false,autoSpeakReminders:true }, wakeTime: '07:00', leaveTime: '08:20', reachTime: '09:00', classes: initialClasses, careItems: initialCare, dailyReminders:initialDailyReminders, tasks: [{ id: 't1', title: 'Physics assignment', due: '2026-12-05', kind: 'Assignment', approved: true }, { id: 't2', title: 'History reading', due: '2026-12-04', kind: 'Reading', approved: true }], attendance: { 'Mathematics II': { held: 20, attended: 18 }, 'Physics Lab': { held: 16, attended: 11 }, 'Computer Science': { held: 18, attended: 16 }, 'English Literature': { held: 14, attended: 12 } }, attendanceSources:{'Mathematics II':'manual','Physics Lab':'manual','Computer Science':'manual','English Literature':'manual'} as Record<string,'manual'|'location'|'mixed'>, moodLog: [{ day: 'Mon', mood: 'Good' }, { day: 'Tue', mood: 'Okay' }, { day: 'Wed', mood: 'Good' }, { day: 'Thu', mood: 'Great' }, { day: 'Fri', mood: 'Good' }], focusLog: [{ day: 'Mon', minutes: 42 }, { day: 'Tue', minutes: 56 }, { day: 'Wed', minutes: 28 }, { day: 'Thu', minutes: 65 }, { day: 'Fri', minutes: 51 }], gmailItems: [], focusRules:['instagram.com','youtube.com','reddit.com'], focusActive:false, voiceContacts:[] as VoiceContact[], defaultCountryCode:'91', emergencyPasses: 2, guardianEnabled: false, quietStart: '22:30', quietEnd: '07:00',locationEnabled:false,collegeHolidays:[],sickModeUntil:0 };

const subjectId = (subject: string) => subject.toLowerCase().replace(/[^a-z0-9]+/g, '-');

function syncAttendanceToClasses(
  classes: ClassEntry[],
  attendance: Record<string, { held: number; attended: number }>,
  attendanceSources: Record<string, 'manual' | 'location' | 'mixed'>,
  renamed?: { from: string; to: string },
) {
  const subjects: string[] = [];
  for (const item of classes) {
    const name = item.subject.trim();
    if (name && !subjects.includes(name)) subjects.push(name);
  }

  const nextAttendance: Record<string, { held: number; attended: number }> = {};
  const nextSources: Record<string, 'manual' | 'location' | 'mixed'> = {};

  for (const subject of subjects) {
    if (attendance[subject]) {
      nextAttendance[subject] = attendance[subject];
      nextSources[subject] = attendanceSources[subject] || 'manual';
    } else if (renamed && renamed.to === subject && attendance[renamed.from]) {
      nextAttendance[subject] = attendance[renamed.from];
      nextSources[subject] = attendanceSources[renamed.from] || 'manual';
    } else {
      nextAttendance[subject] = { held: 0, attended: 0 };
      nextSources[subject] = 'manual';
    }
  }

  const removedSubjects = Object.keys(attendance).filter((subject) => !nextAttendance[subject]);
  for (const removed of removedSubjects) {
    void localDb.attendance.delete(subjectId(removed));
  }
  void localDb.attendance.bulkPut(
    Object.entries(nextAttendance).map(([subject, v]) => ({ id: subjectId(subject), subject, ...v })),
  );

  return { attendance: nextAttendance, attendanceSources: nextSources };
}

export const useAmmaStore = create<AmmaState>()(persist((set, get) => ({
  ...base,
  saveProfile: (profile) => set((s) => ({ profile: { ...s.profile, ...profile } })),
  setRoutine: (key, value) => set({ [key]: value }),
  addClass: (entry) => {
    const item = { ...entry, subject: entry.subject.trim(), id: crypto.randomUUID() };
    set((s) => {
      void localDb.classes.put(item);
      const classes = [...s.classes, item].sort((a, b) => a.start.localeCompare(b.start));
      const synced = syncAttendanceToClasses(classes, s.attendance, s.attendanceSources);
      return { classes, ...synced };
    });
    return item.id;
  },
  updateClass: (id, changes) =>
    set((s) => {
      const prior = s.classes.find((item) => item.id === id);
      const normalized = changes.subject !== undefined ? { ...changes, subject: changes.subject.trim() } : changes;
      const classes = s.classes.map((item) => (item.id === id ? { ...item, ...normalized } : item));
      const updated = classes.find((item) => item.id === id);
      if (updated) void localDb.classes.put(updated);
      const oldName = prior?.subject.trim() || '';
      const newName = updated?.subject.trim() || '';
      const renamed = oldName && newName && oldName !== newName ? { from: oldName, to: newName } : undefined;
      const synced = syncAttendanceToClasses(classes, s.attendance, s.attendanceSources, renamed);
      return { classes, ...synced };
    }),
  removeClass: (id) =>
    set((s) => {
      void localDb.classes.delete(id);
      const classes = s.classes.filter((c) => c.id !== id);
      const synced = syncAttendanceToClasses(classes, s.attendance, s.attendanceSources);
      return { classes, ...synced };
    }),
  updateAttendance: (subject, held, attended, source='manual') => set((s) => {const item={id:subject.toLowerCase().replace(/[^a-z0-9]+/g,'-'),subject,held:Math.max(0,held),attended:Math.min(Math.max(0,attended),Math.max(0,held))};void localDb.attendance.put(item);const prior=s.attendanceSources[subject]||(s.attendance[subject]?'manual':undefined),nextSource=source==='manual'?'manual':prior==='manual'||prior==='mixed'?'mixed':'location';return { attendance: { ...s.attendance, [subject]: { held:item.held, attended:item.attended } },attendanceSources:{...s.attendanceSources,[subject]:nextSource} };}),
  toggleCare: (id) => set((s) => ({ careItems: s.careItems.map((item) => item.id === id ? { ...item, done: !item.done } : item) })),
  updateCare:(id,changes)=>set(s=>({careItems:s.careItems.map(item=>item.id===id?{...item,...changes}:item)})),
  addCare:(item)=>set(s=>({careItems:[...s.careItems,{...item,id:crypto.randomUUID(),done:false}]})),
  addDailyReminder:(item)=>set(s=>({dailyReminders:[...s.dailyReminders,{...item,id:crypto.randomUUID()}]})),
  updateDailyReminder:(id,changes)=>set(s=>({dailyReminders:s.dailyReminders.map(item=>item.id===id?{...item,...changes}:item)})),
  removeDailyReminder:(id)=>set(s=>({dailyReminders:s.dailyReminders.filter(item=>item.id!==id)})),
  addTask: (task) => set((s) => {const item={ ...task, id: crypto.randomUUID(), approved: true };void localDb.tasks.put(item);return { tasks: [...s.tasks,item] };}),
  approveTask: (id) => set((s) => {const tasks=s.tasks.map((task) => task.id === id ? { ...task, approved: !task.approved } : task);void localDb.tasks.bulkPut(tasks);return {tasks};}),
  setGmailItems:(items)=>set({gmailItems:items}),
  reviewGmailItem:(id,state)=>set((s)=>({gmailItems:s.gmailItems.map(item=>item.id===id?{...item,state}:item),tasks:state==='approved'?(()=>{const found=s.gmailItems.find(item=>item.id===id);if(!found||s.tasks.some(task=>task.title===found.subject))return s.tasks;const now=new Date(),fallbackDue=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;const nextTask={id:crypto.randomUUID(),title:found.subject,due:found.dueDate||fallbackDue,kind:found.type,approved:true};void localDb.tasks.put(nextTask);return [...s.tasks,nextTask];})():s.tasks})),
  setFocusRules:(focusRules)=>set({focusRules}),
  setFocusActive:(focusActive)=>set({focusActive}),
  addFocusMinutes:(minutes)=>set((s)=>({focusLog:[...s.focusLog,{day:new Date().toLocaleDateString(),minutes}]})),
  setMood: (mood) => set((s) => {const date=new Date(),day=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`,moodLog=[...s.moodLog.filter((v) => v.day !== day), { day, mood }].slice(-30);void localDb.moods.put({id:day,day,mood});return {moodLog};}),
  usePass: () => { const remaining = get().emergencyPasses; if (remaining <= 0) return false; set({ emergencyPasses: remaining - 1 }); return true; },
  setQuietHours: (quietStart, quietEnd) => set({ quietStart, quietEnd }),
  setGuardianEnabled:(guardianEnabled)=>set({guardianEnabled}),
  setLocationEnabled:(locationEnabled)=>set({locationEnabled}),
  setSickModeUntil:(sickModeUntil)=>set({sickModeUntil}),
  addCollegeHoliday:(date)=>set((s)=>({collegeHolidays:[...new Set([...s.collegeHolidays,date])].sort()})),
  removeCollegeHoliday:(date)=>set((s)=>({collegeHolidays:s.collegeHolidays.filter(value=>value!==date)})),
  addVoiceContact:(contact)=>set((s)=>{const name=contact.name.trim(),phone=contact.phone.trim();if(!name||!phone)return s;return{voiceContacts:[...s.voiceContacts,{id:crypto.randomUUID(),name,phone}]};}),
  removeVoiceContact:(id)=>set((s)=>({voiceContacts:s.voiceContacts.filter(item=>item.id!==id)})),
  setDefaultCountryCode:(code)=>{const clean=code.replace(/\D/g,'').slice(0,4)||'91';set({defaultCountryCode:clean});},
  resetAll: () => set(base),
}), { name: 'amma-ai-v1', version: 1, merge:(persisted,current)=>{const stored=(persisted||{}) as Partial<AmmaState>;const mergedClasses=stored.classes??current.classes;const synced=syncAttendanceToClasses(mergedClasses,stored.attendance??current.attendance,stored.attendanceSources??current.attendanceSources);return {...current,...stored,classes:mergedClasses,...synced,profile:{...current.profile,...stored.profile,autoSpeakReminders:stored.profile?.autoSpeakReminders??true}}}, onRehydrateStorage:()=>state=>{if(state){void localDb.classes.bulkPut(state.classes);void localDb.tasks.bulkPut(state.tasks);void localDb.attendance.bulkPut(Object.entries(state.attendance).map(([subject,v])=>({id:subjectId(subject),subject,...v})));}} }));
