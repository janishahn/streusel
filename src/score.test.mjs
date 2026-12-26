import assert from 'node:assert/strict';
import test from 'node:test';
import { note } from '@strudel/core';
import { mini } from '@strudel/mini';
import { preview, score } from './score.mjs';

const keys = {
  instrument: 'keys',
  pattern: note(mini('[f3,ab3] ~ c4 ~')).legato(0.6).velocity(0.7),
  peak: -12,
};
const session = { bpm: 120, cycles: 1, parts: { keys } };

test('chords keep their onset, pitch, touch and gate in seconds', () => {
  const { events } = score(session).parts.keys;
  assert.deepEqual(
    events.map(e => [e.start, e.pitch, e.velocity, e.length]),
    [
      [0, 53, 0.7, 0.3],
      [0, 56, 0.7, 0.3],
      [1, 60, 0.7, 0.3],
    ],
  );
});

test('feel repeats independently of track order, and responds to the seed', () => {
  const part = { ...keys, feel: 0.8 };
  const play = (seed, parts) => score({ ...session, seed, parts }).parts.keys.events;
  const first = play(20, { keys: part });
  assert.deepEqual(first, play(20, { other: part, keys: part }));
  assert.notDeepEqual(first, play(21, { keys: part }));
  assert.ok(first.every(e => e.start >= 0));
});

test('unsupported controls fail instead of silently changing the performance', () => {
  const parts = { keys: { ...keys, pattern: keys.pattern.gain(0.3) } };
  assert.throws(() => score({ ...session, parts }), /unsupported control gain/);
});

test('Strudel applies legato to explicit durations too', () => {
  const pattern = note(60).dur(0.5).legato(0.5);
  assert.equal(score({ ...session, parts: { keys: { ...keys, pattern } } }).parts.keys.events[0].length, 0.5);
});

test('mix mistakes fail before the performance is rendered', () => {
  const withOptions = options => score({ ...session, parts: { keys: { ...keys, ...options } } });
  assert.throws(() => withOptions({ drvie: 2 }), /drvie/);
  assert.throws(() => withOptions({ drive: NaN }), /drive/);
  assert.throws(() => withOptions({ duck: 'kik' }), /kik/);
  assert.throws(() => withOptions({ spaceFor: 'voice' }), /voice/);
});

test('mono slides bridge clipped gates and keep the cutoff at each attack', () => {
  const play = pattern => score({ ...session, parts: { lead: { ...keys, instrument: 'lead.orc', mono: true, pattern } } });
  const line = note(mini('40 47')).legato(0.3).lpf(mini('300 700'));
  const { events } = play(line.slide(mini('0 1'))).parts.lead;
  assert.deepEqual(events.map(e => [e.length, e.slide, e.cutoff]), [[1, 0, 300], [0.3, 1, 700]]);
  assert.throws(() => play(line.slide(1)), /first note/);
  assert.throws(() => play(keys.pattern), /mono/);
  const chord = { ...keys, instrument: 'lead.orc', mono: true, feel: 0.5 };
  assert.throws(() => score({ ...session, parts: { chord } }), /mono/);
  assert.throws(() => play(line.slide(2)), /slide/);
});

test('reject accidental automation jumps and invalid crossovers', () => {
  const parts = { keys: { ...keys, gainDb: [[0, -6], [0, 0]] } };
  assert.throws(() => score({ ...session, parts }), /gainDb/);
  assert.throws(() => score({ ...session, bus: { crossover: 24000 } }), /crossover/);
  assert.throws(() => score({ ...session, bus: { lowRatio: 0 } }), /lowRatio/);
});

test('preview omits late parts and their sidechains without changing the full mix', () => {
  const full = score({ ...session, cycles: 2, parts: {
    keys: { ...keys, duck: 'kick' },
    kick: { instrument: 'drums', pattern: note(mini('<~ 36>')), peak: -9 },
  } });
  const first = preview(full, 1);
  assert.deepEqual(Object.keys(first.parts), ['keys']);
  assert.equal(first.parts.keys.duck, undefined);
  assert.equal(full.parts.keys.duck, 'kick');
  assert.equal(first.parts.keys.events.length, 3);
  assert.throws(() => preview(full, 0), /cycles/);
});
