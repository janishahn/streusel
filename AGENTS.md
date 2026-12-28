# Making music

Use the local tools and make original music from editable scores. Work from the repo root.
Read [README.md](README.md) for available controls and [examples/minimal.mjs](examples/minimal.mjs)
for the score format.

1. For a fresh checkout, run `npm ci` and `npm run setup`. Use the default synth setup
   unless the music needs optional instruments or room processing.
2. Run `npm run new -- name`. Write the arrangement in `projects/name/song.mjs`.
   Keep new sounds, custom Csound orchestras and recording credits with the project.
   Use deterministic synthesis or documented recordings. Avoid unseeded randomness.
3. Render a short passage with `npm run render -- name --cycles 4`. Check the groove,
   pitches, balance and space between parts. Revise the score or sounds and render again.
4. Run `npm run render -- name` and `npm run analyze -- renders/name/master.wav` to check
   for technical issues. Check individual stems if needed, and listen to transitions and
   the loudest section. If the harness cannot accept audio, say so—never present
   measurements as listening.
5. Give the user the master and the editable project path. Keep previous versions if
   requested. A render replaces the outputs for that name.

# Talking about the music

Keep replies short and conversational so it is easy to go back and forth. Describe the
music and what changed in plain, intuitive terms—how it feels and what the listener will
hear—rather than engineering numbers (LUFS, dB, Hz, ratios) or synth internals unless
the user asks for them. Use natural musical terms (e.g., punch, sub weight, resonance,
groove, breakdown, tension) and weave brief, plain-English context in so the user picks
up useful vocabulary as you collaborate.

For agents with audio input, `npm run --silent listen -- renders/name/master.wav 30`
prints base64 WAV for up to 15 seconds of mono audio starting at 30 seconds. In Codex
`functions.exec`, use the following snippet.

```js
const clip = await tools.exec_command({
  cmd: 'node src/listen.mjs renders/name/master.wav 30',
  max_output_tokens: 1000000
});
if (clip.exit_code !== 0) throw new Error(clip.output.slice(0, 300));
audio('data:audio/wav;base64,' + clip.output);
```

# Maintaining the tools

Only change the shared engine for reusable capabilities. Run `npm run test:full` for
engine changes. Never force-add personal projects, instruments, recordings or renders.
The ignored folders may contain the user's only copy. Never clean them as build artifacts.
