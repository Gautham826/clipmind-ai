import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel

from app.models.processing_job import JobStatus, JobStep


class ProcessingJobOut(BaseModel):
    id: uuid.UUID
    video_id: uuid.UUID
    status: JobStatus
    current_step: JobStep
    progress: int
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class UploadResponse(BaseModel):
    videoId: uuid.UUID
    jobId: uuid.UUID
    status: JobStatus