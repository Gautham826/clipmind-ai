import concurrent.futures
import os
import subprocess
import threading
import uuid

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.video import Video, VideoStatus
from app.models.transcript import Transcript
from app.models.processing_job import ProcessingJob, JobStatus, JobStep
from app.services.groq_client import ask_groq_json
from app.services.languages import clean_text
from app.services.long_transcript import analyse_long_transcript, needs_chunking
from app.services.video_insights import analyse_video
from app.services.storage import get_storage
from datetime import datetime

# Ensure ffmpeg's folder is on PATH for this process, since Whisper
# internally shells out to `ffmpeg` by bare command name.
_FFMPEG_DIR = os.path.dirname(settings.ffmpeg_path)
if _FFMPEG_DIR not in os.environ["PATH"]:
    os.environ["PATH"] += os.pathsep + _FFMPEG_DIR

AUDIO_DIR = "storage/audio"
os.makedirs(AUDIO_DIR, exist_ok=True)

_whisper_model = None
# Whisper's model can't run two transcriptions at once: a second video started
# while one is transcribing used to crash with "cannot reshape tensor of 0
# elements". Videos now take turns; a second one simply waits for the first.
_whisper_lock = threading.Lock()


def _get_whisper_model():
    """Lazy-load the Whisper model once per process."""
    global _whisper_model
    if _whisper_model is None:
        import whisper
        _whisper_model = whisper.load_model(settings.whisper_model)
    return _whisper_model


