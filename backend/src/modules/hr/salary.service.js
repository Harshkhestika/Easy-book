import dayjs from 'dayjs';
import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextYearlyCompanyDocNo } from '../../utils/idGenerator.js';
import { dispatchHrNotifications, ensureHrDefaults, findBranchApproverIds } from './hr.helpers.js';

function computeComponentBreakdown(salaryType, basicSalary, rawComponents = [], templateComponents = []) {
  const basic = new Decimal(basicSalary || 0);
  let allowancesTotal = new Decimal(0);
  let otherEarningsTotal = new Decimal(0);
  let deductionsTotal = new Decimal(0);

  const normalized = [];
  const tplByCode = new Map(templateComponents.map((c) => [c.code, c]));

  for (const item of rawComponents) {
    const tpl = tplByCode.get(item.code) || {};
    const type = item.type || tpl.type || 'EARNING';
    const category = item.category || tpl.category || (type === 'EARNING' ? 'ALLOWANCE' : 'OTHER');
    const calcMode = item.calcMode || tpl.calcMode || 'FIXED';
    const val = new Decimal(item.value ?? item.amount ?? 0);

    let computedAmt = val;
    if (calcMode === 'PERCENT_OF_BASIC') {
      computedAmt = basic.mul(val).div(100);
    }
    const amtNum = Number(computedAmt.toFixed(2));
    normalized.push({
      code: item.code || tpl.code || 'CUSTOM',
      name: item.name || tpl.name || 'Component',
      type,
      category,
      calcMode,
      inputValue: Number(val.toFixed(2)),
      amount: amtNum,
      isStatutory: Boolean(item.isStatutory ?? tpl.isStatutory)
    });

    if (type === 'EARNING') {
      if (category === 'BASIC') continue;
      if (category === 'ALLOWANCE') allowancesTotal = allowancesTotal.plus(computedAmt);
      else otherEarningsTotal = otherEarningsTotal.plus(computedAmt);
    } else {
      deductionsTotal = deductionsTotal.plus(computedAmt);
    }
  }

  // Resolve any PERCENT_OF_GROSS deductions after earnings are totaled
  const grossEarnings = basic.plus(allowancesTotal).plus(otherEarningsTotal);
  for (const row of normalized) {
    if (row.type === 'DEDUCTION' && row.calcMode === 'PERCENT_OF_GROSS') {
      deductionsTotal = deductionsTotal.minus(row.amount);
      const recalculated = grossEarnings.mul(row.inputValue).div(100);
      row.amount = Number(recalculated.toFixed(2));
      deductionsTotal = deductionsTotal.plus(recalculated);
    }
  }

  return {
    normalized,
    basicSalary: Number(basic.toFixed(2)),
    allowancesTotal: Number(allowancesTotal.toFixed(2)),
    otherEarningsTotal: Number(otherEarningsTotal.toFixed(2)),
    grossMonthlySalary: Number(grossEarnings.toFixed(2)),
    deductionsTotal: Number(deductionsTotal.toFixed(2))
  };
}

export async function listEmployeeSalaries(req, query = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const canViewAllBranch = isOwner || perms.has('salary.view_employees') || perms.has('payroll.generate') || perms.has('salary.reports');

  if (!canViewAllBranch) {
    throw new AppError('You do not have permission to view employee salary profiles', 403, 'SALARY_ACCESS_DENIED');
  }

  let branchIds = req.scopedBranchIds || [];
  if (isOwner && query.locationType && ['REGULAR', 'WAREHOUSE'].includes(query.locationType)) {
    const brs = await prisma.branch.findMany({
      where: { companyId: req.companyId, branchType: query.locationType, isActive: true },
      select: { id: true }
    });
    branchIds = brs.map((b) => b.id);
  }

  const staff = await prisma.user.findMany({
    where: {
      companyId: req.companyId,
      isDeleted: false,
      userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] },
      branchAssignments: { some: { branchId: { in: branchIds }, isCurrent: true } }
    },
    select: {
      id: true,
      uid: true,
      fullName: true,
      userType: true,
      isActive: true,
      role: { select: { name: true } },
      employeeProfile: { select: { designation: true, department: true, joiningDate: true, bankAccountNo: true, bankIfsc: true, bankName: true, upiId: true } },
      branchAssignments: {
        where: { isCurrent: true },
        select: { branchId: true, branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } } }
      },
      employeeSalaries: {
        where: { isCurrent: true },
        orderBy: { effectiveFrom: 'desc' },
        take: 1
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  const q = query.search?.trim().toLowerCase();
  return staff
    .filter((u) => {
      if (!q) return true;
      return `${u.fullName} ${u.uid} ${u.employeeProfile?.designation || ''}`.toLowerCase().includes(q);
    })
    .map((u) => ({
      userId: u.id,
      uid: u.uid,
      fullName: u.fullName,
      userType: u.userType,
      isActive: u.isActive,
      roleName: u.role?.name || u.userType,
      designation: u.employeeProfile?.designation || u.role?.name || 'Staff',
      department: u.employeeProfile?.department || 'Operations',
      joiningDate: u.employeeProfile?.joiningDate || null,
      bankDetails: u.employeeProfile,
      branch: u.branchAssignments[0]?.branch || null,
      salary: u.employeeSalaries[0] || null
    }));
}

