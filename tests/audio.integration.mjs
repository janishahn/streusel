import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { note } from '@strudel/core';
import { score } from '../src/score.mjs';
import { measure } from '../src/measure.mjs';
import session from '../examples/minimal.mjs';


const sampled = process.env.TEST_SFZ === '1';

test('held E2 stays in tune and repeated keys sustain', t => {
  const dir = mkdtempSync(join(tmpdir(), 'streusel-notes-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const parts = {
    bass: { instrument: 'bass', pattern: note(40), peak: -12 },
    keys: { instrument: 'keys', peak: -12, sfz: 'keys', pattern: note(60).fast(8).legato(1.05) },
  };
  const input = JSON.stringify({ ...score({ bpm: 60, cycles: 1, parts }), sampled });
  execFileSync('uv', ['run', '--script', 'src/render.py', dir], { input });
  function mono(name) {
    const pcm = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      join(dir, name + '.wav'),
      '-ac',
      '1',
      '-ar',
      '8000',
      '-f',
      'f32le',
      '-',
    ]);
    return new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
  }
  const bass = mono('bass');
  let crossings = 0;
  for (let i = 16000; i < 24000; i++) {
    if (bass[i - 1] < 0 && bass[i] >= 0) crossings++;
  }
  assert.ok(Math.abs(crossings - 82.4) < 1, 'Expected E2 in the third second');
  const rhodes = mono('keys');
  for (let i = 0; i < 32000; i += 4000) {
    assert.ok(
      rhodes.subarray(i + 2000, i + 3200).some(x => Math.abs(x) > 0.01),
      'Premature note-off',
    );
  }
});

for (const mode of sampled ? ['synth', 'sampled'] : ['synth']) {
  test(mode + ' renders repeatable stems and a 24-bit master at the requested level', t => {
    const cwd = mkdtempSync(join(tmpdir(), 'streusel-render-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'), 'dir');
    execFileSync(process.execPath, [resolve('src/new.mjs'), 'demo'], { cwd });
    assert.throws(() => execFileSync(process.execPath, [resolve('src/new.mjs'), 'demo'], { cwd, stdio: 'pipe' }));
    const dir = join(cwd, 'renders', mode === 'sampled' ? 'demo-sampled' : 'demo');
    const frames = Math.round(((session.cycles * 240) / session.bpm + 1.5) * 48000);
    const master = join(dir, 'master.wav');
    function render() {
      const args = [resolve('src/render.mjs'), 'demo'];
      if (mode === 'sampled') args.push('--samples');
      execFileSync(process.execPath, args, { cwd });
      return [...Object.keys(session.parts), 'mix', 'master'].map(name => {
        const path = join(dir, name + '.wav');
        const { frames: length, peak, lufs } = measure(path);
        assert.equal(length, frames, name);
        if (name === 'master') {
          assert.ok(peak <= -0.5, 'True peak ' + peak);
          assert.ok(Math.abs(lufs + 14) <= 0.3, 'Loudness ' + lufs);
        }
        return createHash('sha256').update(readFileSync(path)).digest('hex');
      });
    }
    const first = render();
    const format = execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,channels,sample_rate',
      '-of',
      'json',
      master,
    ]);
    assert.deepEqual(JSON.parse(format).streams, [
      { codec_name: 'pcm_s24le', sample_rate: '48000', channels: 2 },
    ]);
    rmSync(dir, { recursive: true });
    assert.deepEqual(render(), first);
  });
}

test('a project can supply its own synth and automate gain without overwriting a full mix', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'streusel-custom-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'), 'dir');
  execFileSync(process.execPath, [resolve('src/new.mjs'), 'demo'], { cwd });
  const dir = join(cwd, 'projects/demo');
  writeFileSync(join(dir, 'tone.orc'), `sr=48000
ksmps=8
nchnls=2
0dbfs=1
instr 1
 aTone oscili p5, cpsmidinn(p4)
 outs aTone, aTone
endin
`);
  writeFileSync(join(dir, 'song.mjs'), `import { note } from '@strudel/core';
export default { bpm: 120, cycles: 2, parts: {
  tone: { instrument: './tone.orc', pattern: note(69), peak: -12, gainDb: [[0,-12],[1,0]] }
} };`);
  const args = [resolve('src/render.mjs'), 'demo'];
  execFileSync(process.execPath, args, { cwd });
  execFileSync(process.execPath, [...args, '--cycles', '1'], { cwd });
  const full = join(cwd, 'renders/demo/master.wav');
  const preview = join(cwd, 'renders/demo-preview');
  assert.ok(existsSync(full));
  assert.equal(measure(full).frames - measure(join(preview, 'master.wav')).frames, 96000);
  const bytes = execFileSync('ffmpeg', [
    '-v', 'error', '-i', join(preview, 'tone.wav'), '-ac', '1', '-ar', '8000', '-f', 'f32le', '-',
  ]);
  const x = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const rise = 20 * Math.log10(Math.max(...x.subarray(8000, 8800)) / Math.max(...x.subarray(0, 400)));
  assert.ok(Math.abs(rise - 12) < 1, 'Gain change ' + rise);
});