class VideoProcessingService:
    """
    Orchestrates the async AI processing pipeline for a single video.
    Each stage is a separate method so this can later be swapped to
    run on Celery workers without changing the business logic.
    """

    def __init__(self, video_id: uuid.UUID, job_id: uuid.UUID):
        self.video_id = video_id
        self.job_id = job_id

    def run(self):
        """Entry point called from the background task."""
        db = SessionLocal()
        try:
            job = db.query(ProcessingJob).filter(ProcessingJob.id == self.job_id).first()
            video = db.query(Video).filter(Video.id == self.video_id).first()
            if job is None or video is None:
                return

            job.status = JobStatus.PROCESSING
            job.started_at = datetime.utcnow()
            # So the video shows "Processing" (not "Queued") while work is under way.
            video.status = VideoStatus.PROCESSING
            db.commit()

            if self._use_online_transcript(video):
                transcript_text, language, segments = self.fetch_online_transcript(db, job, video)
            else:
                audio_path = self.extract_audio(db, job, video)
                transcript_text, language, segments = self.transcribe(db, job, video, audio_path)
            self.save_transcript(db, video, transcript_text, language, segments)
            self.generate_ai_insights(db, job, video)
            self.generate_analytics(db, job, video)
            self.generate_insights(db, job, video)

            job.status = JobStatus.COMPLETED
            job.current_step = JobStep.COMPLETED
            job.progress = 100
            job.completed_at = datetime.utcnow()
            video.status = VideoStatus.DONE
            db.commit()

        except Exception as e:
            db.rollback()
            job = db.query(ProcessingJob).filter(ProcessingJob.id == self.job_id).first()
            video = db.query(Video).filter(Video.id == self.video_id).first()
            if job:
                job.status = JobStatus.FAILED
                job.error_message = str(e)
            if video:
                video.status = VideoStatus.FAILED
            db.commit()
        finally:
            # transcribe() only deletes the temp .wav on success; if ffmpeg,
            # Whisper or Groq failed partway, it used to be left behind in
            # storage/audio/ (~10MB per failed video).
            try:
                os.remove(os.path.join(AUDIO_DIR, f"{self.video_id}.wav"))
            except OSError:
                pass
            db.close()

    @staticmethod
    def _use_online_transcript(video: Video) -> bool:
        """YouTube video with no downloaded file, on a server with Supadata."""
        from app.services import youtube_transcript

        is_youtube = getattr(video.source_type, "value", video.source_type) == "youtube_url"
        has_file = bool(video.file_path) and os.path.exists(video.file_path)
        return is_youtube and bool(video.source_url) and not has_file and youtube_transcript.enabled()

    def fetch_online_transcript(self, db: Session, job: ProcessingJob, video: Video):
        from app.services import youtube_transcript

        job.current_step = JobStep.TRANSCRIPTION
        job.progress = 20
        db.commit()
        text, language, segments, duration = youtube_transcript.fetch_transcript(
            video.source_url, video.spoken_language
        )
        if duration and not video.duration_seconds:
            video.duration_seconds = round(duration)
        job.progress = 50
        db.commit()
        return text, language, segments

    def extract_audio(self, db: Session, job: ProcessingJob, video: Video) -> str:
        job.current_step = JobStep.AUDIO_EXTRACTION
        job.progress = 15
        db.commit()

        audio_path = os.path.join(AUDIO_DIR, f"{video.id}.wav")

        # ffmpeg needs a real local file to read from. For the local storage
        # backend this is a no-op (video.file_path already is one); for S3/
        # Azure it transparently downloads to a temp file first and cleans
        # it up when the `with` block exits.
        with get_storage().local_path(video.file_path) as local_video_path:
            subprocess.run(
                [
                    settings.ffmpeg_path, "-y", "-i", local_video_path,
                    "-ac", "1", "-ar", "16000",
                    audio_path,
                ],
                check=True,
                capture_output=True,
            )
        return audio_path

    def transcribe(self, db: Session, job: ProcessingJob, video: Video, audio_path: str):
        job.current_step = JobStep.TRANSCRIPTION
        job.progress = 40
        db.commit()

        # A language chosen at upload stops Whisper guessing wrong (e.g. Tamil
        # songs detected as Telugu); None lets it detect the language itself.
        if settings.transcribe_with.strip().lower() == "groq":
            # Hosted Whisper: for small cloud servers that can't run the model.
            from app.services.groq_transcribe import transcribe_with_groq
            try:
                text, language, segments = transcribe_with_groq(audio_path, video.spoken_language)
            finally:
                if os.path.exists(audio_path):
                    os.remove(audio_path)
            return text, language, segments

        options = {"language": video.spoken_language} if video.spoken_language else {}
        with _whisper_lock:
            model = _get_whisper_model()
            result = model.transcribe(audio_path, **options)

        # Clean up temp audio file per PRD
        if os.path.exists(audio_path):
            os.remove(audio_path)

        segments = [
            {
                "start": round(seg["start"], 2),
                "end": round(seg["end"], 2),
                "text": clean_text(seg["text"]),
            }
            for seg in result.get("segments", [])
            if clean_text(seg["text"])
        ]

        return clean_text(result["text"]), result.get("language") or video.spoken_language, segments

    def save_transcript(self, db: Session, video: Video, text: str, language: str, segments: list):
        # A video has one transcript. When it's processed again (Run again),
        # replace the old transcript instead of adding a second one, which the
        # database rejects ("duplicate key ... unique constraint").
        transcript = db.query(Transcript).filter(Transcript.video_id == video.id).first()
        if transcript is None:
            transcript = Transcript(video_id=video.id)
            db.add(transcript)
        transcript.transcript = text
        transcript.language = language
        transcript.segments = segments
        db.commit()

    def _get_transcript_text(self, db: Session, video: Video) -> str:
        transcript = db.query(Transcript).filter(Transcript.video_id == video.id).first()
        return transcript.transcript if transcript else ""

    # --- Pure Groq calls, no DB access, safe to run on background threads ---

    @staticmethod
    def _call_summary(text: str) -> dict:
        return ask_groq_json(
            system_prompt=(
                "You summarize video transcripts. Respond ONLY with a JSON object of the form "
                '{"summary_short": "<a punchy 1-2 sentence highlight summary>", '
                '"summary_detailed": "<a thorough 5-8 sentence summary covering the main points '
                'in the order they occur>"}.'
            ),
            user_content=text[:12000],
        )

    @staticmethod
    def _call_key_moments(timestamped_text: str) -> dict:
        return ask_groq_json(
            system_prompt=(
                "You identify key moments in a video transcript. The transcript is "
                "given as timestamped lines in the form [start s - end s] text. "
                "Respond ONLY with a JSON object of the form "
                '{"key_moments": [{"title": "<short title>", "description": '
                '"<1-2 sentence description>", "start_time": <number, seconds>, '
                '"end_time": <number, seconds>}]}. Use the actual start/end times '
                "from the transcript lines that best match each moment. Include "
                "3-6 moments, ordered by start_time."
            ),
            user_content=timestamped_text[:12000],
        )

    @staticmethod
    def _call_keywords(text: str) -> dict:
        return ask_groq_json(
            system_prompt=(
                "You extract keywords/topics from a video transcript. Respond ONLY "
                'with a JSON object of the form {"keywords": ["keyword1", "keyword2", ...]}. '
                "Include 5-10 relevant keywords or short phrases."
            ),
            user_content=text[:12000],
        )

    def generate_ai_insights(self, db: Session, job: ProcessingJob, video: Video):
        """
        Summary, key-moment detection, and keyword extraction are three
        independent Groq calls that all just need the transcript text.
        Firing them concurrently means this stage takes as long as the
        SLOWEST of the three calls, instead of the sum of all three —
        previously this was the biggest avoidable chunk of processing time
        after local Whisper transcription itself.
        """
        job.current_step = JobStep.SUMMARY_GENERATION
        job.progress = 60
        db.commit()

        transcript = db.query(Transcript).filter(Transcript.video_id == video.id).first()
        text = transcript.transcript if transcript else ""

        if not text.strip():
            video.summary = ""
            video.summary_short = ""
            video.key_moments = []
            video.keywords = []
            db.commit()
            return

        segments = transcript.segments or []

        # Long videos: summarise part by part so the whole video is covered,
        # not just the first ~12,000 characters (about the first half of a
        # 25-minute talk).
        if needs_chunking(segments, text):
            def progress(done, total):
                job.current_step = JobStep.SUMMARY_GENERATION if done < total else JobStep.KEY_MOMENT_DETECTION
                job.progress = 60 + int(25 * done / total)
                db.commit()

            result = analyse_long_transcript(ask_groq_json, segments, text, video.duration_seconds, progress)
            video.summary = result["summary_detailed"]
            video.summary_short = result["summary_short"]
            video.key_moments = result["key_moments"]
            video.keywords = result["keywords"]
            job.current_step = JobStep.KEYWORD_EXTRACTION
            job.progress = 88
            db.commit()
            return

        timestamped_text = "\n".join(
            f"[{seg['start']}s - {seg['end']}s] {seg['text']}" for seg in segments
        )
        if not timestamped_text.strip():
            timestamped_text = text

        # Only the Groq network calls run in worker threads; nothing here
        # touches the SQLAlchemy session outside the main thread, since
        # Session objects aren't safe to share across threads.
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            future_to_name = {
                pool.submit(self._call_summary, text): "summary",
                pool.submit(self._call_key_moments, timestamped_text): "key_moments",
                pool.submit(self._call_keywords, text): "keywords",
            }
            step_after = {
                "summary": (JobStep.KEY_MOMENT_DETECTION, 75),
                "key_moments": (JobStep.KEYWORD_EXTRACTION, 85),
                "keywords": (JobStep.ANALYTICS, 90),
            }
            results = {}
            for future in concurrent.futures.as_completed(future_to_name):
                name = future_to_name[future]
                results[name] = future.result()
                # Nudge progress forward as each call lands, in whatever
                # order they actually finish, so the frontend still sees
                # incremental steps instead of one big jump.
                step, progress = step_after[name]
                if progress > job.progress:
                    job.current_step = step
                    job.progress = progress
                    db.commit()

        summary_result = results["summary"]
        video.summary = summary_result.get("summary_detailed") or summary_result.get("summary", "")
        video.summary_short = summary_result.get("summary_short", "")
        video.key_moments = results["key_moments"].get("key_moments", [])
        video.keywords = results["keywords"].get("keywords", [])
        db.commit()

    def generate_insights(self, db: Session, job: ProcessingJob, video: Video):
        """Chapters, highlights and tone. Optional extras: if this step fails the
        video still finishes, and the owner can run it later from the video page."""
        transcript = db.query(Transcript).filter(Transcript.video_id == video.id).first()
        if transcript is None or not (transcript.transcript or "").strip():
            return
        job.current_step = JobStep.ANALYTICS
        job.progress = 97
        db.commit()
        try:
            video.insights = analyse_video(ask_groq_json, transcript.segments or [], transcript.transcript,
                                           video.duration_seconds)
        except Exception:  # noqa: BLE001
            db.rollback()
            return
        db.commit()

    def generate_analytics(self, db: Session, job: ProcessingJob, video: Video):
        job.current_step = JobStep.ANALYTICS
        job.progress = 95
        db.commit()

        text = self._get_transcript_text(db, video)
        word_count = len(text.split())

        video.analytics = {
            "word_count": word_count,
            "estimated_reading_time_minutes": round(word_count / 200, 2),
            "keyword_count": len(video.keywords or []),
            "key_moment_count": len(video.key_moments or []),
        }
        db.commit()