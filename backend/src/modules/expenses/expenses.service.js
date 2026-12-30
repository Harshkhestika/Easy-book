import dayjs from 'dayjs';
import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextCompanySeq } from '../../utils/idGenerator.js';
import { postDoubleEntryVoucher, reversePostedVoucherTx } from '../../accounting/voucherEngine.js';
import { resolveDateRange } from '../../utils/dateRange.js';
import { getIO } from '../../sockets/index.js';

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Snacks & Refreshments',
  'Electricity Bill',
  'Water Bill',
  'Internet & Telephone',
  'Rent',
  'Staff Salary',
  'Transportation',
  'Vehicle Fuel',
  'Maintenance & Repair',
  'Cleaning',
  'Office Supplies',
  'Packaging',
  'Miscellaneous'
];

function mapPaymentMethod(m) {
  if (!m || m === 'OTHER') return 'BANK_TRANSFER';
  return m;
}

async function getActiveFY(tx, companyId) {
  let fy = await tx.financialYear.findFirst({ where: { companyId, isClosed: false } });
  if (!fy) {
    fy = await tx.financialYear.create({
      data: {
        companyId,
        label: '26-27',
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T23:59:59.999Z')
      }
    });
  }
  return fy;
}

async function resolveCashOrBankLedger(tx, companyId, branch, method) {
  if (method !== 'CASH') {
    const bank = await tx.ledger.findFirst({ where: { companyId, name: 'Company Bank Account' } });
    if (bank) return bank;
  }
  let cash = await tx.ledger.findFirst({
    where: { companyId, branchId: branch.id, name: { startsWith: 'Cash-in-Hand' } }
  });
  if (!cash) {
    const cashGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId, name: 'Cash-in-Hand' } }
    });
    cash = await tx.ledger.create({
      data: {
        companyId,
        branchId: branch.id,
        ledgerGroupId: cashGroup.id,
        name: `Cash-in-Hand (${branch.sequenceCode})`,
        nature: 'ASSET',
        isSystem: true
      }
    });
  }
  return cash;
}

async function ensureExpenseLedger(tx, companyId, categoryName) {
  const expGroup = await tx.ledgerGroup.findUnique({
    where: { companyId_name: { companyId, name: 'Indirect Expenses' } }
  });
  const ledgerName = `Expense: ${categoryName}`;
  let expLedger = await tx.ledger.findFirst({
    where: { companyId, name: { equals: ledgerName, mode: 'insensitive' } }
  });
  if (!expLedger) {
    expLedger = await tx.ledger.create({
      data: {
        companyId,
        ledgerGroupId: expGroup.id,
        name: ledgerName,
        nature: 'EXPENSE',
        isSystem: false
      }
    });
  }
  return expLedger;
}

export async function ensureDefaultCategories(companyId) {
  const count = await prisma.expenseCategory.count({ where: { companyId } });
  if (count === 0) {
    await prisma.expenseCategory.createMany({
      data: DEFAULT_EXPENSE_CATEGORIES.map((name) => ({
        companyId,
        name,
        isDefault: true,
        isActive: true
      })),
      skipDuplicates: true
    });
  }
}

export async function listExpenseCategories(req) {
  await ensureDefaultCategories(req.companyId);
  const isOwner = req.user.userType === 'OWNER';
  return prisma.expenseCategory.findMany({
    where: {
      companyId: req.companyId,
      ...(isOwner ? {} : { isActive: true })
    },
    orderBy: [{ isDefault: 'desc' }, { name: 'asc' }]
  });
}

