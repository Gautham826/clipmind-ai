# Putting ClipMind AI online (free)

| Part | Where | Free plan |
|---|---|---|
| Database | **Neon** (neon.tech) | PostgreSQL |
| Backend (FastAPI) | **Render** (render.com) | 512 MB, sleeps after 15 min idle |
| Website (React) | **Vercel** (vercel.com) | Static site |
| Speech-to-text + AI | **Groq** | Your existing `GROQ_API_KEY` |

Render's free server is too small for the local Whisper model, so the online
version sends speech-to-text to Groq's hosted Whisper (`TRANSCRIBE_WITH=groq`,
already set in `render.yaml`). Your laptop and Docker setup keep using local
Whisper.

Do the steps in this order: **Neon → Render → Vercel → back to Render**.
Before you start, push the latest code to GitHub.

---

## 1. Neon: create the database

1. Go to **neon.tech**, sign up with GitHub.
2. **Create project**: name `clipmind`, pick the region closest to you
   (e.g. *AWS Asia Pacific (Singapore)*), Postgres version: default.
3. On the project dashboard click **Connect**.
4. Copy the **connection string**. It looks like:
   ```
   postgresql://neondb_owner:xxxx@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```
   Keep it private: it contains the database password.

The tables are created automatically the first time the backend starts.

## 2. Render: run the backend

1. Go to **render.com**, sign up with GitHub.
2. Click **New** → **Blueprint**, pick the `clipmind-ai` repository, then **Connect**.
   Render finds `render.yaml` and shows one service, `clipmind-api` (Free).
3. Fill in the values it asks for:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the Neon connection string from step 1 |
   | `GROQ_API_KEY` | your Groq key (`gsk_...`) |
   | `FRONTEND_ORIGIN` | `http://localhost:5173` for now (you change it in step 4) |

4. Click **Apply** (or **Deploy Blueprint**). The first build takes about 5 minutes.
5. When it says **Live**, copy the address at the top, e.g.
   `https://clipmind-api.onrender.com`. Open
   `https://clipmind-api.onrender.com/api/health` in the browser: it should show
   `{"status":"ok"}` (or similar).

In **Logs** you should see lines like
`ClipMind: demo account creator@clipmind.demo: created`.

**If Blueprint isn't offered:** New → **Web Service** → pick the repo →
Language **Docker** → *Dockerfile Path* `backend/Dockerfile.render` →
*Docker Build Context Directory* `backend` → Instance type **Free** → add the
environment variables from `render.yaml` by hand (and a long random `SECRET_KEY`).

## 3. Vercel: put the website online

1. Go to **vercel.com**, sign up with GitHub.
2. **Add New…** → **Project** → **Import** the `clipmind-ai` repository.
3. **Root Directory**: click *Edit* and choose `frontend`. Framework: **Vite** (detected).
4. Open **Environment Variables** and add:

   | Key | Value |
   |---|---|
   | `VITE_API_URL` | your Render address, e.g. `https://clipmind-api.onrender.com` (no `/` at the end) |
   | `VITE_DEMO_PASSWORD` | `ClipMind@Demo1` (shows the one-click demo buttons on the login page) |

5. Click **Deploy**. After about a minute you get an address such as
   `https://clipmind-ai.vercel.app`. Copy it.

## 4. Render again: allow the website to call the API

1. Render → `clipmind-api` → **Environment**.
2. Change `FRONTEND_ORIGIN` to your Vercel address, e.g. `https://clipmind-ai.vercel.app`
   (no `/` at the end). Several addresses can be separated by commas.
3. **Save Changes**. Render restarts the backend (about a minute).

## 5. Try it

Open your Vercel address. The first visit can take up to a minute while the
free Render server wakes up; the page says *"Waking up the server…"*.
Click **Educator** under *Or try a demo account*, upload a short video, and
check that the summary, key moments and quiz work.

Demo accounts (public, safe to put in the README), all with password `ClipMind@Demo1`:

| Role | Email |
|---|---|
| Content Creator | `creator@clipmind.demo` |
| Educator | `educator@clipmind.demo` |
| Learner | `learner@clipmind.demo` |
| Administrator (view-only) | `admin@clipmind.demo` |

Demo accounts can't change their password or email, sign everyone out, or
delete accounts, videos, quizzes or shares, and they're reset every time the
server starts, so the next visitor can always log in. The demo admin can open
every admin page but can't change anything.

## 6. Your own full admin account (optional)

1. On your website, click **Create one** and register with your own email.
2. Render → `clipmind-api` → **Environment** → **Add Environment Variable**:
   key `ADMIN_EMAILS`, value your email (several: separate with commas).
3. **Save Changes**. After the restart (about a minute) sign out and in again:
   your account now opens the full admin console.

## 7. Make the demo look good (recommended)

Visitors see what's already in the demo accounts, so add one good example:

1. Sign in as **Educator** and upload a clean 2–3 minute video (a short talk or
   tutorial).
2. When it's **Completed**, click **Make a quiz** → **Publish**.
3. Click **Share** and share it with `learner@clipmind.demo`.

Now the Learner demo has a video and a quiz waiting, and the Admin demo shows
real activity. (Demo accounts can't delete it, so it stays.)

---

## Good to know (free plans)

- **Sleeping:** Render's free backend sleeps after 15 minutes without visitors;
  the next visit wakes it in up to a minute.
- **Uploaded video files are temporary** on Render's free plan: they disappear
  when the server restarts. Transcripts, summaries, key moments and quizzes are
  stored in Neon and stay. YouTube videos keep playing through YouTube's player.
- **YouTube links online:** YouTube blocks video downloads from cloud servers
  ("confirm you're not a bot"), so `render.yaml` turns direct downloads off
  (`YOUTUBE_IMPORT=false`). To accept YouTube links anyway, get a free key at
  **dash.supadata.ai** (100 videos a month, no card) and add it on Render →
  `clipmind-api` → **Environment** → `SUPADATA_API_KEY`. Transcripts then come
  from Supadata; the video plays through YouTube's player. Without the key the
  upload page shows only file upload. YouTube always works on your laptop and
  in Docker.
- **Updates:** push to GitHub and both Render and Vercel redeploy automatically.
- **Changing the Groq key:** Render → Environment → `GROQ_API_KEY` → Save.
