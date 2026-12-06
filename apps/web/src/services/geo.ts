import {evaluateGeofence,impossibleSpeed,type Coordinates} from '@amma/engine';
import {useAmmaStore} from '../state/store';
import {recordLocalEvent} from './offlineDb';
import {getClassLocation} from './classLocations';

export type SavedPlace={latitude:number;longitude:number;label:string;radius:number};
const STORAGE='amma-geofence-v1';
export function getPlaces():{home?:SavedPlace;college?:SavedPlace}{try{return JSON.parse(localStorage.getItem(STORAGE)||'{}')}catch{return {}}}
export function savePlaces(places:{home?:SavedPlace;college?:SavedPlace}){localStorage.setItem(STORAGE,JSON.stringify(places));}
export function locate():Promise<Coordinates>{return new Promise((resolve,reject)=>{if(!navigator.geolocation){reject(new Error('Location is not available in this browser.'));return}navigator.geolocation.getCurrentPosition(p=>resolve({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,timestamp:p.timestamp}),e=>reject(new Error(e.code===1?'Location permission was denied. Check your browser settings.':e.code===3?'Location check timed out. Try again where the sky is clearer.':'Could not read location. You can confirm manually.')),{enableHighAccuracy:true,timeout:12000,maximumAge:0})})}
let previous:Coordinates|undefined;
let identicalCount=0;
export async function checkCollegeArrival(){const place=getPlaces().college;if(!place)throw new Error('Set your college location first.');const point=await locate();const same=previous&&previous.latitude===point.latitude&&previous.longitude===point.longitude;const suspicious=previous&&impossibleSpeed(previous,point);identicalCount=same?identicalCount+1:0;previous=point;const result=evaluateGeofence(point,place,place.radius);if(suspicious||identicalCount>=3||point.accuracy<=0){const reason=point.accuracy<=0?'invalid_accuracy':suspicious?'impossible_speed_jump':'repeated_coordinates';await recordLocalEvent({type:'location_check',state:'unverified',reason});return {...result,inside:null,confidence:'unverified' as const,reason:'Location signals look inconsistent. Arrival is unverified; you can confirm manually.'}}await recordLocalEvent({type:'location_check',state:result.confidence,reason:result.reason});return result;}
export async function checkCollegePresence(){const place=getPlaces().college;if(!place)throw new Error('Set your college location first.');const point=await locate();const result=evaluateGeofence(point,place,place.radius);await recordLocalEvent({type:'class_location_check',state:result.confidence,reason:result.inside===false&&result.confidence==='confirmed'?'outside_college':result.inside===true&&result.confidence==='confirmed'?'inside_college':result.reason});return result;}
export async function checkClassPresence(item:{id:string}){const pin=getClassLocation(item.id);if(!pin)return {...await checkCollegePresence(),target:'college' as const};const point=await locate(),result=evaluateGeofence(point,{latitude:pin.latitude,longitude:pin.longitude},100);await recordLocalEvent({type:'class_location_check',state:result.confidence,reason:result.inside===false&&result.confidence==='confirmed'?'outside_saved_class_pin':result.inside===true&&result.confidence==='confirmed'?'at_saved_class_pin':result.reason});return {...result,target:'class' as const};}

export function startCollegeWatch(onChange:(event:'entered'|'exited'|'uncertain',message:string)=>void){
  if(!navigator.geolocation)return()=>{};
  let previousPoint:Coordinates|undefined,previousLat=0,previousLon=0,repeated=0,insideState:boolean|null=null,targetId='';
  const watch=navigator.geolocation.watchPosition(async position=>{
    const now=new Date(),state=useAmmaStore.getState(),weekday=(now.getDay()+6)%7,time=now.toTimeString().slice(0,5),activeClass=state.classes.find(item=>item.weekday===weekday&&item.start<=time&&item.end>=time),pin=activeClass?getClassLocation(activeClass.id):undefined,college=getPlaces().college;
    const target=pin?{id:`class-${activeClass!.id}`,latitude:pin.latitude,longitude:pin.longitude,radius:100,label:'class' as const}:college?{id:'college',latitude:college.latitude,longitude:college.longitude,radius:college.radius,label:'college' as const}:undefined;
    if(!target)return;
    if(target.id!==targetId){targetId=target.id;insideState=null;previousPoint=undefined;repeated=0;}
    const point:Coordinates={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,timestamp:position.timestamp};
    if(point.latitude===previousLat&&point.longitude===previousLon)repeated++;else repeated=0;previousLat=point.latitude;previousLon=point.longitude;
    const jumped=previousPoint&&impossibleSpeed(previousPoint,point);previousPoint=point;
    if(point.accuracy<=0||jumped||repeated>=3){await recordLocalEvent({type:'location_check',state:'unverified',reason:point.accuracy<=0?'invalid_accuracy':jumped?'impossible_speed_jump':'repeated_coordinates'});onChange('uncertain','Location signals look uncertain. Amma will not mark attendance from this check.');return}
    const result=evaluateGeofence(point,target,target.radius);if(result.confidence==='uncertain'||result.inside===null)return;
    if(insideState!==result.inside){insideState=result.inside;await recordLocalEvent({type:result.inside?'geofence_enter':'geofence_exit',state:'confirmed',reason:target.label==='class'?(result.inside?'at_class_pin':'outside_class_pin'):result.reason});onChange(result.inside?'entered':'exited',target.label==='class'?(result.inside?'You reached the saved class location. Attendance can be marked present.':'You are outside the saved class location during class time.'):result.inside?'You reached your saved college area. Attendance can be marked present.':'You left the saved college area during a class window.');}
  },error=>onChange('uncertain',error.code===1?'Location permission was denied. Amma will keep using manual confirmation.':'Location is temporarily unavailable. Amma will not guess where you are.'),{enableHighAccuracy:true,timeout:15000,maximumAge:10000});
  return()=>navigator.geolocation.clearWatch(watch);
}
