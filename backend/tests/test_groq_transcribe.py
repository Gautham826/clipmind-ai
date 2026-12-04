"""Groq (hosted Whisper) transcription: audio is split, timestamps shifted back."""
import os
import shutil
import subprocess
from types import SimpleNamespace

import pytest

from app.core.config import settings
from app.services import groq_transcribe as gt

needs_ffmpeg = pytest.mark.skipif(shutil.which(settings.ffmpeg_path) is None and not os.path.exists(settings.ffmpeg_path),
                                  reason="ffmpeg not installed")


class FakeTranscriptions:
    def __init__(self):
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        n = len(self.calls)
        # Mimic the SDK: segments/language arrive as extra fields on a model.
        return SimpleNamespace(
            model_dump=lambda: {"text": f"part {n}"},
            model_extra={
                "language": "English",
                "segments": [{"start": 1.0, "end": 4.5, "text": f" hello {n} "},
                             {"start": 5.0, "end": 6.0, "text": "�"}],
            },
        )


@pytest.fixture
def fake_groq(monkeypatch):
    fake = FakeTranscriptions()
    monkeypatch.setattr(gt, "_get_client", lambda: SimpleNamespace(audio=SimpleNamespace(transcriptions=fake)))
    return fake


def _tone(path, seconds):
    subprocess.run([settings.ffmpeg_path, "-y", "-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}",
                    "-ac", "1", "-ar", "16000", path], check=True, capture_output=True)


@needs_ffmpeg
def test_long_audio_is_split_and_timestamps_shifted(tmp_path, fake_groq, monkeypatch):
    monkeypatch.setattr(gt, "PIECE_SECONDS", 4)
    audio = str(tmp_path / "a.wav")
    _tone(audio, 10)  # -> three pieces: 0-4, 4-8, 8-10

    text, lang, segs = gt.transcribe_with_groq(audio, None)

    assert len(fake_groq.calls) == 3
    assert text == "part 1 part 2 part 3"
    assert lang == "en"  # "English" from Groq stored as the code
    assert [s["start"] for s in segs] == [1.0, 5.0, 9.0]
    assert [s["text"] for s in segs] == ["hello 1", "hello 2", "hello 3"]  # junk segment dropped
    assert all("language" not in c for c in fake_groq.calls)
    assert fake_groq.calls[0]["model"] == settings.groq_whisper_model
    assert fake_groq.calls[0]["response_format"] == "verbose_json"


@needs_ffmpeg
def test_chosen_language_is_sent_and_kept(tmp_path, fake_groq):
    audio = str(tmp_path / "a.wav")
    _tone(audio, 2)
    _, lang, _ = gt.transcribe_with_groq(audio, "ta")
    assert fake_groq.calls[0]["language"] == "ta"
    assert lang == "ta"


def test_rate_limit_is_retried(tmp_path, monkeypatch):
    class Limited(Exception):
        status_code = 429

    attempts = []

    def create(**kwargs):
        attempts.append(1)
        if len(attempts) < 3:
            raise Limited()
        return {"text": "ok", "segments": []}

    monkeypatch.setattr(gt, "_get_client", lambda: SimpleNamespace(audio=SimpleNamespace(transcriptions=SimpleNamespace(create=create))))
    piece = tmp_path / "p.mp3"
    piece.write_bytes(b"x")
    result = gt._transcribe_piece(str(piece), None, waits=(0, 0, 0))
    assert result["text"] == "ok" and len(attempts) == 3


def test_language_names_become_codes():
    assert gt.language_code("English") == "en"
    assert gt.language_code("tamil") == "ta"
    assert gt.language_code("ta") == "ta"
    assert gt.language_code(None) is None


def test_processing_uses_groq_when_configured(tmp_path, monkeypatch):
    from app.services import video_processing_service as vps

    monkeypatch.setattr(settings, "transcribe_with", "groq")
    monkeypatch.setattr(gt, "transcribe_with_groq", lambda path, lang: ("hi there", lang or "en", [{"start": 0, "end": 1, "text": "hi there"}]))
    monkeypatch.setattr(vps, "_get_whisper_model", lambda: (_ for _ in ()).throw(AssertionError("local Whisper must not load")))
    audio = tmp_path / "x.wav"
    audio.write_bytes(b"RIFF")

    class FakeDB:
        def commit(self):
            pass

    job = SimpleNamespace(current_step=None, progress=0)
    video = SimpleNamespace(spoken_language=None)
    text, lang, segs = vps.VideoProcessingService(None, None).transcribe(FakeDB(), job, video, str(audio))
    assert (text, lang, len(segs)) == ("hi there", "en", 1)
    assert not audio.exists()  # temporary audio cleaned up
