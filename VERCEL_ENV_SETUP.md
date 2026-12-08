# ApplePai CRM — Vercel Deployment & Environment Setup Guide

**Target Architecture:**
- **Frontend:** Vite + React Single Page Application (SPA) on **Vercel**
- **Backend:** Spring Boot (Java 17) on a **Dedicated Container / PaaS** (e.g., Render, Railway, AWS ECS, Google Cloud Run)
- **Database:** Supabase PostgreSQL
- **Image & Media Storage:** Cloudinary

---

## 1. Architectural Reality & Deployment Verification

### Can the Frontend and Spring Boot Backend be deployed together in a single Vercel project?

> **No. A unified single-project deployment on Vercel is not supported for this architecture.**

- **Vercel Runtime Support:** Vercel is optimized for static sites, Node.js, Edge functions, and lightweight serverless runtimes. Vercel **does not provide a Java Virtual Machine (JVM) runtime** to compile or run Spring Boot applications (`mvnw` / `com.management.ManagementApplication`).
- **Existing Vercel Configuration:** The project's `code/vercel.json` is already configured specifically as a Vite frontend SPA build:
  ```json
  {
    "framework": "vite",
    "buildCommand": "npm --prefix frontend run build",
    "outputDirectory": "frontend/dist",
    "installCommand": "npm --prefix frontend install --include=dev",
    "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
  }
  ```
- **Recommended Dual-Host Architecture:**
  1. **Deploy Frontend to Vercel:** High-speed global Edge CDN, automatic Brotli compression, instant SSL, and preview deployments for the React SPA.
  2. **Deploy Backend to a Container/Java PaaS:** Host the Spring Boot REST API on **Render.com**, **Railway.app**, **AWS App Runner/ECS**, or **Google Cloud Run** using Java 17.

---

## 2. Environment Variable Inventory & Placement Matrix

### A. Frontend Variables — Vercel Project Settings Only
Add these variables to **Vercel Dashboard → Project Settings → Environment Variables**.

| Variable Name | Required? | Public / Secret | Description & Recommended Production Value |
| :--- | :---: | :---: | :--- |
| `VITE_SUPABASE_URL` | **Required** | Public | Your Supabase project URL (e.g., `https://fwpjqzoiaiwdhomsgcrm.supabase.co`). |
| `VITE_SUPABASE_ANON_KEY` | **Required** | Public | Supabase public anonymous key (`sb_publishable_...` or JWT). Safe for browser code with RLS enabled. |
| `VITE_API_URL` | **Required** | Public | Absolute base URL for the separately hosted Spring Boot API, for example `https://<your-backend-host>/api`. The checked-in Vercel configuration does not proxy `/api`. |
| `VITE_ENABLE_DEMO_AUTH` | **Required** | Public | **Must be `false` in production.** When `false`, all dev-only master credential auto-fills and mock logins are disabled. |
| `VITE_VAPID_PUBLIC_KEY` | Optional | Public | Web Push VAPID application server public key for browser push notifications (leave unset if unused). |
| `VITE_PUSH_BACKEND_URL` | Optional | Public | Custom endpoint for push notification subscriptions (defaults to `${VITE_API_URL}/push`). |
| `VITE_SUPABASE_PUSH_FUNCTION` | Optional | Public | Supabase Edge Function name for push triggers. |

> **Security Guardrail:**
> Any variable prefixed with `VITE_` is automatically compiled directly into the JavaScript bundles distributed to user browsers. **NEVER prefix database passwords, secret keys, or private tokens with `VITE_`.**

---

### B. Backend Variables — Backend Hosting Provider Only (Render / Railway / AWS / Docker)
Add these variables to your **Backend Service Settings** (e.g., Render Environment Settings).
**DO NOT ADD THESE TO VERCEL.**

| Variable Name | Required? | Public / Secret | Description |
| :--- | :---: | :---: | :--- |
| `SUPABASE_DB_URL` | **Required** | **Secret** | JDBC PostgreSQL connection string. Use Supabase pooler on port 6543: `jdbc:postgresql://<pooler-host>:6543/postgres?sslmode=require` |
| `SUPABASE_DB_USER` | **Required** | **Secret** | PostgreSQL user. Pooler format: `postgres.<project-ref>` |
| `SUPABASE_DB_PASSWORD` | **Required** | **CRITICAL SECRET** | Supabase database master password. |
| `SUPABASE_DB_DRIVER` | **Required** | Config | JDBC driver class name: `org.postgresql.Driver` |
| `SUPABASE_JWKS_URL` | **Required** | Public/Config | JWKS URL for JWT validation: `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` |
| `SUPABASE_JWT_ISSUER` | **Required** | Public/Config | Supabase Auth issuer URL: `https://<project-ref>.supabase.co/auth/v1` |
| `CLOUDINARY_CLOUD_NAME` | **Required** | Config | Cloudinary account cloud name. |
| `CLOUDINARY_API_KEY` | **Required** | **Secret** | Cloudinary API Key. |
| `CLOUDINARY_API_SECRET` | **Required** | **CRITICAL SECRET** | Cloudinary API Secret. Used exclusively by Spring Boot backend for secure uploads. |
| `APP_CORS_ALLOWED_ORIGINS` | **Required** | Config | Comma-separated list of allowed origins. Must include your Vercel URL (e.g., `https://your-applepai.vercel.app,http://localhost:3000`). |
| `SERVER_PORT` | Optional | Config | Port the backend listens on (Render/Railway automatically sets `PORT=8080`). |
| `FILE_UPLOAD_DIR` | Optional | Config | Fallback upload directory on the container filesystem (e.g., `/tmp/uploads`). |
| `MAIL_USERNAME` | Optional | **Secret** | SMTP username (e.g., Gmail address) if email sending is enabled. |
| `MAIL_PASSWORD` | Optional | **Secret** | SMTP app password if email sending is enabled. |
| `MAIL_FROM` | Optional | Config | Header `From:` email address (e.g., `noreply@yourdomain.com`). |

