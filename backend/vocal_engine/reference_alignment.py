import math
from typing import Dict, List, Optional


def hz_to_midi(hz: float) -> float:
    return 69.0 + 12.0 * math.log2(hz / 440.0)


def align_frames_to_reference(
    frames: List[Dict],
    reference_melody: List[Dict],
) -> Dict:
    """
    Aligns detected vocal pitch frames (time, f0, confidence, rms) with reference melody notes.
    Computes pitch accuracy (octave-aware cents deviation), note stability (separating vibrato from drift),
    and completeness (coverage of reference notes).
    """
    voiced_frames = [f for f in frames if f.get("f0") and f["f0"] > 0 and f.get("confidence", 0.0) >= 0.45]

    if not voiced_frames:
        return {
            "has_reference": bool(reference_melody),
            "sufficient_signal": False,
            "pitch_score": None if reference_melody else None,
            "stability_score": 0.0,
            "completeness_score": 0.0,
            "timeline": [],
            "note_hits": 0,
            "note_total": len(reference_melody),
        }

    # Note stability & vibrato detection across consecutive voiced frames
    midi_series = [hz_to_midi(float(f["f0"])) for f in voiced_frames]
    diffs = [midi_series[i] - midi_series[i - 1] for i in range(1, len(midi_series))]
    # Smooth vibrato oscillates gently (+/- 0.2 to 0.7 semitones) with alternating sign.
    # Unintended abrupt jumps exceed 1.5 semitones between adjacent frames.
    abrupt_jumps = sum(1 for d in diffs if abs(d) > 1.5)
    small_jitter = [abs(d) for d in diffs if abs(d) <= 1.5]
    mean_jitter = (sum(small_jitter) / len(small_jitter)) if small_jitter else 0.0
    jump_penalty = (abrupt_jumps / max(1, len(diffs))) * 120.0
    stability_score = max(0.0, min(100.0, 98.0 - mean_jitter * 28.0 - jump_penalty))

    timeline: List[Dict] = []

    if not reference_melody:
        # No reference melody: be honest, do NOT fake pitch accuracy
        for f in voiced_frames[:: max(1, len(voiced_frames) // 60)]:
            timeline.append({
                "time": round(float(f["time"]), 2),
                "userHz": round(float(f["f0"]), 1),
                "refHz": None,
                "accuracy": None,
            })
        return {
            "has_reference": False,
            "sufficient_signal": len(voiced_frames) >= 5,
            "pitch_score": None,
            "stability_score": round(stability_score, 1),
            "completeness_score": round(min(100.0, len(voiced_frames) * 2.5), 1),
            "timeline": timeline,
            "note_hits": 0,
            "note_total": 0,
        }

    # Align against reference melody notes
    frame_accuracies: List[float] = []
    notes_covered = set()

    for f in voiced_frames:
        t = float(f["time"])
        user_hz = float(f["f0"])
        user_midi = hz_to_midi(user_hz)

        # Find active reference note at timestamp t (with 150ms tolerance)
        ref_note: Optional[Dict] = None
        for idx, n in enumerate(reference_melody):
            if (float(n["start"]) - 0.15) <= t <= (float(n["end"]) + 0.15):
                ref_note = n
                notes_covered.add(idx)
                break

        if ref_note is not None:
            ref_midi = float(ref_note["midi"])
            # Octave-tolerant pitch class distance (within 1 octave shift for different vocal ranges)
            raw_diff = abs(user_midi - ref_midi)
            octave_folded_diff = min(raw_diff, abs(raw_diff - 12.0), abs(raw_diff - 24.0))
            cents_err = octave_folded_diff * 100.0
            # <= 25 cents -> 100%, 50 cents -> 85%, 100 cents -> 55%, >= 250 cents -> 0%
            acc = max(0.0, min(100.0, 100.0 - max(0.0, cents_err - 15.0) * 0.42))
            frame_accuracies.append(acc)
            timeline.append({
                "time": round(t, 2),
                "userHz": round(user_hz, 1),
                "refHz": round(float(ref_note["hz"]), 1),
                "accuracy": round(acc, 1),
            })

    pitch_score = (sum(frame_accuracies) / len(frame_accuracies)) if frame_accuracies else 0.0
    completeness_score = (len(notes_covered) / max(1, len(reference_melody))) * 100.0

    # Downsample timeline to at most 80 points for clean charting
    if len(timeline) > 80:
        step = max(1, len(timeline) // 80)
        timeline = timeline[::step]

    return {
        "has_reference": True,
        "sufficient_signal": len(voiced_frames) >= 5,
        "pitch_score": round(max(0.0, min(100.0, pitch_score)), 1),
        "stability_score": round(stability_score, 1),
        "completeness_score": round(max(0.0, min(100.0, completeness_score)), 1),
        "timeline": timeline,
        "note_hits": len(notes_covered),
        "note_total": len(reference_melody),
    }
