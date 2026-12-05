import os
import uuid
from typing import Optional

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Query,
    Request,
    UploadFile,
    File,
    Form,
    status,
)
from fastapi.responses import RedirectResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.security import decode_access_token
from app.models.user import User
from app.models.video import Video, VideoSourceType, VideoStatus
from app.models.processing_job import ProcessingJob, JobStatus, JobStep
from app.models.transcript import Transcript
from app.schemas.video import VideoOut
from app.schemas.processing import UploadResponse, ProcessingJobOut
from app.schemas.transcript import TranscriptOut, TranscriptUpdate
from app.services.demo import block_if_demo
from app.services.storage import get_storage
from app.services.video_processing_service import VideoProcessingService
from app.services.youtube_service import download_youtube_video, YouTubeDownloadError
from app.schemas.youtube import YouTubeImportRequest, YouTubeImportResponse
from app.core.database import SessionLocal
from app.services.platform import (
    delete_video_completely,
    get_platform_settings,
    record_event,
    youtube_import_available,
    youtube_server_ready,
)
from app.services import youtube_transcript
from app.services.languages import normalize_language
from app.services.sharing import get_viewable_video, mark_viewed

router = APIRouter(prefix="/api/videos", tags=["videos"])

from app.core.config import settings

ALLOWED_EXTENSIONS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}
MAX_UPLOAD_SIZE_BYTES = settings.max_upload_size_mb * 1024 * 1024

VIDEO_MEDIA_TYPES = {
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".avi": "video/x-msvideo",
    ".mkv": "video/x-matroska",
    ".webm": "video/webm",
}
STREAM_CHUNK_SIZE = 1024 * 1024  # 1MB read chunks


def _get_user_from_token(token: str, db: Session) -> User:
    """
    Same validation as get_current_user, but takes a raw token string
    instead of reading the Authorization header. Needed for the video
    stream endpoint: an HTML <video> tag can't set custom headers, so
    the frontend passes the access token as a query param instead.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
    )
    payload = decode_access_token(token)
    if payload is None or payload.get("sub") is None:
        raise credentials_exception
    user = db.query(User).filter(User.id == payload["sub"]).first()
    if user is None or not user.is_active:
        raise credentials_exception
    if payload.get("tv", 0) != (user.token_version or 0):
        raise credentials_exception
    return user


def _run_processing_pipeline(video_id: uuid.UUID, job_id: uuid.UUID):
    """Wrapper so BackgroundTasks calls a plain function (own DB session created inside)."""
    service = VideoProcessingService(video_id=video_id, job_id=job_id)
    service.run()


@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
def upload_video(
    background_tasks: BackgroundTasks,
    request: Request,
    title: str = Form(...),
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        spoken_language = normalize_language(language)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    file.file.seek(0, os.SEEK_END)
    file_size = file.file.tell()
    file.file.seek(0)
    # The administrator can lower/raise this in Platform Settings.
    max_mb = get_platform_settings(db).max_upload_size_mb
    if file_size > max_mb * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File too large. Maximum allowed size is {max_mb}MB.",
        )
    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    video_id = uuid.uuid4()
    stored_filename = f"{video_id}{ext}"
    storage_key = get_storage().save(file.file, stored_filename)

    video = Video(
        id=video_id,
        owner_id=current_user.id,
        title=title,
        source_type=VideoSourceType.UPLOAD,
        file_path=storage_key,
        status=VideoStatus.UPLOADED,
        spoken_language=spoken_language,
    )
    db.add(video)
    db.commit()
    db.refresh(video)

    job = ProcessingJob(
        video_id=video.id,
        status=JobStatus.QUEUED,
        current_step=JobStep.VIDEO_UPLOADED,
        progress=0,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    background_tasks.add_task(_run_processing_pipeline, video.id, job.id)
    record_event(db, "video.uploaded", current_user, target_type="video", target_id=video.id,
                 details={"title": title, "size_bytes": file_size}, request=request)

    return UploadResponse(videoId=video.id, jobId=job.id, status=job.status)


@router.get("/", response_model=list[VideoOut])
def list_my_videos(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(Video)
        .filter(Video.owner_id == current_user.id)
        .order_by(Video.created_at.desc())
        .all()
    )


@router.get("/{video_id}", response_model=VideoOut)
def get_video(
    video_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    video, share = get_viewable_video(db, video_id, current_user)
    out = VideoOut.model_validate(video)
    if share is not None:
        mark_viewed(db, share)
        sharer = db.query(User).filter(User.id == share.shared_by_id).first()
        out.access = "shared"
        out.shared_by_name = sharer.full_name if sharer else None
        out.share_note = share.note
    return out


@router.get("/{video_id}/transcript", response_model=TranscriptOut)
def get_video_transcript(
    video_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    get_viewable_video(db, video_id, current_user)

    transcript = db.query(Transcript).filter(Transcript.video_id == video_id).first()
    if transcript is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcript not available yet")

    return transcript


@router.patch("/{video_id}/transcript", response_model=TranscriptOut)
def update_video_transcript(
    video_id: uuid.UUID,
    payload: TranscriptUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Persist edits made in the Transcript Editor page."""
    video = db.query(Video).filter(Video.id == video_id).first()
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")
    if video.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your video")

    transcript = db.query(Transcript).filter(Transcript.video_id == video_id).first()
    if transcript is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcript not available yet")

    if payload.segments is not None:
        transcript.segments = [seg.dict() for seg in payload.segments]
        transcript.transcript = "\n".join(seg.text for seg in payload.segments)
    elif payload.transcript is not None:
        transcript.transcript = payload.transcript
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either 'segments' or 'transcript' to update.",
        )

    db.commit()
    db.refresh(transcript)
    record_event(db, "video.transcript_edited", current_user, target_type="video", target_id=video_id,
                 details={"title": video.title}, request=request)
    return transcript


