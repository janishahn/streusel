import { mini } from '@strudel/mini';

export function randomStream(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

const patterns = new Map();
// Positions are sixteenths relative to this bar, including fractional offsets.
function onsets(bar, text, fn) {
  if (!patterns.has(text)) patterns.set(text, mini(text));
  for (const h of patterns.get(text).queryArc(bar, bar + 1)) {
    if (h.hasOnset()) fn(16 * (Number(h.whole.begin) - bar), h.value);
  }
}

export function grid(bar, text, fn) {
  onsets(bar, text, (step, value) => fn(step, Number(value)));
}

// "33:9" is pitch 33 with touch 9/9.
export function velocityGrid(text, fn) {
  onsets(0, text, (step, value) => {
    const [pitch, velocity = 8] = [value].flat();
    fn(step, pitch, velocity / 9);
  });
}

export function curve(bar, points) {
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1];
    const [xx, yy] = points[i];
    if (bar <= xx) return y + ((yy - y) * (bar - x)) / (xx - x);
  }
  return points.at(-1)[1];
}
