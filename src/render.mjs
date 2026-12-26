import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { measure } from './measure.mjs';
import { preview, score } from './score.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    samples: { type: 'boolean' },
    cycles: { type: 'string' },
    lufs: { type: 'string', default: '-14' },
  },
});
if (positionals.length !== 1)
  throw new Error('npm run render -- my-song [--cycles 4] [--samples] [--lufs=-14]');
const target = Number(values.lufs);
if (!(target >= -30 && target <= -8)) throw new Error('Expected -30 to -8 LUFS');
const [arg] = positionals;
const file = arg.endsWith('.mjs') ? resolve(arg) : resolve('projects', arg, 'song.mjs');
const song = (await import(pathToFileURL(file))).default;
const full = score(song);
const session = values.cycles === undefined ? full : preview(full, Number(values.cycles));
session.sampled = !!values.samples;
for (const part of Object.values(session.parts)) {
  if (part.instrument?.endsWith('.orc')) part.instrument = resolve(dirname(file), part.instrument);
  if (part.audio) part.audio = resolve(dirname(file), part.audio);
  if (part.sfz?.endsWith('.sfz')) part.sfz = resolve(dirname(file), part.sfz);
}
const name = basename(file) === 'song.mjs' ? basename(dirname(file)) : basename(file, '.mjs');
const dir = resolve('renders', name + (session.sampled ? '-sampled' : '') + (session === full ? '' : '-preview'));
const tmp = mkdtempSync(join(tmpdir(), 'streusel-'));
try {
  const json = JSON.stringify(session, null, 2);
  writeFileSync(join(tmp, 'score.json'), json);
  execFileSync('uv', ['run', '--script', join(import.meta.dirname, 'render.py'), tmp], {
    input: json,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  const mix = join(tmp, 'mix.wav');
  const master = join(tmp, 'master.wav');
  const before = measure(mix);
  let gain = target - before.lufs;
  let after;
  for (let pass = 0; pass < 3; pass++) {
    const filter =
      'volume=' + gain + 'dB,aresample=192000,alimiter=limit=0.84:level=false:latency=true,aresample=48000';
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mix, '-af', filter, '-c:a', 'pcm_s24le', master]);
    after = measure(master);
    if (Math.abs(target - after.lufs) <= 0.2) break;
    gain += target - after.lufs;
  }
  writeFileSync(join(tmp, 'levels.json'), JSON.stringify({ target, before, after }, null, 2));
  mkdirSync(dir, { recursive: true });
  const files = readdirSync(tmp);
  const manifest = join(dir, 'score.json');
  if (existsSync(manifest)) {
    const previous = JSON.parse(readFileSync(manifest, 'utf8'));
    for (const stem of [...Object.keys(previous.parts), 'room']) {
      const filename = stem + '.wav';
      if (basename(filename) === filename && !files.includes(filename))
        rmSync(join(dir, filename), { force: true });
    }
  }
  for (const f of files) copyFileSync(join(tmp, f), join(dir, f));
  if (Math.abs(target - after.lufs) > 0.3) console.warn('Limiter prevented reaching the requested loudness.');
  console.log(join(dir, 'master.wav'), after);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
