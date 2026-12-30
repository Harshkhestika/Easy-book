import express from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { assertProClientAccess, authenticatePro, requireProPermission } from '../../middleware/proAuth.js';
import { computeClientFinancialAnalytics } from './proAccountingEngine.js';
import { sendTableExport } from './proExportHelper.js';
import { logProActivity } from './proPermissions.js';

export { computeClientFinancialAnalytics };

const router = express.Router();
router.use(authenticatePro);

const ALL_ENTRY_TYPES = [
  'SALES_REVENUE', 'PURCHASE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE',
  'FIXED_ASSET', 'LIABILITY', 'LOAN', 'CAPITAL', 'BANK_TXN',
  'CASH_TXN', 'RECEIVABLE', 'PAYABLE', 'INVENTORY', 'TAX_PAYMENT',
  'PAYROLL', 'JOURNAL_ENTRY', 'ADJUSTMENT', 'DEBIT_NOTE', 'CREDIT_NOTE', 'OPENING_BALANCE'
];

function buildFinancialWhere(req, clientId) {
  const {
    financialYearId, entryType, accountHead, counterparty,
    dateFrom, dateTo, amountMin, amountMax, dcMode, status, search
  } = req.query;

  const where = {
    workspaceId: req.proWorkspaceId,
    clientId,
    ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
    ...(entryType && entryType !== 'ALL' ? { entryType: String(entryType) } : {}),
    ...(accountHead && accountHead !== 'ALL' ? { accountHead: { contains: String(accountHead), mode: 'insensitive' } } : {}),
    ...(counterparty ? { counterparty: { contains: String(counterparty), mode: 'insensitive' } } : {}),
    ...(status && status !== 'ALL' ? { status: String(status) } : {})
  };

  if (dateFrom || dateTo) {
    where.entryDate = {};
    if (dateFrom) where.entryDate.gte = new Date(String(dateFrom));
    if (dateTo) {
      const end = new Date(String(dateTo));
      end.setUTCHours(23, 59, 59, 999);
      where.entryDate.lte = end;
    }
  }

  const andClauses = [];
  if (search) {
    const q = String(search).trim();
    andClauses.push({
      OR: [
        { entryNo: { contains: q, mode: 'insensitive' } },
        { accountHead: { contains: q, mode: 'insensitive' } },
        { counterparty: { contains: q, mode: 'insensitive' } },
        { invoiceRef: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } }
      ]
    });
  }
  if (dcMode === 'DEBIT') andClauses.push({ debitAmount: { gt: 0 } });
  if (dcMode === 'CREDIT') andClauses.push({ creditAmount: { gt: 0 } });

  if (amountMin !== undefined && amountMin !== '') {
    const min = Number(amountMin);
    if (!Number.isNaN(min)) {
      andClauses.push({ OR: [{ debitAmount: { gte: min } }, { creditAmount: { gte: min } }] });
    }
  }
  if (amountMax !== undefined && amountMax !== '') {
    const max = Number(amountMax);
    if (!Number.isNaN(max)) {
      andClauses.push({
        AND: [
          { OR: [{ debitAmount: { lte: max } }, { debitAmount: 0 }] },
          { OR: [{ creditAmount: { lte: max } }, { creditAmount: 0 }] }
        ]
      });
    }
  }

  if (andClauses.length) where.AND = andClauses;
  return where;
}

// ============================================================================
// 1. FINANCIAL ENTRIES LIST (FILTERING, SORTING, PAGINATION) & EXPORTS
// ============================================================================
router.get('/clients/:clientId/financial-records', requireProPermission('pro.finance.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId, 'canViewFinancials');
    const where = buildFinancialWhere(req, req.params.clientId);
    const sortBy = ['entryDate', 'entryNo', 'accountHead', 'debitAmount', 'creditAmount', 'createdAt'].includes(String(req.query.sortBy))
      ? String(req.query.sortBy)
      : 'entryDate';
    const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

    if (req.query.paginated === '1') {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(200, Math.max(10, Number(req.query.limit || 25)));
      const [items, total, agg] = await Promise.all([
        prisma.proFinancialRecord.findMany({
          where,
          include: { financialYear: { select: { id: true, label: true } } },
          orderBy: [{ [sortBy]: sortDir }, { createdAt: 'desc' }],
          skip: (page - 1) * limit,
          take: limit
        }),
        prisma.proFinancialRecord.count({ where }),
        prisma.proFinancialRecord.aggregate({
          where: { ...where, status: { not: 'VOID' } },
          _sum: { debitAmount: true, creditAmount: true, taxAmount: true }
        })
      ]);
      return res.json({
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        totals: {
          debit: Number(agg._sum.debitAmount || 0),
          credit: Number(agg._sum.creditAmount || 0),
          tax: Number(agg._sum.taxAmount || 0)
        }
      });
    }

    const records = await prisma.proFinancialRecord.findMany({
      where,
      include: { financialYear: { select: { id: true, label: true } } },
      orderBy: [{ [sortBy]: sortDir }, { createdAt: 'desc' }]
    });
    res.json(records);
  } catch (err) {
    next(err);
  }
});

