# EasyBooks Software Requirements Specification (SRS)

## User Roles & Isolation
- **Company Owner (`OWNER`)**: Full company-wide authority across branches, staff approvals, RBAC matrix, GST/Tax ledgers, settlements, transfers, analytics, and audit logs.
- **Employee / Accountant (`EMPLOYEE` / `ACCOUNTANT`)**: Strictly locked to `UserBranchAssignment` (`isCurrent = true`) and granular backend RBAC permissions seeded in `Permission` (13 permissions). Requires Owner approval before UID generation and login activation.

## Core Functional Modules
1. **Authentication & Security**: bcrypt password hashing, JWT access/refresh rotation, `tokenVersion` revocation, login attempt auditing (`LoginHistory`), password reset/change, and force-reset support.
2. **Inventory & Transfers**: `BranchInventory` weighted-average costing, idempotent `StockMovement` logs, negative stock guards (`company.allowNegativeStock`), and multi-step `StockTransfer`.
3. **GST Billing & Purchases**: Customer/Supplier ledgers, B2B/B2C GST invoices, Sales Returns (`CREDIT_NOTE`), Purchase Bills (`Input CGST/SGST/IGST`), and Purchase Returns (`DEBIT_NOTE`).
4. **Accounting & Reporting**: Double-entry `Voucher` engine, Trial Balance, Trading & Profit/Loss with reconstructed Opening/Closing stock COGS, Balance Sheet Snapshot, Excel/PDF export.
5. **Monitoring**: Real-time Socket.IO room notifications (`company:<id>`, `branch:<id>`, `user:<id>`) and immutable `AuditLog`.
