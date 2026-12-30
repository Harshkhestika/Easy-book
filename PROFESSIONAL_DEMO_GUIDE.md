# EasyBooks Professional — Complete Demo & Testing Guide

> **Safety Notice:** All demo workspaces (`PRO-DEMO-*`), staff emails (`@easybooks.demo`), synthetic tax IDs (`DEMOPAN*`, `99DEMO*`), documents (`DEMO DATA — NOT A REAL FINANCIAL OR STATUTORY DOCUMENT`), and client portal accounts are isolated strictly for development and QA testing. Demo scripts refuse execution when `NODE_ENV=production` unless explicitly overridden.

---

## 1. Quick Commands (from `easybooks/backend`)

```bash
# Seed or idempotently verify all 3 workspaces, 11 staff + invite, 10 clients, FYs, balanced entries, docs & audits
npm run seed:pro-demo

# Run all 21 automated functional, mathematical, export, and security verification checks
npm run verify:pro-demo

# Safely remove ONLY the PRO-DEMO-* workspaces and their vault files (leaves ERP & real data untouched)
npm run cleanup:pro-demo

# Run Pro isolation test suite + full Business ERP regression suite
npm run test:pro
npm test
```

*(Alternative direct wrapper path supported: `node prisma/seed-professional-demo.js`)*

---

## 2. Demo Credentials (Password for All Active Demo Accounts: `Demo@12345`)

### Workspace A — CA Firm (`PRO-DEMO-CA-01`)
- **Organization:** Sharma & Associates Chartered Accountants
- **Login Page:** `/professional/login` (Dev Reference Page in dev builds: `/professional/demo-accounts`)

| Name | Email | Role | Accessible Clients & Role Scope |
|---|---|---|---|
| **Amit Sharma** | `ca.admin@easybooks.demo` | Workspace Owner | All 5 firm clients + full RBAC, publish, billing & portal admin |
| **Priya Verma** | `senior.ca@easybooks.demo` | Senior CA / Audit Manager | Sunrise, BlueSky, GreenLeaf, TechNova • Approve, review & manage audits |
| **Rohit Kumar** | `accountant1@easybooks.demo` | Audit Employee | Sunrise, BlueSky, TechNova • Financial entry, docs, WPs (No publish; blocked on GreenLeaf/Royal) |
| **Anjali Singh** | `accountant2@easybooks.demo` | Audit Employee | GreenLeaf, Royal Hospitality • Finance, docs, WPs (Blocked on Sunrise/BlueSky/TechNova) |
| **Karan Malhotra** | `reviewer@easybooks.demo` | Reviewer | Sunrise, TechNova • View & review only (Blocked from editing financials or publishing) |
| **Suspended Staff** | `suspended.staff@easybooks.demo` | Suspended (`isActive: false`) | Login rejected with HTTP `403` |

### Workspace B — Company Director (`PRO-DEMO-DIR-02`)
- **Organization:** Horizon Technologies Private Limited
- `director@easybooks.demo` (**Rahul Mehta**, Workspace Owner) — Both Horizon entities
- `finance.manager@easybooks.demo` (**Sneha Kapoor**, Custom `Finance Manager` role) — Both Horizon entities
- `finance.employee@easybooks.demo` (**Vikram Jain**, Employee) — Assigned only to *Horizon Retail Division*

### Workspace C — Financial Consultant (`PRO-DEMO-CON-03`)
- **Organization:** Gupta Financial Consultancy
- `consultant@easybooks.demo` (**Neha Gupta**, Workspace Owner) — All 3 clients
- `junior.consultant@easybooks.demo` (**Pooja Arora**, Employee) — Assigned to *Gupta Electricals* & *CityMart Distributors* (blocked from *Urban Build Projects*)

---

## 3. Seeded Demo Clients (10 Isolated Workspaces)

1. `DEMO-CL-001` **Sunrise Retail Private Limited** (Retail • FY `2024-25`, `2025-26`, `2026-27`) — Client Portal: `sunrise.client@easybooks.demo` (`DEMO-SUNRISE-PORTAL`, upload enabled)
2. `DEMO-CL-002` **BlueSky Manufacturing Private Limited** (Manufacturing • FY `2024-25`, `2025-26`) — Client Portal: `bluesky.client@easybooks.demo` (`DEMO-BLUESKY-PORTAL`, strict read-only)
3. `DEMO-CL-003` **GreenLeaf Traders** (Wholesale • FY `2025-26`, `2026-27`) — Client Portal: `greenleaf.client@easybooks.demo` (`DEMO-GREENLEAF-PORTAL`, upload enabled)
4. `DEMO-CL-004` **Royal Hospitality LLP** (Hospitality • FY `2025-26`)
5. `DEMO-CL-005` **TechNova Solutions Private Limited** (IT Services • FY `2024-25`, `2025-26`, `2026-27`)
6. `DEMO-CL-006` **Horizon Technologies Private Limited** (Software & IT • FY `2025-26`, `2026-27`) — Client Portal: `horizon.client@easybooks.demo` (`DEMO-HORIZON-PORTAL`, strict read-only)
7. `DEMO-CL-007` **Horizon Retail Division** (Retail • FY `2025-26`)
8. `DEMO-CL-008` **Gupta Electricals** (Electrical Trading • FY `2025-26`, `2026-27`) — Client Portal: `gupta.client@easybooks.demo` (`DEMO-GUPTA-PORTAL`, upload enabled)
9. `DEMO-CL-009` **CityMart Distributors** (Distribution • FY `2025-26`)
10. `DEMO-CL-010` **Urban Build Projects** (Construction • FY `2025-26`)

Security test portal records on Sunrise Retail:
- **Revoked Login:** `revoked.client@easybooks.demo` (`isEnabled: false`, returns `403`)
- **Expired Invitation Token:** `expired-demo-invite-token-2026` (returns `410`)

---

## 4. Walkthrough Verification Steps
1. Open `http://localhost:5175/professional/login` and sign in as `ca.admin@easybooks.demo` / `Demo@12345`.
2. Inspect the Dashboard KPIs, Monthly Revenue/Expense chart, Client Portfolio pie chart, Audit Review Queue, and Team Productivity table.
3. Open **Sunrise Retail Private Limited** (`DEMO-CL-001`):
   - Switch Financial Years (`2024-25`, `2025-26`, `2026-27`).
   - Browse **Folders & Docs**: inspect nested FY folders, download/preview generated PDF/XLSX/CSV files, create/rename/archive a folder, and run **ZIP All**.
   - Browse **Financials & Tax**: verify Trial Balance / P&L / Balance Sheet equilibrium, test CSV bulk import, run **Suggest Book Matches** in Bank Reconciliation, and inspect GST/TDS registers.
   - Browse **Audit Workspace**: view 15-category checklists, `WP-001..WP-005`, observations, client queries, and click **Run Risk & Anomaly Scan**.
   - Browse **Reports & Sharing**: generate Cash Flow, Trial Balance, P&L, Balance Sheet, Audit Progress, Working Paper Index, GST/TDS summaries, and download PDF / Excel / CSV.
4. Open `http://localhost:5175/client-portal/login` and sign in as `sunrise.client@easybooks.demo` / `Demo@12345` to verify strict read-only access, PDF downloads, query reply, hidden draft reports/restricted working papers, and upload blocking on `bluesky.client@easybooks.demo`.
