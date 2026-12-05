"""
YouTube transcripts through Supadata (https://supadata.ai), for cloud servers.

YouTube blocks video downloads (yt-dlp) and caption requests from most cloud
servers, Render included. Supadata fetches the transcript from its own network:
the video's captions when it has them, otherwise an AI transcription. ClipMind
then runs its usual summary / key moments / chapters / quiz steps on it, and
the video plays through YouTube's own player.

Used when SUPADATA_API_KEY is set. Without it, YouTube links are downloaded
and transcribed with Whisper as before (fine on a laptop or in Docker).
"""
import time

import httpx

from app.core.config import settings
from app.services.languages import clean_text

API = "https://api.supadata.ai/v1"
POLL_SECONDS = 3
MAX_WAIT_SECONDS = 15 * 60  # AI transcription of a long video can take a while
CHUNK_CHARS = 300           # merge caption lines into sentence-sized segments

_ERRORS = {
    401: "The Supadata API key isn't valid. Check SUPADATA_API_KEY on the server.",
    402: "The free Supadata limit for this month is used up. Upload the video file instead.",
    403: "This video can't be transcribed (it may be private or age-restricted).",
    404: "That YouTube video wasn't found. Check the link.",
    206: "This video has no transcript available. Upload the video file instead.",
    429: "The free Supadata limit has been reached for now. Try again later or upload the video file instead.",
}


class YouTubeTranscriptError(RuntimeError):
    """Raised with a message that's safe to show to the user."""


def enabled() -> bool:
    return bool(settings.supadata_api_key.strip())


def _headers() -> dict:
    return {"x-api-key": settings.supadata_api_key.strip()}


def _raise_for(response: httpx.Response) -> None:
    if response.status_code in (200, 202):
        return
    message = _ERRORS.get(response.status_code)
    if message is None:
        try:
            message = response.json().get("message") or ""
        except ValueError:
            message = ""
        message = f"Couldn't get the YouTube transcript ({response.status_code}). {message}".strip()
    raise YouTubeTranscriptError(message)


def _segments_from(content) -> list[dict]:
    segments = []
    for chunk in content or []:
        text = clean_text(chunk.get("text"))
        if not text:
            continue
        start = float(chunk.get("offset") or 0) / 1000.0
        end = start + float(chunk.get("duration") or 0) / 1000.0
        segments.append({"start": round(start, 2), "end": round(end, 2), "text": text})
    return segments


def fetch_transcript(url: str, language: str | None = None, client: httpx.Client | None = None):
    """Returns (full text, language code, [{start, end, text}], duration in seconds)."""
    params = {"url": url, "text": "false", "mode": "auto", "chunkSize": str(CHUNK_CHARS)}
    if language:
        params["lang"] = language
    own_client = client is None
    client = client or httpx.Client(timeout=60)
    try:
        response = client.get(f"{API}/transcript", params=params, headers=_headers())
        _raise_for(response)
        data = response.json()

        if response.status_code == 202:  # long or caption-less video: AI transcription job
            job_id = data.get("jobId")
            deadline = time.monotonic() + MAX_WAIT_SECONDS
            while True:
                if time.monotonic() > deadline:
                    raise YouTubeTranscriptError("The YouTube transcript took too long. Try a shorter video.")
                time.sleep(POLL_SECONDS)
                poll = client.get(f"{API}/transcript/{job_id}", headers=_headers())
                _raise_for(poll)
                data = poll.json()
                status = data.get("status")
                if status == "completed":
                    break
                if status == "failed":
                    error = data.get("error") or {}
                    raise YouTubeTranscriptError(
                        error.get("message") if isinstance(error, dict) and error.get("message")
                        else "Supadata couldn't transcribe this video."
                    )
    finally:
        if own_client:
            client.close()

    segments = _segments_from(data.get("content"))
    if not segments:
        raise YouTubeTranscriptError("This video has no speech to transcribe.")
    text = " ".join(s["text"] for s in segments)
    duration = max(s["end"] for s in segments)
    return text, (data.get("lang") or language or None), segments, duration


def fetch_title(url: str, client: httpx.Client | None = None) -> str | None:
    """Best effort: the video's title from YouTube's public oEmbed endpoint."""
    try:
        own = client is None
        client = client or httpx.Client(timeout=10)
        try:
            r = client.get("https://www.youtube.com/oembed", params={"url": url, "format": "json"})
            if r.status_code == 200:
                return (r.json().get("title") or "").strip() or None
        finally:
            if own:
                client.close()
    except httpx.HTTPError:
        pass
    return None
