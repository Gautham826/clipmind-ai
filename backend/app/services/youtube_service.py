import glob
import logging
import os
import re
import shutil
import tempfile
from typing import Optional
from urllib.parse import parse_qs, urlparse

from app.core.config import settings

logger = logging.getLogger(__name__)


class YouTubeDownloadError(Exception):
    """Raised when a YouTube video can't be downloaded, with a user-safe message."""


# --- URL validation -------------------------------------------------------
# Only real YouTube watch/short/live/embed links are accepted, and the URL is
# rebuilt from the 11-character video id before it's handed to yt-dlp. A plain
# substring check ("youtube.com/watch" in url) would let something like
# https://evil.example/?youtube.com/watch through, and yt-dlp would then
# happily fetch that arbitrary address from the server.

_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}
_SHORT_HOSTS = {"youtu.be", "www.youtu.be"}
_ID_PATH_PREFIXES = ("/shorts/", "/live/", "/embed/")


def extract_video_id(url: str) -> Optional[str]:
    """Return the 11-char YouTube video id for a valid YouTube link, else None."""
    if not isinstance(url, str):
        return None
    try:
        parsed = urlparse(url.strip())
        host = (parsed.hostname or "").lower()
        _ = parsed.port  # raises ValueError on a malformed port
    except ValueError:
        return None

    if parsed.scheme not in ("http", "https") or parsed.username or parsed.password:
        return None

    candidate = None
    if host in _SHORT_HOSTS:
        candidate = parsed.path.lstrip("/").split("/")[0]
    elif host in _YOUTUBE_HOSTS:
        if parsed.path == "/watch":
            values = parse_qs(parsed.query).get("v")
            candidate = values[0] if values else None
        else:
            for prefix in _ID_PATH_PREFIXES:
                if parsed.path.startswith(prefix):
                    candidate = parsed.path[len(prefix):].split("/")[0]
                    break

    if candidate and _VIDEO_ID_RE.match(candidate):
        return candidate
    return None


def is_valid_youtube_url(url: str) -> bool:
    return extract_video_id(url) is not None


# --- Error translation ----------------------------------------------------

def _friendly_error(raw_message: str) -> str:
    msg = (raw_message or "").lower()
    if "private video" in msg:
        return "This video is private and can't be imported."
    if "confirm your age" in msg or "age-restricted" in msg or "age restricted" in msg:
        return "This video is age-restricted and can't be imported."
    if "not a bot" in msg or "sign in to confirm" in msg:
        return (
            "YouTube is blocking automated downloads from this server right now. "
            "Please try again later."
        )
    if "members-only" in msg or "members only" in msg or "join this channel" in msg:
        return "This video is for channel members only and can't be imported."
    if "is live" in msg or "live event" in msg or "premieres in" in msg or "will begin in" in msg:
        return "Live streams and premieres can't be imported until they have finished."
    if (
        "video unavailable" in msg
        or "has been removed" in msg
        or "no longer available" in msg
        or "this video is not available" in msg
        or "does not exist" in msg
    ):
        return "This video has been removed or is unavailable."
    return "Couldn't download this video. Please check the URL and try again."


# --- Download -------------------------------------------------------------

def download_youtube_video(url: str, dest_dir: Optional[str] = None) -> dict:
    """
    Downloads a YouTube video via yt-dlp (max 720p, capped at the same size
    limit as direct uploads) into a fresh temp directory.

    Returns {"file_path", "title", "duration_seconds", "work_dir"}. The caller
    owns `work_dir` and should delete it once the file has been moved into
    storage. On failure the temp directory is removed here and a
    YouTubeDownloadError with a user-safe message is raised.
    """
    video_id = extract_video_id(url)
    if video_id is None:
        raise YouTubeDownloadError("That doesn't look like a valid YouTube video link.")

    try:
        import yt_dlp  # lazy import, same pattern as the S3/Azure storage backends
    except ImportError:
        raise YouTubeDownloadError(
            "YouTube import isn't available on this server (yt-dlp not installed)."
        )

    work_dir = dest_dir or tempfile.mkdtemp(prefix="clipmind-yt-")
    os.makedirs(work_dir, exist_ok=True)
    max_bytes = settings.max_upload_size_mb * 1024 * 1024

    ydl_opts = {
        "format": "bestvideo[height<=720]+bestaudio/best[height<=720]/best",
        "outtmpl": os.path.join(work_dir, "%(id)s.%(ext)s"),
        "merge_output_format": "mp4",
        # NOTE: yt-dlp does not raise when a video exceeds max_filesize — it
        # silently skips the download — so the size check after download below
        # is what actually turns that into an error.
        "max_filesize": max_bytes,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "socket_timeout": 30,
        "retries": 3,
    }
    ffmpeg_dir = os.path.dirname(settings.ffmpeg_path or "")
    if ffmpeg_dir:
        ydl_opts["ffmpeg_location"] = ffmpeg_dir
    if settings.youtube_cookies_file and os.path.exists(settings.youtube_cookies_file):
        ydl_opts["cookiefile"] = settings.youtube_cookies_file

    canonical_url = f"https://www.youtube.com/watch?v={video_id}"

    try:
        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(canonical_url, download=True)
        except yt_dlp.utils.YoutubeDLError as e:
            raise YouTubeDownloadError(_friendly_error(str(e)))

        candidates = [
            p for p in glob.glob(os.path.join(work_dir, f"{video_id}.*"))
            if not p.endswith((".part", ".ytdl", ".temp"))
        ]
        if not candidates:
            raise YouTubeDownloadError(
                f"This video is larger than the {settings.max_upload_size_mb}MB limit "
                "and can't be imported."
            )
        file_path = max(candidates, key=os.path.getsize)
        if os.path.getsize(file_path) > max_bytes:
            raise YouTubeDownloadError(
                f"This video is larger than the {settings.max_upload_size_mb}MB limit "
                "and can't be imported."
            )
    except YouTubeDownloadError:
        _cleanup(work_dir, dest_dir)
        raise
    except Exception:
        logger.exception("Unexpected error while downloading %s", canonical_url)
        _cleanup(work_dir, dest_dir)
        raise YouTubeDownloadError(
            "Something went wrong while downloading this video. Please try again."
        )

    return {
        "file_path": file_path,
        "title": (info.get("title") or "Untitled YouTube video")[:255],
        "duration_seconds": info.get("duration"),
        "work_dir": work_dir,
    }


def _cleanup(work_dir: str, caller_supplied_dir: Optional[str]) -> None:
    """Remove a temp dir we created ourselves; never delete one the caller passed in."""
    if caller_supplied_dir is None:
        shutil.rmtree(work_dir, ignore_errors=True)