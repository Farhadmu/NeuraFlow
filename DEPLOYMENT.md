# Deployment Guide — Supabase PostgreSQL + Render + Vercel (`DEPLOYMENT.md`)

## Architecture Overview

- **Database**: Supabase PostgreSQL (persistent hosted Postgres with SSL; no SQLite or ephemeral disk dependency in production)
- **Backend + AI/ML**: Render Web Service (Python FastAPI + Uvicorn + Alembic)
- **Frontend UI**: Vercel (Next.js App Router)

---

## Step 1: Provision Supabase PostgreSQL

1. Create a project at [supabase.com](https://supabase.com).
2. Go to **Project Settings → Database → Connection string (URI)** (Transaction or Session pooler, or Direct connection).
3. Copy the PostgreSQL URI and ensure `?sslmode=require` is appended:
   ```text
   postgresql://postgres.<project-ref>:<DB_PASSWORD>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require
   ```

---

## Step 2: Deploy FastAPI Backend to Render

A `render.yaml` Blueprint is included at the repository root.

1. Push this repository to GitHub (never commit `.env` files).
2. In [Render Dashboard](https://dashboard.render.com), click **New → Blueprint** (or **New → Web Service**) and connect your GitHub repo.
3. Configure Build & Start Commands (automatically read from `render.yaml`):
   - **Build Command**: `pip install -r backend/requirements.txt`
   - **Start Command**: `cd backend && alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path**: `/health`
4. Set the following **Render Environment Variables**:

| Variable | Value |
|----------|-------|
| `APP_ENV` | `production` |
| `PYTHON_VERSION` | `3.12.7` |
| `DATABASE_URL` | Your Supabase PostgreSQL URI (`postgresql://...?sslmode=require`) |
| `ALLOW_SQLITE_FALLBACK` | `false` |
| `CORS_ORIGINS` | Your Vercel frontend URL, e.g. `https://neuraflow-command.vercel.app` |
| `DATA_PACK_DIR` | `../Data_Pack/Data_Pack` |
| `OPERATIONAL_CLOCK_UTC` | `2025-12-01T18:30:00Z` |

5. Once deployed, verify:
   - `https://<your-render-service>.onrender.com/health` returns `{"status":"ok","database":{"connected":true,...}}`
   - `https://<your-render-service>.onrender.com/api/v1/prioritization/queue` returns the 8 ranked DMAs.

---

## Step 3: Deploy Next.js Frontend to Vercel

1. In [Vercel Dashboard](https://vercel.com), click **Add New → Project** and select the same GitHub repository.
2. Set **Root Directory** to `frontend`.
3. Set the **Vercel Environment Variable**:

| Variable | Value |
|----------|-------|
| `NEXT_PUBLIC_API_BASE_URL` | Your live Render backend URL, e.g. `https://neuraflow-api.onrender.com` (no trailing slash) |

4. Click **Deploy**.
5. After Vercel provides your live domain (`https://your-app.vercel.app`), update `CORS_ORIGINS` on Render to include that exact `https://...vercel.app` URL (and redeploy/restart Render if needed).

---

## Step 4: Verify Production End-to-End

1. Open your Vercel URL and confirm the top status bar shows **SYSTEM LIVE** and **DB Connected**.
2. Visit `/scenarios` and test **Replay Scenario B**, **Replay Scenario C**, and **Reset Baseline**.
3. Visit `/system` and click **Run Offline Validation** to verify baseline + holdout metrics.
