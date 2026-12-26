import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [file, start = '0'] = process.argv.slice(2);
if (!file) throw new Error('usage: npm run --silent listen -- <audio file> [start seconds]');

const dir = mkdtempSync(join(tmpdir(), 'streusel-'));
try {
  // A seekable output lets FFmpeg finalize the WAV length. 15 s fits the 1 MiB tool limit.
  const path = join(dir, 'clip.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-ss', start, '-i', file, '-t', '15',
    '-map_metadata', '-1', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', path]);
  process.stdout.write(readFileSync(path, 'base64'));
} finally {
  rmSync(dir, { recursive: true });
}
