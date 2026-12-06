import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here=path.dirname(fileURLToPath(import.meta.url)),out=path.join(here,'dist');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
for(const file of ['manifest.json','background.js','content.js','focus.css','focus.html','options.html','options.js'])await cp(path.join(here,file),path.join(out,file));
console.log(`Chrome/Edge extension ready in ${out}. Load it from chrome://extensions using “Load unpacked”.`);
