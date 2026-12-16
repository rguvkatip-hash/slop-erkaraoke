import math
from dataclasses import dataclass
from typing import Dict, List, Optional


@dataclass
class ScoringWeights:
    pitch: float = 0.40
    timing: float = 0.25
    stability: float = 0.15
    completeness: float = 0.10
    dynamics: float = 0.10


def compute_dynamics_score(frames: List[Dict]) -> float:
    """
    Evaluate vocal volume control & smoothness without rewarding raw microphone gain.
    Penalizes extreme clipping or sudden erratic spikes while rewarding controlled expression.
    """
    rms_values = [float(f.get("rms", 0.0)) for f in frames if float(f.get("rms", 0.0)) > 0.01]
    if len(rms_values) < 3:
        return 0.0

    mean_rms = sum(rms_values) / len(rms_values)
    if mean_rms <= 1e-6:
        return 0.0

    # Coefficient of variation (normalized dynamics, independent of mic gain)
    std_rms = math.sqrt(sum((r - mean_rms) ** 2 for r in rms_values) / len(rms_values))
    cv = std_rms / mean_rms

    # Ideal expressive vocal CV is roughly 0.20 - 0.55
    if 0.18 <= cv <= 0.60:
        base = 92.0 - abs(cv - 0.35) * 30.0
    elif cv < 0.18:
        base = 75.0 + cv * 80.0
    else:
        base = max(35.0, 90.0 - (cv - 0.60) * 65.0)

    # Penalize digital clipping frames (rms >= 0.92)
    clipping = sum(1 for r in rms_values if r >= 0.92)
    clip_penalty = (clipping / len(rms_values)) * 40.0
    return round(max(0.0, min(100.0, base - clip_penalty)), 1)


def compute_final_scores(
    alignment: Dict,
    rhythm: Dict,
    frames: List[Dict],
    weights: Optional[ScoringWeights] = None,
) -> Dict:
    w = weights or ScoringWeights()
    dynamics_score = compute_dynamics_score(frames)
    timing_score = float(rhythm.get("timing_score", 0.0))
    stability_score = float(alignment.get("stability_score", 0.0))
    completeness_score = float(alignment.get("completeness_score", 0.0))
    pitch_score = alignment.get("pitch_score")

    warnings: List[str] = []
    if not alignment.get("sufficient_signal"):
        warnings.append(
            "Сигнал микрофона слишком тихий или короткий для точного вокального анализа. Проверьте микрофон и спойте громче."
        )

    if pitch_score is None:
        warnings.append(
            "Для этого трека отсутствует эталонная мелодия (MIDI/нотная разметка). Попадание в ноты не может быть объективно оценено и исключено из итогового расчёта."
        )
        # Re-normalize remaining weights honestly
        rem = w.timing + w.stability + w.completeness + w.dynamics
        final_score = (
            timing_score * (w.timing / rem)
            + stability_score * (w.stability / rem)
            + completeness_score * (w.completeness / rem)
            + dynamics_score * (w.dynamics / rem)
        )
    else:
        final_score = (
            float(pitch_score) * w.pitch
            + timing_score * w.timing
            + stability_score * w.stability
            + completeness_score * w.completeness
            + dynamics_score * w.dynamics
        )

    if not alignment.get("sufficient_signal"):
        final_score = min(final_score, 35.0) if frames else 0.0

    return {
        "final_score": round(max(0.0, min(100.0, final_score)), 1),
        "pitch_score": pitch_score,
        "timing_score": round(timing_score, 1),
        "stability_score": round(stability_score, 1),
        "completeness_score": round(completeness_score, 1),
        "dynamics_score": round(dynamics_score, 1),
        "weights": {
            "pitch": w.pitch,
            "timing": w.timing,
            "stability": w.stability,
            "completeness": w.completeness,
            "dynamics": w.dynamics,
        },
        "warnings": warnings,
    }
