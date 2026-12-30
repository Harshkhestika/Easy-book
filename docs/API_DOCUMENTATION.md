# EasyBooks API Documentation

- **Swagger UI**: `http://localhost:4002/api/v1/docs`
- **OpenAPI 3.0.3 JSON**: `http://localhost:4002/api/v1/docs.json`

## Route Prefix Groups (`/api/v1`)
- `/health` — API & PostgreSQL connectivity health check
- `/auth` — Owner/Employee auth, refresh rotation, password management, registration approvals
- `/company` — Company settings & logo upload (`OWNER`)
- `/branches` — Branch CRUD, soft activation/deactivation, employee assignment
- `/staff` — Staff directory, UID lookup, RBAC permission matrix, password reset
- `/analytics` — Power BI company & branch dashboard metrics
- `/products` & `/inventory` — Master catalog, branch availability, stock inward, stock adjustments, movement ledger
- `/billing` — Customers, GST invoices, PDF (A4/Thermal), confirmation, cancellations & Credit Note returns
- `/purchases` — Suppliers, GST purchases, Input ITC, Debit Note returns
- `/transfers` — Inter-branch transfers (`REQUESTED` → `IN_TRANSIT` → `RECEIVED` / `CANCELLED`)
- `/accounting` — GST reconciliation, Chart of Accounts, Trial Balance, Vouchers, Receivables/Payables settlement, Cashbook
- `/reports` — P&L, Balance Sheet, ExcelJS `.xlsx` and PDFKit `.pdf` exports
- `/monitoring` — Real-time notifications, audit logs, operational activity & login security history