router.get('/clients/:clientId/financial-records/export/:format', requireProPermission('pro.finance.view'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId, 'canViewFinancials');
    const where = buildFinancialWhere(req, req.params.clientId);
    const idsParam = req.query.ids ? String(req.query.ids).split(',').filter(Boolean) : null;
    if (idsParam?.length) where.id = { in: idsParam };

    const records = await prisma.proFinancialRecord.findMany({
      where,
      include: { financialYear: { select: { label: true } } },
      orderBy: [{ entryDate: 'desc' }, { entryNo: 'asc' }],
      take: 2500
    });

    const rows = records.map((r) => ({
      entryNo: r.entryNo,
      date: new Date(r.entryDate).toISOString().slice(0, 10),
      fy: r.financialYear?.label || '',
      entryType: r.entryType,
      accountHead: r.accountHead,
      counterparty: r.counterparty || '',
      invoiceRef: r.invoiceRef || '',
      debit: Number(r.debitAmount || 0).toFixed(2),
      credit: Number(r.creditAmount || 0).toFixed(2),
      tax: Number(r.taxAmount || 0).toFixed(2),
      status: r.isReversed ? `${r.status} (REVERSED)` : r.status
    }));

    return sendTableExport({
      res,
      format: req.params.format,
      title: `Financial Ledger Register — ${client.companyName}`,
      subtitle: `Filtered Rows: ${rows.length}`,
      filename: `${client.clientCode}-ledger-register`,
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'entryNo', label: 'Entry #', width: 18 },
        { key: 'date', label: 'Date', width: 13 },
        { key: 'entryType', label: 'Type', width: 18 },
        { key: 'accountHead', label: 'Account Head', width: 28 },
        { key: 'counterparty', label: 'Party', width: 20 },
        { key: 'invoiceRef', label: 'Voucher Ref', width: 16 },
        { key: 'debit', label: 'Debit', align: 'right', numeric: true, width: 15 },
        { key: 'credit', label: 'Credit', align: 'right', numeric: true, width: 15 },
        { key: 'status', label: 'Status', width: 15 }
      ],
      rows
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 2. CREATE FINANCIAL ENTRY (SINGLE OR BALANCED DOUBLE-ENTRY PAIR)
// ============================================================================
router.post('/clients/:clientId/financial-records', requireProPermission('pro.finance.edit', 'pro.finance.enter'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId, 'canEditFinancials');
    const singleSchema = z.object({
      financialYearId: z.string().uuid(),
      entryDate: z.string(),
      entryType: z.enum(ALL_ENTRY_TYPES),
      accountHead: z.string().min(2),
      counterparty: z.string().optional().nullable(),
      invoiceRef: z.string().optional().nullable(),
      debitAmount: z.coerce.number().min(0).default(0),
      creditAmount: z.coerce.number().min(0).default(0),
      taxAmount: z.coerce.number().min(0).default(0),
      description: z.string().optional().nullable(),
      attachmentDocId: z.string().optional().nullable(),
      status: z.enum(['DRAFT', 'VALIDATED']).default('VALIDATED')
    });

    // Support balanced multi-line double-entry voucher when body.lines is provided
    if (Array.isArray(req.body.lines)) {
      const multi = z.object({
        financialYearId: z.string().uuid(),
        entryDate: z.string(),
        invoiceRef: z.string().optional().nullable(),
        description: z.string().optional().nullable(),
        status: z.enum(['DRAFT', 'VALIDATED']).default('VALIDATED'),
        lines: z.array(z.object({
          entryType: z.enum(ALL_ENTRY_TYPES),
          accountHead: z.string().min(2),
          counterparty: z.string().optional().nullable(),
          debitAmount: z.coerce.number().min(0).default(0),
          creditAmount: z.coerce.number().min(0).default(0),
          taxAmount: z.coerce.number().min(0).default(0)
        })).min(2)
      }).parse(req.body);

      const fy = await prisma.proClientFinancialYear.findFirst({ where: { id: multi.financialYearId, clientId: client.id } });
      if (!fy) throw new AppError('Financial year not found for client', 404, 'FY_NOT_FOUND');

      const dt = new Date(multi.entryDate);
      if (Number.isNaN(dt.getTime())) throw new AppError('Invalid entry date', 400, 'INVALID_DATE');
      if (dt < fy.startDate || dt > fy.endDate) {
        throw new AppError(`Entry date must fall inside ${fy.label}`, 400, 'FY_BOUNDARY_VIOLATION');
      }

      const sumDr = multi.lines.reduce((s, l) => s + Number(l.debitAmount || 0), 0);
      const sumCr = multi.lines.reduce((s, l) => s + Number(l.creditAmount || 0), 0);
      if (Math.abs(sumDr - sumCr) > 0.01 || sumDr <= 0) {
        throw new AppError(`Double-entry voucher must balance (Dr ${sumDr.toFixed(2)} != Cr ${sumCr.toFixed(2)})`, 400, 'UNBALANCED_JOURNAL');
      }

      const voucherGroupId = `VCH-${Date.now().toString(36).toUpperCase()}`;
      const baseCount = await prisma.proFinancialRecord.count({ where: { clientId: client.id } });
      const createdLines = await prisma.$transaction(async (tx) => {
        const out = [];
        for (let i = 0; i < multi.lines.length; i += 1) {
          const l = multi.lines[i];
          const entryNo = `FIN-${String(baseCount + i + 1).padStart(5, '0')}`;
          out.push(await tx.proFinancialRecord.create({
            data: {
              workspaceId: req.proWorkspaceId,
              clientId: client.id,
              financialYearId: fy.id,
              entryNo,
              entryDate: dt,
              entryType: l.entryType,
              accountHead: l.accountHead.trim(),
              counterparty: l.counterparty || null,
              invoiceRef: multi.invoiceRef || null,
              debitAmount: Number(l.debitAmount || 0),
              creditAmount: Number(l.creditAmount || 0),
              taxAmount: Number(l.taxAmount || 0),
              description: multi.description || null,
              voucherGroupId,
              status: multi.status,
              changeHistoryJson: [{
                version: 1,
                changedBy: req.proUser.fullName,
                changedAt: new Date().toISOString(),
                summary: `Created balanced voucher ${voucherGroupId}`
              }],
              createdById: req.proUser.id
            }
          }));
        }
        return out;
      });
      return res.status(201).json({ voucherGroupId, lines: createdLines });
    }

    const body = singleSchema.parse(req.body);
    const fy = await prisma.proClientFinancialYear.findFirst({
      where: { id: body.financialYearId, clientId: client.id }
    });
    if (!fy) throw new AppError('Financial year not found for client', 404, 'FY_NOT_FOUND');

    const dt = new Date(body.entryDate);
    if (Number.isNaN(dt.getTime())) throw new AppError('Invalid entry date', 400, 'INVALID_DATE');
    if (dt < fy.startDate || dt > fy.endDate) {
      throw new AppError(`Entry date must fall inside ${fy.label} (${fy.startDate.toISOString().slice(0, 10)} to ${fy.endDate.toISOString().slice(0, 10)})`, 400, 'FY_BOUNDARY_VIOLATION');
    }

    const dr = Number(body.debitAmount || 0);
    const cr = Number(body.creditAmount || 0);
    if (dr < 0 || cr < 0 || (dr === 0 && cr === 0)) {
      throw new AppError('Debit or credit amount must be greater than zero and non-negative', 400, 'INVALID_AMOUNT');
    }
    if (dr > 0 && cr > 0) {
      throw new AppError('Single ledger line cannot have both Debit and Credit > 0; use Double-Entry mode for balanced pairs', 400, 'AMBIGUOUS_DEBIT_CREDIT');
    }

    if (body.invoiceRef) {
      const dup = await prisma.proFinancialRecord.findFirst({
        where: { clientId: client.id, financialYearId: fy.id, invoiceRef: body.invoiceRef.trim(), entryType: body.entryType, status: { not: 'VOID' } }
      });
      if (dup) throw new AppError(`Duplicate invoice/reference "${body.invoiceRef}" already exists in ${fy.label}`, 409, 'DUPLICATE_INVOICE_REF');
    }

    const count = await prisma.proFinancialRecord.count({ where: { clientId: client.id } });
    const entryNo = `FIN-${String(count + 1).padStart(5, '0')}`;

    const record = await prisma.proFinancialRecord.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        financialYearId: fy.id,
        entryNo,
        entryDate: dt,
        entryType: body.entryType,
        accountHead: body.accountHead.trim(),
        counterparty: body.counterparty || null,
        invoiceRef: body.invoiceRef || null,
        debitAmount: dr,
        creditAmount: cr,
        taxAmount: Number(body.taxAmount || 0),
        description: body.description || null,
        attachmentDocId: body.attachmentDocId || null,
        status: body.status,
        changeHistoryJson: [{
          version: 1,
          changedBy: req.proUser.fullName,
          changedAt: new Date().toISOString(),
          summary: `Initial ${body.status} entry`
        }],
        createdById: req.proUser.id
      },
      include: { financialYear: { select: { id: true, label: true } } }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: client.id,
      action: 'FINANCIAL_RECORD_CREATED',
      entityType: 'ProFinancialRecord',
      entityId: record.id,
      summary: `Created ${entryNo} (${record.entryType}: ${record.accountHead})`,
      req
    });

    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

