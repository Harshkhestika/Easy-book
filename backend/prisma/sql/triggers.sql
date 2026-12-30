-- Enforce exact Debit = Credit balance on POSTED Vouchers
CREATE OR REPLACE FUNCTION eb_enforce_voucher_balance()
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
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eb_voucher_balance ON "Voucher";
CREATE CONSTRAINT TRIGGER trg_eb_voucher_balance
AFTER INSERT OR UPDATE ON "Voucher"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION eb_enforce_voucher_balance();

-- Enforce immutability on POSTED Vouchers (only transition POSTED -> REVERSED allowed)
CREATE OR REPLACE FUNCTION eb_prevent_posted_voucher_edit()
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
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eb_voucher_immutable ON "Voucher";
CREATE TRIGGER trg_eb_voucher_immutable
BEFORE UPDATE OR DELETE ON "Voucher"
FOR EACH ROW EXECUTE FUNCTION eb_prevent_posted_voucher_edit();
