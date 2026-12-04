"""
Speech-to-text through Groq's hosted Whisper (TRANSCRIBE_WITH=groq).

Used on small cloud servers (e.g. Render's free plan, 512 MB) where the local
Whisper model and PyTorch don't fit in memory. The audio is squeezed into
small mono MP3 pieces so each upload stays well under Groq's file-size limit,
each piece is transcribed, and the timestamps are shifted back into place.
"""
import glob
import os
import subprocess
import tempfile
import time

from app.core.config import settings
from app.services.groq_client import _get_client
from app.services.languages import LANGUAGES, clean_text

# 10-minute pieces of 32 kbit/s mono MP3 are about 2.4 MB each: far below the
# 25 MB upload limit, and short enough that one slow piece can be retried cheaply.
PIECE_SECONDS = 600
_NAME_TO_CODE = {name.lower(): code for code, name in LANGUAGES.items()}


def split_audio(audio_path: str, out_dir: str) -> list[str]:
    """Cut the audio into numbered MP3 pieces of PIECE_SECONDS each."""
    pattern = os.path.join(out_dir, "piece_%04d.mp3")
    subprocess.run(
        [
            settings.ffmpeg_path, "-y", "-i", audio_path,
            "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k",
            "-f", "segment", "-segment_time", str(PIECE_SECONDS), "-reset_timestamps", "1",
            pattern,
        ],
        check=True,
        capture_output=True,
    )
    return sorted(glob.glob(os.path.join(out_dir, "piece_*.mp3")))


def _as_dict(obj) -> dict:
    if isinstance(obj, dict):
        return obj
    if hasattr(obj, "model_dump"):
        data = obj.model_dump()
        # The SDK keeps fields it doesn't model (segments, language) in extras.
        extra = getattr(obj, "model_extra", None) or {}
        return {**extra, **data}
    return dict(obj)


def language_code(value) -> str | None:
    """Groq reports 'en' or 'English' depending on the model; store the code."""
    if not value:
        return None
    v = str(value).strip().lower()
    if v in LANGUAGES:
        return v
    return _NAME_TO_CODE.get(v, v[:8])


def _transcribe_piece(path: str, language: str | None, waits=(20, 40, 60)) -> dict:
    client = _get_client()
    for attempt in range(len(waits) + 1):
        try:
            with open(path, "rb") as fh:
                kwargs = dict(
                    file=(os.path.basename(path), fh.read()),
                    model=settings.groq_whisper_model,
                    response_format="verbose_json",
                    temperature=0.0,
                )
                if language:
                    kwargs["language"] = language
                return _as_dict(client.audio.transcriptions.create(**kwargs))
        except Exception as exc:  # noqa: BLE001 - only rate limits are retried
            limited = type(exc).__name__ == "RateLimitError" or getattr(exc, "status_code", None) == 429
            if not limited or attempt == len(waits):
                raise
            time.sleep(waits[attempt])
    raise RuntimeError("unreachable")


def transcribe_with_groq(audio_path: str, language: str | None) -> tuple[str, str | None, list[dict]]:
    """Returns (full text, language code, [{start, end, text}, ...])."""
    texts: list[str] = []
    segments: list[dict] = []
    detected = None
    with tempfile.TemporaryDirectory(prefix="clipmind-groq-") as tmp:
        pieces = split_audio(audio_path, tmp)
        if not pieces:
            raise RuntimeError("Couldn't prepare the audio for transcription")
        for index, piece in enumerate(pieces):
            offset = index * PIECE_SECONDS
            result = _transcribe_piece(piece, language)
            detected = detected or result.get("language")
            text = clean_text(result.get("text"))
            if text:
                texts.append(text)
            for seg in result.get("segments") or []:
                seg = _as_dict(seg)
                seg_text = clean_text(seg.get("text"))
                if not seg_text:
                    continue
                segments.append({
                    "start": round(float(seg.get("start", 0)) + offset, 2),
                    "end": round(float(seg.get("end", 0)) + offset, 2),
                    "text": seg_text,
                })
    return " ".join(texts), language or language_code(detected), segments
