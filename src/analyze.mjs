import { spawnSync } from 'node:child_process';
import { measure } from './measure.mjs';

// Mid is the mono fold. Mid and side powers sum to the average channel power.
function monoLoss(path) {
  const filter = [
    'aformat=sample_fmts=fltp:channel_layouts=stereo',
    'pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0-0.5*c1',
    'astats=measure_perchannel=RMS_level:measure_overall=none',
  ].join(',');
  const result = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path, '-af', filter, '-f', 'null', '-'], {
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  const [mid, side] = [...result.stderr.matchAll(/RMS level dB: (\S+)/g)].map(m => m[1] === '-inf' ? -Infinity : Number(m[1]));
  const loss = 10 * Math.log10(1 + 10 ** ((side - mid) / 10));
  if (result.status !== 0 || Number.isNaN(loss)) throw new Error(result.stderr);
  return Number.isFinite(loss) ? Number(loss.toFixed(2)) : 'complete cancellation';
}

const files = process.argv.slice(2);
if (!files.length) throw new Error('npm run analyze -- master.wav [export.mp3 ...]');
for (const path of files) {
  const { lufs, range, peak, frames } = measure(path);
  console.log(JSON.stringify({ path, frames, lufs, rangeLU: range, truePeakDb: peak, monoLossDb: monoLoss(path) }));
}
