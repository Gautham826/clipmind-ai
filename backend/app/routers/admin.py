"""
Administrator API (/api/admin/*). Every route requires the ADMINISTRATOR role.

Covers the PRD's administrator features: manage users and roles, monitor
platform activity, manage uploaded content, system analytics, platform
settings, AI processing job monitoring, storage usage, and audit logs/reports.
"""
import csv
import io
import os
import uuid
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.config import settings as app_settings
from app.core.database import get_db
from app.core.deps import require_roles
from app.models.audit_log import AuditLog
from app.models.processing_job import JobStatus, JobStep, ProcessingJob
from app.models.user import User, UserRole
from app.models.video import Video, VideoSourceType, VideoStatus
from app.schemas.admin import (
    AdminJobList,
    AdminJobOut,
    AdminOverview,
    AdminUserList,
    AdminUserOut,
    AdminUserUpdate,
    AdminVideoList,
    AdminVideoOut,
    AuditLogList,
    AuditLogOut,
    PlatformSettingsOut,
    PlatformSettingsUpdate,
    PublicPlatformInfo,
)
from app.services.platform import (
    delete_user_completely,
    delete_video_completely,
    get_platform_settings,
    record_event,
    youtube_import_available,
    youtube_server_ready,
)
from app.services.demo import block_demo_admin_writes
from app.services.storage import LOCAL_UPLOAD_DIR, get_storage

# The demo admin (public demo site) can open every admin page but not change anything.
router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(block_demo_admin_writes)])
public_router = APIRouter(prefix="/api/platform", tags=["platform"])

require_admin = require_roles(UserRole.ADMINISTRATOR)

# A queued/processing job with no update for this long is flagged as stuck.
STUCK_AFTER = timedelta(minutes=30)
AUDIO_DIR = os.path.join("storage", "audio")


# --------------------------------------------------------------------------- helpers

def _dir_size(path: str) -> tuple[int, int]:
    """(total bytes, file count) for a local folder; (0, 0) if it doesn't exist."""
    total, count = 0, 0
    if not os.path.isdir(path):
        return 0, 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += os.path.getsize(os.path.join(root, name))
                count += 1
            except OSError:
                pass
    return total, count


def _local_file_size(key: Optional[str]) -> Optional[int]:
    if not key or (app_settings.storage_backend or "local").lower() != "local":
        return None
    try:
        return os.path.getsize(key)
    except OSError:
        return None


def _enum_value(v):
    return v.value if hasattr(v, "value") else v


def _is_stuck(job: ProcessingJob, now: datetime) -> bool:
    return job.status in (JobStatus.QUEUED, JobStatus.PROCESSING) and (now - (job.updated_at or job.created_at)) > STUCK_AFTER


def _job_out(job: ProcessingJob, video: Video, owner_email: Optional[str], now: datetime) -> AdminJobOut:
    duration = None
    if job.started_at:
        end = job.completed_at or (now if job.status == JobStatus.PROCESSING else None)
        if end:
            duration = max((end - job.started_at).total_seconds(), 0.0)
    return AdminJobOut(
        id=job.id,
        video_id=job.video_id,
        video_title=video.title,
        owner_email=owner_email,
        status=job.status,
        current_step=job.current_step,
        progress=job.progress,
        error_message=job.error_message,
        started_at=job.started_at,
        completed_at=job.completed_at,
        created_at=job.created_at,
        updated_at=job.updated_at,
        duration_seconds=duration,
        is_stuck=_is_stuck(job, now),
    )


def _active_admin_count(db: Session) -> int:
    return db.query(User).filter(User.role == UserRole.ADMINISTRATOR, User.is_active.is_(True)).count()


def _audit_query(db: Session, action: Optional[str], q: Optional[str], days: Optional[int]):
    query = db.query(AuditLog)
    if action:
        # "auth" matches every auth.* event; "auth.login" matches exactly.
        query = query.filter(AuditLog.action.like(f"{action}.%") | (AuditLog.action == action))
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(AuditLog.actor_email.ilike(like), AuditLog.target_id.ilike(like), AuditLog.ip_address.ilike(like)))
    if days:
        query = query.filter(AuditLog.created_at >= datetime.utcnow() - timedelta(days=days))
    return query


def _settings_out(row) -> PlatformSettingsOut:
    return PlatformSettingsOut(
        allow_registration=row.allow_registration,
        youtube_import_enabled=row.youtube_import_enabled,
        max_upload_size_mb=row.max_upload_size_mb,
        announcement=row.announcement,
        updated_by_email=row.updated_by_email,
        updated_at=row.updated_at,
        storage_backend=(app_settings.storage_backend or "local").lower(),
        whisper_model=app_settings.whisper_model,
        groq_model=app_settings.groq_model,
    )


