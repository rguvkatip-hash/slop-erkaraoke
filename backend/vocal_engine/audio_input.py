import io
import struct
import wave
from dataclasses import dataclass
from typing import List, Optional, Tuple


ALLOWED_EXTENSIONS = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".webm", ".ogg"}
ALLOWED_MIME_PREFIXES = ("audio/", "video/webm", "application/ogg")
MAX_AUDIO_BYTES = 50 * 1024 * 1024  # 50 MB


@dataclass
class AudioData:
    samples: List[float]
    sample_rate: int
    duration_sec: float
    source_format: str


def validate_upload(filename: str, content_type: Optional[str], size_bytes: int) -> None:
    if size_bytes <= 0:
        raise ValueError("Загруженный файл пуст.")
    if size_bytes > MAX_AUDIO_BYTES:
        raise ValueError("Размер файла превышает 50 МБ.")
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Неподдерживаемый формат файла: {ext or 'неизвестен'}")
    if content_type and not any(content_type.startswith(p) for p in ALLOWED_MIME_PREFIXES):
        if content_type != "application/octet-stream":
            raise ValueError(f"Недопустимый MIME-тип: {content_type}")


def decode_wav_bytes(raw: bytes) -> AudioData:
    with wave.open(io.BytesIO(raw), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        sample_rate = wf.getframerate()
        n_frames = wf.getnframes()
        frames = wf.readframes(n_frames)

    if sampwidth == 2:
        fmt = f"<{n_frames * channels}h"
        ints = struct.unpack(fmt, frames)
        mono = [
            sum(ints[i : i + channels]) / (channels * 32768.0)
            for i in range(0, len(ints), channels)
        ]
    elif sampwidth == 1:
        ints = struct.unpack(f"{n_frames * channels}B", frames)
        mono = [
            (sum(ints[i : i + channels]) / channels - 128.0) / 128.0
            for i in range(0, len(ints), channels)
        ]
    else:
        raise ValueError(f"Неподдерживаемая разрядность WAV: {sampwidth * 8} бит")

    duration = len(mono) / float(sample_rate) if sample_rate > 0 else 0.0
    return AudioData(samples=mono, sample_rate=sample_rate, duration_sec=duration, source_format="wav")