---

## 3. How to Configure Vercel

### Step-by-Step Vercel Setup

1. **Connect Repository to Vercel:**
   - Go to [Vercel Dashboard](https://vercel.com/dashboard) and click **Add New... → Project**.
   - Select your Git repository.
2. **Project Settings & Build Configuration:**
   - **Framework Preset:** `Vite`
   - **Root Directory:** If deploying from the repository root `code/`:
     - Keep Root Directory as `./` (or leave default).
     - **Build Command:** `npm --prefix frontend run build`
     - **Output Directory:** `frontend/dist`
     - **Install Command:** `npm --prefix frontend install --include=dev`
   - *Alternative:* If setting Root Directory to `frontend`:
     - **Build Command:** `npm run build`
     - **Output Directory:** `dist`
     - **Install Command:** `npm install`
   - **Node.js Version:** `18.x` or `20.x`
3. **Importing Environment Variables to Vercel:**
   - In your Vercel Project, go to **Settings → Environment Variables**.
   - Copy and paste the frontend variables from `.env.vercel.example` (Section 1):
     - `VITE_SUPABASE_URL`
     - `VITE_SUPABASE_ANON_KEY`
     - `VITE_API_URL`
     - `VITE_ENABLE_DEMO_AUTH` (set to `false`)
   - Select all environments: **Production**, **Preview**, and **Development**.
   - Click **Save**.

---

## 4. Connecting Vercel Frontend to the Spring Boot Backend

You have two clean options for API communication between Vercel and your backend:

### Option A: Reverse Proxy via Vercel Rewrites
This approach requires the real backend hostname to be added to `vercel.json` before
deployment. The repository intentionally does not contain a guessed hostname.

In `code/vercel.json`, update the rewrites to route `/api/*` to your backend URL:
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm --prefix frontend run build",
  "outputDirectory": "frontend/dist",
  "installCommand": "npm --prefix frontend install --include=dev",
  "rewrites": [
    {
      "source": "/api/(.*)",
      "destination": "https://your-backend-host.onrender.com/api/$1"
    },
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```
*Frontend configuration with Option A:*
`VITE_API_URL=/api`

### Option B: Direct Cross-Origin API Calls (current supported setup)
The frontend calls the backend host directly across domains:
- Set `VITE_API_URL=https://your-backend-host.onrender.com/api` on Vercel.
- On the backend, ensure `APP_CORS_ALLOWED_ORIGINS` includes your Vercel domain:
  `APP_CORS_ALLOWED_ORIGINS=https://your-applepai.vercel.app,http://localhost:3000`

---

## 5. Security & Git Audit

### Git Ignore Status
- `code/frontend/.gitignore` correctly ignores `frontend/.env` and `frontend/.env*.local`.
- `code/backend/.gitignore` correctly ignores `backend/.env`.
- **Recommendation:** Add a root `.gitignore` in the ApplePai project root with the following entries to prevent accidentally committing root-level `.env` files:
  ```gitignore
  .env
  .env.*
  !.env.vercel.example
  !.env.example
  ```

### Development-Only Variables (Do NOT add to Vercel)
The following variables in `code/frontend/.env.development.local` are strictly for local offline mock testing and **must never be added to Vercel**:
- `VITE_DEMO_ADMIN_PASSWORD`
- `VITE_DEMO_PRIYANKA_PASSWORD`
- `VITE_DEMO_RAHUL_PASSWORD`
- `VITE_DEMO_DEEPAK_PASSWORD`
- `VITE_DEMO_TOKEN_SIGNATURE`

### Obsolete / Conflicting Variables Identified
- `frontend/.env.local` contains `JWT_SECRET` and `NEXT_PUBLIC_API_URL`: These are leftover artifacts from an earlier Next.js/Express prototype and are not referenced by Vite or Spring Boot.
- `frontend/server.ts` references `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`: This is a standalone local Express utility script. The authoritative production backend is Spring Boot.
