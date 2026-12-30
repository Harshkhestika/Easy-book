# BillMaster (EasyBooks) — Render & Netlify Deployment Guide

## 1. Entry Structure (`frontend/index.html`)
- Vite entry HTML remains directly at **`frontend/index.html`** (`<script type="module" src="/src/main.jsx"></script>`).
- Root directories:
  - `frontend/` — React + Vite + Tailwind CSS SPA
  - `backend/` — Node.js + Express + Prisma + Socket.IO REST API
  - `shared/` — Shared portal constants across frontend & backend
  - `docs/` — Architecture, API & deployment documentation

## 2. Netlify Frontend Static Site (`netlify.toml` & `frontend/public/_redirects`)
- **Base directory:** `frontend`
- **Build command:** `npm run build`
- **Publish directory:** `dist`
- **SPA Redirects:** Configured via both `frontend/public/_redirects` (`/* /index.html 200`) and `netlify.toml` so deep React Router URLs (`/super-admin/dashboard`, `/quick-billing/bills`, `/professional/clients`) work cleanly on browser refresh.
- **Required Environment Variables:**
  - `VITE_API_URL=https://<your-render-backend>.onrender.com/api/v1`
  - `VITE_SOCKET_URL=https://<your-render-backend>.onrender.com`

## 3. Render Backend Web Service (`render.yaml`)
- **Root directory:** `backend`
- **Build command:** `npm install && npx prisma generate && npx prisma db push`
- **Start command:** `npm start`
- **Health check path:** `/api/v1/health`
- **Required Environment Variables:**
  - `NODE_ENV=production`
  - `PORT=10000`
  - `CLIENT_URL=https://<your-netlify-site>.netlify.app`
  - `DATABASE_URL=<Render PostgreSQL Connection String>`
  - `JWT_ACCESS_SECRET=<64+ char random secret>`
  - `JWT_REFRESH_SECRET=<64+ char random secret>`
  - `SUPER_ADMIN_EMAIL=admin@billmaster.in`
  - `SUPER_ADMIN_PASSWORD=<strong production password>`
  - Optional Cloud/Object Storage vars (`S3_BUCKET`, `S3_ENDPOINT`, `PRO_VAULT_DIR`, etc.)

> **Storage Note for Render Production:** Local container filesystem resets on redeploys; attach a Render Persistent Disk or configure external object storage (`S3`/R2) for permanent user PDFs, logos, and backups.
