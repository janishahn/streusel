import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { measure } from './measure.mjs';

function fixture(t, signal) {
  const dir = mkdtempSync(join(tmpdir(), 'streusel-test-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const path = join(dir, 'input.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', signal, '-c:a', 'pcm_s16le', path]);
  return path;
}

test('rejects silence and clipped audio before mastering', t => {
  assert.throws(() => measure(fixture(t, 'anullsrc=d=1')), /Silent render/);
  assert.throws(() => measure(fixture(t, 'sine=d=1,volume=20')), /full scale/);
});

test('measures a known tone at its original sample rate', t => {
  const { frames, peak } = measure(fixture(t, 'sine=r=48000:d=1'));
  assert.equal(frames, 48000);
  assert.ok(Math.abs(peak + 18.06) < 0.2);
});

test('listening clips fit the tool and declare the exact length, including the tail', t => {
  const path = fixture(t, 'sine=d=16');
  for (const [start, seconds] of [[0, 15], [15, 1]]) {
    const encoded = execFileSync(process.execPath, ['src/listen.mjs', path, String(start)], { encoding: 'ascii' });
    assert.ok(encoded.length < 1024 * 1024);
    const wav = Buffer.from(encoded, 'base64');
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    const data = wav.indexOf('data') + 4;
    assert.equal(wav.readUInt32LE(data), seconds * 24000 * 2);
    assert.equal(wav.length, data + 4 + seconds * 24000 * 2);
  }
});

test('the mixer ducks a stem only while its trigger plays', t => {
  const bed = fixture(t, 'sine=f=440:r=48000:d=1');
  const kick = fixture(t, 'sine=f=60:r=48000:d=0.5');
  const dir = dirname(bed);
  const parts = {
    bed: { audio: bed, peak: -12, duck: 'kick' },
    kick: { audio: kick, peak: -6 },
  };
  const input = JSON.stringify({ bpm: 120, cycles: 1, parts, sampled: false });
  execFileSync('uv', ['run', '--script', 'src/render.py', dir], { input });
  const pcm = execFileSync('ffmpeg', [
    '-v', 'error', '-i', join(dir, 'bed.wav'), '-af', 'pan=mono|c0=c0', '-ar', '8000', '-f', 'f32le', '-',
  ]);
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
  const ducked = Math.max(...samples.subarray(800, 3200));
  const recovered = Math.max(...samples.subarray(4800, 7200));
  assert.ok(Math.abs(recovered - 10 ** (-12 / 20)) < 0.005);
  assert.ok(ducked > recovered * 0.5 && ducked < recovered * 0.9);
});

test('analysis distinguishes a centered tone from a stereo signal that cancels in mono', t => {
  const centered = fixture(t, 'sine=d=1');
  const inverted = fixture(t, 'sine=d=1,pan=stereo|c0=c0|c1=-1*c0');
  const output = execFileSync(process.execPath, ['src/analyze.mjs', centered, inverted], { encoding: 'utf8' });
  const [mono, stereo] = output.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(mono.monoLossDb, 0);
  assert.equal(stereo.monoLossDb, 'complete cancellation');
});

test('the low band compresses a tone below the crossover', t => {
  const bed = fixture(t, 'sine=f=440:r=48000:d=1');
  const dir = dirname(bed);
  const parts = { bed: { audio: bed, peak: -3 } };
  function level(crossover) {
    const bus = { crossover, lowRatio: 5, highRatio: 1 };
    const input = JSON.stringify({ bpm: 120, cycles: 1, parts, sampled: false, bus });
    execFileSync('uv', ['run', '--script', 'src/render.py', dir], { input });
    return measure(join(dir, 'mix.wav')).lufs;
  }
  assert.ok(level(100) - level(2000) > 5);
});
