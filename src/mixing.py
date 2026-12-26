import numpy as np
from scipy import ndimage, signal

RATE = 48000


def lowpass(x, hz):
    sos = signal.butter(2, hz, fs=RATE, output="sos")
    return signal.sosfiltfilt(sos, x, axis=0).astype("f")


def level(x, ms):
    power = np.mean(x * x, axis=1, keepdims=True)
    return np.sqrt(np.maximum(0, ndimage.uniform_filter1d(power, ms * 48, axis=0)))


def compress(x, threshold, ms, ratio):
    return x * np.maximum(1, level(x, ms) / threshold) ** (1 / ratio - 1)


def shape(x, part):
    if "attack" in part:
        transient = np.clip((level(x, 4) - level(x, 65)) / 0.12, 0, 1)
        x *= 1 + part["attack"] * transient
    if drive := part.get("drive"):
        high = signal.resample_poly(x, 2, 1, axis=0)
        x = signal.resample_poly(np.tanh(high * drive) / drive, 1, 2, axis=0)
    if parallel := part.get("parallel"):
        x += parallel * compress(x, 0.045, 18, 5)
    if points := part.get("gainDb"):
        seconds, db = np.asarray(points).T
        gain = np.interp(np.arange(len(x)) / RATE, seconds, db)
        x *= 10 ** (gain[:, None] / 20)
    return x


def mix_bus(total, crossover=116, lowRatio=1.65, highRatio=1.45):
    # Complementary bands keep the sub from pulling down the entire track.
    sub = lowpass(total, crossover)
    return compress(sub, 0.17, 74, lowRatio) + compress(total - sub, 0.095, 46, highRatio)
