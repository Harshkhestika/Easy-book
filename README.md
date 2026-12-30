# EasyBooks — Smart Multi-Branch Business Management System

Production-grade Indian multi-branch business management, GST billing, inventory control, double-entry accounting, and Power BI-style analytics platform built with **React + Vite + Tailwind CSS**, **Node.js + Express + Socket.IO**, and **PostgreSQL + Prisma ORM**.

## Architecture & Key Capabilities
- **Multi-Branch Isolation & RBAC**: One company (`COM-YYYY-XXXX`) manages unlimited branches (`BR-XXX`). Owners oversee company-wide and branch-specific data; approved employees (`EMP-XXXX`) are strictly branch-scoped and gated by backend permission middleware.
- **Double-Entry Accounting Engine**: PostgreSQL triggers (`trg_eb_voucher_balance`, `trg_eb_voucher_immutable`) enforce balanced debit/credit entries and immutable posted vouchers across Sales, Purchases, Credit/Debit Notes, Receipts, Payments, Contra, and Journal vouchers.
- **Indian GST Billing & Input ITC**: Automatic intra-state (`CGST + SGST`) vs. inter-state (`IGST`) computation, tax-inclusive/exclusive pricing, PDFKit A4 & 80mm Thermal invoice PDFs, and GSTR-style Output vs. Input ITC reconciliation.
- **Inventory & Inter-Branch Transfers**: Weighted-average costing, idempotent Stock Inward with receipt upload, negative-stock protection, authorized adjustments, and `REQUESTED → IN_TRANSIT → RECEIVED` stock transfers.
- **Power BI Analytics & Exports**: Period-accurate Trading & P&L (`Opening Stock + Purchases - Closing Stock = COGS`), Balance Sheet snapshot, Recharts visualizations, and ExcelJS (`.xlsx`) + PDFKit (`.pdf`) downloads.
- **Real-Time Sync & Audit Trail**: Authenticated Socket.IO updates, real-time Notification Center, immutable `AuditLog`, operational `ActivityLog`, and `LoginHistory`.

## Local Setup

### 1. Database (PostgreSQL)
Either use local PostgreSQL 16/18 or start via Docker:
```bash
cd easybooks
docker compose up -d
```

### 2. Backend
```bash
cd easybooks/backend
cp .env.example .env
npm install
npx prisma generate
npx prisma db push
psql "$DATABASE_URL" -f prisma/sql/triggers.sql
npm run prisma:seed
npm start
```

### 3. Frontend
```bash
cd easybooks/frontend
cp .env.example .env
npm install
npm run dev
```

## Endpoints & Verification
- **Frontend UI**: `http://localhost:5175`
- **API Health**: `http://localhost:4002/api/v1/health`
- **Swagger UI**: `http://localhost:4002/api/v1/docs`
- **OpenAPI JSON**: `http://localhost:4002/api/v1/docs.json`
- **Run Full E2E Integration Suite** (with backend & PostgreSQL running):
  ```bash
  cd easybooks/backend && npm test
  ```
