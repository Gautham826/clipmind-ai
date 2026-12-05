# ClipMind AI — Video Summarization & Key Moments Detection

ClipMind AI turns long videos into quick insights. Upload a video or paste a
YouTube link, and the platform transcribes the speech, writes short and
detailed summaries, finds the key moments with timestamps, splits the video
into chapters, tracks the tone over time and shows analytics, all in one place.

Built for content creators, learners, educators and administrators, each with
their own role and permissions.

## Live demo

### 👉 [clipmind-ai-delta.vercel.app](https://clipmind-ai-delta.vercel.app)

No sign-up needed. On the login page, click a role under **Or try a demo
account**, or type one of these:

| Role | Email | Password | Try this |
|---|---|---|---|
| 🎬 **Content Creator** | `creator@clipmind.demo` | `ClipMind@Demo1` | Upload a short video file or paste a YouTube link, then open the summary, key moments, chapters and tone, and download a PDF |
| 🎓 **Educator** | `educator@clipmind.demo` | `ClipMind@Demo1` | Open a video, click **Make a quiz**, publish it, and **Share** the video with `learner@clipmind.demo` |
| 📖 **Learner** | `learner@clipmind.demo` | `ClipMind@Demo1` | Open **Shared with me**, jump to key moments, search the transcript and **Take quiz** to see your score |
| 🛡️ **Administrator** | `admin@clipmind.demo` | `ClipMind@Demo1` | Explore the admin console: platform overview, users and roles, all content, AI jobs and audit logs (**view-only**) |

**About the demo**
- It runs on free plans (Vercel, Render, Neon), so **the first visit can take
  up to a minute** while the server wakes up. The page shows *"Waking up the
  server…"* meanwhile.
- Demo accounts are shared by everyone and reset automatically. They can't change
  their password or email, and can't delete videos, quizzes or accounts.
- The **demo admin is view-only**: every admin page opens, but changes are turned
  off. To try every feature without limits, create your own account with
  **Create one** on the login page.
