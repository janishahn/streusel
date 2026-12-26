# /// script
# requires-python = ">=3.12,<3.15"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1", "soundfile==0.14.0", "mido==1.3.3"]
# ///
"""Render each part in isolation, then mix stereo floating point stems at 48 kHz."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import mido
import numpy as np
import soundfile as sf
from scipy.io import wavfile

from mixing import RATE, level, lowpass, shape, mix_bus


HOME = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local/share")) / "strudel-studio"
BANKS = {
    "keys": "jlearman.jRhodes3d/jRhodes3d-mono.sfz",
    "brass": "MTG.SoloSax/MTG Solo Saxophones/MTG Tenor Sax (NL).sfz",
    "drums": "WilkinsonAudio.NakedDrums/Wilkinson Audio/Naked Drums/User/Naked Drums GM.sfz",
}


def run(tool, *args):
    exe = HOME / "usr/bin" / tool
    env = os.environ.copy()
    if exe.exists():
        lib = HOME / "usr/lib/x86_64-linux-gnu"
        env.update(LD_LIBRARY_PATH=str(lib), OPCODE6DIR64=str(lib / "csound/plugins64-6.0"))
    elif path := shutil.which(tool):
        exe = Path(path)
    else:
        option = {"sfizz_render": " -- --samples", "studio-room": " -- --room"}.get(tool, "")
        raise FileNotFoundError(f"{tool} missing. Run npm run setup{option}")
    result = subprocess.run([exe, *args], env=env, check=False, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(result.stdout + result.stderr)


def midi(events, path, frames):
    # At 120 bpm, 24000 ticks per beat gives one tick per sample.
    file = mido.MidiFile(type=0, ticks_per_beat=RATE // 2)
    track = file.add_track()
    messages = []
    # An old note-off must never silence the next strike of the same key.
    next_attack = {}
    for e in reversed(events):
        start = round(e["start"] * RATE)
        stop = max(start + 1, round((e["start"] + e["length"]) * RATE))
        stop = min(stop, next_attack.get(e["pitch"], frames))
        if stop <= start:
            continue
        next_attack[e["pitch"]] = start
        messages.append((start, e["pitch"], max(1, round(e["velocity"] * 127))))
        messages.append((stop, e["pitch"], 0))
    last = 0
    for tick, pitch, velocity in sorted(messages):
        track.append(
            mido.Message(
                "note_on" if velocity else "note_off", note=pitch, velocity=velocity, time=tick - last
            )
        )
        last = tick
    # fmidi stops at the last channel message, even with a later end-of-track.
    track.append(mido.Message("control_change", control=123, value=0, time=max(0, frames - last)))
    file.save(path)


def csound(orchestra, score, path):
    run("csound", "-d", "-m0", "-W", "-f", "-o", path, orchestra, score)


def synth(inst, events, path):
    score = path.with_suffix(".sco")
    if inst == "drums" and any(e["pitch"] not in (36, 37, 38, 40, 42, 46) for e in events):
        raise ValueError("Synth drums support 36, 37, 38, 40, 42 and 46")
    custom = inst.endswith(".orc")
    orchestra = Path(inst) if custom else Path(__file__).with_name("band.orc")
    if not custom and inst not in ("keys", "brass", "bass", "drums"):
        raise ValueError(f"Unknown instrument {inst}")
    with score.open("w") as f:
        for e in events:
            note = e["start"], e["length"], e["pitch"], e["velocity"], e["variation"]
            if custom:
                print("i 1", *note, e.get("cutoff", 0), e.get("slide", 0), file=f)
            else:
                print(f'i "{inst.title()}"', *note, file=f)
        print("e", file=f)
    csound(orchestra, score, path)


def source(part, temp, frames, sampled):
    if "audio" in part:
        path = Path(part["audio"])
    else:
        path = temp / "part.wav"
        events = part["events"]
        inst = part["instrument"]
        bank = part.get("sfz") if sampled else None
        if bank:
            sfz = HOME / "sfz" / BANKS[bank] if bank in BANKS else Path(bank)
            if not sfz.is_file():
                hint = " (npm run setup -- --banks)" if bank in BANKS else ""
                raise FileNotFoundError(f"Missing sound bank {sfz}{hint}")
            midi(events, temp / "part.mid", frames)
            run(
                "sfizz_render",
                "--sfz",
                sfz,
                "--midi",
                temp / "part.mid",
                "--wav",
                path,
                "--float",
                "--use-eot",
                "--samplerate",
                str(RATE),
            )
        else:
            synth(inst, events, path)
    x, rate = sf.read(path, frames=frames, always_2d=True, dtype="float32", fill_value=0)
    if rate != RATE or x.shape[1] > 2:
        raise ValueError(f"Expected 48 kHz mono/stereo in {path}")
    if x.shape[1] == 1:
        x = x.repeat(2, axis=1)
    peak = np.max(np.abs(x))
    if not np.isfinite(peak) or peak < 1e-7:
        raise ValueError(f"Silent or invalid part from {path}")
    x *= 10 ** (part["peak"] / 20) / peak
    pan = part.get("pan", 0)
    if not -1 <= pan <= 1:
        raise ValueError("Pan must be in -1..1")
    x *= np.sqrt([1 - pan, 1 + pan])
    return x


def mix(parts, out, temp, frames, sampled, bus=None):
    dry = {name: shape(source(p, temp, frames, sampled), p) for name, p in parts.items()}
    total = np.zeros((frames, 2), dtype="f")
    send = np.zeros_like(total)
    for name, p in parts.items():
        x = dry[name]
        if "duck" in p:
            pulse = level(lowpass(dry[p["duck"]], 120), 35)
            x = x * (1 - 0.27 * np.clip(pulse / 0.16, 0, 1))
        if "spaceFor" in p:
            # Only pull the presence band down while the other voice is active.
            mask = np.clip(level(dry[p["spaceFor"]], 92) / 0.055, 0, 1)
            x = x - 0.35 * mask * (lowpass(x, 3300) - lowpass(x, 460))
        wavfile.write(out / f"{name}.wav", RATE, x)
        total += x
        send += x * p.get("send", 0)
    if send.any():
        sf.write(temp / "send.wav", send, RATE, subtype="FLOAT")
        run("studio-room", temp / "send.wav", temp / "room.wav")
        room, _ = sf.read(temp / "room.wav", dtype="float32")
        wavfile.write(out / "room.wav", RATE, room)
        total += room
    wavfile.write(out / "mix.wav", RATE, mix_bus(total, **(bus or {})))


if __name__ == "__main__":
    session = json.load(sys.stdin)
    frames = round((session["cycles"] * 240 / session["bpm"] + 1.5) * RATE)
    with tempfile.TemporaryDirectory() as work:
        mix(
            session["parts"],
            Path(sys.argv[1]),
            Path(work),
            frames,
            session["sampled"],
            session.get("bus"),
        )
