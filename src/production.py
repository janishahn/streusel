"""Render per-part Csound scores and export release mixes."""

import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

from render import RATE, csound, mix


def kick_envelope(score, frames, release):
    """Dip for the written kicks, scaled by the strength of each hit."""
    shape = np.interp(np.arange(round(release * RATE)) / RATE, [0, 0.002, 0.07, release], [0, 1, 0.9, 0])
    dip = np.zeros(frames, dtype="f")
    for line in score.read_text().splitlines():
        if line.startswith("i 1 "):
            at = round(float(line.split()[2]) * RATE)
            region = dip[at : at + len(shape)]
            np.maximum(region, shape[: len(region)] * float(line.split()[5]), out=region)
    return dip[:, None]


def render_scores(track, parts, stems, seconds, *args, pump=None, width=None, release=0.195):
    frames = round(seconds * RATE)
    stems.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        temp = Path(work)
        subprocess.run(["node", track.with_suffix(".mjs"), temp, *map(str, args)], check=True)
        dip = kick_envelope(temp / "kick.sco", frames, release) if pump else None

        def prepare(part):
            path = temp / f"{part}.wav"
            csound(track.with_suffix(".orc"), path.with_suffix(".sco"), path)
            if (pump and part in pump) or (width and part in width):
                x, _ = sf.read(path, frames=frames, always_2d=True, dtype="float32", fill_value=0)
                if width:
                    mid = x.mean(axis=1, keepdims=True)
                    x = mid + width.get(part, 1) * (x - mid)
                if pump and dip is not None:
                    x = x * (1 - pump.get(part, 0) * dip)
                sf.write(path, x, RATE, subtype="FLOAT")

        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(prepare, parts))
        lanes = {k: dict(v, audio=temp / f"{k}.wav") for k, v in parts.items()}
        mix(lanes, stems, temp, frames, sampled=False)


def master(
    stems,
    title,
    tone,
    gain,
    *,
    output=None,
    ceiling=0.87,
    attack=4,
    release=65,
    fade=None,
    mp3_gain=0,
    credit=None,
):
    """Limit at 4x sample rate, with independent headroom for the lossy encode."""
    wav, mp3 = output or (stems.parent / f"{stems.name}-master.wav", stems.parent / f"{stems.name}.mp3")
    tags = ["-metadata", f"title={title}"]
    if credit:
        tags.extend(["-metadata", f"comment={credit}"])
    filters = (
        f"{tone},volume={gain}dB,aresample=192000,"
        f"alimiter=limit={ceiling}:level=false:attack={attack}:release={release}:latency=true,aresample=48000"
    )
    if fade:
        filters += f",afade=t=out:st={fade[0]}:d={fade[1]}"
    ffmpeg = ["ffmpeg", "-v", "error", "-y", "-i"]
    subprocess.run(
        [*ffmpeg, stems / "mix.wav", "-af", filters, "-c:a", "pcm_s24le", *(tags if credit else []), wav],
        check=True,
    )
    trim = ["-af", f"volume={mp3_gain}dB"] if mp3_gain else []
    subprocess.run([*ffmpeg, wav, *trim, "-b:a", "320k", *tags, mp3], check=True)
