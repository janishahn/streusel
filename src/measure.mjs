import { spawnSync } from 'node:child_process';

export function measure(path) {
  const filter = 'astats=measure_perchannel=none:measure_overall=Min_level+Max_level+Number_of_samples,ebur128=peak=true:framelog=verbose';
  const result = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path, '-af', filter, '-f', 'null', '-'], { encoding: 'utf8' });
  if (result.error) throw result.error;
  const log = result.stderr;
  if (result.status !== 0) throw new Error(log);
  const frames = Number(log.match(/Number of samples: (\d+)/)?.[1]);
  const lufs = Number(log.match(/\bI:\s+([-\d.]+) LUFS/)?.[1]);
  const range = Number(log.match(/\bLRA:\s+([\d.]+) LU/)?.[1]);
  const peak = log.match(/Peak:\s+(\S+) dBFS/)?.[1];
  if (peak === '-inf') throw new Error('Silent render. Check the pattern and cycle range.');
  if (!frames || !Number.isFinite(lufs) || !Number.isFinite(range) || !Number.isFinite(Number(peak))) throw new Error(log);
  // Strudel clamps its 16-bit export before any FFmpeg processing.
  if (/Min level: -32768\.|Max level: 32767\./.test(log)) {
    throw new Error('Mix reached full scale. Lower the track gain before exporting.');
  }
  return { frames, lufs, range, peak: Number(peak) };
}
