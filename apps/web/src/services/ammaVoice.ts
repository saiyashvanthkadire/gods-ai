import { localDb } from './offlineDb';
import { useAmmaStore } from '../state/store';
import { speak } from './speech';

export async function playAmmaVoice(text:string,language:string,event:'wake'|'leave'|'other'='other'){
  const profile=useAmmaStore.getState().profile;
  if(profile.recordedVoiceEnabled&&event!=='other'){
    const clip=await localDb.voiceClips.orderBy('createdAt').last();if(clip){try{const audio=new Audio(URL.createObjectURL(clip.data));audio.onended=()=>URL.revokeObjectURL(audio.src);await audio.play();return {spoken:true,source:'recorded'};}catch{/* Use speech synthesis if the clip cannot play. */}}
  }
  return speak(text,language);
}