@router.get("/{video_id}/stream")
def stream_video(
    video_id: uuid.UUID,
    request: Request,
    token: str = Query(..., description="Access token (query param, since <video> tags can't send headers)"),
    db: Session = Depends(get_db),
):
    """
    Streams the uploaded video file with HTTP Range support, so the
    browser's <video> element can seek instead of downloading the
    whole file first.
    """
    current_user = _get_user_from_token(token, db)

    video, _share = get_viewable_video(db, video_id, current_user)
    if not video.file_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This video has no local file to stream.",
            )

    storage = get_storage()
    if not storage.exists(video.file_path):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video file not found in storage")

    # Cloud backends (S3/Azure) hand back a temporary, directly-streamable
    # URL — redirect to it so the browser streams straight from cloud
    # storage (which natively supports Range for seeking) instead of routing
    # every byte through this API process. The local backend has no such
    # URL, so it falls through to proxy-streaming the file itself below.
    direct_url = storage.stream_url(video.file_path)
    if direct_url:
        return RedirectResponse(url=direct_url, status_code=status.HTTP_307_TEMPORARY_REDIRECT)

    file_size = os.path.getsize(video.file_path)
    ext = os.path.splitext(video.file_path)[1].lower()
    media_type = VIDEO_MEDIA_TYPES.get(ext, "application/octet-stream")

    range_header = request.headers.get("range")
    if range_header is None:
        def iter_full():
            with open(video.file_path, "rb") as f:
                while True:
                    chunk = f.read(STREAM_CHUNK_SIZE)
                    if not chunk:
                        break
                    yield chunk

        return StreamingResponse(
            iter_full(),
            media_type=media_type,
            headers={"Content-Length": str(file_size), "Accept-Ranges": "bytes"},
        )

    # Parse a "bytes=start-end" Range header (end is optional).
    try:
        range_value = range_header.strip().lower().replace("bytes=", "")
        start_str, _, end_str = range_value.partition("-")
        start = int(start_str) if start_str else 0
        end = int(end_str) if end_str else file_size - 1
    except ValueError:
        raise HTTPException(status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE, detail="Invalid Range header")

    end = min(end, file_size - 1)
    if start > end or start < 0:
        raise HTTPException(status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE, detail="Invalid Range header")

    chunk_length = end - start + 1

    def iter_range():
        with open(video.file_path, "rb") as f:
            f.seek(start)
            remaining = chunk_length
            while remaining > 0:
                data = f.read(min(STREAM_CHUNK_SIZE, remaining))
                if not data:
                    break
                remaining -= len(data)
                yield data

    return StreamingResponse(
        iter_range(),
        status_code=status.HTTP_206_PARTIAL_CONTENT,
        media_type=media_type,
        headers={
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Accept-Ranges": "bytes",
            "Content-Length": str(chunk_length),
        },
    )


