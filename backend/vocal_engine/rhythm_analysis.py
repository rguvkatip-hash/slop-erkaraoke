from typing import Dict, List


def detect_vocal_onsets(frames: List[Dict], rms_threshold: float = 0.02, min_gap_sec: float = 0.25) -> List[float]:
    """Detect note/phrase onset timestamps from rising RMS energy in vocal frames."""
    onsets: List[float] = []
    prev_rms = 0.0
    last_onset = -999.0

    for f in frames:
        t = float(f.get("time", 0.0))
        rms = float(f.get("rms", 0.0))
        if rms >= rms_threshold and prev_rms < rms_threshold * 0.85 and (t - last_onset) >= min_gap_sec:
            onsets.append(t)
            last_onset = t
        prev_rms = rms

    return onsets


def analyze_rhythm(
    frames: List[Dict],
    reference_melody: List[Dict],
) -> Dict:
    """
    Compare detected vocal onsets & active phrase timing against reference melody note starts.
    Returns timing_score (0..100), avg_offset_ms, early_count, late_count.
    """
    vocal_onsets = detect_vocal_onsets(frames)

    if not reference_melody:
        # Without reference melody, evaluate rhythmic regularity & pause discipline from vocal frames
        if len(vocal_onsets) < 2:
            return {"timing_score": 0.0, "avg_offset_ms": 0.0, "early_count": 0, "late_count": 0, "has_reference": False}
        intervals = [vocal_onsets[i] - vocal_onsets[i - 1] for i in range(1, len(vocal_onsets))]
        mean_iv = sum(intervals) / len(intervals)
        variance = sum((iv - mean_iv) ** 2 for iv in intervals) / len(intervals)
        regularity = max(40.0, min(95.0, 95.0 - (variance ** 0.5) * 18.0))
        return {
            "timing_score": round(regularity, 1),
            "avg_offset_ms": 0.0,
            "early_count": 0,
            "late_count": 0,
            "has_reference": False,
        }

    ref_starts = [float(n["start"]) for n in reference_melody]
    if not vocal_onsets:
        return {"timing_score": 0.0, "avg_offset_ms": 0.0, "early_count": 0, "late_count": 0, "has_reference": True}

    offsets_ms: List[float] = []
    early = 0
    late = 0
    matched_scores: List[float] = []

    for ref_t in ref_starts:
        nearest = min(vocal_onsets, key=lambda vt: abs(vt - ref_t))
        diff_sec = nearest - ref_t
        abs_ms = abs(diff_sec) * 1000.0
        if abs_ms <= 1200.0:
            offsets_ms.append(diff_sec * 1000.0)
            if diff_sec < -0.12:
                early += 1
            elif diff_sec > 0.12:
                late += 1
            # 0ms -> 100, 150ms -> ~85, 500ms -> ~40, 1000ms -> 0
            note_score = max(0.0, 100.0 - (abs_ms / 10.0))
            matched_scores.append(note_score)
        else:
            matched_scores.append(0.0)

    timing_score = sum(matched_scores) / len(matched_scores) if matched_scores else 0.0
    avg_offset = sum(offsets_ms) / len(offsets_ms) if offsets_ms else 0.0

    return {
        "timing_score": round(max(0.0, min(100.0, timing_score)), 1),
        "avg_offset_ms": round(avg_offset, 1),
        "early_count": early,
        "late_count": late,
        "has_reference": True,
    }
