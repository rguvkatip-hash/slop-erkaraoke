import math
from typing import List


def remove_dc_offset(samples: List[float]) -> List[float]:
    if not samples:
        return []
    mean = sum(samples) / len(samples)
    return [s - mean for s in samples]


def normalize_peak(samples: List[float], target: float = 0.95) -> List[float]:
    if not samples:
        return []
    peak = max(abs(s) for s in samples)
    if peak < 1e-6:
        return samples
    scale = target / peak
    return [s * scale for s in samples]


def frame_signal(samples: List[float], frame_size: int = 2048, hop_size: int = 1024) -> List[List[float]]:
    if len(samples) < frame_size:
        return []
    frames: List[List[float]] = []
    for start in range(0, len(samples) - frame_size + 1, hop_size):
        frames.append(samples[start : start + frame_size])
    return frames


def hann_window(frame: List[float]) -> List[float]:
    n = len(frame)
    if n <= 1:
        return frame
    return [frame[i] * 0.5 * (1.0 - math.cos((2.0 * math.pi * i) / (n - 1))) for i in range(n)]
