import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [name, ...extra] = process.argv.slice(2);
if (extra.length || !/^[a-z0-9][a-z0-9_-]*$/i.test(name ?? ''))
  throw new Error('npm run new -- my-song (use letters, digits, hyphens or underscores)');
mkdirSync('projects', { recursive: true });
const folder = join('projects', name);
mkdirSync(folder);
const file = join(folder, 'song.mjs');
copyFileSync(new URL('../examples/minimal.mjs', import.meta.url), file);
console.log('Edit ' + file + ' and run npm run render -- ' + name);