export async function createExpenseCategory(ownerUser, input, meta) {
  await ensureDefaultCategories(ownerUser.companyId);
  const existing = await prisma.expenseCategory.findFirst({
    where: { companyId: ownerUser.companyId, name: { equals: input.name, mode: 'insensitive' } }
  });
  if (existing) throw new AppError(`Category "${input.name}" already exists`, 409, 'CATEGORY_EXISTS');

  const cat = await prisma.expenseCategory.create({
    data: { companyId: ownerUser.companyId, name: input.name, isDefault: false, isActive: true }
  });
  await prisma.auditLog.create({
    data: {
      companyId: ownerUser.companyId,
      userId: ownerUser.id,
      userUid: ownerUser.uid,
      userRole: ownerUser.userType,
      module: 'EXPENSES',
      action: 'EXPENSE_CATEGORY_CREATED',
      entityId: cat.id,
      newValue: { name: cat.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });
  return cat;
}

export async function updateExpenseCategory(ownerUser, catId, input, meta) {
  const cat = await prisma.expenseCategory.findFirst({ where: { id: catId, companyId: ownerUser.companyId } });
  if (!cat) throw new AppError('Expense category not found', 404, 'NOT_FOUND');

  const updated = await prisma.expenseCategory.update({
    where: { id: catId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(typeof input.isActive === 'boolean' ? { isActive: input.isActive } : {})
    }
  });
  await prisma.auditLog.create({
    data: {
      companyId: ownerUser.companyId,
      userId: ownerUser.id,
      userUid: ownerUser.uid,
      userRole: ownerUser.userType,
      module: 'EXPENSES',
      action: 'EXPENSE_CATEGORY_UPDATED',
      entityId: catId,
      previousValue: { name: cat.name, isActive: cat.isActive },
      newValue: input,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });
  return updated;
}

function buildExpenseDateBounds(query = {}) {
  const { dateRange = 'ALL', startDate, endDate } = query;
  if (dateRange === 'ALL') return null;
  if (dateRange === 'THIS_WEEK') {
    return {
      start: dayjs().startOf('week').toDate(),
      end: dayjs().endOf('day').toDate(),
      label: 'This Week'
    };
  }
  return resolveDateRange(dateRange, startDate, endDate);
}

export async function getExpensesDashboard(req, query = {}) {
  await ensureDefaultCategories(req.companyId);
  const isOwner = req.user.userType === 'OWNER';
  const { branchId, locationType, category, method, createdByUid, status, search } = query;

  let scopedBranchIds = req.allowedBranchIds;
  if (isOwner && branchId && branchId !== 'ALL') {
    scopedBranchIds = [branchId];
  }

  const bounds = buildExpenseDateBounds(query);

  const baseWhere = {
    companyId: req.companyId,
    branchId: { in: scopedBranchIds },
    ...(isOwner && locationType && locationType !== 'ALL' ? { locationType } : {}),
    ...(category && category !== 'ALL' ? { category } : {}),
    ...(method && method !== 'ALL' ? { method: mapPaymentMethod(method) } : {}),
    ...(createdByUid && createdByUid !== 'ALL' ? { createdByUid } : {}),
    ...(status && status !== 'ALL' ? { status } : {}),
    ...(bounds ? { expenseDate: { gte: bounds.start, lte: bounds.end } } : {}),
    ...(search?.trim()
      ? {
          OR: [
            { title: { contains: search.trim(), mode: 'insensitive' } },
            { expenseNo: { contains: search.trim(), mode: 'insensitive' } },
            { category: { contains: search.trim(), mode: 'insensitive' } },
            { vendorName: { contains: search.trim(), mode: 'insensitive' } },
            { description: { contains: search.trim(), mode: 'insensitive' } },
            { createdByUid: { contains: search.trim(), mode: 'insensitive' } }
          ]
        }
      : {})
  };

  const todayStart = dayjs().startOf('day').toDate();
  const weekStart = dayjs().startOf('week').toDate();
  const monthStart = dayjs().startOf('month').toDate();
  const nowEnd = dayjs().endOf('day').toDate();

  const [expenses, allScopedNonCancelled, branches] = await Promise.all([
    prisma.expense.findMany({
      where: baseWhere,
      include: {
        branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } }
      },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      take: 300
    }),
    prisma.expense.findMany({
      where: {
        companyId: req.companyId,
        branchId: { in: scopedBranchIds },
        status: { in: ['APPROVED', 'PENDING_APPROVAL'] },
        ...(isOwner && locationType && locationType !== 'ALL' ? { locationType } : {})
      },
      include: { branch: { select: { id: true, branchCode: true, branchType: true, name: true } } }
    }),
    prisma.branch.findMany({
      where: { companyId: req.companyId, id: { in: scopedBranchIds } },
      select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true }
    })
  ]);

  let todayTotal = new Decimal(0);
  let weekTotal = new Decimal(0);
  let monthTotal = new Decimal(0);
  let pendingCount = 0;

  for (const ex of allScopedNonCancelled) {
    if (ex.status === 'PENDING_APPROVAL') pendingCount += 1;
    if (ex.status !== 'APPROVED') continue;
    const dt = new Date(ex.expenseDate);
    if (dt >= todayStart && dt <= nowEnd) todayTotal = todayTotal.plus(ex.amount);
    if (dt >= weekStart && dt <= nowEnd) weekTotal = weekTotal.plus(ex.amount);
    if (dt >= monthStart && dt <= nowEnd) monthTotal = monthTotal.plus(ex.amount);
  }

  const activeFiltered = expenses.filter((e) => e.status === 'APPROVED');
  const filteredTotal = activeFiltered.reduce((s, e) => s.plus(e.amount), new Decimal(0));
  const regularTotal = activeFiltered.filter((e) => (e.branch?.branchType || e.locationType) !== 'WAREHOUSE').reduce((s, e) => s.plus(e.amount), new Decimal(0));
  const warehouseTotal = activeFiltered.filter((e) => (e.branch?.branchType || e.locationType) === 'WAREHOUSE').reduce((s, e) => s.plus(e.amount), new Decimal(0));

  const catMap = new Map();
  const methodMap = new Map();
  const branchMap = new Map(branches.map((b) => [b.id, { branchId: b.id, branchCode: b.branchCode, branchType: b.branchType, name: b.name, totalAmount: 0, count: 0 }]));

  for (const ex of activeFiltered) {
    const amt = Number(ex.amount);
    const c = catMap.get(ex.category) || { category: ex.category, amount: 0, count: 0 };
    c.amount = Number((c.amount + amt).toFixed(2));
    c.count += 1;
    catMap.set(ex.category, c);

    const m = methodMap.get(ex.method) || { method: ex.method, amount: 0, count: 0 };
    m.amount = Number((m.amount + amt).toFixed(2));
    m.count += 1;
    methodMap.set(ex.method, m);

    const bm = branchMap.get(ex.branchId);
    if (bm) {
      bm.totalAmount = Number((bm.totalAmount + amt).toFixed(2));
      bm.count += 1;
    }
  }

  const staffUids = Array.from(new Set(allScopedNonCancelled.map((e) => e.createdByUid)));

  return {
    summary: {
      todayTotal: Number(todayTotal.toFixed(2)),
      weekTotal: Number(weekTotal.toFixed(2)),
      monthTotal: Number(monthTotal.toFixed(2)),
      totalExpenses: Number(filteredTotal.toFixed(2)),
      regularBranchesTotal: Number(regularTotal.toFixed(2)),
      warehousesTotal: Number(warehouseTotal.toFixed(2)),
      pendingApprovalCount: pendingCount,
      recordCount: expenses.length
    },
    categoryBreakdown: Array.from(catMap.values()).sort((a, b) => b.amount - a.amount),
    methodBreakdown: Array.from(methodMap.values()).sort((a, b) => b.amount - a.amount),
    branchComparison: Array.from(branchMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
    addedByUids: staffUids,
    expenses
  };
}

export async function createExpense(req, input, filename, meta) {
  const isOwner = req.user.userType === 'OWNER';
  const branchId = isOwner ? (input.branchId || req.allowedBranchIds[0]) : req.allowedBranchIds[0];

  if (!branchId || !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Unauthorized or invalid branch for expense', 403, 'BRANCH_FORBIDDEN');
  }
  if (!isOwner && input.branchId && input.branchId !== branchId) {
    throw new AppError('Employees can only record expenses in their own assigned branch', 403, 'BRANCH_FORBIDDEN');
  }

  if (input.idempotencyKey) {
    const dup = await prisma.expense.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: { branch: { select: { id: true, branchCode: true, branchType: true, name: true } } }
    });
    if (dup) return { expense: dup, duplicate: true };
  }

  const branch = await prisma.branch.findFirst({ where: { id: branchId, companyId: req.companyId, isActive: true } });
  if (!branch) throw new AppError('Active branch/warehouse not found', 404, 'BRANCH_NOT_FOUND');

  await ensureDefaultCategories(req.companyId);
  const catRow = await prisma.expenseCategory.findFirst({
    where: { companyId: req.companyId, name: { equals: input.category, mode: 'insensitive' } }
  });

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });
  const amt = new Decimal(input.amount);
  const mappedMethod = mapPaymentMethod(input.method);

  const canDirectApprove = isOwner || (req.permissionKeys || []).includes('expenses.approve');
  const limitRaw = req.user.maxExpenseApprovalLimit ?? company.expenseApprovalThreshold;
  const needsApproval = !canDirectApprove && limitRaw != null && Number(limitRaw) > 0 && amt.gt(Number(limitRaw));

  const attachmentUrl = filename ? `/uploads/${filename}` : null;

  const created = await prisma.$transaction(async (tx) => {
    const seq = await nextCompanySeq(tx, req.companyId, 'EXPENSE');
    const expenseNo = `EXP-${dayjs().format('YYYY')}-${String(seq).padStart(4, '0')}`;
    const expDate = input.expenseDate ? new Date(input.expenseDate) : new Date();

    let voucherId = null;
    if (!needsApproval) {
      const fy = await getActiveFY(tx, req.companyId);
      const cashOrBank = await resolveCashOrBankLedger(tx, req.companyId, branch, mappedMethod);
      const expLedger = await ensureExpenseLedger(tx, req.companyId, input.category);
      const voucher = await postDoubleEntryVoucher(tx, {
        companyId: req.companyId,
        branchId: branch.id,
        financialYearId: fy.id,
        type: 'PAYMENT',
        date: expDate,
        narration: `${expenseNo} · ${input.title} (${input.category})`,
        createdByUid: req.user.uid,
        entries: [
          { ledgerId: expLedger.id, debit: amt.toFixed(2) },
          { ledgerId: cashOrBank.id, credit: amt.toFixed(2) }
        ]
      });
      voucherId = voucher.id;
    }

    const expense = await tx.expense.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        locationType: branch.branchType,
        expenseNo,
        title: input.title,
        categoryId: catRow?.id || null,
        category: catRow?.name || input.category,
        amount: amt.toFixed(2),
        method: mappedMethod,
        expenseDate: expDate,
        vendorName: input.vendorName || null,
        description: input.description || null,
        remarks: input.remarks || null,
        attachmentUrl,
        status: needsApproval ? 'PENDING_APPROVAL' : 'APPROVED',
        approvedByUid: needsApproval ? null : req.user.uid,
        approvedAt: needsApproval ? null : new Date(),
        idempotencyKey: input.idempotencyKey || null,
        createdByUid: req.user.uid,
        voucherId
      },
      include: {
        branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } }
      }
    });

    if (needsApproval) {
      const owners = await tx.user.findMany({ where: { companyId: req.companyId, userType: 'OWNER', isActive: true }, select: { id: true } });
      for (const o of owners) {
        await tx.notification.create({
          data: {
            companyId: req.companyId,
            recipientUserId: o.id,
            type: 'EXPENSE_APPROVAL_REQUIRED',
            title: `Expense Approval Required: ${expenseNo}`,
            message: `${req.user.uid} at ${branch.name} submitted Rs.${amt.toFixed(2)} (${input.title}) above approval threshold.`,
            metadata: { expenseId: expense.id, branchId: branch.id, route: '/owner/expenses' }
          }
        });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'EXPENSES',
        action: needsApproval ? 'EXPENSE_SUBMITTED_FOR_APPROVAL' : 'EXPENSE_RECORDED',
        entityId: expense.id,
        newValue: { expenseNo, title: expense.title, category: expense.category, amount: amt.toNumber(), status: expense.status },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return expense;
  });

  const io = getIO();
  if (io) {
    io.to(`company:${req.companyId}:owners`).emit('accounting:updated', { branchId: branch.id });
    io.to(`branch:${branch.id}`).emit('accounting:updated', { branchId: branch.id });
  }

  return { expense: created, duplicate: false };
}

