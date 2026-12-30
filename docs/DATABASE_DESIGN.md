# EasyBooks Database Design

- **Database Engine**: PostgreSQL 16+ managed via Prisma ORM (`easybooks/backend/prisma/schema.prisma`, 40 models).
- **Monetary Precision**: All financial columns use `DECIMAL(18, 2)`; stock quantities use `DECIMAL(18, 3)`.
- **Sequence Integrity**: Concurrency-safe PostgreSQL atomic upserts in `GlobalSequence` and `IdSequence` generate non-reusable IDs (`COM-YYYY-XXXX`, `OWN-XXXX`, `EMP-XXXX`, `ACC-XXXX`, `BR-XXX`, `CUS-XXXX`, `SUP-XXXX`, `TRF-XXXXX`, `SAL-XXXXX`, `PUR-XXXXX`, `REC-XXXXX`, `PAY-XXXXX`, `CN-XXXXX`, `DN-XXXXX`).
- **Database Triggers** (`easybooks/backend/prisma/sql/triggers.sql`):
  - `trg_eb_voucher_balance`: Constraint trigger guaranteeing `SUM(debit) = SUM(credit) > 0` on every posted voucher.
  - `trg_eb_voucher_immutable`: Blocks mutation of `POSTED` voucher entries and restricts voucher updates to controlled status transitions (`POSTED` → `REVERSED`).
