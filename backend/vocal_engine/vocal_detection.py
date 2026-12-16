import math
from typing import List


def compute_rms(frame: List[float]) -> float:
    if not frame:
        return 0.0
    return math.sqrt(sum(x * x for x in frame) / len(frame))


def compute_zcr(frame: List[float]) -> float:
    if len(frame) < 2:
        return 0.0
    crossings = 0
    for i in range(1, len(frame)):
        if (frame[i - 1] >= 0 > frame[i]) or (frame[i - 1] < 0 <= frame[i]):
            crossings += 1
    return crossings / float(len(frame) - 1)


def is_vocal_frame(frame: List[float], rms_threshold: float = 0.015, max_zcr: float = 0.35) -> bool:
    """Detect whether a frame contains voiced vocal energy rather than silence or unvoiced hiss."""
    rms = compute_rms(frame)
    if rms < rms_threshold:
        return False
    zcr = compute_zcr(frame)
    return zcr <= max_zcr