- Use short videos (1–5 minutes) for a quick result.
- **YouTube links online** are transcribed through [Supadata](https://supadata.ai)
  (YouTube blocks video downloads from cloud servers). The free plan covers 100
  videos a month; if it runs out, upload the video file instead. Locally and in
  Docker, YouTube videos are downloaded and transcribed with Whisper.

---

## Features

### Core AI pipeline
- **Upload or YouTube import**: MP4, MOV, AVI, MKV, WEBM, with file-type and size checks, or any YouTube link. Locally the video is downloaded with yt-dlp; online the transcript comes from [Supadata](https://supadata.ai) (see [YouTube links online](#youtube-links-online-supadata)).
- **Speech-to-text**: OpenAI Whisper with timestamps, running locally or on Groq's hosted Whisper (`TRANSCRIBE_WITH=groq`, used online). You pick the spoken language (Tamil, Hindi, English and others) or let Whisper detect it.
- **AI summaries**: a short summary, a detailed summary and keywords (Groq LLM).
- **Key moments**: important segments with start and end times. Click one to jump there in the player.
- **Chapters, highlights and tone**: topic segmentation, highlight extraction and a sentiment timeline.
- **Long videos**: long transcripts are split into parts, analysed and merged (map-reduce), with automatic retries when the AI service is rate-limited.
- **Live progress**: processing status and progress are shown while a video is being analysed.
- **Downloads**: transcript, summary, key moments and insights as **PDF, DOCX or TXT**, including Tamil and other non-Latin scripts.

### Roles
| Role | What they can do |
|---|---|
| **Content Creator** | Upload and manage videos, generate transcripts, summaries and key moments, download them, view analytics and upload history |
| **Learner** | View videos shared with them, read summaries, search inside transcripts, jump to key moments, take quizzes |
| **Educator** | Everything a creator can do, plus edit transcripts, share videos with learners, create quizzes from transcripts, see who viewed a video and quiz results |
| **Administrator** | Admin console: manage users and roles, monitor platform activity, manage all content, follow AI processing jobs, view storage use, read audit logs, change platform settings |

### Accounts and security
- Registration and login with JWT; the Administrator role can't be chosen at sign-up.
- Profile editing, password change, "log out of all devices" (token revocation) and account deletion.
- Forgot password with emailed reset links (or printed in the backend log when no email server is set).
- Activity history and audit logs.

---

## Tech stack

| Part | Technology |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 |
| Database | PostgreSQL 16 |
| Speech-to-text | OpenAI Whisper (local, PyTorch CPU) or Groq Whisper (`whisper-large-v3-turbo`, online) |
| Summaries and analysis | Groq API (`openai/gpt-oss-120b`), JSON-mode prompts |
| Video and audio | FFmpeg, yt-dlp (local YouTube downloads) |
| Exports | fpdf2 + HarfBuzz text shaping (PDF), python-docx (DOCX) |
| Frontend | React 19, Vite, Tailwind CSS, React Router |
| Auth | JWT (python-jose), bcrypt password hashing |
| Deployment | Docker, Docker Compose, nginx; online: Vercel (frontend), Render (backend), Neon (PostgreSQL) |
| YouTube transcripts (online) | [Supadata](https://supadata.ai) transcript API (captions, or AI transcription when a video has none) |
| Testing | pytest (96 backend tests), Playwright end-to-end checks |

---

## Architecture

```
Browser ──► frontend (React app served by nginx) ──/api──► backend (FastAPI)
                                                              │
                         ┌────────────────────────────────────┼─────────────────┐
                         ▼                                    ▼                 ▼
                 PostgreSQL (users, videos,          FFmpeg + Whisper     Groq LLM
                 transcripts, jobs, quizzes,         (audio → transcript) (summary, key moments,
                 shares, audit logs)                                       chapters, tone, quizzes)
```

Processing pipeline for each video:

```
file upload   → extract audio (FFmpeg) → transcribe (Whisper, local or Groq) ─┐
YouTube link  → local:  download (yt-dlp) → extract audio → transcribe ───────┤
              → online: transcript from Supadata (no download) ───────────────┤
                                                                              ▼
        summary + keywords + key moments (Groq) → chapters, highlights, tone → results page
```

---

## YouTube links online (Supadata)

YouTube blocks video downloads (and caption requests) from most cloud servers,
including Render, with a *"confirm you're not a bot"* check. So the online
version doesn't download YouTube videos. It asks
**[Supadata](https://supadata.ai)**, a transcript API, for the video's
transcript instead.

**How it works**

1. A user pastes a YouTube link.
2. The backend calls Supadata's transcript endpoint
   (`GET https://api.supadata.ai/v1/transcript`) with the link and, if chosen,
   the spoken language. Supadata returns the video's captions, or makes an AI
   transcription when the video has none, as timed segments.
3. Long or caption-less videos come back as a background job, which ClipMind
   checks every few seconds until the transcript is ready.
4. The usual pipeline then runs on that transcript: summary, key moments,
   chapters, highlights, tone, quizzes and downloads.
5. The video plays through YouTube's own embedded player, so key moments and
   chapters still jump to the right time.

**Setting it up** (online backend only)

| Step | What to do |
|---|---|
| 1 | Create a free account at **[dash.supadata.ai](https://dash.supadata.ai)** (no card needed) and copy the API key |
| 2 | Render → `clipmind-api` → **Environment** → add `SUPADATA_API_KEY` = your key → **Save Changes** |
| 3 | After the restart, the **YouTube Link** tab appears on the upload page |

**Good to know**

- **Free plan:** 100 transcripts a month. When the limit is reached, ClipMind
  shows a clear message and suggests uploading the video file instead.
- **Without the key,** the online upload page shows only file upload, with a
  short note. Nothing breaks.
- **Locally and in Docker** Supadata isn't used: YouTube videos are downloaded
  with yt-dlp and transcribed with Whisper, as before.
- **Errors are explained in plain words:** video not found, private or
  age-restricted video, no speech or transcript, or limit reached.
- The code is in `backend/app/services/youtube_transcript.py`, with tests in
  `backend/tests/test_youtube_transcript.py`.

---

## Put it online

Step-by-step guide for Neon + Render + Vercel (all free): [DEPLOY.md](DEPLOY.md).

---

## Run with Docker (recommended)

Needs only **Docker Desktop**. Full guide: [DOCKER.md](DOCKER.md).

1. Create `backend/.env` from the example and fill in two values:
   ```
   SECRET_KEY=<a long random string>
   GROQ_API_KEY=<your Groq API key>
   ```
2. From the project folder:
   ```
   docker compose up --build
   ```
   The first build takes 10–20 minutes. When the log shows
   `ClipMind: starting the API on port 8000`, open **http://localhost:8080**.
3. Register, then make your account an administrator:
   ```
   docker compose exec backend python -m app.cli make-admin you@example.com
   ```

API documentation: **http://localhost:8080/docs**

---

## Run without Docker (development)

Needs Python 3.12, Node 22, PostgreSQL and FFmpeg.

**Backend**
```
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows  (Linux/macOS: source .venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env          # then fill in SECRET_KEY, GROQ_API_KEY, FFMPEG_PATH
alembic upgrade head
uvicorn app.main:app
```
The API runs at http://127.0.0.1:8000 (docs at `/docs`).

**Frontend**
```
cd frontend
npm install
npm run dev
```
The app runs at http://localhost:5173.

**Tests**
```
cd backend
set TEST_DATABASE_URL=postgresql://clipmind:clipmind@localhost:5432/clipmind_test
pytest
```
Tests use a separate database and replace the AI pipeline with a stub, so they
need no Whisper model or Groq key.

---

## Configuration

All settings live in `backend/.env` (see `backend/.env.example`):

| Setting | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `SECRET_KEY` | Signs login tokens. Use a long random value and keep it secret |
| `GROQ_API_KEY`, `GROQ_MODEL` | AI summaries and analysis |
| `WHISPER_MODEL` | `tiny` (fast) up to `medium` (more accurate, slower) |
| `FFMPEG_PATH` | Path to ffmpeg (`ffmpeg` if it's on PATH) |
| `MAX_UPLOAD_SIZE_MB` | Upload size limit |
| `SMTP_*` | Email for password-reset links (optional) |
| `YOUTUBE_COOKIES_FILE` | Only if YouTube blocks downloads from a server |
| `TRANSCRIBE_WITH` | `local` (Whisper on this machine) or `groq` (hosted Whisper, for small servers) |
| `YOUTUBE_IMPORT` | `false` turns off direct YouTube downloads (YouTube blocks cloud servers) |
| `SUPADATA_API_KEY` | Online YouTube links: transcripts from Supadata instead of downloading (free key at dash.supadata.ai) |
| `DEMO_ACCOUNTS`, `DEMO_PASSWORD` | Demo accounts (one per role) for a public demo site, see DEPLOY.md |
| `ADMIN_EMAILS` | Your own registered account(s) that should be full administrators |

---

## Project structure

```
clipmind-ai/
├── backend/
│   ├── app/
│   │   ├── routers/      # API endpoints (auth, videos, shares, quizzes, exports, admin…)
│   │   ├── services/     # Whisper, Groq, long-transcript, insights, exports, mail…
│   │   ├── models/       # SQLAlchemy tables
│   │   ├── schemas/      # Pydantic request/response models
│   │   └── cli.py        # make-admin / list-admins
│   ├── alembic/          # database migrations
│   ├── tests/            # pytest suite
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── pages/        # Dashboard, Upload, Results, Educator Hub, Quiz, Admin console…
│   │   ├── components/
│   │   └── api/client.js
│   ├── nginx.conf
│   └── Dockerfile
├── docker-compose.yml
├── render.yaml           # Render blueprint (online backend)
├── DOCKER.md
├── DEPLOY.md             # Neon + Render + Vercel guide
└── README.md
```

---

## Notes

- Summaries and analysis use a hosted LLM (Groq) instead of running BART/T5
  locally. This gives better multilingual summaries (for example Tamil) and
  needs far less memory on the server.
- Whisper runs on the CPU, one video at a time, so several uploads wait their
  turn instead of failing.
- For a cloud server, use at least 4 GB of RAM, set a new `SECRET_KEY`, and set
  `PUBLIC_URL` (see `docker.env.example`).
- The free online version (Render, 512 MB) uses Groq's hosted Whisper for
  uploads and Supadata for YouTube links, so it doesn't need PyTorch or the
  Whisper model on the server.
