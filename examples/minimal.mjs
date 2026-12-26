import { note } from '@strudel/core';
import { mini } from '@strudel/mini';

export default {
  bpm: 120,
  cycles: 2,
  seed: 9,
  parts: {
    kick: { instrument: 'drums', pattern: note(mini('36 ~ 36 ~')), peak: -7 },
    low: {
      instrument: 'bass',
      pattern: note(mini('36 ~ 43 36')).legato(0.6),
      duck: 'kick',
      peak: -11,
      feel: 0.3,
    },
    keys: { instrument: 'keys', sfz: 'keys', pattern: note(mini('~ [48,55,63] ~ 60')), peak: -14 },
  },
};
