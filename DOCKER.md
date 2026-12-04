# Running ClipMind AI with Docker

Docker runs the whole platform (PostgreSQL, the FastAPI backend with Whisper
and ffmpeg, and the React frontend behind nginx) with one command, on any
machine with Docker installed. Nothing else (Python, Node, PostgreSQL, ffmpeg)
needs to be installed.

```
 Browser ──► frontend (nginx, port 8080) ──/api──► backend (FastAPI + Whisper) ──► db (PostgreSQL 16)
                 serves the React app                 uploads, audio, Whisper model kept in volumes
```

## 1. Before the first run

1. Install **Docker Desktop** and start it (wait for "Engine running").
2. Make sure `backend/.env` exists with at least:
   ```
   SECRET_KEY=<a long random string>
   GROQ_API_KEY=<your Groq key>
   ```
   Docker reads your other settings from this file too (WHISPER_MODEL, SMTP_*).
   `DATABASE_URL`, `FFMPEG_PATH` and `FRONTEND_ORIGIN` are set by
   `docker-compose.yml` for you, so laptop values in `.env` don't matter here.
3. Optional: copy `docker.env.example` to `.env` (next to `docker-compose.yml`)
   to change the port, database password or public address.

## 2. Start

From the project folder (the one with `docker-compose.yml`):

```
docker compose up --build
```

The **first build takes 10 to 20 minutes** and downloads about 3 GB (Python,
CPU-only PyTorch for Whisper, Node, nginx, PostgreSQL). Later starts take seconds.

When you see `ClipMind: starting the API on port 8000`, open
**http://localhost:8080**. API documentation: **http://localhost:8080/docs**.

The database starts empty: register an account, then make it an administrator:

```
docker compose exec backend python -m app.cli make-admin you@example.com
```

## 3. Everyday commands

| What | Command |
|---|---|
| Start in the background | `docker compose up -d` |
| Watch the backend (processing, errors) | `docker compose logs -f backend` |
| Stop (keeps all data) | `docker compose down` |
| Rebuild after code changes | `docker compose up -d --build` |
| Status of the three services | `docker compose ps` |
| Open a database shell | `docker compose exec db psql -U clipmind` |
| Delete everything, including data | `docker compose down -v` |

Videos, the database and the downloaded Whisper model live in Docker volumes,
so they survive restarts and rebuilds. Only `down -v` removes them.

## 4. Troubleshooting

- **"port is already allocated"**: something else uses 8080. Put `PORT=8090`
  in a `.env` file next to `docker-compose.yml` and open http://localhost:8090.
- **Frontend waits forever / backend "unhealthy"**: `docker compose logs backend`.
  Usually a missing or wrong value in `backend/.env`.
- **The first video takes longer**: Whisper downloads its model once (about
  75 MB for `tiny`). Transcription then runs on the CPU, like on the laptop.
- **Slow transcription**: in Docker Desktop, Settings → Resources, give Docker
  at least 4 GB of memory and several CPUs.
- **Password-reset links point to localhost on a server**: set
  `PUBLIC_URL=http://<server-address>` in the `.env` next to `docker-compose.yml`.

## 5. On a server (AWS / Azure)

The same files run unchanged on a Linux server with Docker: copy the project,
create `backend/.env`, set `PUBLIC_URL` (and a strong `POSTGRES_PASSWORD`) in
`.env`, then `docker compose up -d --build`. Use a server with at least 4 GB of
RAM for Whisper, and open the chosen port (8080 by default) in its firewall.
