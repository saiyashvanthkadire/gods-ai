import Dexie, { type Table } from 'dexie';
import type { ClassEntry, TaskEntry } from '../state/store';

export type LocalEvent={id:string;type:string;state:string;at:number;reason:string;details?:string};
export type ReminderRecord={id:string;type:string;triggerAt:number;expiresAt:number;attempt:number;state:string;nextAt:number;snoozes:number;status:'scheduled'|'sent'|'stopped'|'expired';pushText:string;stepsAt?:number[];messages?:string[];tones?:string[]};
export type SyncJob={id?:number;collection:string;documentId:string;operation:'upsert'|'delete';payload?:unknown;queuedAt:number;attempts:number};
export type VoiceClip={id:string;name:string;mimeType:string;data:Blob;createdAt:number};
export type MoodRecord={id:string;day:string;mood:string};
export type AttendanceSession={id:string;classId:string;subject:string;date:string;start:string;end:string;status:'attended'|'absent';source:'manual'|'location';updatedAt:number};

class AmmaDatabase extends Dexie {
  classes!:Table<ClassEntry,string>; tasks!:Table<TaskEntry,string>; reminders!:Table<ReminderRecord,string>; events!:Table<LocalEvent,string>; syncQueue!:Table<SyncJob,number>; voiceClips!:Table<VoiceClip,string>; moods!:Table<MoodRecord,string>; attendance!:Table<{id:string;subject:string;held:number;attended:number},string>; attendanceSessions!:Table<AttendanceSession,string>;
  constructor(){super('amma-ai-local');this.version(1).stores({classes:'id,weekday,start',tasks:'id,due,approved',reminders:'id,status,nextAt',events:'id,type,at',syncQueue:'++id,collection,queuedAt',voiceClips:'id,createdAt',moods:'id,day',attendance:'id,subject'});this.version(2).stores({classes:'id,weekday,start',tasks:'id,due,approved',reminders:'id,status,nextAt',events:'id,type,at',syncQueue:'++id,collection,queuedAt',voiceClips:'id,createdAt',moods:'id,day',attendance:'id,subject',attendanceSessions:'id,date,subject,classId'});}
}
export const localDb=new AmmaDatabase();
export async function recordLocalEvent(event:Omit<LocalEvent,'id'|'at'>){await localDb.events.add({id:crypto.randomUUID(),at:Date.now(),...event});}
export async function queueSync(collection:string,documentId:string,operation:SyncJob['operation'],payload?:unknown){await localDb.syncQueue.add({collection,documentId,operation,payload,queuedAt:Date.now(),attempts:0});}
