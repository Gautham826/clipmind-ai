from pydantic import field_validator
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    """
    Central app configuration, loaded from environment variables / .env file.
    """
    database_url: str = "postgresql://clipmind:clipmind@localhost:5432/clipmind"
    secret_key: str = "dev-secret-change-me"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    frontend_origin: str = "http://localhost:5173"
    ffmpeg_path: str = r"C:\Users\Asus\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.0-full_build\bin\ffmpeg.exe"
    groq_api_key: str = ""
    # llama-3.3-70b-versatile was deprecated/shut down by Groq (Aug 16, 2026).
    # Using their recommended replacement.
    groq_model: str = "openai/gpt-oss-120b"
    max_upload_size_mb: int = 500
    # Whisper model size for local transcription. Smaller = faster but less
    # accurate. Options, fastest/least-accurate to slowest/most-accurate:
    # tiny, base, small, medium, large. We were on "base"; "tiny" is the
    # next step down for real speed (roughly 2-3x faster transcription on
    # CPU), with noticeably rougher accuracy on accents/background noise/
    # fast speech. Override in .env without a code change if you want to
    # tune this further (e.g. back up to "base" or "small" if accuracy
    # matters more than speed for your videos).
    whisper_model: str = "tiny"
    # Where speech-to-text runs: "local" (Whisper on this machine, the default)
    # or "groq" (Groq's hosted Whisper, using GROQ_API_KEY). Use "groq" on small
    # cloud servers such as Render's free plan, which can't fit Whisper in memory.
    transcribe_with: str = "local"
    # YOUTUBE_IMPORT=false hides YouTube import everywhere. Use it on cloud
    # servers, where YouTube usually blocks downloads ("confirm you're not a bot").
    youtube_import: bool = True
    # With a Supadata key (https://supadata.ai, free plan: 100 videos a month),
    # YouTube links are transcribed through Supadata instead of being
    # downloaded: this works on cloud servers, where YouTube blocks downloads.
    supadata_api_key: str = ""
    groq_whisper_model: str = "whisper-large-v3-turbo"

    # Optional Netscape-format cookies file for yt-dlp. YouTube often shows a
    # "confirm you're not a bot" wall to servers/cloud IPs; exporting cookies
    # from a logged-in browser and pointing this at the file gets past it.
    # Leave blank (the default) when running on a normal home connection.
    youtube_cookies_file: str = ""

    # Video storage backend: "local" (default, uploads/ folder on this host),
    # "s3" (AWS S3), or "azure" (Azure Blob Storage). Cloud backends only
    # activate once their settings below are filled in — local storage keeps
    # working with zero configuration, so this is safe to leave as-is until
    # you're ready to move off local disk.
    storage_backend: str = "local"

    # AWS S3 (only used when storage_backend == "s3")
    aws_access_key_id: str = ""
    aws_secret_access_key: str = ""
    aws_region: str = "us-east-1"
    s3_bucket_name: str = ""
    # Override for S3-compatible services (MinIO, Cloudflare R2, etc.).
    # Leave blank to use real AWS S3.
    aws_s3_endpoint_url: str = ""

    # Azure Blob Storage (only used when storage_backend == "azure")
    azure_storage_connection_string: str = ""
    azure_container_name: str = "clipmind-videos"

    # Forgot password. Reset links expire after this many minutes.
    password_reset_expire_minutes: int = 30
    # Outgoing email (for reset links). Leave SMTP_HOST blank and the link is
    # printed in the backend terminal instead, which is fine for development.
    # Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_USER=you@gmail.com,
    # SMTP_PASSWORD=<16-character app password, not your normal password>.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""  # defaults to SMTP_USER
    smtp_use_tls: bool = True

    # Demo accounts for a public demo site. When DEMO_ACCOUNTS=true the server
    # creates (or resets) one account per role at start-up, all with
    # DEMO_PASSWORD. They can't change their password/email or delete things,
    # and the demo admin is view-only.
    demo_accounts: bool = False
    demo_password: str = "ClipMind@Demo1"
    # Real admins: registered accounts listed here (comma-separated) get the
    # Administrator role at start-up. Use your own account, not a demo one.
    admin_emails: str = ""

    @property
    def admin_email_list(self) -> list[str]:
        return [e.strip().lower() for e in self.admin_emails.split(",") if e.strip()]

    @property
    def frontend_origins(self) -> list[str]:
        """FRONTEND_ORIGIN may list several sites, separated by commas."""
        return [o.strip().rstrip("/") for o in self.frontend_origin.split(",") if o.strip()]

    @field_validator("database_url")
    @classmethod
    def _force_psycopg2_driver(cls, v: str) -> str:
        # SQLAlchemy 2.1+ made psycopg (v3) the default driver for a bare
        # "postgresql://" URL, but this project ships psycopg2-binary. Pin the
        # driver explicitly so fresh installs (Docker, CI, a new machine)
        # behave the same as an older SQLAlchemy 2.0.x install.
        if v.startswith("postgresql://"):
            return "postgresql+psycopg2://" + v[len("postgresql://"):]
        if v.startswith("postgres://"):
            return "postgresql+psycopg2://" + v[len("postgres://"):]
        return v

    class Config:
        env_file = ".env"


settings = Settings()