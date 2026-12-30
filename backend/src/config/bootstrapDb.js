import { execSync } from 'node:child_process';
import path from 'node:path';
import { prisma } from './prisma.js';
import { seedSystemCatalogue } from '../../prisma/seed.js';
import { ensurePlatformSeeded } from '../modules/super-admin/superAdmin.seed.js';
import { seedProfessionalDemo } from '../../scripts/seed-professional-demo.js';
import { seedQuickBillingDemo } from '../../scripts/seed-quick-billing-demo.js';

const VOUCHER_TRIGGER_STATEMENTS = [
  `CREATE OR REPLACE FUNCTION eb_enforce_voucher_balance()
RETURNS TRIGGER AS $$
DECLARE
  total_dr NUMERIC(18,2);
  total_cr NUMERIC(18,2);
  entry_cnt INT;
BEGIN
  IF NEW.status = 'POSTED' THEN
    SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
    INTO total_dr, total_cr, entry_cnt
    FROM "VoucherEntry"
    WHERE "voucherId" = NEW.id;

    IF entry_cnt < 2 THEN
      RAISE EXCEPTION 'Posted voucher % must have at least 2 entries', NEW.id;
    END IF;

    IF total_dr <> total_cr OR total_dr <= 0 THEN
      RAISE EXCEPTION 'Accounting imbalance on voucher %: Debit=% Credit=%', NEW.id, total_dr, total_cr;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;`,
  `DROP TRIGGER IF EXISTS trg_eb_voucher_balance ON "Voucher";`,
  `CREATE CONSTRAINT TRIGGER trg_eb_voucher_balance
AFTER INSERT OR UPDATE ON "Voucher"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION eb_enforce_voucher_balance();`,
  `CREATE OR REPLACE FUNCTION eb_prevent_posted_voucher_edit()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.status = 'POSTED' THEN
    RAISE EXCEPTION 'Posted voucher % cannot be deleted. Create a reversal voucher instead.', OLD.id;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'POSTED' AND NEW.status <> 'REVERSED' THEN
    RAISE EXCEPTION 'Posted voucher % is immutable. Create a reversal voucher instead.', OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;`,
  `DROP TRIGGER IF EXISTS trg_eb_voucher_immutable ON "Voucher";`,
  `CREATE TRIGGER trg_eb_voucher_immutable
BEFORE UPDATE OR DELETE ON "Voucher"
FOR EACH ROW EXECUTE FUNCTION eb_prevent_posted_voucher_edit();`
];

async function hasCoreSchemaTables() {
  try {
    const rows = await prisma.$queryRawUnsafe(`
      SELECT
        to_regclass('public."PlatformPortal"')::text AS t1,
        to_regclass('public."ProUser"')::text AS t2,
        to_regclass('public."BillingBusiness"')::text AS t3,
        to_regclass('public."PlatformEmployeePortalAccess"')::text AS t4
    `);
    const r = rows?.[0] || {};
    return Boolean(r.t1 && r.t2 && r.t3 && r.t4);
  } catch {
    return false;
  }
}

async function ensureAccountingTriggers() {
  try {
    const existing = await prisma.$queryRawUnsafe(
      `SELECT tgname FROM pg_trigger WHERE tgname = 'trg_eb_voucher_balance' LIMIT 1`
    );
    if (Array.isArray(existing) && existing.length > 0) return;
    for (const stmt of VOUCHER_TRIGGER_STATEMENTS) {
      await prisma.$executeRawUnsafe(stmt);
    }
    console.log('[Bootstrap] Installed PostgreSQL voucher balance & immutability triggers.');
  } catch (err) {
    console.warn('[Bootstrap] Skipping trigger install:', err.message);
  }
}

export async function ensureDatabaseBootstrap() {
  const schemaReady = await hasCoreSchemaTables();
  if (!schemaReady) {
    console.log('[Bootstrap] Missing tables detected — running npx prisma db push --skip-generate...');
    execSync('npx prisma db push --skip-generate', {
      cwd: path.resolve(process.cwd()),
      stdio: 'inherit'
    });
  }

  await ensureAccountingTriggers();

  const permCount = await prisma.permission.count();
  if (permCount === 0) {
    await seedSystemCatalogue();
  }

  await ensurePlatformSeeded();

  if (process.env.SEED_DEMO_ON_EMPTY !== 'false') {
    try {
      const proWsCount = await prisma.proWorkspace.count();
      if (proWsCount === 0) {
        console.log('[Bootstrap] Fresh database detected — seeding Professional demo workspaces...');
        await seedProfessionalDemo();
      }
    } catch (err) {
      console.error('[Bootstrap] Professional demo auto-seed skipped:', err.message);
    }

    try {
      const qbCount = await prisma.quickBillingProfile.count();
      if (qbCount === 0) {
        console.log('[Bootstrap] Fresh database detected — seeding Quick Billing demo profile...');
        await seedQuickBillingDemo({ disconnectOnFinish: false });
      }
    } catch (err) {
      console.error('[Bootstrap] Quick Billing demo auto-seed skipped:', err.message);
    }
  }
}