export async function updateExpense(req, expenseId, input, meta) {
  const existing = await prisma.expense.findFirst({
    where: { id: expenseId, companyId: req.companyId },
    include: { branch: true }
  });
  if (!existing) throw new AppError('Expense not found', 404, 'NOT_FOUND');

  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(existing.branchId)) {
    throw new AppError('Cannot modify expense from another branch', 403, 'BRANCH_FORBIDDEN');
  }
  if (existing.status === 'CANCELLED') {
    throw new AppError('Cancelled expenses cannot be edited', 400, 'EXPENSE_CANCELLED');
  }

  const canApprove = req.user.userType === 'OWNER' || (req.permissionKeys || []).includes('expenses.approve');
  if (existing.status === 'APPROVED' && !canApprove) {
    throw new AppError('Approved expenses require manager/owner approval permission to edit', 403, 'APPROVED_EXPENSE_EDIT_FORBIDDEN');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const nextAmount = input.amount !== undefined ? new Decimal(input.amount) : new Decimal(existing.amount);
    const nextMethod = input.method ? mapPaymentMethod(input.method) : existing.method;
    const nextCategory = input.category || existing.category;
    const nextTitle = input.title || existing.title || nextCategory;
    const nextDate = input.expenseDate ? new Date(input.expenseDate) : existing.expenseDate;

    let voucherId = existing.voucherId;
    if (existing.status === 'APPROVED' && (input.amount !== undefined || input.category !== undefined || input.method !== undefined)) {
      if (existing.voucherId) {
        await reversePostedVoucherTx(tx, {
          voucherId: existing.voucherId,
          companyId: req.companyId,
          actorUid: req.user.uid,
          reason: `Expense ${existing.expenseNo || existing.id} edited by ${req.user.uid}`
        });
      }
      const fy = await getActiveFY(tx, req.companyId);
      const cashOrBank = await resolveCashOrBankLedger(tx, req.companyId, existing.branch, nextMethod);
      const expLedger = await ensureExpenseLedger(tx, req.companyId, nextCategory);
      const voucher = await postDoubleEntryVoucher(tx, {
        companyId: req.companyId,
        branchId: existing.branchId,
        financialYearId: fy.id,
        type: 'PAYMENT',
        date: nextDate,
        narration: `${existing.expenseNo || 'EXP'} · ${nextTitle} (${nextCategory}) [Edited]`,
        createdByUid: req.user.uid,
        entries: [
          { ledgerId: expLedger.id, debit: nextAmount.toFixed(2) },
          { ledgerId: cashOrBank.id, credit: nextAmount.toFixed(2) }
        ]
      });
      voucherId = voucher.id;
    }

    const row = await tx.expense.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.amount !== undefined ? { amount: nextAmount.toFixed(2) } : {}),
        ...(input.method !== undefined ? { method: nextMethod } : {}),
        ...(input.expenseDate !== undefined ? { expenseDate: nextDate } : {}),
        ...(input.vendorName !== undefined ? { vendorName: input.vendorName || null } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.remarks !== undefined ? { remarks: input.remarks || null } : {}),
        voucherId
      },
      include: { branch: { select: { id: true, branchCode: true, branchType: true, name: true } } }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'EXPENSES',
        action: 'EXPENSE_EDITED',
        entityId: existing.id,
        previousValue: { title: existing.title, category: existing.category, amount: Number(existing.amount), method: existing.method },
        newValue: input,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  return updated;
}

