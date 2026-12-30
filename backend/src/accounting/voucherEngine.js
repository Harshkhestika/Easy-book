import Decimal from 'decimal.js';
import { AppError } from '../middleware/errorHandler.js';
import { nextCompanySeq } from '../utils/idGenerator.js';

const VOUCHER_PREFIX = {
  SALES: 'SAL',
  PURCHASE: 'PUR',
  RECEIPT: 'REC',
  PAYMENT: 'PAY',
  CONTRA: 'CNT',
  JOURNAL: 'JRN',
  CREDIT_NOTE: 'CN',
  DEBIT_NOTE: 'DN'
};

export async function postDoubleEntryVoucher(tx, {
  companyId,
  branchId,
  financialYearId,
  type,
  date = new Date(),
  narration,
  createdByUid,
  entries,
  reversesVoucherId = null
}) {
  if (!entries || entries.length < 2) {
    throw new AppError('Double-entry rule violated: at least 2 entries required.', 400, 'ACCOUNTING_RULE_ERROR');
  }

  let totalDr = new Decimal(0);
  let totalCr = new Decimal(0);

  for (const e of entries) {
    const dr = new Decimal(e.debit || 0);
    const cr = new Decimal(e.credit || 0);
    if ((dr.gt(0) && cr.gt(0)) || (dr.eq(0) && cr.eq(0))) {
      throw new AppError('Each voucher line must have either debit > 0 OR credit > 0.', 400, 'ACCOUNTING_RULE_ERROR');
    }
    totalDr = totalDr.plus(dr);
    totalCr = totalCr.plus(cr);
  }

  if (!totalDr.equals(totalCr) || totalDr.lte(0)) {
    throw new AppError(`Imbalanced voucher: Debit=${totalDr.toFixed(2)}, Credit=${totalCr.toFixed(2)}`, 400, 'IMBALANCED_VOUCHER');
  }

  const seq = await nextCompanySeq(tx, companyId, `VOUCHER_${type}`);
  const voucherNo = `${VOUCHER_PREFIX[type] || 'VCH'}-${String(seq).padStart(5, '0')}`;

  return tx.voucher.create({
    data: {
      companyId,
      branchId,
      financialYearId,
      type,
      voucherNo,
      date,
      narration,
      status: 'POSTED',
      reversesVoucherId,
      createdByUid,
      postedAt: new Date(),
      entries: {
        create: entries.map((e) => ({
          companyId,
          branchId,
          ledgerId: e.ledgerId,
          debit: new Decimal(e.debit || 0).toFixed(2),
          credit: new Decimal(e.credit || 0).toFixed(2)
        }))
      }
    },
    include: { entries: true }
  });
}

export async function reversePostedVoucherTx(tx, { companyId, voucherId, actorUid, reason }) {
  const original = await tx.voucher.findFirst({
    where: { id: voucherId, companyId },
    include: { entries: true }
  });

  if (!original) throw new AppError('Voucher not found', 404, 'VOUCHER_NOT_FOUND');
  if (original.status !== 'POSTED') {
    throw new AppError('Only POSTED vouchers can be reversed', 400, 'INVALID_VOUCHER_STATUS');
  }

  await tx.voucher.update({
    where: { id: original.id },
    data: { status: 'REVERSED' }
  });

  const reversedEntries = original.entries.map((e) => ({
    ledgerId: e.ledgerId,
    debit: e.credit,
    credit: e.debit
  }));

  return postDoubleEntryVoucher(tx, {
    companyId,
    branchId: original.branchId,
    financialYearId: original.financialYearId,
    type: original.type,
    narration: `Reversal of ${original.voucherNo}${reason ? `: ${reason}` : ''}`,
    createdByUid: actorUid,
    entries: reversedEntries,
    reversesVoucherId: original.id
  });
}