export async function getEmployeeSalaryDetail(req, targetUserId) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const isSelf = targetUserId === req.user.id;

  if (isSelf && !isOwner && !perms.has('salary.view_own') && !perms.has('salary.view_employees')) {
    throw new AppError('Permission salary.view_own required to view salary profile', 403, 'SALARY_ACCESS_DENIED');
  }
  if (!isSelf && !isOwner && !perms.has('salary.view_employees')) {
    throw new AppError('Unauthorized to view another employee salary', 403, 'SALARY_ACCESS_DENIED');
  }

  const user = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId, isDeleted: false },
    select: {
      id: true,
      uid: true,
      fullName: true,
      email: true,
      mobile: true,
      userType: true,
      employeeProfile: true,
      role: { select: { name: true } },
      branchAssignments: {
        where: { isCurrent: true },
        include: { branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } } }
      }
    }
  });
  if (!user) throw new AppError('Employee not found', 404, 'NOT_FOUND');

  if (!isSelf && !isOwner) {
    const branchId = user.branchAssignments[0]?.branchId;
    if (!branchId || !req.allowedBranchIds.includes(branchId)) {
      throw new AppError('Managers can only view salary details for employees in their assigned branch', 403, 'BRANCH_FORBIDDEN');
    }
  }

  const [salaryHistory, advances, salarySlips] = await Promise.all([
    prisma.employeeSalary.findMany({
      where: { companyId: req.companyId, userId: targetUserId },
      orderBy: [{ isCurrent: 'desc' }, { effectiveFrom: 'desc' }]
    }),
    prisma.salaryAdvance.findMany({
      where: { companyId: req.companyId, userId: targetUserId },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.payrollItem.findMany({
      where: {
        companyId: req.companyId,
        userId: targetUserId,
        payroll: { status: { in: ['APPROVED', 'PARTIALLY_PAID', 'PAID'] } }
      },
      include: {
        payroll: { select: { payrollNo: true, month: true, year: true, status: true, approvedAt: true } },
        payments: { orderBy: { paymentDate: 'desc' } }
      },
      orderBy: [{ payroll: { year: 'desc' } }, { payroll: { month: 'desc' } }]
    })
  ]);

  return {
    employee: user,
    currentSalary: salaryHistory.find((s) => s.isCurrent) || null,
    salaryHistory,
    advances,
    salarySlips
  };
}

export async function saveEmployeeSalary(req, targetUserId, input, meta) {
  await ensureHrDefaults(prisma, req.companyId);
  const isOwner = req.user.userType === 'OWNER';
  if (!isOwner && targetUserId === req.user.id) {
    throw new AppError('You cannot set or modify your own salary structure', 403, 'SELF_APPROVAL_FORBIDDEN');
  }

  const targetUser = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId, isDeleted: false, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } },
    include: {
      employeeProfile: true,
      branchAssignments: { where: { isCurrent: true }, include: { branch: true } },
      employeeSalaries: { where: { isCurrent: true } }
    }
  });
  if (!targetUser) throw new AppError('Employee not found', 404, 'NOT_FOUND');

  const branchId = input.branchId || targetUser.branchAssignments[0]?.branchId;
  if (!branchId) throw new AppError('Employee must have an assigned branch/warehouse', 400, 'NO_ASSIGNED_BRANCH');

  if (!isOwner && !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Managers cannot manage salary outside their assigned branch', 403, 'BRANCH_FORBIDDEN');
  }

  const templates = await prisma.salaryComponent.findMany({ where: { companyId: req.companyId } });
  const breakdown = computeComponentBreakdown(
    input.salaryType,
    input.basicSalary,
    input.components || [],
    templates
  );

  const effectiveFrom = input.effectiveFrom ? new Date(input.effectiveFrom) : new Date();
  const dailyRate = input.salaryType === 'DAILY'
    ? Number(input.dailyRate || breakdown.basicSalary)
    : Number(new Decimal(breakdown.grossMonthlySalary).div(30).toFixed(2));
  const hourlyRate = input.salaryType === 'HOURLY'
    ? Number(input.hourlyRate || breakdown.basicSalary)
    : Number(new Decimal(dailyRate).div(8).toFixed(2));

  const saved = await prisma.$transaction(async (tx) => {
    const prev = targetUser.employeeSalaries[0] || null;
    if (prev) {
      await tx.employeeSalary.updateMany({
        where: { companyId: req.companyId, userId: targetUserId, isCurrent: true },
        data: { isCurrent: false, status: 'SUPERSEDED' }
      });
    }

    const row = await tx.employeeSalary.create({
      data: {
        companyId: req.companyId,
        userId: targetUserId,
        branchId,
        designation: input.designation || targetUser.employeeProfile?.designation || 'Staff',
        salaryType: input.salaryType || 'MONTHLY',
        basicSalary: breakdown.basicSalary.toFixed(2),
        allowancesTotal: breakdown.allowancesTotal.toFixed(2),
        otherEarningsTotal: breakdown.otherEarningsTotal.toFixed(2),
        grossMonthlySalary: breakdown.grossMonthlySalary.toFixed(2),
        deductionsTotal: breakdown.deductionsTotal.toFixed(2),
        dailyRate: dailyRate.toFixed(2),
        hourlyRate: hourlyRate.toFixed(2),
        components: breakdown.normalized,
        paymentMethod: input.paymentMethod || 'BANK_TRANSFER',
        effectiveFrom,
        isCurrent: true,
        status: input.status || 'ACTIVE',
        notes: input.notes || null,
        createdByUid: req.user.uid
      }
    });

    if (input.bankAccountNo || input.bankIfsc || input.bankName || input.upiId || input.panNumber || input.dateOfBirth) {
      await tx.employeeProfile.upsert({
        where: { userId: targetUserId },
        update: {
          ...(input.designation ? { designation: input.designation } : {}),
          ...(input.bankAccountNo !== undefined ? { bankAccountNo: input.bankAccountNo || null } : {}),
          ...(input.bankIfsc !== undefined ? { bankIfsc: input.bankIfsc || null } : {}),
          ...(input.bankName !== undefined ? { bankName: input.bankName || null } : {}),
          ...(input.upiId !== undefined ? { upiId: input.upiId || null } : {}),
          ...(input.panNumber !== undefined ? { panNumber: input.panNumber || null } : {}),
          ...(input.dateOfBirth ? { dateOfBirth: new Date(input.dateOfBirth) } : {})
        },
        create: {
          userId: targetUserId,
          designation: input.designation || 'Staff',
          bankAccountNo: input.bankAccountNo || null,
          bankIfsc: input.bankIfsc || null,
          bankName: input.bankName || null,
          upiId: input.upiId || null,
          panNumber: input.panNumber || null,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null
        }
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_SALARY',
        action: prev ? 'SALARY_STRUCTURE_UPDATED' : 'SALARY_STRUCTURE_CREATED',
        entityId: row.id,
        previousValue: prev ? { grossMonthlySalary: Number(prev.grossMonthlySalary), basicSalary: Number(prev.basicSalary) } : null,
        newValue: { salaryType: row.salaryType, basicSalary: breakdown.basicSalary, grossMonthlySalary: breakdown.grossMonthlySalary },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  return saved;
}

export async function listSalaryAdvances(req, query = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const canViewBranch = isOwner || perms.has('salary.manage_advances') || perms.has('salary.view_employees');

  const where = {
    companyId: req.companyId,
    ...(canViewBranch ? { branchId: { in: req.scopedBranchIds } } : { userId: req.user.id }),
    ...(query.userId && canViewBranch ? { userId: query.userId } : {}),
    ...(query.status && query.status !== 'ALL' ? { status: query.status } : {})
  };

  return prisma.salaryAdvance.findMany({
    where,
    include: {
      user: { select: { id: true, uid: true, fullName: true } },
      branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
}

export async function createSalaryAdvance(req, input, meta) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const canManage = isOwner || perms.has('salary.manage_advances');

  const targetUserId = canManage && input.userId ? input.userId : req.user.id;
  const targetUser = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId, isDeleted: false },
    include: { branchAssignments: { where: { isCurrent: true }, include: { branch: true } } }
  });
  if (!targetUser) throw new AppError('Employee not found', 404, 'NOT_FOUND');

  const branch = targetUser.branchAssignments[0]?.branch;
  if (!branch) throw new AppError('Employee has no active branch assignment', 400, 'NO_ASSIGNED_BRANCH');

  if (!isOwner && targetUserId !== req.user.id && !req.allowedBranchIds.includes(branch.id)) {
    throw new AppError('Cannot record salary advance outside your branch', 403, 'BRANCH_FORBIDDEN');
  }

  const amt = new Decimal(input.amount);
  const autoApprove = (isOwner || (canManage && targetUserId !== req.user.id)) && input.autoApprove !== false;
  const recoveryPerMonth = input.recoveryMethod === 'FULL_NEXT_PAYROLL'
    ? amt
    : new Decimal(input.recoveryPerMonth || amt);

  const created = await prisma.$transaction(async (tx) => {
    const advanceNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'SALARY_ADVANCE', 'ADV');
    const row = await tx.salaryAdvance.create({
      data: {
        companyId: req.companyId,
        advanceNo,
        userId: targetUser.id,
        employeeUid: targetUser.uid,
        branchId: branch.id,
        amount: amt.toFixed(2),
        advanceDate: input.advanceDate ? new Date(input.advanceDate) : new Date(),
        reason: input.reason,
        recoveryMethod: input.recoveryMethod || 'MONTHLY_INSTALLMENT',
        recoveryPerMonth: recoveryPerMonth.toFixed(2),
        recoveredAmount: '0.00',
        remainingBalance: amt.toFixed(2),
        status: autoApprove ? 'APPROVED' : 'PENDING_APPROVAL',
        approvedByUid: autoApprove ? req.user.uid : null,
        approvedAt: autoApprove ? new Date() : null,
        createdByUid: req.user.uid
      },
      include: {
        user: { select: { id: true, uid: true, fullName: true } },
        branch: { select: { id: true, branchCode: true, name: true } }
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_SALARY',
        action: autoApprove ? 'SALARY_ADVANCE_APPROVED' : 'SALARY_ADVANCE_REQUESTED',
        entityId: row.id,
        newValue: { advanceNo, employeeUid: targetUser.uid, amount: amt.toNumber(), status: row.status },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    if (!autoApprove) {
      const approvers = await findBranchApproverIds(tx, req.companyId, branch.id, 'salary.manage_advances', targetUser.id);
      await dispatchHrNotifications(tx, {
        companyId: req.companyId,
        recipientUserIds: approvers,
        notifyOwners: true,
        branchId: branch.id,
        type: 'SALARY_ADVANCE_REQUESTED',
        title: `Salary Advance Request ${advanceNo}`,
        message: `${targetUser.uid} requested ₹${amt.toFixed(2)} advance (${input.reason}).`,
        metadata: { advanceId: row.id, branchId: branch.id }
      });
    } else {
      await dispatchHrNotifications(tx, {
        companyId: req.companyId,
        recipientUserIds: [targetUser.id],
        branchId: branch.id,
        type: 'SALARY_ADVANCE_APPROVED',
        title: `Salary Advance ${advanceNo} Approved`,
        message: `₹${amt.toFixed(2)} salary advance recorded for recovery (${row.recoveryMethod.replace(/_/g, ' ')}).`,
        metadata: { advanceId: row.id }
      });
    }

    return row;
  });

  return created;
}

export async function reviewSalaryAdvance(req, advanceId, { action, reason }, meta) {
  const existing = await prisma.salaryAdvance.findFirst({
    where: { id: advanceId, companyId: req.companyId },
    include: { branch: true }
  });
  if (!existing) throw new AppError('Salary advance not found', 404, 'NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';
  if (!isOwner) {
    if (existing.userId === req.user.id) {
      throw new AppError('You cannot approve or reject your own salary advance', 403, 'SELF_APPROVAL_FORBIDDEN');
    }
    if (!req.allowedBranchIds.includes(existing.branchId)) {
      throw new AppError('Cannot review advance outside your branch', 403, 'BRANCH_FORBIDDEN');
    }
  }
  if (existing.status !== 'PENDING_APPROVAL') {
    throw new AppError(`Advance is already ${existing.status}`, 400, 'INVALID_STATUS');
  }
  if (action === 'REJECT' && !reason?.trim()) {
    throw new AppError('Rejection reason is required', 400, 'REASON_REQUIRED');
  }

  const updated = await prisma.salaryAdvance.update({
    where: { id: existing.id },
    data: {
      status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      approvedByUid: req.user.uid,
      approvedAt: new Date(),
      rejectionReason: action === 'REJECT' ? reason.trim() : null
    }
  });

  await prisma.auditLog.create({
    data: {
      companyId: req.companyId,
      branchId: existing.branchId,
      userId: req.user.id,
      userUid: req.user.uid,
      userRole: req.user.userType,
      module: 'HR_SALARY',
      action: action === 'APPROVE' ? 'SALARY_ADVANCE_APPROVED' : 'SALARY_ADVANCE_REJECTED',
      entityId: existing.id,
      newValue: { status: updated.status, reason: reason || null },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });

  return updated;
}
