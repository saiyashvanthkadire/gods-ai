import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(scriptDir, '../..');
const source = resolve(workspace, 'apps/web/dist');
const destination = resolve(workspace, 'android/app/src/main/assets/www');
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true, force: true });
console.log(`Copied Amma web build into ${destination}`);
