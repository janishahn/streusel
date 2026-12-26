# Pattern Studio

An offline music production toolkit for coding agents. Write an editable JavaScript score,
design instruments in Csound, then render individual stems, a stereo mix and a 24-bit WAV
master. No browser, paid services or generative audio models are required.

## Start here

Clone the repository, open it in your coding agent and try this prompt.

> Read AGENTS.md. Make an original laid-back instrumental with a warm bass sound.
> Render a short preview, refine it and give me the finished WAV and editable project.

On Ubuntu 24.04 x86-64, install Node.js 22.17+, npm, uv and FFmpeg. Run from the repository root.

```sh
npm ci
npm run setup
npm run new -- first-song
npm run render -- first-song
npm run analyze -- renders/first-song/master.wav
```

Edit `projects/first-song/song.mjs` and render again. The two-bar [starter](examples/minimal.mjs)
demonstrates the format. A full render replaces that song's outputs. Use
`npm run render -- first-song --cycles 2` for a separate preview in `renders/first-song-preview/`.
For another score file, pass its path instead of the name.

The installer uses Csound on PATH or installs it under
`$XDG_DATA_HOME/strudel-studio` (default `~/.local/share/strudel-studio`). Setup and the
first uv run need internet access. On other platforms, provide Csound on PATH. The automated
checks run on Ubuntu. Only run trusted scores and instruments. Scores execute as local code.

## Write a score

Export a default object with `bpm`, `cycles` (four beats each), an integer `seed` and named
`parts`. Give each part a `peak` in dBFS at or below 0 before processing. Choose a source.

- Set `instrument` to `keys`, `bass`, `brass` or `drums` and give it a Strudel `pattern`.
  Drum notes are 36, 37, 38, 40, 42 and 46. Use velocity 0–1, legato or duration
  and `feel` from 0 to 1 for repeatable timing and touch variation.
- Set `instrument: './lead.orc'` to use your own 48 kHz stereo Csound orchestra, relative
  to the score. Instrument 1 receives start and length in seconds, MIDI pitch, velocity,
  seeded variation, cutoff in Hz and slide as p2 through p8. Use `.lpf()` and `.slide()`
  on the pattern. Both default to zero. With `mono: true`, slide 1 joins the preceding gate
  and 0 retriggers. The orchestra determines how the pitch changes.
- Set `audio: './take.wav'` alone for an aligned 48 kHz mono or stereo recording.
  All audio and instrument paths resolve relative to the score.

Mix with `pan` (−1 to 1), `attack`, `drive`, `parallel` compression and `gainDb`
automation. For example, `gainDb: [[0, -12], [2, 0]]` fades up over two seconds.
Use `duck: 'kick'` to follow the kick or `spaceFor: 'lead'` to reduce competing mids.
The default session `bus` is `{ crossover: 116, lowRatio: 1.65, highRatio: 1.45 }`.

The renderer adds a 1.5-second tail and writes 48 kHz float stems, `mix.wav`, `master.wav`,
`score.json` and `levels.json`. The target is −14 LUFS. Change it with `--lufs=-12`.
The analysis command reports loudness, dynamics, true peak and level lost in mono.

## Optional tools

- `npm run setup -- --room` builds a Faust room effect for the `send` control. Install g++
  and libsndfile1 first.
- `npm run setup -- --samples` builds sfizz for your own SFZ instruments. Install Git,
  CMake, Ninja, g++ and libsndfile1. Give a synth part an `sfz: './piano.sfz'` and
  render with `--samples` to select the recording. Outputs use a separate `-sampled` folder.
- `npm run setup -- --banks` also downloads three optional instrument libraries (about 3 GB).
  Use `sfz: 'keys'`, `'brass'` or `'drums'`. Check the recording licenses and keep credits
  with exported audio. The banks are [jRhodes3d](https://github.com/sfzinstruments/jlearman.jRhodes3d)
  by Jeff Learman, [MTG Solo Saxophones](https://github.com/sfzinstruments/MTG.SoloSax)
  by Music Technology Group and [Naked Drums](https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums)
  by Wilkinson Audio. The latter two use SFZ mappings by kinwie and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- For custom arrangements, [production.py](src/production.py) renders per-part Csound scores
  and exports WAV and MP3. [performance.mjs](src/performance.mjs) provides seeded randomness,
  rhythmic grids and interpolation.

## Workspace and checks

Projects, instruments, samples, inputs, experiments and renders stay local. Git ignores
these folders, so back up work you want to keep. Avoid `git clean -x` here.

Run `npm test` for static checks and core tests. After setup, `npm run test:full` also
renders and checks real audio. With the optional banks installed, use
`TEST_SFZ=1 npm run test:full` for recorded instruments.

The toolset uses [Strudel](https://strudel.cc/) and is licensed under
[AGPL-3.0-or-later](LICENSE).
