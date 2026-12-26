import { valueToMidi } from '@strudel/core';
import { randomStream } from './performance.mjs';

const levels = new Set(['peak', 'attack', 'drive', 'parallel', 'send', 'pan']);
const sources = new Set(['instrument', 'sfz', 'audio']);

function validateMix(name, options, parts) {
  for (const [key, value] of Object.entries(options)) {
    if (levels.has(key)) {
      if (!Number.isFinite(value)) throw new Error(name + ': expected a finite ' + key);
    } else if (key === 'gainDb') {
      if (!Array.isArray(value) || !value.length) throw new Error(name + ': expected gainDb points');
      let last = -1;
      for (const point of value) {
        if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite) ||
            point[0] < 0 || point[0] <= last || point[1] > 24)
          throw new Error(name + ': expected increasing gainDb [seconds, dB] points, at most +24 dB');
        last = point[0];
      }
    } else if (key === 'duck' || key === 'spaceFor') {
      if (typeof value !== 'string' || !Object.hasOwn(parts, value))
        throw new Error(name + ': unknown ' + key + ' part ' + value);
    } else if (!sources.has(key)) {
      throw new Error(name + ': unknown part option ' + key);
    }
  }
  if (!Number.isFinite(options.peak) || options.peak > 0) throw new Error(name + ': set peak in dBFS (<= 0)');
}

function articulation(name, { instrument, sfz }, hit) {
  const values = {};
  for (const [key, value] of Object.entries(hit)) {
    if (['note', 'velocity', 'clip', 'duration'].includes(key)) continue;
    if (!sfz && instrument.endsWith('.orc') && key === 'cutoff') {
      if (!Number.isFinite(value) || value < 0 || value > 24000)
        throw new Error(name + ': cutoff must be 0–24000 Hz');
    } else if (!sfz && instrument.endsWith('.orc') && key === 'slide') {
      if (!Number.isFinite(value)) throw new Error(name + ': invalid slide');
    } else {
      throw new Error(name + ': unsupported control ' + key);
    }
    values[key] = value;
  }
  return values;
}

function monoGates(name, events) {
  for (const [i, event] of events.entries()) {
    const previous = events[i - 1];
    if (!previous) {
      if (event.slide) throw new Error(name + ': cannot slide the first note');
      continue;
    }
    const gap = event.start - previous.start;
    if (event.slide && event.slide !== 1) throw new Error(name + ': mono slide must be 0 or 1');
    if (gap === 0) throw new Error(name + ': simultaneous notes in mono part');
    previous.length = event.slide ? gap : Math.min(previous.length, gap);
  }
}

function performance(name, part, seed, cycles, seconds) {
  const { pattern, feel = 0 } = part;
  // Independent streams keep existing performances stable when new parts are added.
  let state = seed;
  for (const c of name) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
  const random = randomStream(state);
  const events = [];
  const attacks = new Set();
  for (const hit of pattern.queryArc(0, cycles)) {
    if (!hit.hasOnset()) continue;
    const controls = articulation(name, part, hit.value);
    const { note, velocity = 0.8 } = hit.value;
    const pitch = note == null ? NaN : valueToMidi({ note });
    const length = seconds * Number(hit.duration);
    if (
      note == null ||
      !Number.isInteger(pitch) ||
      pitch < 0 ||
      pitch > 127 ||
      !(velocity >= 0 && velocity <= 1 && length > 0 && Number.isFinite(length))
    ) {
      throw new Error(name + ': invalid MIDI note, velocity or duration');
    }
    if (velocity === 0) continue;
    const onset = seconds * Number(hit.whole.begin);
    if (part.mono) {
      if (attacks.has(onset)) throw new Error(name + ': simultaneous notes in mono part');
      attacks.add(onset);
    }
    const start = onset + (random() - 0.5) * 0.026 * feel;
    const touch = velocity * (1 + (random() - 0.5) * 0.22 * feel);
    events.push({
      start: Math.max(0, start),
      length,
      pitch,
      velocity: Math.min(1, touch),
      variation: random(),
      ...controls,
    });
  }
  if (!events.length) throw new Error(name + ': no notes');
  events.sort((a, b) => a.start - b.start);
  if (part.mono) monoGates(name, events);
  return events;
}

// Query once so all renderers play the same attacks, including notes across bar lines.
export function score({ bpm, cycles, seed = 1, parts, bus = {} }) {
  if (!(bpm > 0 && cycles > 0 && Number.isFinite(bpm * cycles) && Number.isInteger(seed))) {
    throw new Error('Expected positive bpm and cycles and an integer seed');
  }
  validateBus(bus);
  if (!parts || !Object.keys(parts).length) throw new Error('Expected at least one part');
  const seconds = 240 / bpm;
  const lanes = {};
  for (const [name, part] of Object.entries(parts)) {
    if (!/^[a-z][a-z0-9_-]*$/i.test(name) || ['mix', 'room', 'master'].includes(name)) {
      throw new Error('Invalid or reserved part name: ' + name);
    }
    const { pattern, mono = false, feel = 0, ...options } = part;
    if (typeof mono !== 'boolean') throw new Error(name + ': mono must be a boolean');
    validateMix(name, options, parts);
    if (options.audio) {
      if (pattern || options.instrument || options.sfz) throw new Error(name + ': audio is a separate stem');
      lanes[name] = options;
      continue;
    }
    if (typeof options.instrument !== 'string' || !options.instrument)
      throw new Error(name + ': specify an instrument');
    if (!pattern || !(feel >= 0 && feel <= 1))
      throw new Error(name + ': expected a pattern and feel in 0..1');
    lanes[name] = { ...options, events: performance(name, part, seed, cycles, seconds) };
  }
  return { bpm, cycles, seed, bus, parts: lanes };
}

function validateBus(bus) {
  const limits = { crossover: [20, 20000], lowRatio: [1, 20], highRatio: [1, 20] };
  for (const [key, value] of Object.entries(bus)) {
    if (!Object.hasOwn(limits, key) || !Number.isFinite(value) ||
        value < limits[key][0] || value > limits[key][1])
      throw new Error('Invalid mix bus control ' + key);
  }
}

// Keep the full performance's timing, but omit parts that only enter later.
export function preview(session, cycles) {
  if (!(cycles > 0 && Number.isFinite(cycles))) throw new Error('Expected positive preview cycles');
  const end = cycles * 240 / session.bpm;
  const parts = {};
  for (const [name, part] of Object.entries(session.parts)) {
    if (part.audio) parts[name] = { ...part };
    else {
      const events = part.events.filter(e => e.start < end);
      if (events.length) parts[name] = { ...part, events };
    }
  }
  if (!Object.keys(parts).length) throw new Error('No notes in this preview. Increase --cycles.');
  for (const part of Object.values(parts)) {
    for (const key of ['duck', 'spaceFor']) {
      if (!parts[part[key]]) delete part[key];
    }
  }
  return { ...session, cycles, parts };
}