export async function approveOrRejectExpense(req, expenseId, { action, remarks }, meta) {
  const existing = await prisma.expense.findFirst({
    where: { id: expenseId, companyId: req.companyId },
    include: { branch: true }
  });
  if (!existing) throw new AppError('Expense not found', 404, 'NOT_FOUND');
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(existing.branchId)) {
    throw new AppError('Cannot approve expense for another branch', 403, 'BRANCH_FORBIDDEN');
  }
  if (existing.status !== 'PENDING_APPROVAL') {
    throw new AppError(`Expense is already ${existing.status}`, 400, 'INVALID_STATUS');
  }

  const updated = await prisma.$transaction(async (tx) => {
    let voucherId = null;
    if (action === 'APPROVE') {
      const amt = new Decimal(existing.amount);
      const fy = await getActiveFY(tx, req.companyId);
      const cashOrBank = await resolveCashOrBankLedger(tx, req.companyId, existing.branch, existing.method);
      const expLedger = await ensureExpenseLedger(tx, req.companyId, existing.category);
      const voucher = await postDoubleEntryVoucher(tx, {
        companyId: req.companyId,
        branchId: existing.branchId,
        financialYearId: fy.id,
        type: 'PAYMENT',
        date: existing.expenseDate,
        narration: `${existing.expenseNo || 'EXP'} · ${existing.title || existing.category} (${existing.category})`,
        createdByUid: req.user.uid,
        entries: [
          { ledgerId: expLedger.id, debit: amt.toFixed(2) },
          { ledgerId: cashOrBank.id, credit: amt.toFixed(2) }
        ]
      });
      voucherId = voucher.id;
    }

    const row = await tx.expense.update({
      where: { id: existing.id },
      data: {
        status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        approvedByUid: req.user.uid,
        approvedAt: new Date(),
        ...(remarks ? { remarks } : {}),
        voucherId
      },
      include: { branch: { select: { id: true, branchCode: true, branchType: true, name: true } } }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'EXPENSES',
        action: action === 'APPROVE' ? 'EXPENSE_APPROVED' : 'EXPENSE_REJECTED',
        entityId: existing.id,
        newValue: { expenseNo: existing.expenseNo, status: row.status, remarks },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  return updated;
}

export async function cancelExpense(req, expenseId, reason, meta) {
  const existing = await prisma.expense.findFirst({
    where: { id: expenseId, companyId: req.companyId }
  });
  if (!existing) throw new AppError('Expense not found', 404, 'NOT_FOUND');
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(existing.branchId)) {
    throw new AppError('Cannot cancel expense from another branch', 403, 'BRANCH_FORBIDDEN');
  }
  if (existing.status === 'CANCELLED') {
    throw new AppError('Expense is already cancelled', 400, 'ALREADY_CANCELLED');
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (existing.voucherId) {
      await reversePostedVoucherTx(tx, {
        voucherId: existing.voucherId,
        companyId: req.companyId,
        actorUid: req.user.uid,
        reason: `Expense cancelled: ${reason}`
      });
    }

    const row = await tx.expense.update({
      where: { id: existing.id },
      data: {
        status: 'CANCELLED',
        cancelledByUid: req.user.uid,
        cancelledAt: new Date(),
        cancelReason: reason
      },
      include: { branch: { select: { id: true, branchCode: true, branchType: true, name: true } } }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'EXPENSES',
        action: 'EXPENSE_CANCELLED',
        entityId: existing.id,
        previousValue: { status: existing.status, amount: Number(existing.amount) },
        newValue: { status: 'CANCELLED', reason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  return updated;
}

export async function generateExpenseExcel(req, query = {}) {
  const [company, data] = await Promise.all([
    prisma.company.findUnique({ where: { id: req.companyId } }),
    getExpensesDashboard(req, query)
  ]);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'BillMaster';

  const sheet = workbook.addWorksheet('Branch Expenses');
  sheet.addRow([company?.name || 'Company', 'Daily Expenses Report']);
  sheet.addRow(['Generated', dayjs().format('DD MMM YYYY HH:mm'), 'Total Approved', data.summary.totalExpenses]);
  sheet.addRow([]);
  sheet.addRow(['Expense ID', 'Date', 'Location', 'Branch Type', 'Title', 'Category', 'Vendor', 'Amount', 'Payment Mode', 'Status', 'Added By']);
  sheet.getRow(4).font = { bold: true };

  data.expenses.forEach((e) => {
    sheet.addRow([
      e.expenseNo || e.id.slice(0, 8),
      dayjs(e.expenseDate).format('YYYY-MM-DD'),
      e.branch?.name || '-',
      e.branch?.branchType || e.locationType,
      e.title || e.category,
      e.category,
      e.vendorName || '-',
      Number(e.amount),
      e.method,
      e.status,
      e.createdByUid
    ]);
  });

  sheet.addRow([]);
  sheet.addRow(['', '', '', '', '', 'TOTAL (Approved)', '', data.summary.totalExpenses]);
  sheet.columns.forEach((c) => { c.width = 18; });

  const catSheet = workbook.addWorksheet('Category Totals');
  catSheet.addRow(['Category', 'Count', 'Total Amount']).font = { bold: true };
  data.categoryBreakdown.forEach((c) => catSheet.addRow([c.category, c.count, c.amount]));
  catSheet.addRow(['TOTAL', '', data.summary.totalExpenses]).font = { bold: true };
  catSheet.columns.forEach((c) => { c.width = 24; });

  const buffer = await workbook.xlsx.writeBuffer();
  return { buffer: Buffer.from(buffer), filename: `billmaster-expenses-${dayjs().format('YYYYMMDD')}.xlsx` };
}

export async function generateExpenseCsv(req, query = {}) {
  const data = await getExpensesDashboard(req, query);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Expense ID', 'Date', 'Branch', 'Type', 'Title', 'Category', 'Vendor', 'Amount', 'Method', 'Status', 'Added By'].map(esc).join(',')
  ];
  data.expenses.forEach((e) => {
    lines.push([
      e.expenseNo || e.id.slice(0, 8),
      dayjs(e.expenseDate).format('YYYY-MM-DD'),
      e.branch?.name || '-',
      e.branch?.branchType || e.locationType,
      e.title || e.category,
      e.category,
      e.vendorName || '-',
      Number(e.amount).toFixed(2),
      e.method,
      e.status,
      e.createdByUid
    ].map(esc).join(','));
  });
  return { csv: lines.join('\n'), filename: `billmaster-expenses-${dayjs().format('YYYYMMDD')}.csv` };
}

export async function generateExpensePdf(req, query = {}) {
  const [company, data] = await Promise.all([
    prisma.company.findUnique({ where: { id: req.companyId } }),
    getExpensesDashboard(req, query)
  ]);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), filename: `billmaster-expenses-${dayjs().format('YYYYMMDD')}.pdf` }));
    doc.on('error', reject);

    doc.fontSize(15).fillColor('#0F1F3D').text(`${company?.name || 'BillMaster'} — Expense Report`);
    doc.fontSize(9).fillColor('#64748B').text(`Generated: ${dayjs().format('DD MMM YYYY HH:mm')} | Records: ${data.expenses.length} | Total Approved: Rs.${data.summary.totalExpenses.toFixed(2)}`);
    doc.moveDown(0.8);

    doc.fontSize(9).fillColor('#0F172A').text('Expense Entries', { underline: true });
    doc.moveDown(0.3);
    data.expenses.slice(0, 80).forEach((e, idx) => {
      doc.fontSize(8).fillColor('#1E293B').text(
        `${idx + 1}. [${e.expenseNo || '-'}] ${dayjs(e.expenseDate).format('DD/MM/YY')} | ${e.branch?.name} (${e.locationType}) | ${e.category} — ${e.title || e.description || '-'} | ${e.method} | Rs.${Number(e.amount).toFixed(2)} | ${e.status}`
      );
    });

    doc.moveDown(0.8);
    doc.fontSize(9).fillColor('#0F172A').text('Category-Wise Summary', { underline: true });
    data.categoryBreakdown.forEach((c) => {
      doc.fontSize(8).fillColor('#334155').text(`- ${c.category} (${c.count}): Rs.${c.amount.toFixed(2)}`);
    });
    doc.moveDown(0.4);
    doc.fontSize(10).fillColor('#2563EB').text(`Overall Total (Approved): Rs.${data.summary.totalExpenses.toFixed(2)}`);

    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      doc.switchToPage(i);
      doc.fontSize(7.5).fillColor('#64748B').text(`Page ${i + 1} of ${range.count}`, 36, doc.page.height - 28, { align: 'right', width: doc.page.width - 72 });
    }

    doc.end();
  });
}
