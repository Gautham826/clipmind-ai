import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.models.video import Video
from app.models.processing_job import ProcessingJob
from app.schemas.processing import ProcessingJobOut

router = APIRouter(prefix="/api/processing", tags=["processing"])


@router.get("/{job_id}", response_model=ProcessingJobOut)
def get_processing_status(
    job_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    video = db.query(Video).filter(Video.id == job.video_id).first()
    if video is None or video.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your job")

    return job