// Bulk Import Financial Entries (CSV / parsed table rows)
router.post('/clients/:clientId/financial-records/bulk', requireProPermission('pro.finance.enter', 'pro.finance.edit'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId, 'canEditFinancials');
    const body = z.object({
      financialYearId: z.string().optional().nullable(),
      entries: z.array(z.object({
        entryDate: z.string().min(4),
        entryType: z.enum(ALL_ENTRY_TYPES).default('SALES_REVENUE'),
        accountHead: z.string().min(1),
        counterparty: z.string().optional().nullable(),
        invoiceRef: z.string().optional().nullable(),
        debitAmount: z.coerce.number().min(0).default(0),
        creditAmount: z.coerce.number().min(0).default(0),
        taxAmount: z.coerce.number().min(0).default(0),
        description: z.string().optional().nullable()
      })).min(1).max(500)
    }).parse(req.body);

    const fy = body.financialYearId
      ? await prisma.proClientFinancialYear.findFirst({ where: { id: body.financialYearId, clientId: client.id } })
      : await prisma.proClientFinancialYear.findFirst({ where: { clientId: client.id, isCurrent: true } });
    if (!fy) throw new AppError('Financial year not found', 404, 'FY_NOT_FOUND');

    const startCount = await prisma.proFinancialRecord.count({ where: { clientId: client.id } });
    const created = await prisma.$transaction(async (tx) => {
      const rows = [];
      let idx = 0;
      for (const item of body.entries) {
        idx += 1;
        const dt = new Date(item.entryDate);
        if (Number.isNaN(dt.getTime())) throw new AppError(`Invalid entry date at row ${idx}`, 400, 'INVALID_DATE');
        const dr = Number(item.debitAmount || 0);
        const cr = Number(item.creditAmount || 0);
        if (dr === 0 && cr === 0) throw new AppError(`Row ${idx} requires debit or credit > 0`, 400, 'ZERO_AMOUNT');
        const entryNo = `FIN-${String(startCount + idx).padStart(5, '0')}`;
        const row = await tx.proFinancialRecord.create({
          data: {
            workspaceId: req.proWorkspaceId,
            clientId: client.id,
            financialYearId: fy.id,
            entryNo,
            entryDate: dt,
            entryType: item.entryType,
            accountHead: item.accountHead.trim(),
            counterparty: item.counterparty || null,
            invoiceRef: item.invoiceRef || null,
            debitAmount: dr,
            creditAmount: cr,
            taxAmount: Number(item.taxAmount || 0),
            description: item.description || null,
            changeHistoryJson: [{ version: 1, changedBy: req.proUser.fullName, changedAt: new Date().toISOString(), summary: 'Bulk CSV/sheet import' }],
            createdById: req.proUser.id
          }
        });
        rows.push(row);
      }
      return rows;
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: client.id,
      action: 'FINANCIAL_BULK_IMPORT',
      entityType: 'ProFinancialRecord',
      summary: `Bulk imported ${created.length} financial entries`,
      req
    });

    res.status(201).json({ importedCount: created.length, records: created });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 3. INDIVIDUAL ENTRY DETAILS, EDIT, VOID/DELETE, REVERSE & VOUCHER PDF
// ============================================================================
router.get('/financial-records/:recordId', requireProPermission('pro.finance.view'), async (req, res, next) => {
  try {
    const rec = await prisma.proFinancialRecord.findFirst({
      where: { id: req.params.recordId, workspaceId: req.proWorkspaceId },
      include: {
        financialYear: { select: { id: true, label: true } },
        client: { select: { id: true, clientCode: true, companyName: true } }
      }
    });
    if (!rec) throw new AppError('Financial entry not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, rec.clientId, 'canViewFinancials');
    res.json(rec);
  } catch (err) {
    next(err);
  }
});

router.patch('/financial-records/:recordId', requireProPermission('pro.finance.edit', 'pro.audit.review'), async (req, res, next) => {
  try {
    const rec = await prisma.proFinancialRecord.findFirst({ where: { id: req.params.recordId, workspaceId: req.proWorkspaceId } });
    if (!rec) throw new AppError('Record not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, rec.clientId, 'canEditFinancials');
    if (rec.status === 'LOCKED' && !req.proUser.isOwner) {
      throw new AppError('Locked financial record can only be modified or unlocked by Primary Administrator', 403, 'RECORD_LOCKED');
    }
    if (rec.isReversed || rec.status === 'REVERSED' || rec.status === 'VOID') {
      throw new AppError('Reversed or voided entries cannot be edited directly; create a new adjusting entry instead', 400, 'IMMUTABLE_ENTRY');
    }

    const nextDate = req.body.entryDate ? new Date(req.body.entryDate) : rec.entryDate;
    if (Number.isNaN(nextDate.getTime())) throw new AppError('Invalid entry date', 400, 'INVALID_DATE');
    const nextDr = req.body.debitAmount !== undefined ? Number(req.body.debitAmount) : Number(rec.debitAmount);
    const nextCr = req.body.creditAmount !== undefined ? Number(req.body.creditAmount) : Number(rec.creditAmount);
    if (nextDr < 0 || nextCr < 0 || (nextDr === 0 && nextCr === 0)) {
      throw new AppError('Debit or credit amount must be positive', 400, 'INVALID_AMOUNT');
    }

    const history = Array.isArray(rec.changeHistoryJson) ? [...rec.changeHistoryJson] : [];
    const nextVer = rec.version + 1;
    history.push({
      version: nextVer,
      changedBy: req.proUser.fullName,
      changedAt: new Date().toISOString(),
      reason: req.body.editReason || 'Authorized entry update',
      previousValues: {
        entryDate: rec.entryDate,
        entryType: rec.entryType,
        accountHead: rec.accountHead,
        counterparty: rec.counterparty,
        invoiceRef: rec.invoiceRef,
        debitAmount: Number(rec.debitAmount),
        creditAmount: Number(rec.creditAmount),
        taxAmount: Number(rec.taxAmount),
        status: rec.status
      },
      newValues: {
        entryDate: nextDate,
        entryType: req.body.entryType ?? rec.entryType,
        accountHead: req.body.accountHead ?? rec.accountHead,
        counterparty: req.body.counterparty !== undefined ? req.body.counterparty : rec.counterparty,
        invoiceRef: req.body.invoiceRef !== undefined ? req.body.invoiceRef : rec.invoiceRef,
        debitAmount: nextDr,
        creditAmount: nextCr,
        taxAmount: req.body.taxAmount !== undefined ? Number(req.body.taxAmount) : Number(rec.taxAmount),
        status: req.body.status ?? rec.status
      }
    });

    const updated = await prisma.proFinancialRecord.update({
      where: { id: rec.id },
      data: {
        ...(req.body.entryDate ? { entryDate: nextDate } : {}),
        ...(req.body.entryType ? { entryType: req.body.entryType } : {}),
        ...(req.body.accountHead ? { accountHead: req.body.accountHead.trim() } : {}),
        ...(req.body.counterparty !== undefined ? { counterparty: req.body.counterparty || null } : {}),
        ...(req.body.invoiceRef !== undefined ? { invoiceRef: req.body.invoiceRef || null } : {}),
        debitAmount: nextDr,
        creditAmount: nextCr,
        ...(req.body.taxAmount !== undefined ? { taxAmount: Number(req.body.taxAmount || 0) } : {}),
        ...(req.body.description !== undefined ? { description: req.body.description } : {}),
        ...(req.body.status ? { status: req.body.status } : {}),
        ...(req.body.status === 'REVIEWED' || req.body.status === 'LOCKED' ? { reviewedById: req.proUser.id } : {}),
        version: nextVer,
        changeHistoryJson: history
      },
      include: { financialYear: { select: { id: true, label: true } } }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: rec.clientId,
      action: 'FINANCIAL_RECORD_UPDATED',
      entityType: 'ProFinancialRecord',
      entityId: rec.id,
      summary: `Updated ${rec.entryNo} (v${nextVer}) — ${updated.accountHead}`,
      req
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Safe Reversal Workflow (Preserves original entry, prevents double reversal, links offsetting entry)
router.post('/financial-records/:recordId/reverse', requireProPermission('pro.finance.edit', 'pro.audit.approve'), async (req, res, next) => {
  try {
    const rec = await prisma.proFinancialRecord.findFirst({ where: { id: req.params.recordId, workspaceId: req.proWorkspaceId } });
    if (!rec) throw new AppError('Financial record not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, rec.clientId, 'canEditFinancials');

    if (rec.isReversed || rec.reversedByRecordId || rec.status === 'REVERSED') {
      throw new AppError('This entry has already been reversed; double reversal is blocked', 409, 'ALREADY_REVERSED');
    }
    if (rec.status === 'VOID') {
      throw new AppError('Voided entries cannot be reversed', 400, 'ENTRY_VOID');
    }
    if (rec.status === 'LOCKED' && !req.proUser.isOwner) {
      throw new AppError('Locked entries require Primary Administrator approval to reverse', 403, 'RECORD_LOCKED');
    }

    const body = z.object({
      reason: z.string().min(3),
      reversalDate: z.string().optional()
    }).parse(req.body);

    const revDate = body.reversalDate ? new Date(body.reversalDate) : new Date();
    const result = await prisma.$transaction(async (tx) => {
      const count = await tx.proFinancialRecord.count({ where: { clientId: rec.clientId } });
      const revEntryNo = `REV-${String(count + 1).padStart(5, '0')}`;

      const revRecord = await tx.proFinancialRecord.create({
        data: {
          workspaceId: rec.workspaceId,
          clientId: rec.clientId,
          financialYearId: rec.financialYearId,
          entryNo: revEntryNo,
          entryDate: Number.isNaN(revDate.getTime()) ? new Date() : revDate,
          entryType: rec.entryType,
          accountHead: rec.accountHead,
          counterparty: rec.counterparty,
          invoiceRef: rec.invoiceRef ? `REV-${rec.invoiceRef}` : null,
          // Swap Debit & Credit identically to reverse accounting impact
          debitAmount: Number(rec.creditAmount || 0),
          creditAmount: Number(rec.debitAmount || 0),
          taxAmount: 0,
          description: `[REVERSAL of ${rec.entryNo}] ${body.reason.trim()}`,
          status: 'VALIDATED',
          reversesRecordId: rec.id,
          reversalReason: body.reason.trim(),
          changeHistoryJson: [{
            version: 1,
            changedBy: req.proUser.fullName,
            changedAt: new Date().toISOString(),
            summary: `Reversing entry created for ${rec.entryNo}: ${body.reason.trim()}`
          }],
          createdById: req.proUser.id
        }
      });

      const hist = Array.isArray(rec.changeHistoryJson) ? [...rec.changeHistoryJson] : [];
      hist.push({
        version: rec.version + 1,
        changedBy: req.proUser.fullName,
        changedAt: new Date().toISOString(),
        summary: `Reversed by ${revEntryNo}: ${body.reason.trim()}`
      });

      const origUpdated = await tx.proFinancialRecord.update({
        where: { id: rec.id },
        data: {
          isReversed: true,
          reversedByRecordId: revRecord.id,
          reversalReason: body.reason.trim(),
          status: 'REVERSED',
          version: rec.version + 1,
          changeHistoryJson: hist
        }
      });

      await logProActivity(tx, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        clientId: rec.clientId,
        action: 'FINANCIAL_RECORD_REVERSED',
        entityType: 'ProFinancialRecord',
        entityId: rec.id,
        summary: `Reversed ${rec.entryNo} via ${revEntryNo} (${body.reason.trim()})`,
        req
      });

      return { original: origUpdated, reversal: revRecord };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Delete Draft OR Void Posted Entry (Protected by accounting rules)
router.delete('/financial-records/:recordId', requireProPermission('pro.finance.edit'), async (req, res, next) => {
  try {
    const rec = await prisma.proFinancialRecord.findFirst({ where: { id: req.params.recordId, workspaceId: req.proWorkspaceId } });
    if (!rec) throw new AppError('Financial record not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, rec.clientId, 'canEditFinancials');

    if (rec.status === 'LOCKED') {
      throw new AppError('Locked entries cannot be deleted or voided', 403, 'RECORD_LOCKED');
    }
    if (rec.isReversed || rec.reversedByRecordId) {
      throw new AppError('Reversed entries must remain in audit history', 400, 'IMMUTABLE_ENTRY');
    }

    const reason = String(req.body?.reason || req.query?.reason || '').trim();

    if (rec.status === 'DRAFT') {
      await prisma.proFinancialRecord.delete({ where: { id: rec.id } });
      await logProActivity(prisma, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        clientId: rec.clientId,
        action: 'FINANCIAL_DRAFT_DELETED',
        entityType: 'ProFinancialRecord',
        entityId: rec.id,
        summary: `Deleted draft entry ${rec.entryNo} (${rec.accountHead})${reason ? `: ${reason}` : ''}`,
        req
      });
      return res.json({ mode: 'DELETED_DRAFT', id: rec.id, entryNo: rec.entryNo });
    }

    // For Posted (VALIDATED / REVIEWED) entries, preserve audit trail via VOID with mandatory reason
    if (!reason || reason.length < 3) {
      throw new AppError('A reason (min 3 chars) is required to void a posted entry; or use Reverse Entry', 400, 'VOID_REASON_REQUIRED');
    }

    const hist = Array.isArray(rec.changeHistoryJson) ? [...rec.changeHistoryJson] : [];
    hist.push({
      version: rec.version + 1,
      changedBy: req.proUser.fullName,
      changedAt: new Date().toISOString(),
      summary: `Voided entry: ${reason}`
    });
    const voided = await prisma.proFinancialRecord.update({
      where: { id: rec.id },
      data: {
        status: 'VOID',
        voidReason: reason,
        version: rec.version + 1,
        changeHistoryJson: hist
      }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: rec.clientId,
      action: 'FINANCIAL_RECORD_VOIDED',
      entityType: 'ProFinancialRecord',
      entityId: rec.id,
      summary: `Voided entry ${rec.entryNo}: ${reason}`,
      req
    });

    res.json({ mode: 'VOIDED', record: voided });
  } catch (err) {
    next(err);
  }
});

// Bulk Action on Selected Entries (Review / Lock / Delete Drafts safely)
router.post('/clients/:clientId/financial-records/bulk-action', requireProPermission('pro.finance.edit', 'pro.audit.review'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId, 'canEditFinancials');
    const body = z.object({
      ids: z.array(z.string().uuid()).min(1).max(200),
      action: z.enum(['MARK_REVIEWED', 'LOCK', 'DELETE_DRAFTS']),
      reason: z.string().optional()
    }).parse(req.body);

    const targets = await prisma.proFinancialRecord.findMany({
      where: { id: { in: body.ids }, workspaceId: req.proWorkspaceId, clientId: req.params.clientId }
    });

    let affected = 0;
    if (body.action === 'DELETE_DRAFTS') {
      const draftIds = targets.filter((t) => t.status === 'DRAFT').map((t) => t.id);
      if (draftIds.length) {
        const del = await prisma.proFinancialRecord.deleteMany({ where: { id: { in: draftIds } } });
        affected = del.count;
      }
    } else if (body.action === 'MARK_REVIEWED') {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.audit.review')) {
        throw new AppError('Reviewer permission required', 403, 'REVIEW_REQUIRED');
      }
      const upd = await prisma.proFinancialRecord.updateMany({
        where: { id: { in: targets.filter((t) => t.status === 'VALIDATED').map((t) => t.id) } },
        data: { status: 'REVIEWED', reviewedById: req.proUser.id }
      });
      affected = upd.count;
    } else if (body.action === 'LOCK') {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.audit.approve')) {
        throw new AppError('Approval permission required to lock period entries', 403, 'APPROVAL_REQUIRED');
      }
      const upd = await prisma.proFinancialRecord.updateMany({
        where: { id: { in: targets.filter((t) => ['VALIDATED', 'REVIEWED'].includes(t.status)).map((t) => t.id) } },
        data: { status: 'LOCKED', reviewedById: req.proUser.id }
      });
      affected = upd.count;
    }

    res.json({ action: body.action, requested: body.ids.length, affected });
  } catch (err) {
    next(err);
  }
});

// Download Individual Accounting Voucher PDF
router.get('/financial-records/:recordId/voucher-pdf', requireProPermission('pro.finance.view'), async (req, res, next) => {
  try {
    const rec = await prisma.proFinancialRecord.findFirst({
      where: { id: req.params.recordId, workspaceId: req.proWorkspaceId },
      include: { client: true, workspace: true, financialYear: true }
    });
    if (!rec) throw new AppError('Financial record not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, rec.clientId, 'canViewFinancials');

    const pdfBuf = await new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A5', layout: 'landscape', margin: 32 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.rect(0, 0, doc.page.width, 52).fill('#101827');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(13).text(rec.workspace.firmName, 32, 14);
      doc.font('Helvetica').fontSize(8.5).fillColor('#D6B46A').text(`ACCOUNTING VOUCHER • ${rec.entryNo} • Status: ${rec.status}`, 32, 32);

      doc.fillColor('#101827').moveDown(2.6);
      doc.font('Helvetica-Bold').fontSize(11).text(`${rec.client.companyName} (${rec.client.clientCode})`);
      doc.font('Helvetica').fontSize(9).fillColor('#475569')
        .text(`Financial Year: ${rec.financialYear?.label || ''}   |   Date: ${new Date(rec.entryDate).toISOString().slice(0, 10)}   |   Type: ${rec.entryType}`)
        .moveDown(0.7);

      doc.rect(32, doc.y, doc.page.width - 64, 72).strokeColor('#CBD5E1').stroke();
      const boxY = doc.y + 10;
      doc.fillColor('#101827').font('Helvetica-Bold').fontSize(10).text(`Account Head: ${rec.accountHead}`, 42, boxY);
      doc.font('Helvetica').fontSize(9).text(`Counterparty / Party: ${rec.counterparty || '—'}   |   Ref: ${rec.invoiceRef || '—'}`, 42, boxY + 18);
      doc.font('Helvetica-Bold').fontSize(10).text(
        `Debit: Rs. ${Number(rec.debitAmount || 0).toFixed(2)}    |    Credit: Rs. ${Number(rec.creditAmount || 0).toFixed(2)}    |    Tax: Rs. ${Number(rec.taxAmount || 0).toFixed(2)}`,
        42,
        boxY + 38
      );
      doc.moveDown(5.2);
      if (rec.description) doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(`Narration: ${rec.description}`);
      if (rec.reversalReason) doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#B91C1C').text(`Reversal Note: ${rec.reversalReason}`);
      doc.end();
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${rec.entryNo}-voucher.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 4. COMPLETE FINANCIAL STATEMENTS, RATIOS & MULTI-FY ANALYTICS + EXPORTS
// ============================================================================
router.get('/clients/:clientId/analytics', requireProPermission('pro.finance.view'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId, 'canViewFinancials');
    const { financialYearId, compareFyId, compareFyIds, startDate, endDate } = req.query;

    const allClientFys = await prisma.proClientFinancialYear.findMany({
      where: { clientId: client.id },
      orderBy: { startDate: 'asc' }
    });

    // If startDate/endDate are specified alongside an FY or ALL, fetch records across the client so opening balances prior to startDate compute cleanly
    const [records, bankTxns] = await Promise.all([
      prisma.proFinancialRecord.findMany({
        where: {
          workspaceId: req.proWorkspaceId,
          clientId: client.id,
          ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {})
        },
        orderBy: { entryDate: 'asc' }
      }),
      prisma.proBankTransaction.findMany({
        where: {
          workspaceId: req.proWorkspaceId,
          clientId: client.id,
          ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {})
        }
      })
    ]);

    const analytics = computeClientFinancialAnalytics(records, bankTxns, {
      startDate: startDate ? String(startDate) : undefined,
      endDate: endDate ? String(endDate) : undefined
    });

    let comparison = null;
    if (compareFyId && compareFyId !== 'NONE' && compareFyId !== financialYearId) {
      const [compRecords, compBank] = await Promise.all([
        prisma.proFinancialRecord.findMany({ where: { clientId: client.id, financialYearId: String(compareFyId) } }),
        prisma.proBankTransaction.findMany({ where: { clientId: client.id, financialYearId: String(compareFyId) } })
      ]);
      comparison = computeClientFinancialAnalytics(compRecords, compBank);
    }

    // Multi-FY array comparison (requested FY IDs, or all client FYs)
    const selectedIds = compareFyIds
      ? String(compareFyIds).split(',').filter(Boolean)
      : allClientFys.map((f) => f.id);

    const multiYearComparison = [];
    for (const fyObj of allClientFys.filter((f) => selectedIds.includes(f.id))) {
      const [fyRecs, fyBank] = await Promise.all([
        prisma.proFinancialRecord.findMany({ where: { clientId: client.id, financialYearId: fyObj.id } }),
        prisma.proBankTransaction.findMany({ where: { clientId: client.id, financialYearId: fyObj.id } })
      ]);
      const a = computeClientFinancialAnalytics(fyRecs, fyBank);
      multiYearComparison.push({
        financialYearId: fyObj.id,
        label: fyObj.label,
        recordCount: fyRecs.filter((r) => r.status !== 'VOID').length,
        revenue: a.incomeStatement.totalRevenue,
        expenses: a.incomeStatement.totalExpenses,
        grossProfit: a.incomeStatement.grossProfit,
        netProfit: a.incomeStatement.netProfit,
        assets: a.balanceSheet.totalAssets,
        liabilities: a.balanceSheet.totalLiabilities,
        capital: a.balanceSheet.capital,
        cashFlow: a.cashFlow.netCashFlow,
        receivables: a.balanceSheet.receivables,
        payables: a.balanceSheet.payables,
        grossMarginPct: a.ratios.grossMarginPct,
        netMarginPct: a.ratios.netMarginPct,
        currentRatio: a.ratios.currentRatio,
        debtToEquity: a.ratios.debtToEquity,
        ratios: a.ratios.items
      });
    }

    res.json({
      hasData: records.length > 0,
      disclaimer: 'Figures are calculated from entered/imported workspace records and are not certified statutory audit opinions until reviewed and finalized.',
      analytics,
      comparison,
      multiYearComparison
    });
  } catch (err) {
    next(err);
  }
});

router.get('/clients/:clientId/analytics/export/:format', requireProPermission('pro.finance.view'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId, 'canViewFinancials');
    const statementType = String(req.query.statementType || 'TRIAL_BALANCE').toUpperCase();
    const { financialYearId, startDate, endDate } = req.query;

    const [records, bankTxns] = await Promise.all([
      prisma.proFinancialRecord.findMany({
        where: {
          workspaceId: req.proWorkspaceId,
          clientId: client.id,
          ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {})
        },
        orderBy: { entryDate: 'asc' }
      }),
      prisma.proBankTransaction.findMany({
        where: {
          workspaceId: req.proWorkspaceId,
          clientId: client.id,
          ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {})
        }
      })
    ]);

    const a = computeClientFinancialAnalytics(records, bankTxns, {
      startDate: startDate ? String(startDate) : undefined,
      endDate: endDate ? String(endDate) : undefined
    });

    let title = `${statementType} — ${client.companyName}`;
    let columns = [];
    let rows = [];

    if (statementType === 'TRIAL_BALANCE') {
      columns = [
        { key: 'accountCode', label: 'Code', width: 12 },
        { key: 'accountName', label: 'Account Name', width: 32 },
        { key: 'openingDebit', label: 'Op Dr', align: 'right', numeric: true, width: 14 },
        { key: 'openingCredit', label: 'Op Cr', align: 'right', numeric: true, width: 14 },
        { key: 'periodDebit', label: 'Period Dr', align: 'right', numeric: true, width: 14 },
        { key: 'periodCredit', label: 'Period Cr', align: 'right', numeric: true, width: 14 },
        { key: 'closingDebit', label: 'Close Dr', align: 'right', numeric: true, width: 14 },
        { key: 'closingCredit', label: 'Close Cr', align: 'right', numeric: true, width: 14 }
      ];
      rows = a.trialBalance.map((t) => ({ ...t }));
      rows.push({
        accountCode: 'TOTAL',
        accountName: a.trialBalanceTotals.isBalanced ? 'BALANCED' : 'UNBALANCED',
        ...a.trialBalanceTotals
      });
    } else if (statementType === 'PNL') {
      columns = [
        { key: 'group', label: 'Category', width: 22 },
        { key: 'item', label: 'Particulars', width: 38 },
        { key: 'amount', label: 'Amount (INR)', align: 'right', numeric: true, width: 18 }
      ];
      const is = a.incomeStatement;
      rows = [
        { group: 'Income', item: 'Revenue from Operations', amount: is.revenueFromOperations },
        { group: 'Income', item: 'Other Income', amount: is.otherIncome },
        { group: 'Income', item: 'Total Income', amount: is.totalIncome },
        { group: 'Direct Costs', item: 'Cost of Goods Sold (Purchases)', amount: is.cogs },
        { group: 'Direct Costs', item: 'Direct Expenses', amount: is.rawDirectExpenses },
        { group: 'Result', item: 'Gross Profit', amount: is.grossProfit },
        { group: 'Operating', item: 'Employee Expenses', amount: is.employeeExpenses },
        { group: 'Operating', item: 'Rent', amount: is.rent },
        { group: 'Operating', item: 'Electricity & Utilities', amount: is.electricity },
        { group: 'Operating', item: 'Administrative Expenses', amount: is.adminExpenses },
        { group: 'Operating', item: 'Depreciation', amount: is.depreciation },
        { group: 'Operating', item: 'Other Expenses', amount: is.otherExpenses },
        { group: 'Result', item: 'Operating Profit', amount: is.operatingProfit },
        { group: 'Finance & Tax', item: 'Finance Costs', amount: is.financeCosts },
        { group: 'Result', item: 'Profit Before Tax', amount: is.profitBeforeTax },
        { group: 'Finance & Tax', item: 'Tax Expense', amount: is.taxExpense },
        { group: 'Result', item: 'Profit After Tax (Net Profit)', amount: is.profitAfterTax }
      ];
    } else if (statementType === 'BALANCE_SHEET') {
      columns = [
        { key: 'section', label: 'Section', width: 22 },
        { key: 'item', label: 'Particulars', width: 38 },
        { key: 'amount', label: 'Amount (INR)', align: 'right', numeric: true, width: 18 }
      ];
      const bs = a.balanceSheet;
      rows = [
        { section: 'Assets', item: 'Cash & Bank', amount: bs.cashAndBank },
        { section: 'Assets', item: 'Trade Receivables', amount: bs.receivables },
        { section: 'Assets', item: 'Inventory', amount: bs.inventory },
        { section: 'Assets', item: 'Total Current Assets', amount: bs.currentAssets },
        { section: 'Assets', item: 'Fixed Assets', amount: bs.fixedAssets },
        { section: 'Assets', item: 'Other Assets', amount: bs.otherAssets },
        { section: 'Assets', item: 'TOTAL ASSETS', amount: bs.totalAssets },
        { section: 'Liabilities', item: 'Trade Payables', amount: bs.payables },
        { section: 'Liabilities', item: 'Current / Other Liabilities', amount: bs.shortTermLiabilities + bs.otherLiabilities },
        { section: 'Liabilities', item: 'Loans & Borrowings', amount: bs.loansLiabilities },
        { section: 'Liabilities', item: 'Total Liabilities', amount: bs.totalLiabilities },
        { section: 'Equity', item: 'Share Capital', amount: bs.capital },
        { section: 'Equity', item: 'Reserves', amount: bs.reserves },
        { section: 'Equity', item: 'Retained Earnings / Net Profit', amount: bs.retainedEarnings },
        { section: 'Summary', item: 'TOTAL LIABILITIES & EQUITY', amount: bs.liabilitiesAndEquity }
      ];
    } else if (statementType === 'CASH_FLOW') {
      columns = [
        { key: 'activity', label: 'Activity', width: 28 },
        { key: 'item', label: 'Cash Flow Item', width: 40 },
        { key: 'amount', label: 'Amount (INR)', align: 'right', numeric: true, width: 18 }
      ];
      const cf = a.cashFlow;
      rows = [
        { activity: 'Opening', item: 'Opening Cash & Bank Balance', amount: cf.openingCashBalance },
        { activity: 'Operating', item: 'Net Cash From Operating Activities', amount: cf.operatingActivities },
        { activity: 'Investing', item: 'Net Cash From Investing Activities', amount: cf.investingActivities },
        { activity: 'Financing', item: 'Net Cash From Financing Activities', amount: cf.financingActivities },
        { activity: 'Summary', item: 'Net Cash Flow Change', amount: cf.netCashFlow },
        { activity: 'Closing', item: 'Closing Cash & Bank Balance', amount: cf.closingCashBalance }
      ];
    } else {
      columns = [
        { key: 'group', label: 'Group', width: 16 },
        { key: 'name', label: 'Ratio', width: 26 },
        { key: 'displayValue', label: 'Value', width: 14 },
        { key: 'formula', label: 'Formula', width: 30 },
        { key: 'interpretation', label: 'Interpretation', width: 34 }
      ];
      rows = a.ratios.items;
    }

    return sendTableExport({
      res,
      format: req.params.format,
      title,
      subtitle: `${client.clientCode} • Generated ${new Date().toISOString().slice(0, 10)}`,
      filename: `${client.clientCode}-${statementType.toLowerCase()}`,
      firmName: req.proWorkspace?.firmName,
      columns,
      rows
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 5. RISK & ANOMALY DETECTION + DISMISSAL / EXPORT
// ============================================================================
router.get('/clients/:clientId/risk-alerts', requireProPermission('pro.audit.view', 'pro.finance.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const { status, priority, search } = req.query;
    const alerts = await prisma.proRiskAlert.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        ...(status && status !== 'ALL' ? { status: String(status) } : {}),
        ...(priority && priority !== 'ALL' ? { priority: String(priority) } : {}),
        ...(search ? {
          OR: [
            { title: { contains: String(search), mode: 'insensitive' } },
            { description: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }]
    });
    res.json(alerts);
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/risk-alerts/scan', requireProPermission('pro.audit.review', 'pro.audit.manage', 'pro.finance.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const fyId = req.body?.financialYearId && req.body.financialYearId !== 'ALL' ? String(req.body.financialYearId) : undefined;
    const [records, bankTxns] = await Promise.all([
      prisma.proFinancialRecord.findMany({
        where: { workspaceId: req.proWorkspaceId, clientId: req.params.clientId, status: { not: 'VOID' }, ...(fyId ? { financialYearId: fyId } : {}) }
      }),
      prisma.proBankTransaction.findMany({
        where: { workspaceId: req.proWorkspaceId, clientId: req.params.clientId, ...(fyId ? { financialYearId: fyId } : {}) }
      })
    ]);

    if (records.length < 2) {
      return res.json({
        insufficientData: true,
        scannedRecords: records.length,
        alertsCreated: 0,
        alerts: [],
        message: 'Insufficient financial data (fewer than 2 active entries) to run anomaly analysis.'
      });
    }

    const detected = [];
    const amounts = records.map((r) => Math.max(Number(r.debitAmount), Number(r.creditAmount))).filter((a) => a > 0);
    const avgAmt = amounts.length ? amounts.reduce((s, a) => s + a, 0) / amounts.length : 0;

    const monthlyRev = new Map();
    for (const r of records) {
      const amt = Math.max(Number(r.debitAmount), Number(r.creditAmount));
      if (avgAmt > 0 && amt > Math.max(25000, avgAmt * 3)) {
        detected.push({
          alertType: 'LARGE_TXN',
          priority: 'HIGH',
          title: `High-Value Transaction Flag (${r.entryNo})`,
          description: `${r.accountHead} entry of ₹${amt.toLocaleString('en-IN')} exceeds 3x average transaction size.`,
          reason: `Analytical threshold triggered (Avg ₹${Math.round(avgAmt).toLocaleString('en-IN')}).`,
          suggestedAction: 'Inspect supporting voucher, board/management approval, and bank clearing.',
          relatedRecordId: r.id
        });
      }
      if (amt >= 10000 && amt % 10000 === 0 && ['DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'JOURNAL_ENTRY'].includes(r.entryType)) {
        detected.push({
          alertType: 'ROUND_NUMBER',
          priority: 'MEDIUM',
          title: `Round-Number Entry Review (${r.entryNo})`,
          description: `Exact round amount ₹${amt.toLocaleString('en-IN')} posted to ${r.accountHead}.`,
          reason: 'Round-number journal or expense entries merit voucher substantiation.',
          suggestedAction: 'Verify vendor invoice or supporting computation sheet.',
          relatedRecordId: r.id
        });
      }
      if (!r.attachmentDocId && amt >= 15000 && ['PURCHASE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE'].includes(r.entryType)) {
        detected.push({
          alertType: 'MISSING_DOC',
          priority: 'MEDIUM',
          title: `Missing Supporting Document (${r.entryNo})`,
          description: `No supporting PDF/image linked to ₹${amt.toLocaleString('en-IN')} ${r.entryType}.`,
          reason: 'Supporting audit evidence not yet attached.',
          suggestedAction: 'Request invoice copy from client and attach to entry.',
          relatedRecordId: r.id
        });
      }
      if (!r.invoiceRef && amt >= 5000 && ['SALES_REVENUE', 'PURCHASE'].includes(r.entryType)) {
        detected.push({
          alertType: 'MISSING_INVOICE_REF',
          priority: 'LOW',
          title: `Missing Invoice Reference (${r.entryNo})`,
          description: `${r.entryType} of ₹${amt.toLocaleString('en-IN')} has no invoice/voucher ref.`,
          reason: 'Taxable revenue/purchase entry missing document tracking number.',
          suggestedAction: 'Update entry with supplier/sales invoice number.',
          relatedRecordId: r.id
        });
      }
      if (r.entryType === 'SALES_REVENUE') {
        const mKey = new Date(r.entryDate).toISOString().slice(0, 7);
        monthlyRev.set(mKey, (monthlyRev.get(mKey) || 0) + Number(r.creditAmount || 0));
      }
    }

    const seenPay = new Map();
    for (const r of records) {
      const k = `${r.entryDate.toISOString().slice(0, 10)}|${r.accountHead}|${Number(r.debitAmount)}|${Number(r.creditAmount)}`;
      if (seenPay.has(k)) {
        detected.push({
          alertType: 'DUPLICATE_PAYMENT',
          priority: 'HIGH',
          title: `Potential Duplicate Entry (${r.entryNo})`,
          description: `Matches date, ledger "${r.accountHead}", and exact amount with ${seenPay.get(k)}.`,
          reason: 'Same-day duplicate amount & ledger signature detected.',
          suggestedAction: 'Confirm whether two genuine transactions occurred or reverse duplicate.',
          relatedRecordId: r.id
        });
      } else {
        seenPay.set(k, r.entryNo);
      }
    }

    const unrec = bankTxns.filter((b) => b.matchStatus === 'UNMATCHED' || b.matchStatus === 'DUPLICATE_FLAG');
    if (unrec.length > 0) {
      detected.push({
        alertType: 'UNRECONCILED_BANK',
        priority: unrec.length >= 5 ? 'HIGH' : 'MEDIUM',
        title: `${unrec.length} Unreconciled / Flagged Bank Statement Line(s)`,
        description: `Bank statement contains ${unrec.length} entries awaiting reconciliation or review.`,
        reason: 'Incomplete bank reconciliation may affect cash & ledger accuracy.',
        suggestedAction: 'Open Bank Reconciliation workspace and inspect unmatched or duplicate lines.'
      });
    }

    const analytics = computeClientFinancialAnalytics(records, bankTxns);
    if (analytics.balanceSheet.cashAndBank < 0) {
      detected.push({
        alertType: 'NEGATIVE_CASH',
        priority: 'CRITICAL',
        title: 'Negative Net Cash / Bank Balance Detected',
        description: `Computed Cash & Bank balance is ₹${analytics.balanceSheet.cashAndBank.toLocaleString('en-IN')}.`,
        reason: 'Outflows exceed recorded cash/bank inflows or overdraft facility requires reclassification.',
        suggestedAction: 'Reconcile overdraft loan ledger or missing deposit entries.'
      });
    }
    if (!analytics.balanceSheet.isBalanced) {
      detected.push({
        alertType: 'STATEMENT_IMBALANCE',
        priority: 'HIGH',
        title: `Trial / Balance Sheet Variance (₹${Math.abs(analytics.balanceSheet.difference).toLocaleString('en-IN')})`,
        description: 'Single-sided ledger postings resulted in non-zero difference between Assets and Liabilities+Equity.',
        reason: 'Unpaired single-entry lines exist in the ledger.',
        suggestedAction: 'Review unpaired ledger postings in Ledger Entries & complete offsetting leg.'
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      await tx.proRiskAlert.deleteMany({
        where: { workspaceId: req.proWorkspaceId, clientId: req.params.clientId, status: 'OPEN' }
      });
      const out = [];
      for (const a of detected.slice(0, 40)) {
        out.push(await tx.proRiskAlert.create({
          data: {
            workspaceId: req.proWorkspaceId,
            clientId: req.params.clientId,
            ...(fyId ? { financialYearId: fyId } : {}),
            ...a
          }
        }));
      }
      return out;
    });

    res.json({ insufficientData: false, scannedRecords: records.length, alertsCreated: created.length, alerts: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/risk-alerts/:alertId', requireProPermission('pro.audit.review', 'pro.audit.manage'), async (req, res, next) => {
  try {
    const alert = await prisma.proRiskAlert.findFirst({ where: { id: req.params.alertId, workspaceId: req.proWorkspaceId } });
    if (!alert) throw new AppError('Risk alert not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, alert.clientId);
    if (req.body.status === 'DISMISSED' && !String(req.body.dismissReason || '').trim()) {
      throw new AppError('A reason is required to dismiss a risk alert', 400, 'DISMISS_REASON_REQUIRED');
    }

    const updated = await prisma.proRiskAlert.update({
      where: { id: alert.id },
      data: {
        status: req.body.status || 'REVIEWED',
        ...(req.body.reviewNote !== undefined ? { reviewNote: req.body.reviewNote } : {}),
        ...(req.body.dismissReason !== undefined ? { dismissReason: req.body.dismissReason } : {}),
        ...(req.body.assignedUserId !== undefined ? { assignedUserId: req.body.assignedUserId || null } : {}),
        reviewedById: req.proUser.id,
        reviewedAt: new Date()
      }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.get('/clients/:clientId/risk-alerts/export/:format', requireProPermission('pro.audit.view', 'pro.finance.view'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const alerts = await prisma.proRiskAlert.findMany({
      where: { workspaceId: req.proWorkspaceId, clientId: client.id },
      orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }]
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: `Risk & Anomaly Analysis Report — ${client.companyName}`,
      subtitle: 'Suggested flags requiring human auditor review (not automatic fraud conclusions)',
      filename: `${client.clientCode}-risk-report`,
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'alertType', label: 'Category', width: 20 },
        { key: 'priority', label: 'Priority', width: 12 },
        { key: 'title', label: 'Issue', width: 32 },
        { key: 'reason', label: 'Detection Reason', width: 34 },
        { key: 'status', label: 'Status', width: 14 }
      ],
      rows: alerts
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 6. BANK RECONCILIATION & EXPORTS
// ============================================================================
router.get('/clients/:clientId/bank-transactions', requireProPermission('pro.finance.view', 'pro.bank.reconcile'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const { financialYearId, matchStatus, bankName, dateFrom, dateTo, search } = req.query;
    const txns = await prisma.proBankTransaction.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
        ...(matchStatus && matchStatus !== 'ALL' ? { matchStatus: String(matchStatus) } : {}),
        ...(bankName && bankName !== 'ALL' ? { bankName: { contains: String(bankName), mode: 'insensitive' } } : {}),
        ...(dateFrom || dateTo ? {
          txnDate: {
            ...(dateFrom ? { gte: new Date(String(dateFrom)) } : {}),
            ...(dateTo ? { lte: new Date(String(dateTo)) } : {})
          }
        } : {}),
        ...(search ? {
          OR: [
            { description: { contains: String(search), mode: 'insensitive' } },
            { referenceNo: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      orderBy: { txnDate: 'desc' }
    });
    res.json(txns);
  } catch (err) {
    next(err);
  }
});

router.get('/clients/:clientId/bank-transactions/export/:format', requireProPermission('pro.finance.view', 'pro.bank.reconcile'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const { financialYearId, matchStatus } = req.query;
    const txns = await prisma.proBankTransaction.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
        ...(matchStatus && matchStatus !== 'ALL' ? { matchStatus: String(matchStatus) } : {})
      },
      orderBy: { txnDate: 'desc' }
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: `Bank Reconciliation Register — ${client.companyName}`,
      subtitle: `${txns.length} statement lines`,
      filename: `${client.clientCode}-bank-reconciliation`,
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'date', label: 'Date', width: 13 },
        { key: 'bankName', label: 'Bank', width: 22 },
        { key: 'referenceNo', label: 'Reference', width: 16 },
        { key: 'description', label: 'Narration', width: 32 },
        { key: 'debitAmount', label: 'Debit', align: 'right', numeric: true, width: 14 },
        { key: 'creditAmount', label: 'Credit', align: 'right', numeric: true, width: 14 },
        { key: 'matchStatus', label: 'Status', width: 16 }
      ],
      rows: txns.map((b) => ({
        date: new Date(b.txnDate).toISOString().slice(0, 10),
        bankName: b.bankName,
        referenceNo: b.referenceNo || '',
        description: b.description,
        debitAmount: Number(b.debitAmount || 0).toFixed(2),
        creditAmount: Number(b.creditAmount || 0).toFixed(2),
        matchStatus: b.matchStatus
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/bank-transactions', requireProPermission('pro.bank.reconcile'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const rowsInput = Array.isArray(req.body.rows) ? req.body.rows : [req.body];
    const financialYearId = req.body.financialYearId;
    if (!financialYearId) throw new AppError('financialYearId is required', 400, 'FY_REQUIRED');

    const created = await prisma.$transaction(async (tx) => {
      const out = [];
      for (const r of rowsInput) {
        out.push(await tx.proBankTransaction.create({
          data: {
            workspaceId: req.proWorkspaceId,
            clientId: client.id,
            financialYearId,
            bankName: r.bankName || 'Primary Bank',
            accountLast4: r.accountLast4 || null,
            txnDate: new Date(r.txnDate),
            description: String(r.description || 'Bank Entry'),
            referenceNo: r.referenceNo || null,
            debitAmount: Number(r.debitAmount || 0),
            creditAmount: Number(r.creditAmount || 0),
            balance: r.balance !== undefined ? Number(r.balance) : null
          }
        }));
      }
      return out;
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/bank-transactions/suggest-matches', requireProPermission('pro.bank.reconcile'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const [txns, records] = await Promise.all([
      prisma.proBankTransaction.findMany({ where: { clientId: req.params.clientId, matchStatus: 'UNMATCHED' } }),
      prisma.proFinancialRecord.findMany({ where: { clientId: req.params.clientId, status: { not: 'VOID' } } })
    ]);

    let suggestedCount = 0;
    for (const t of txns) {
      const tAmt = Number(t.debitAmount || 0) || Number(t.creditAmount || 0);
      const cand = records.find((r) => {
        const rAmt = Number(r.debitAmount || 0) || Number(r.creditAmount || 0);
        const diffDays = Math.abs(new Date(t.txnDate) - new Date(r.entryDate)) / 86400000;
        return Math.abs(tAmt - rAmt) < 0.01 && diffDays <= 5;
      });
      if (cand) {
        await prisma.proBankTransaction.update({
          where: { id: t.id },
          data: { matchStatus: 'SUGGESTED', matchedRecordId: cand.id }
        });
        suggestedCount += 1;
      }
    }
    res.json({ message: `Suggested ${suggestedCount} candidate match(es) for review`, suggestedCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/bank-transactions/:txnId/reconcile', requireProPermission('pro.bank.reconcile'), async (req, res, next) => {
  try {
    const txn = await prisma.proBankTransaction.findFirst({ where: { id: req.params.txnId, workspaceId: req.proWorkspaceId } });
    if (!txn) throw new AppError('Bank transaction not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, txn.clientId);

    const updated = await prisma.proBankTransaction.update({
      where: { id: txn.id },
      data: {
        matchStatus: req.body.matchStatus || 'RECONCILED',
        matchedRecordId: req.body.matchedRecordId !== undefined ? req.body.matchedRecordId : txn.matchedRecordId,
        reconcileNote: req.body.reconcileNote || null,
        reconciledById: req.proUser.id,
        reconciledAt: new Date()
      }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 7. GST, TDS & COMPLIANCE CALENDAR + EXPORTS + SAVED FILTERS
// ============================================================================
router.get('/clients/:clientId/tax-records', requireProPermission('pro.tax.manage', 'pro.finance.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const { taxCategory, status, search, financialYearId } = req.query;
    const items = await prisma.proTaxRecord.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
        ...(taxCategory && taxCategory !== 'ALL' ? { taxCategory: String(taxCategory) } : {}),
        ...(status && status !== 'ALL' ? { status: String(status) } : {}),
        ...(search ? {
          OR: [
            { periodLabel: { contains: String(search), mode: 'insensitive' } },
            { sectionOrReturn: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(items);
  } catch (err) {
    next(err);
  }
});

router.get('/clients/:clientId/tax-records/export/:format', requireProPermission('pro.tax.manage', 'pro.finance.view'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const items = await prisma.proTaxRecord.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        ...(req.query.taxCategory && req.query.taxCategory !== 'ALL' ? { taxCategory: String(req.query.taxCategory) } : {})
      },
      orderBy: { createdAt: 'desc' }
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: `GST & TDS Tax Records — ${client.companyName}`,
      subtitle: 'Tax Reconciliation Register (DEMO / Workspace Managed)',
      filename: `${client.clientCode}-gst-tds-register`,
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'taxCategory', label: 'Category', width: 12 },
        { key: 'periodLabel', label: 'Period', width: 22 },
        { key: 'sectionOrReturn', label: 'Section / Return', width: 24 },
        { key: 'taxableAmount', label: 'Taxable', align: 'right', numeric: true, width: 15 },
        { key: 'taxAmount', label: 'Tax', align: 'right', numeric: true, width: 15 },
        { key: 'itcClaimed', label: 'ITC Claimed', align: 'right', numeric: true, width: 15 },
        { key: 'status', label: 'Status', width: 14 }
      ],
      rows: items.map((t) => ({
        taxCategory: t.taxCategory,
        periodLabel: t.periodLabel,
        sectionOrReturn: t.sectionOrReturn,
        taxableAmount: Number(t.taxableAmount || 0).toFixed(2),
        taxAmount: Number(t.taxAmount || 0).toFixed(2),
        itcClaimed: Number(t.itcClaimed || 0).toFixed(2),
        status: t.status
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/tax-records', requireProPermission('pro.tax.manage'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      financialYearId: z.string().optional().nullable(),
      taxCategory: z.enum(['GST', 'TDS']),
      periodLabel: z.string().min(2),
      sectionOrReturn: z.string().min(2),
      taxableAmount: z.union([z.number(), z.string()]).default(0),
      taxAmount: z.union([z.number(), z.string()]).default(0),
      itcClaimed: z.union([z.number(), z.string()]).default(0),
      challanOrRef: z.string().optional().nullable(),
      dueDate: z.string().optional().nullable(),
      status: z.string().default('PENDING'),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const rec = await prisma.proTaxRecord.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        financialYearId: body.financialYearId || null,
        taxCategory: body.taxCategory,
        periodLabel: body.periodLabel.trim(),
        sectionOrReturn: body.sectionOrReturn.trim(),
        taxableAmount: Number(body.taxableAmount || 0),
        taxAmount: Number(body.taxAmount || 0),
        itcClaimed: Number(body.itcClaimed || 0),
        challanOrRef: body.challanOrRef || null,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        status: body.status,
        notes: body.notes || null,
        createdById: req.proUser.id
      }
    });
    res.status(201).json(rec);
  } catch (err) {
    next(err);
  }
});

router.get('/compliance-tasks', requireProPermission('pro.tax.manage', 'pro.audit.view', 'pro.client.view'), async (req, res, next) => {
  try {
    const { clientId, status, category, search, dateFrom, dateTo } = req.query;
    const tasks = await prisma.proComplianceTask.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        ...(req.proUser.isOwner ? {} : { clientId: { in: req.assignedClientIds } }),
        ...(clientId && clientId !== 'ALL' ? { clientId: String(clientId) } : {}),
        ...(status && status !== 'ALL' ? { status: String(status) } : {}),
        ...(category && category !== 'ALL' ? { category: String(category) } : {}),
        ...(dateFrom || dateTo ? {
          dueDate: {
            ...(dateFrom ? { gte: new Date(String(dateFrom)) } : {}),
            ...(dateTo ? { lte: new Date(String(dateTo)) } : {})
          }
        } : {}),
        ...(search ? { title: { contains: String(search), mode: 'insensitive' } } : {})
      },
      include: { client: { select: { id: true, clientCode: true, companyName: true } } },
      orderBy: { dueDate: 'asc' }
    });
    res.json(tasks);
  } catch (err) {
    next(err);
  }
});

router.get('/compliance-tasks/export/:format', requireProPermission('pro.tax.manage', 'pro.audit.view', 'pro.client.view'), async (req, res, next) => {
  try {
    const tasks = await prisma.proComplianceTask.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        ...(req.proUser.isOwner ? {} : { clientId: { in: req.assignedClientIds } }),
        ...(req.query.clientId && req.query.clientId !== 'ALL' ? { clientId: String(req.query.clientId) } : {}),
        ...(req.query.status && req.query.status !== 'ALL' ? { status: String(req.query.status) } : {})
      },
      include: { client: { select: { companyName: true } } },
      orderBy: { dueDate: 'asc' }
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Statutory & Audit Compliance Calendar',
      subtitle: `${tasks.length} compliance tasks`,
      filename: 'pro-compliance-calendar',
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'client', label: 'Client', width: 28 },
        { key: 'category', label: 'Category', width: 14 },
        { key: 'title', label: 'Task', width: 38 },
        { key: 'dueDate', label: 'Due Date', width: 14 },
        { key: 'status', label: 'Status', width: 14 }
      ],
      rows: tasks.map((t) => ({
        client: t.client?.companyName || '',
        category: t.category,
        title: t.title,
        dueDate: new Date(t.dueDate).toISOString().slice(0, 10),
        status: t.status
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/compliance-tasks', requireProPermission('pro.tax.manage', 'pro.audit.manage'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      financialYearId: z.string().optional().nullable(),
      title: z.string().min(2),
      category: z.string().default('GST'),
      dueDate: z.string(),
      assignedUserId: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const task = await prisma.proComplianceTask.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        financialYearId: body.financialYearId || null,
        title: body.title.trim(),
        category: body.category,
        dueDate: new Date(body.dueDate),
        assignedUserId: body.assignedUserId || req.proUser.id,
        notes: body.notes || null,
        createdById: req.proUser.id
      },
      include: { client: { select: { id: true, clientCode: true, companyName: true } } }
    });
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
});

router.patch('/compliance-tasks/:taskId', requireProPermission('pro.tax.manage', 'pro.audit.manage'), async (req, res, next) => {
  try {
    const task = await prisma.proComplianceTask.findFirst({ where: { id: req.params.taskId, workspaceId: req.proWorkspaceId } });
    if (!task) throw new AppError('Task not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, task.clientId);

    const updated = await prisma.proComplianceTask.update({
      where: { id: task.id },
      data: {
        ...(req.body.status ? { status: req.body.status } : {}),
        ...(req.body.notes !== undefined ? { notes: req.body.notes } : {}),
        ...(req.body.evidenceDocId !== undefined ? { evidenceDocId: req.body.evidenceDocId } : {}),
        ...(req.body.sendReminder ? { reminderSentAt: new Date() } : {})
      }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 8. SAVED FILTER VIEWS (PER USER / MODULE)
// ============================================================================
router.get('/saved-filters', async (req, res, next) => {
  try {
    const module = req.query.module ? String(req.query.module) : undefined;
    const list = await prisma.proSavedFilter.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        userId: req.proUser.id,
        ...(module ? { module } : {})
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(list);
  } catch (err) {
    next(err);
  }
});

router.post('/saved-filters', async (req, res, next) => {
  try {
    const body = z.object({
      module: z.string().min(2),
      name: z.string().min(2).max(60),
      filtersJson: z.record(z.any())
    }).parse(req.body);
    const saved = await prisma.proSavedFilter.create({
      data: {
        workspaceId: req.proWorkspaceId,
        userId: req.proUser.id,
        module: body.module,
        name: body.name.trim(),
        filtersJson: body.filtersJson
      }
    });
    res.status(201).json(saved);
  } catch (err) {
    next(err);
  }
});

router.delete('/saved-filters/:filterId', async (req, res, next) => {
  try {
    await prisma.proSavedFilter.deleteMany({
      where: { id: req.params.filterId, workspaceId: req.proWorkspaceId, userId: req.proUser.id }
    });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
