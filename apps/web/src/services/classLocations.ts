export type ClassLocationPin={latitude:number;longitude:number;accuracy:number;savedAt:number};
const key='amma-class-location-pins-v1';
function read():Record<string,ClassLocationPin>{try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return {}}}
export function getClassLocation(id:string):ClassLocationPin|undefined{return read()[id]}
export function saveClassLocation(id:string,pin:Omit<ClassLocationPin,'savedAt'>){const pins=read();pins[id]={...pin,savedAt:Date.now()};localStorage.setItem(key,JSON.stringify(pins))}
export function removeClassLocation(id:string){const pins=read();delete pins[id];localStorage.setItem(key,JSON.stringify(pins))}
