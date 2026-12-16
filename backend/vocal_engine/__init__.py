from typing import Dict, List, Optional

from .audio_input import decode_wav_bytes
from .audio_preprocessing import frame_signal, hann_window, normalize_peak, remove_dc_offset
from .pitch_detection import detect_pitch_yin
from .reference_alignment import align_frames_to_reference
from .result_generator import generate_result_report
from .rhythm_analysis import analyze_rhythm
from .scoring_engine import ScoringWeights, compute_final_scores
from .vocal_detection import compute_rms, is_vocal_frame


class VocalAnalysisEngine:
    """8-stage modular Vocal Analysis Engine."""

    def analyze_frames(
        self,
        frames: List[Dict],
        reference_melody: Optional[List[Dict]] = None,
        weights: Optional[ScoringWeights] = None,
    ) -> Dict:
        ref = reference_melody or []
        alignment = align_frames_to_reference(frames, ref)
        rhythm = analyze_rhythm(frames, ref)
        scores = compute_final_scores(alignment, rhythm, frames, weights)
        return generate_result_report(scores, alignment, rhythm)

    def analyze_wav(
        self,
        wav_bytes: bytes,
        reference_melody: Optional[List[Dict]] = None,
        weights: Optional[ScoringWeights] = None,
    ) -> Dict:
        audio = decode_wav_bytes(wav_bytes)
        clean = normalize_peak(remove_dc_offset(audio.samples))
        frame_size = 2048
        hop_size = 1024
        raw_frames = frame_signal(clean, frame_size=frame_size, hop_size=hop_size)

        analyzed_frames: List[Dict] = []
        for idx, raw in enumerate(raw_frames):
            t = (idx * hop_size) / float(audio.sample_rate)
            rms = compute_rms(raw)
            if is_vocal_frame(raw):
                windowed = hann_window(raw)
                f0, conf = detect_pitch_yin(windowed, audio.sample_rate)
            else:
                f0, conf = None, 0.0
            analyzed_frames.append({"time": t, "rms": rms, "f0": f0, "confidence": conf})

        return self.analyze_frames(analyzed_frames, reference_melody, weights)