def _download_and_process_youtube(video_id: uuid.UUID, url: str):
    """Background task: download the YouTube video, then hand off to the same
    pipeline the local-upload flow uses."""
    db = SessionLocal()
    try:
        video = db.query(Video).filter(Video.id == video_id).first()
        if video is None:
            return
        video.status = VideoStatus.PROCESSING  # downloading counts as processing
        db.commit()

        if youtube_transcript.enabled():
            # Cloud server: no download. The pipeline fetches the transcript
            # from Supadata and the video plays through YouTube's player.
            if video.title in (None, "", "YouTube video (processing...)"):
                video.title = youtube_transcript.fetch_title(url) or "YouTube video"
            job = ProcessingJob(video_id=video.id, status=JobStatus.QUEUED,
                                current_step=JobStep.VIDEO_UPLOADED, progress=0)
            db.add(job)
            db.commit()
            db.refresh(job)
            VideoProcessingService(video_id=video.id, job_id=job.id).run()
            return

        try:
            result = download_youtube_video(url)
        except YouTubeDownloadError:
            video.status = VideoStatus.FAILED
            db.commit()
            return

        video.file_path = result["file_path"]
        video.duration_seconds = result.get("duration_seconds")
        if video.title in (None, "", "YouTube video (processing...)"):
            video.title = result["title"]
        db.commit()
        db.refresh(video)

        job = ProcessingJob(
            video_id=video.id,
            status=JobStatus.QUEUED,
            current_step=JobStep.VIDEO_UPLOADED,
            progress=0,
        )
        db.add(job)
        db.commit()
        db.refresh(job)

        service = VideoProcessingService(video_id=video.id, job_id=job.id)
        service.run()
    finally:
        db.close()


@router.post("/youtube", response_model=YouTubeImportResponse, status_code=status.HTTP_201_CREATED)
def import_youtube_video(
    payload: YouTubeImportRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not youtube_server_ready():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="YouTube import isn't available on this server. Upload the video file instead.",
        )
    if not youtube_import_available(get_platform_settings(db)):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="YouTube import is turned off by the administrator")
    video_id = uuid.uuid4()
    video = Video(
        id=video_id,
        owner_id=current_user.id,
        title=payload.title or "YouTube video (processing...)",
        source_type=VideoSourceType.YOUTUBE_URL,
        source_url=payload.url,
        status=VideoStatus.UPLOADED,
        spoken_language=payload.language,
    )
    db.add(video)
    db.commit()
    db.refresh(video)

    background_tasks.add_task(_download_and_process_youtube, video.id, payload.url)
    record_event(db, "video.youtube_imported", current_user, target_type="video", target_id=video.id,
                 details={"url": payload.url}, request=request)

    return YouTubeImportResponse(videoId=video.id, status=video.status)


@router.get("/{video_id}/job", response_model=ProcessingJobOut)
def get_video_job(
    video_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns the most recent ProcessingJob for a video. For local uploads a
    job exists immediately. For YouTube imports, the job isn't created until
    the background download finishes — until then this returns 404, which
    the frontend uses as a signal that the video is still downloading.
    """
    get_viewable_video(db, video_id, current_user)

    job = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.video_id == video_id)
        .order_by(ProcessingJob.created_at.desc())
        .first()
    )
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No processing job yet for this video")
    return job


@router.delete("/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_video(
    video_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Owner deletes one of their videos, with its transcript, jobs and stored file."""
    block_if_demo(current_user, "delete videos")
    video = db.query(Video).filter(Video.id == video_id).first()
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")
    if video.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your video")
    title = video.title
    delete_video_completely(db, video)
    db.commit()
    record_event(db, "video.deleted", current_user, target_type="video", target_id=video_id,
                 details={"title": title}, request=request)
    return None