# --------------------------------------------------------------------------- overview

@router.get("/overview", response_model=AdminOverview)
def overview(db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    now = datetime.utcnow()
    week_ago = now - timedelta(days=7)

    role_counts = {r.value: 0 for r in UserRole}
    for role, count in db.query(User.role, func.count(User.id)).group_by(User.role).all():
        role_counts[_enum_value(role)] = count
    total_users = sum(role_counts.values())
    active_users = db.query(User).filter(User.is_active.is_(True)).count()

    video_status = {s.value: 0 for s in VideoStatus}
    for st, count in db.query(Video.status, func.count(Video.id)).group_by(Video.status).all():
        video_status[_enum_value(st)] = count
    video_source = {s.value: 0 for s in VideoSourceType}
    for src, count in db.query(Video.source_type, func.count(Video.id)).group_by(Video.source_type).all():
        video_source[_enum_value(src)] = count
    seconds_processed = (
        db.query(func.coalesce(func.sum(Video.duration_seconds), 0.0)).filter(Video.status == VideoStatus.DONE).scalar() or 0.0
    )

    job_status = {s.value: 0 for s in JobStatus}
    for st, count in db.query(ProcessingJob.status, func.count(ProcessingJob.id)).group_by(ProcessingJob.status).all():
        job_status[_enum_value(st)] = count
    finished = (
        db.query(ProcessingJob.started_at, ProcessingJob.completed_at)
        .filter(ProcessingJob.status == JobStatus.COMPLETED, ProcessingJob.started_at.isnot(None), ProcessingJob.completed_at.isnot(None))
        .order_by(ProcessingJob.completed_at.desc())
        .limit(200)
        .all()
    )
    avg_seconds = round(sum((c - s).total_seconds() for s, c in finished) / len(finished), 1) if finished else None
    active_jobs = db.query(ProcessingJob).filter(ProcessingJob.status.in_([JobStatus.QUEUED, JobStatus.PROCESSING])).all()
    stuck = sum(1 for j in active_jobs if _is_stuck(j, now))
    failed_7d = db.query(ProcessingJob).filter(ProcessingJob.status == JobStatus.FAILED, ProcessingJob.updated_at >= week_ago).count()
    total_jobs = sum(job_status.values())
    success_rate = round(job_status[JobStatus.COMPLETED.value] / total_jobs * 100, 1) if total_jobs else None

    backend = (app_settings.storage_backend or "local").lower()
    if backend == "local":
        upload_bytes, upload_files = _dir_size(LOCAL_UPLOAD_DIR)
        audio_bytes, audio_files = _dir_size(AUDIO_DIR)
    else:
        upload_bytes = upload_files = audio_bytes = audio_files = None
    platform_row = get_platform_settings(db)

    # 14-day activity: uploads, sign-ups and sign-ins per day.
    start = (now - timedelta(days=13)).replace(hour=0, minute=0, second=0, microsecond=0)
    days = [(start + timedelta(days=i)).date() for i in range(14)]
    buckets = {d: {"date": d.isoformat(), "uploads": 0, "signups": 0, "logins": 0} for d in days}
    for (created,) in db.query(Video.created_at).filter(Video.created_at >= start).all():
        if created.date() in buckets:
            buckets[created.date()]["uploads"] += 1
    for (created,) in db.query(User.created_at).filter(User.created_at >= start).all():
        if created.date() in buckets:
            buckets[created.date()]["signups"] += 1
    for (created,) in db.query(AuditLog.created_at).filter(AuditLog.action == "auth.login", AuditLog.created_at >= start).all():
        if created.date() in buckets:
            buckets[created.date()]["logins"] += 1

    recent = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(8).all()

    return AdminOverview(
        users={
            "total": total_users,
            "active": active_users,
            "inactive": total_users - active_users,
            "by_role": role_counts,
            "new_7d": db.query(User).filter(User.created_at >= week_ago).count(),
        },
        videos={
            "total": sum(video_status.values()),
            "by_status": video_status,
            "by_source": video_source,
            "hours_processed": round(seconds_processed / 3600, 2),
            "new_7d": db.query(Video).filter(Video.created_at >= week_ago).count(),
        },
        jobs={
            "by_status": job_status,
            "avg_processing_seconds": avg_seconds,
            "stuck": stuck,
            "failed_7d": failed_7d,
            "success_rate": success_rate,
        },
        storage={
            "backend": backend,
            "uploads_bytes": upload_bytes,
            "uploads_files": upload_files,
            "audio_bytes": audio_bytes,
            "audio_files": audio_files,
            "max_upload_size_mb": platform_row.max_upload_size_mb,
        },
        activity=[buckets[d] for d in days],
        recent_events=[AuditLogOut.model_validate(e) for e in recent],
    )


# --------------------------------------------------------------------------- users

@router.get("/users", response_model=AdminUserList)
def list_users(
    q: Optional[str] = None,
    role: Optional[UserRole] = None,
    status_filter: Optional[str] = Query(default=None, alias="status", pattern="^(active|inactive)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    query = db.query(User)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(User.full_name.ilike(like), User.email.ilike(like)))
    if role:
        query = query.filter(User.role == role)
    if status_filter == "active":
        query = query.filter(User.is_active.is_(True))
    elif status_filter == "inactive":
        query = query.filter(User.is_active.is_(False))

    total = query.count()
    users = query.order_by(User.created_at.desc()).offset(offset).limit(limit).all()
    ids = [u.id for u in users]

    video_counts = dict(
        db.query(Video.owner_id, func.count(Video.id)).filter(Video.owner_id.in_(ids)).group_by(Video.owner_id).all()
    ) if ids else {}
    last_logins = dict(
        db.query(AuditLog.actor_id, func.max(AuditLog.created_at))
        .filter(AuditLog.actor_id.in_(ids), AuditLog.action.in_(["auth.login", "auth.register"]))
        .group_by(AuditLog.actor_id)
        .all()
    ) if ids else {}

    items = [
        AdminUserOut(
            id=u.id,
            full_name=u.full_name,
            email=u.email,
            role=u.role,
            is_active=bool(u.is_active),
            created_at=u.created_at,
            video_count=video_counts.get(u.id, 0),
            last_login_at=last_logins.get(u.id),
        )
        for u in users
    ]
    return AdminUserList(items=items, total=total)


@router.patch("/users/{user_id}", response_model=AdminUserOut)
def update_user(
    user_id: uuid.UUID,
    payload: AdminUserUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if payload.role is None and payload.is_active is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nothing to update")

    if user.id == admin.id:
        if payload.role is not None and payload.role != UserRole.ADMINISTRATOR:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You can't remove your own administrator role")
        if payload.is_active is False:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You can't deactivate your own account")

    losing_admin = user.role == UserRole.ADMINISTRATOR and user.is_active and (
        (payload.role is not None and payload.role != UserRole.ADMINISTRATOR) or payload.is_active is False
    )
    if losing_admin and _active_admin_count(db) <= 1:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one active administrator must remain")

    changes = {}
    if payload.role is not None and payload.role != user.role:
        changes["role"] = {"from": user.role.value, "to": payload.role.value}
        user.role = payload.role
        # Tokens carry the role, so make the user sign in again with the new one.
        user.token_version = (user.token_version or 0) + 1
    if payload.is_active is not None and payload.is_active != bool(user.is_active):
        changes["is_active"] = {"from": bool(user.is_active), "to": payload.is_active}
        user.is_active = payload.is_active
        if not payload.is_active:
            # Deactivation signs the user out everywhere immediately.
            user.token_version = (user.token_version or 0) + 1
    db.commit()
    db.refresh(user)

    if changes:
        action = "admin.user_role_changed" if "role" in changes else (
            "admin.user_deactivated" if changes["is_active"]["to"] is False else "admin.user_reactivated"
        )
        record_event(db, action, admin, target_type="user", target_id=user.id,
                     details={"email": user.email, **changes}, request=request)

    video_count = db.query(Video).filter(Video.owner_id == user.id).count()
    return AdminUserOut(
        id=user.id, full_name=user.full_name, email=user.email, role=user.role,
        is_active=bool(user.is_active), created_at=user.created_at, video_count=video_count,
    )


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You can't delete your own account here")
    if user.role == UserRole.ADMINISTRATOR and user.is_active and _active_admin_count(db) <= 1:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one active administrator must remain")

    email, role = user.email, user.role.value
    removed = delete_user_completely(db, user)
    db.commit()
    record_event(db, "admin.user_deleted", admin, target_type="user", target_id=user_id,
                 details={"email": email, "role": role, "videos_removed": removed}, request=request)
    return None


@router.get("/reports/users.csv")
def export_users_csv(request: Request, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    counts = dict(db.query(Video.owner_id, func.count(Video.id)).group_by(Video.owner_id).all())
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["full_name", "email", "role", "active", "videos", "joined_utc"])
    for u in db.query(User).order_by(User.created_at.desc()).all():
        writer.writerow([u.full_name, u.email, u.role.value, "yes" if u.is_active else "no", counts.get(u.id, 0),
                         u.created_at.isoformat(timespec="seconds") if u.created_at else ""])
    record_event(db, "admin.report_exported", admin, details={"report": "users"}, request=request)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="clipmind-users.csv"'},
    )


# --------------------------------------------------------------------------- content

@router.get("/videos", response_model=AdminVideoList)
def list_videos(
    q: Optional[str] = None,
    status_filter: Optional[VideoStatus] = Query(default=None, alias="status"),
    source: Optional[VideoSourceType] = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    query = db.query(Video, User).join(User, User.id == Video.owner_id)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(Video.title.ilike(like), User.email.ilike(like), User.full_name.ilike(like)))
    if status_filter:
        query = query.filter(Video.status == status_filter)
    if source:
        query = query.filter(Video.source_type == source)

    total = query.count()
    rows = query.order_by(Video.created_at.desc()).offset(offset).limit(limit).all()
    items = [
        AdminVideoOut(
            id=v.id, title=v.title, status=v.status, source_type=v.source_type, source_url=v.source_url,
            duration_seconds=v.duration_seconds, size_bytes=_local_file_size(v.file_path),
            owner_id=v.owner_id, owner_name=u.full_name, owner_email=u.email, created_at=v.created_at,
        )
        for v, u in rows
    ]
    return AdminVideoList(items=items, total=total)


@router.delete("/videos/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_video(
    video_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    video = db.query(Video).filter(Video.id == video_id).first()
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")
    owner = db.query(User).filter(User.id == video.owner_id).first()
    title = video.title
    delete_video_completely(db, video)
    db.commit()
    record_event(db, "admin.video_deleted", admin, target_type="video", target_id=video_id,
                 details={"title": title, "owner_email": owner.email if owner else None}, request=request)
    return None


# --------------------------------------------------------------------------- AI processing jobs

@router.get("/jobs", response_model=AdminJobList)
def list_jobs(
    status_filter: Optional[str] = Query(default=None, alias="status", pattern="^(QUEUED|PROCESSING|COMPLETED|FAILED|STUCK)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    now = datetime.utcnow()
    counts = {s.value: 0 for s in JobStatus}
    for st, count in db.query(ProcessingJob.status, func.count(ProcessingJob.id)).group_by(ProcessingJob.status).all():
        counts[_enum_value(st)] = count
    active = db.query(ProcessingJob).filter(ProcessingJob.status.in_([JobStatus.QUEUED, JobStatus.PROCESSING])).all()
    counts["STUCK"] = sum(1 for j in active if _is_stuck(j, now))

    query = (
        db.query(ProcessingJob, Video, User.email)
        .join(Video, Video.id == ProcessingJob.video_id)
        .outerjoin(User, User.id == Video.owner_id)
    )
    if status_filter == "STUCK":
        query = query.filter(
            ProcessingJob.status.in_([JobStatus.QUEUED, JobStatus.PROCESSING]),
            ProcessingJob.updated_at < now - STUCK_AFTER,
        )
    elif status_filter:
        query = query.filter(ProcessingJob.status == JobStatus(status_filter))

    total = query.count()
    rows = query.order_by(ProcessingJob.created_at.desc()).offset(offset).limit(limit).all()
    return AdminJobList(items=[_job_out(j, v, e, now) for j, v, e in rows], total=total, counts=counts)


@router.post("/jobs/{job_id}/mark-failed", response_model=AdminJobOut)
def mark_job_failed(
    job_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """
    For jobs that are stuck (e.g. the API restarted mid-pipeline). The job and
    its video are marked failed so the owner sees it and the job can be retried.
    """
    job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    if job.status not in (JobStatus.QUEUED, JobStatus.PROCESSING):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only queued or processing jobs can be marked as failed")

    job.status = JobStatus.FAILED
    job.error_message = "Stopped by an administrator"
    job.completed_at = datetime.utcnow()
    video = db.query(Video).filter(Video.id == job.video_id).first()
    if video is not None:
        video.status = VideoStatus.FAILED
    db.commit()
    db.refresh(job)
    record_event(db, "admin.job_marked_failed", admin, target_type="job", target_id=job.id,
                 details={"video_id": str(job.video_id), "title": video.title if video else None}, request=request)
    owner = db.query(User).filter(User.id == video.owner_id).first() if video else None
    return _job_out(job, video, owner.email if owner else None, datetime.utcnow())


@router.post("/videos/{video_id}/reprocess", status_code=status.HTTP_202_ACCEPTED)
def reprocess_video(
    video_id: uuid.UUID,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Run the AI pipeline again for a video (typically after a failure)."""
    # Imported here to avoid a circular import with the videos router.
    from app.routers.video import _download_and_process_youtube, _run_processing_pipeline

    video = db.query(Video).filter(Video.id == video_id).first()
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    now = datetime.utcnow()
    running = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.video_id == video.id, ProcessingJob.status.in_([JobStatus.QUEUED, JobStatus.PROCESSING]))
        .all()
    )
    if any(not _is_stuck(j, now) for j in running):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This video is already being processed")
    for j in running:  # stuck ones: close them off before starting again
        j.status = JobStatus.FAILED
        j.error_message = "Replaced by a new run"
        j.completed_at = now

    has_file = bool(video.file_path) and get_storage().exists(video.file_path)
    if has_file:
        video.status = VideoStatus.UPLOADED
        job = ProcessingJob(video_id=video.id, status=JobStatus.QUEUED, current_step=JobStep.VIDEO_UPLOADED, progress=0)
        db.add(job)
        db.commit()
        db.refresh(job)
        background_tasks.add_task(_run_processing_pipeline, video.id, job.id)
        mode, job_id = "reprocess", job.id
    elif video.source_type == VideoSourceType.YOUTUBE_URL and video.source_url:
        video.status = VideoStatus.UPLOADED
        db.commit()
        background_tasks.add_task(_download_and_process_youtube, video.id, video.source_url)
        mode, job_id = "redownload", None
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The video file is missing, so it can't be processed again")

    record_event(db, "admin.video_reprocessed", admin, target_type="video", target_id=video.id,
                 details={"title": video.title, "mode": mode}, request=request)
    return {"status": "queued", "mode": mode, "job_id": str(job_id) if job_id else None}


# --------------------------------------------------------------------------- audit logs

@router.get("/audit-logs", response_model=AuditLogList)
def list_audit_logs(
    action: Optional[str] = None,
    q: Optional[str] = None,
    days: Optional[int] = Query(default=None, ge=1, le=365),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    query = _audit_query(db, action, q, days)
    total = query.count()
    rows = query.order_by(AuditLog.created_at.desc()).offset(offset).limit(limit).all()
    actions = [a for (a,) in db.query(AuditLog.action).distinct().order_by(AuditLog.action).all()]
    return AuditLogList(items=[AuditLogOut.model_validate(r) for r in rows], total=total, actions=actions)


@router.get("/audit-logs/export")
def export_audit_logs(
    request: Request,
    action: Optional[str] = None,
    q: Optional[str] = None,
    days: Optional[int] = Query(default=None, ge=1, le=365),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    rows = _audit_query(db, action, q, days).order_by(AuditLog.created_at.desc()).limit(10000).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["time_utc", "actor", "action", "target_type", "target_id", "ip_address", "details"])
    for r in rows:
        details = "; ".join(f"{k}={v}" for k, v in (r.details or {}).items())
        writer.writerow([r.created_at.isoformat(timespec="seconds"), r.actor_email or "", r.action,
                         r.target_type or "", r.target_id or "", r.ip_address or "", details])
    record_event(db, "admin.report_exported", admin, details={"report": "audit_logs", "rows": len(rows)}, request=request)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="clipmind-audit-log.csv"'},
    )


# --------------------------------------------------------------------------- settings

@router.get("/settings", response_model=PlatformSettingsOut)
def read_settings(db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    return _settings_out(get_platform_settings(db))


@router.put("/settings", response_model=PlatformSettingsOut)
def update_settings(
    payload: PlatformSettingsUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    row = get_platform_settings(db)
    changes = {}
    for field in ("allow_registration", "youtube_import_enabled", "max_upload_size_mb", "announcement"):
        new = getattr(payload, field)
        if new is None:
            continue
        if field == "announcement":
            new = new.strip() or None
        if new != getattr(row, field):
            changes[field] = {"from": getattr(row, field), "to": new}
            setattr(row, field, new)
    if changes:
        row.updated_by_email = admin.email
        db.commit()
        db.refresh(row)
        record_event(db, "admin.settings_changed", admin, target_type="settings", target_id=1, details=changes, request=request)
    return _settings_out(row)


@public_router.get("/info", response_model=PublicPlatformInfo)
def platform_info(db: Session = Depends(get_db)):
    """Public: lets the sign-up and upload screens reflect the admin's switches."""
    row = get_platform_settings(db)
    youtube_on = youtube_import_available(row)
    return PublicPlatformInfo(
        allow_registration=row.allow_registration,
        youtube_import_enabled=youtube_on,
        youtube_off_reason=None if youtube_on else ("server" if not youtube_server_ready() else "admin"),
        max_upload_size_mb=row.max_upload_size_mb,
        announcement=row.announcement,
    )