import dayjs from 'dayjs';
import Decimal from 'decimal.js';
import PDFDocument from 'pdfkit';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextCompanySeq, nextYearlyCompanyDocNo } from '../../utils/idGenerator.js';
import { postDoubleEntryVoucher } from '../../accounting/voucherEngine.js';
import {
  dispatchHrNotifications,
  doesHolidayApplyToBranch,
  ensureHrDefaults,
  getEffectiveAttendancePolicy,
  getEffectiveWeeklyOffPolicy,
  getHolidaysForRange,
  isDateWeeklyOff
} from './hr.helpers.js';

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

async function resolveSalaryPaySourceLedger(tx, companyId, branch, method) {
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

async function ensureStaffSalaryExpenseLedger(tx, companyId) {
  const existing = await tx.ledger.findFirst({
    where: { companyId, name: { equals: 'Staff Salary Expense', mode: 'insensitive' } }
  });
  if (existing) return existing;

  let group = await tx.ledgerGroup.findFirst({
    where: { companyId, nature: 'EXPENSE' },
    orderBy: { name: 'asc' }
  });
  if (!group) {
    group = await tx.ledgerGroup.create({
      data: { companyId, name: 'Indirect Expenses', nature: 'EXPENSE' }
    });
  }
  return tx.ledger.create({
    data: {
      companyId,
      ledgerGroupId: group.id,
      name: 'Staff Salary Expense',
      nature: 'EXPENSE',
      isSystem: true
    }
  });
}

/**
 * Pure salary computation for a single employee & period based STRICTLY on APPROVED attendance/leave/holiday records.
 */
async function computeEmployeePayrollLine(companyId, emp, month, year, holidays, activeStatComponents) {
  const branch = emp.branchAssignments[0]?.branch;
  const salary = emp.employeeSalaries[0];
  if (!branch || !salary) return null;

  const monthStart = dayjs(`${year}-${String(month).padStart(2, '0')}-01`);
  const daysInMonth = monthStart.daysInMonth();
  const startKey = monthStart.format('YYYY-MM-DD');
  const endKey = monthStart.endOf('month').format('YYYY-MM-DD');

  const [policy, weeklyOffPolicy, monthAttendances, activeAdvances] = await Promise.all([
    getEffectiveAttendancePolicy(companyId, branch.id),
    getEffectiveWeeklyOffPolicy(companyId, branch.id, branch.branchType),
    prisma.attendance.findMany({
      where: {
        companyId,
        userId: emp.id,
        dateKey: { gte: startKey, lte: endKey }
      }
    }),
    prisma.salaryAdvance.findMany({
      where: {
        companyId,
        userId: emp.id,
        status: { in: ['APPROVED', 'PARTIALLY_RECOVERED'] },
        remainingBalance: { gt: 0 }
      },
      orderBy: { advanceDate: 'asc' }
    })
  ]);

  const approvedRows = monthAttendances.filter((a) => a.status === 'APPROVED');
  const pendingRows = monthAttendances.filter((a) => ['PENDING_APPROVAL', 'CORRECTION_REQUESTED'].includes(a.status));

  let presentDays = 0;
  let halfDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let absentDays = 0;
  let totalApprovedMinutes = 0;
  let overtimeMinutes = 0;
  let workedHolidayCount = 0;
  const approvedDateKeys = new Set();

  for (const row of approvedRows) {
    approvedDateKeys.add(row.dateKey);
    totalApprovedMinutes += row.workingMinutes || 0;
    overtimeMinutes += row.overtimeMinutes || 0;
    if (row.workedOnHoliday) workedHolidayCount += 1;

    switch (row.attendanceType) {
      case 'PRESENT':
      case 'WORK_FROM_HOME':
      case 'OFFICIAL_DUTY':
        presentDays += 1;
        break;
      case 'HALF_DAY':
        halfDays += 1;
        break;
      case 'PAID_LEAVE':
      case 'MEDICAL_LEAVE':
        paidLeaveDays += 1;
        break;
      case 'UNPAID_LEAVE':
        unpaidLeaveDays += 1;
        break;
      case 'ABSENT':
        absentDays += 1;
        break;
      default:
        break;
    }
  }

  let scheduledWeeklyOffs = 0;
  let scheduledPaidHolidays = 0;
  let workingDaysInMonth = 0;

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dk = monthStart.date(d).format('YYYY-MM-DD');
    const isOff = isDateWeeklyOff(dk, weeklyOffPolicy);
    const holiday = holidays.find((h) => doesHolidayApplyToBranch(h, branch.id, branch.branchType, dk)) || null;
    if (!isOff && !holiday) workingDaysInMonth += 1;

    if (!approvedDateKeys.has(dk)) {
      if (holiday && holiday.isPaid) scheduledPaidHolidays += 1;
      else if (isOff) scheduledWeeklyOffs += 1;
    }
  }

  let basisDays = daysInMonth;
  if (policy.salaryCalcBasis === 'FIXED_30') basisDays = Number(policy.fixedPayableDays || 30);
  else if (policy.salaryCalcBasis === 'WORKING_DAYS') basisDays = Math.max(1, workingDaysInMonth);

  const earnedDayUnits = policy.salaryCalcBasis === 'WORKING_DAYS'
    ? new Decimal(presentDays).plus(paidLeaveDays).plus(new Decimal(halfDays).mul(0.5))
    : new Decimal(presentDays)
        .plus(paidLeaveDays)
        .plus(new Decimal(halfDays).mul(0.5))
        .plus(scheduledWeeklyOffs)
        .plus(scheduledPaidHolidays);

  const cappedPayableDays = salary.salaryType === 'MONTHLY' || salary.salaryType === 'CUSTOM'
    ? Decimal.min(earnedDayUnits, basisDays)
    : earnedDayUnits;

  const monthlyBasic = new Decimal(salary.basicSalary || 0);
  const monthlyAllowances = new Decimal(salary.allowancesTotal || 0);
  const monthlyOtherEarnings = new Decimal(salary.otherEarningsTotal || 0);
  const monthlyGross = new Decimal(salary.grossMonthlySalary || 0);

  let earnedBasic = new Decimal(0);
  let earnedAllowances = new Decimal(0);
  let earnedOther = new Decimal(0);
  let unpaidDeduction = new Decimal(0);

  if (salary.salaryType === 'DAILY') {
    const dRate = new Decimal(salary.dailyRate || monthlyBasic);
    const workedDays = new Decimal(presentDays).plus(paidLeaveDays).plus(new Decimal(halfDays).mul(0.5));
    earnedBasic = dRate.mul(workedDays);
    earnedAllowances = monthlyAllowances;
    earnedOther = monthlyOtherEarnings;
  } else if (salary.salaryType === 'HOURLY') {
    const hRate = new Decimal(salary.hourlyRate || 0);
    const hrs = new Decimal(totalApprovedMinutes).div(60);
    earnedBasic = hRate.mul(hrs);
    earnedAllowances = monthlyAllowances;
    earnedOther = monthlyOtherEarnings;
  } else {
    const ratio = basisDays > 0 ? cappedPayableDays.div(basisDays) : new Decimal(0);
    earnedBasic = monthlyBasic.mul(ratio);
    earnedAllowances = monthlyAllowances.mul(ratio);
    earnedOther = monthlyOtherEarnings.mul(ratio);

    const perDayGross = basisDays > 0 ? monthlyGross.div(basisDays) : new Decimal(0);
    const unpaidDaysCount = new Decimal(unpaidLeaveDays).plus(absentDays).plus(new Decimal(halfDays).mul(0.5));
    unpaidDeduction = perDayGross.mul(unpaidDaysCount);
  }

  const overtimeHours = new Decimal(overtimeMinutes).div(60);
  const perDayBase = basisDays > 0 ? monthlyGross.div(basisDays) : new Decimal(salary.dailyRate || 0);
  const perHourEquiv = salary.salaryType === 'HOURLY'
    ? new Decimal(salary.hourlyRate || 0)
    : perDayBase.div(Number(policy.standardHoursPerDay || 8));

  const overtimeAmount = policy.enableOvertime && overtimeHours.gt(0)
    ? perHourEquiv.mul(overtimeHours).mul(Number(policy.overtimeMultiplier || 1.5))
    : new Decimal(0);

  const holidayExtraAmount = workedHolidayCount > 0 && policy.holidayCompMode === 'EXTRA_PAY'
    ? perDayBase.mul(workedHolidayCount).mul(Number(policy.holidayExtraPayMultiplier || 1))
    : new Decimal(0);

  const totalOvertimeAndHolidayPay = overtimeAmount.plus(holidayExtraAmount);
  const grossEarnings = earnedBasic.plus(earnedAllowances).plus(earnedOther).plus(totalOvertimeAndHolidayPay);

  // Configured salary structure deductions + active statutory rules
  const deductionsBreakdown = [];
  let statutoryTotal = new Decimal(0);
  let otherDeductionsTotal = new Decimal(0);

  const empComps = Array.isArray(salary.components) ? salary.components : [];
  for (const c of empComps) {
    if (c.type !== 'DEDUCTION') continue;
    const amt = new Decimal(c.amount || 0);
    if (amt.lte(0)) continue;
    deductionsBreakdown.push({ code: c.code, name: c.name, amount: Number(amt.toFixed(2)), isStatutory: Boolean(c.isStatutory) });
    if (c.isStatutory) statutoryTotal = statutoryTotal.plus(amt);
    else otherDeductionsTotal = otherDeductionsTotal.plus(amt);
  }

  // Apply company-active statutory deductions if not already included in employee breakdown
  for (const sc of activeStatComponents) {
    if (!sc.isActive || !sc.isStatutory) continue;
    if (deductionsBreakdown.some((d) => d.code === sc.code)) continue;
    let amt = new Decimal(sc.defaultValue || 0);
    if (sc.calcMode === 'PERCENT_OF_BASIC') amt = earnedBasic.mul(amt).div(100);
    else if (sc.calcMode === 'PERCENT_OF_GROSS') amt = grossEarnings.mul(amt).div(100);
    if (amt.gt(0)) {
      deductionsBreakdown.push({ code: sc.code, name: sc.name, amount: Number(amt.toFixed(2)), isStatutory: true });
      statutoryTotal = statutoryTotal.plus(amt);
    }
  }

  // Advance recovery
  let advanceRecoveryTotal = new Decimal(0);
  const advanceRecoveries = [];
  for (const adv of activeAdvances) {
    const rem = new Decimal(adv.remainingBalance);
    if (rem.lte(0) || adv.recoveryMethod === 'MANUAL') continue;
    const installment = adv.recoveryMethod === 'FULL_NEXT_PAYROLL'
      ? rem
      : Decimal.min(rem, new Decimal(adv.recoveryPerMonth || rem));
    if (installment.gt(0)) {
      advanceRecoveryTotal = advanceRecoveryTotal.plus(installment);
      advanceRecoveries.push({ advanceId: adv.id, advanceNo: adv.advanceNo, amount: Number(installment.toFixed(2)) });
    }
  }

  // Cap advance recovery so net payable doesn't drop below zero
  const preAdvanceNet = Decimal.max(0, grossEarnings.minus(statutoryTotal).minus(otherDeductionsTotal));
  if (advanceRecoveryTotal.gt(preAdvanceNet)) {
    advanceRecoveryTotal = preAdvanceNet;
  }
  if (advanceRecoveryTotal.gt(0)) {
    deductionsBreakdown.push({ code: 'ADVANCE_RECOVERY', name: 'Advance Salary Recovery', amount: Number(advanceRecoveryTotal.toFixed(2)), isStatutory: false });
  }

  const totalDeductions = statutoryTotal.plus(otherDeductionsTotal).plus(advanceRecoveryTotal);
  const netPayable = Decimal.max(0, grossEarnings.minus(totalDeductions));

  const earningsBreakdown = [
    { code: 'BASIC', name: 'Basic Salary', amount: Number(earnedBasic.toFixed(2)) },
    { code: 'ALLOWANCES', name: 'Fixed Allowances', amount: Number(earnedAllowances.toFixed(2)) }
  ];
  if (earnedOther.gt(0)) earningsBreakdown.push({ code: 'OTHER_EARNINGS', name: 'Bonus / Other Earnings', amount: Number(earnedOther.toFixed(2)) });
  if (totalOvertimeAndHolidayPay.gt(0)) earningsBreakdown.push({ code: 'OVERTIME_HOLIDAY', name: 'Overtime / Holiday Work Pay', amount: Number(totalOvertimeAndHolidayPay.toFixed(2)) });

  return {
    userId: emp.id,
    employeeUid: emp.uid,
    employeeName: emp.fullName,
    designation: salary.designation || emp.employeeProfile?.designation || emp.role?.name || 'Staff',
    branchId: branch.id,
    branchName: branch.name,
    locationType: branch.branchType,
    salaryStructureId: salary.id,
    salaryType: salary.salaryType,
    totalWorkingDays: basisDays,
    payableDays: Number(cappedPayableDays.toFixed(2)),
    presentDays,
    paidLeaveDays,
    unpaidLeaveDays,
    absentDays,
    weeklyOffDays: scheduledWeeklyOffs,
    holidayDays: scheduledPaidHolidays,
    halfDays,
    overtimeHours: Number(overtimeHours.toFixed(2)),
    pendingAttendanceCount: pendingRows.length,
    hasPendingApprovals: pendingRows.length > 0,
    basicSalary: Number(earnedBasic.toFixed(2)),
    allowancesAmount: Number(earnedAllowances.toFixed(2)),
    overtimeAmount: Number(totalOvertimeAndHolidayPay.toFixed(2)),
    bonusAmount: Number(earnedOther.toFixed(2)),
    otherEarningsAmount: 0,
    grossEarnings: Number(grossEarnings.toFixed(2)),
    unpaidLeaveDeduction: Number(unpaidDeduction.toFixed(2)),
    advanceRecoveryAmount: Number(advanceRecoveryTotal.toFixed(2)),
    statutoryDeduction: Number(statutoryTotal.toFixed(2)),
    otherDeductions: Number(otherDeductionsTotal.toFixed(2)),
    totalDeductions: Number(totalDeductions.toFixed(2)),
    netPayable: Number(netPayable.toFixed(2)),
    earningsBreakdown,
    deductionsBreakdown,
    advanceRecoveries
  };
}

export async function previewPayroll(req, query = {}) {
  await ensureHrDefaults(prisma, req.companyId);
  const month = Number(query.month || dayjs().month() + 1);
  const year = Number(query.year || dayjs().year());
  const isOwner = req.user.userType === 'OWNER';

  let branchIds = req.scopedBranchIds || [];
  if (isOwner && query.locationType && ['REGULAR', 'WAREHOUSE'].includes(query.locationType)) {
    const brs = await prisma.branch.findMany({
      where: { companyId: req.companyId, branchType: query.locationType, isActive: true },
      select: { id: true }
    });
    branchIds = brs.map((b) => b.id);
  }

  const startKey = dayjs(`${year}-${String(month).padStart(2, '0')}-01`).format('YYYY-MM-DD');
  const endKey = dayjs(startKey).endOf('month').format('YYYY-MM-DD');

  const [employees, holidays, statComponents] = await Promise.all([
    prisma.user.findMany({
      where: {
        companyId: req.companyId,
        isDeleted: false,
        isActive: true,
        userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] },
        ...(query.userId ? { id: query.userId } : {}),
        branchAssignments: { some: { branchId: { in: branchIds }, isCurrent: true } },
        employeeSalaries: { some: { isCurrent: true, status: 'ACTIVE' } }
      },
      include: {
        role: { select: { name: true } },
        employeeProfile: { select: { designation: true } },
        branchAssignments: { where: { isCurrent: true }, include: { branch: true } },
        employeeSalaries: { where: { isCurrent: true, status: 'ACTIVE' }, take: 1 }
      }
    }),
    getHolidaysForRange(req.companyId, startKey, endKey),
    prisma.salaryComponent.findMany({
      where: { companyId: req.companyId, isStatutory: true, isActive: true }
    })
  ]);

  const lines = [];
  for (const emp of employees) {
    if (!isOwner && emp.id === req.user.id && !(req.permissionKeys || []).includes('payroll.generate')) continue;
    const line = await computeEmployeePayrollLine(req.companyId, emp, month, year, holidays, statComponents);
    if (line) lines.push(line);
  }

  const totals = lines.reduce(
    (acc, r) => ({
      grossEarnings: Number((acc.grossEarnings + r.grossEarnings).toFixed(2)),
      totalDeductions: Number((acc.totalDeductions + r.totalDeductions).toFixed(2)),
      netPayable: Number((acc.netPayable + r.netPayable).toFixed(2)),
      incompleteEmployeesCount: acc.incompleteEmployeesCount + (r.hasPendingApprovals ? 1 : 0)
    }),
    { grossEarnings: 0, totalDeductions: 0, netPayable: 0, incompleteEmployeesCount: 0 }
  );

  return { month, year, totals, items: lines };
}

export async function generatePayrollRun(req, input, meta) {
  const isOwner = req.user.userType === 'OWNER';
  const targetBranchId = !isOwner
    ? req.allowedBranchIds[0]
    : (input.branchId && input.branchId !== 'ALL' ? input.branchId : null);

  if (!isOwner && input.branchId && !req.allowedBranchIds.includes(input.branchId)) {
    throw new AppError('Managers can only generate payroll for their assigned branch', 403, 'BRANCH_FORBIDDEN');
  }

  const existing = await prisma.payroll.findFirst({
    where: {
      companyId: req.companyId,
      month: Number(input.month),
      year: Number(input.year),
      branchId: targetBranchId,
      status: { not: 'CANCELLED' }
    }
  });
  if (existing) {
    throw new AppError(`Payroll ${existing.payrollNo} already exists for ${input.month}/${input.year}`, 409, 'PAYROLL_ALREADY_EXISTS');
  }

  const preview = await previewPayroll(req, {
    month: input.month,
    year: input.year,
    branchId: targetBranchId || 'ALL',
    locationType: input.locationType,
    userId: input.userId
  });

  if (preview.items.length === 0) {
    throw new AppError('No active employees with configured salary structures found for this payroll run', 400, 'NO_ELIGIBLE_EMPLOYEES');
  }

  const payroll = await prisma.$transaction(async (tx) => {
    const payrollNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'PAYROLL', 'PAYR');
    const created = await tx.payroll.create({
      data: {
        companyId: req.companyId,
        payrollNo,
        month: Number(input.month),
        year: Number(input.year),
        branchId: targetBranchId,
        locationType: input.locationType || null,
        status: 'DRAFT',
        totalGross: preview.totals.grossEarnings.toFixed(2),
        totalDeductions: preview.totals.totalDeductions.toFixed(2),
        totalNetPay: preview.totals.netPayable.toFixed(2),
        totalPaid: '0.00',
        balanceDue: preview.totals.netPayable.toFixed(2),
        incompleteEmployeesCount: preview.totals.incompleteEmployeesCount,
        notes: input.notes || null,
        createdByUid: req.user.uid,
        items: {
          create: preview.items.map((it) => ({
            companyId: req.companyId,
            userId: it.userId,
            employeeUid: it.employeeUid,
            employeeName: it.employeeName,
            designation: it.designation,
            branchId: it.branchId,
            branchName: it.branchName,
            locationType: it.locationType,
            salaryStructureId: it.salaryStructureId,
            salaryType: it.salaryType,
            totalWorkingDays: it.totalWorkingDays,
            payableDays: it.payableDays,
            presentDays: it.presentDays,
            paidLeaveDays: it.paidLeaveDays,
            unpaidLeaveDays: it.unpaidLeaveDays,
            absentDays: it.absentDays,
            weeklyOffDays: it.weeklyOffDays,
            holidayDays: it.holidayDays,
            halfDays: it.halfDays,
            overtimeHours: it.overtimeHours,
            pendingAttendanceCount: it.pendingAttendanceCount,
            hasPendingApprovals: it.hasPendingApprovals,
            basicSalary: it.basicSalary.toFixed(2),
            allowancesAmount: it.allowancesAmount.toFixed(2),
            overtimeAmount: it.overtimeAmount.toFixed(2),
            bonusAmount: it.bonusAmount.toFixed(2),
            otherEarningsAmount: it.otherEarningsAmount.toFixed(2),
            grossEarnings: it.grossEarnings.toFixed(2),
            unpaidLeaveDeduction: it.unpaidLeaveDeduction.toFixed(2),
            advanceRecoveryAmount: it.advanceRecoveryAmount.toFixed(2),
            statutoryDeduction: it.statutoryDeduction.toFixed(2),
            otherDeductions: it.otherDeductions.toFixed(2),
            totalDeductions: it.totalDeductions.toFixed(2),
            netPayable: it.netPayable.toFixed(2),
            paidAmount: '0.00',
            balanceDue: it.netPayable.toFixed(2),
            paymentStatus: it.netPayable === 0 ? 'PAID' : 'UNPAID',
            earningsBreakdown: it.earningsBreakdown,
            deductionsBreakdown: it.deductionsBreakdown
          }))
        }
      },
      include: { items: true, branch: true }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: targetBranchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_PAYROLL',
        action: 'PAYROLL_GENERATED',
        entityId: created.id,
        newValue: { payrollNo, month: input.month, year: input.year, totalNetPay: preview.totals.netPayable, employeeCount: preview.items.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return created;
  });

  return payroll;
}

export async function listPayrolls(req, query = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const canViewPayroll = isOwner || perms.has('payroll.generate') || perms.has('payroll.review') || perms.has('salary.reports');
  if (!canViewPayroll) throw new AppError('Unauthorized to view company payrolls', 403, 'SALARY_ACCESS_DENIED');

  const where = {
    companyId: req.companyId,
    ...(!isOwner ? { branchId: { in: req.allowedBranchIds } } : {}),
    ...(query.year ? { year: Number(query.year) } : {}),
    ...(query.month ? { month: Number(query.month) } : {}),
    ...(query.status && query.status !== 'ALL' ? { status: query.status } : {})
  };

  return prisma.payroll.findMany({
    where,
    include: {
      branch: { select: { id: true, branchCode: true, warehouseCode: true, name: true, branchType: true } },
      items: {
        include: {
          payments: { orderBy: { paymentDate: 'desc' } },
          adjustments: { orderBy: { createdAt: 'desc' } }
        },
        orderBy: { employeeUid: 'asc' }
      }
    },
    orderBy: [{ year: 'desc' }, { month: 'desc' }, { createdAt: 'desc' }]
  });
}

export async function transitionPayrollWorkflow(req, payrollId, input, meta) {
  const existing = await prisma.payroll.findFirst({
    where: { id: payrollId, companyId: req.companyId },
    include: { items: true }
  });
  if (!existing) throw new AppError('Payroll not found', 404, 'NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';
  if (!isOwner && (!existing.branchId || !req.allowedBranchIds.includes(existing.branchId))) {
    throw new AppError('Unauthorized to process payroll outside your branch', 403, 'BRANCH_FORBIDDEN');
  }

  const action = input.action; // SUBMIT_REVIEW | SUBMIT_APPROVAL | APPROVE | CANCEL
  if (action === 'APPROVE' && !isOwner) {
    throw new AppError('Final payroll approval requires Owner authorization', 403, 'OWNER_ONLY');
  }
  if (['APPROVED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'].includes(existing.status) && action !== 'CANCEL') {
    throw new AppError(`Approved or settled payroll cannot be silently re-processed (${existing.status}). Use Salary Adjustment for corrections.`, 400, 'PAYROLL_LOCKED');
  }

  if (action === 'APPROVE' && existing.incompleteEmployeesCount > 0 && !input.acknowledgePending) {
    throw new AppError(`${existing.incompleteEmployeesCount} employee(s) still have pending attendance approvals. Review attendance or acknowledge before approving.`, 400, 'PENDING_ATTENDANCE_FLAGGED');
  }

  const updated = await prisma.$transaction(async (tx) => {
    let nextStatus = existing.status;
    const dataPatch = {};

    if (action === 'SUBMIT_REVIEW') {
      nextStatus = 'PENDING_REVIEW';
      dataPatch.submittedByUid = req.user.uid;
      dataPatch.submittedAt = new Date();
    } else if (action === 'SUBMIT_APPROVAL') {
      nextStatus = 'PENDING_APPROVAL';
      dataPatch.reviewedByUid = req.user.uid;
      dataPatch.reviewedAt = new Date();
    } else if (action === 'APPROVE') {
      nextStatus = 'APPROVED';
      dataPatch.approvedByUid = req.user.uid;
      dataPatch.approvedAt = new Date();

      // Recover active salary advances cleanly inside the transaction
      for (const item of existing.items) {
        let toRecover = new Decimal(item.advanceRecoveryAmount || 0);
        if (toRecover.lte(0)) continue;
        const advs = await tx.salaryAdvance.findMany({
          where: {
            companyId: req.companyId,
            userId: item.userId,
            status: { in: ['APPROVED', 'PARTIALLY_RECOVERED'] },
            remainingBalance: { gt: 0 }
          },
          orderBy: { advanceDate: 'asc' }
        });
        for (const adv of advs) {
          if (toRecover.lte(0)) break;
          const rem = new Decimal(adv.remainingBalance);
          const deduct = Decimal.min(rem, toRecover);
          const newRem = rem.minus(deduct);
          const newRec = new Decimal(adv.recoveredAmount).plus(deduct);
          await tx.salaryAdvance.update({
            where: { id: adv.id },
            data: {
              recoveredAmount: newRec.toFixed(2),
              remainingBalance: newRem.toFixed(2),
              status: newRem.eq(0) ? 'RECOVERED' : 'PARTIALLY_RECOVERED'
            }
          });
          toRecover = toRecover.minus(deduct);
        }
      }
    } else if (action === 'CANCEL') {
      if (Number(existing.totalPaid) > 0) {
        throw new AppError('Cannot cancel payroll that already has salary payments recorded', 400, 'PAYROLL_HAS_PAYMENTS');
      }
      nextStatus = 'CANCELLED';
    }

    const row = await tx.payroll.update({
      where: { id: existing.id },
      data: { status: nextStatus, ...dataPatch },
      include: { items: true }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_PAYROLL',
        action: `PAYROLL_${nextStatus}`,
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: nextStatus, reason: input.reason || null },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    if (nextStatus === 'PENDING_APPROVAL') {
      await dispatchHrNotifications(tx, {
        companyId: req.companyId,
        notifyOwners: true,
        type: 'PAYROLL_SUBMITTED',
        title: `Payroll Ready for Approval: ${existing.payrollNo}`,
        message: `${req.user.uid} submitted payroll ${existing.payrollNo} (${existing.month}/${existing.year}) totaling ₹${Number(existing.totalNetPay).toLocaleString('en-IN')}.`,
        metadata: { payrollId: existing.id, route: '/owner/hr/payroll' }
      });
    } else if (nextStatus === 'APPROVED') {
      await dispatchHrNotifications(tx, {
        companyId: req.companyId,
        recipientUserIds: existing.items.map((i) => i.userId),
        type: 'PAYROLL_APPROVED',
        title: `Payroll Approved (${existing.month}/${existing.year})`,
        message: `Payroll ${existing.payrollNo} has been finalized. Your salary slip is now available.`,
        metadata: { payrollId: existing.id }
      });
    }

    return row;
  });

  return updated;
}

export async function adjustApprovedPayrollItem(req, payrollItemId, input, meta) {
  const item = await prisma.payrollItem.findFirst({
    where: { id: payrollItemId, companyId: req.companyId },
    include: { payroll: true }
  });
  if (!item) throw new AppError('Payroll item not found', 404, 'NOT_FOUND');

  if (!['APPROVED', 'PARTIALLY_PAID'].includes(item.payroll.status)) {
    throw new AppError('Adjustments apply only to approved or partially paid payroll items', 400, 'INVALID_STATUS');
  }

  const delta = new Decimal(input.adjustmentAmount);
  const prevNet = new Decimal(item.netPayable);
  const revisedNet = prevNet.plus(delta);
  if (revisedNet.lt(item.paidAmount)) {
    throw new AppError(`Revised net salary (₹${revisedNet.toFixed(2)}) cannot be less than already paid amount (₹${item.paidAmount})`, 400, 'INVALID_ADJUSTMENT');
  }

  const result = await prisma.$transaction(async (tx) => {
    const adjustmentNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'PAYROLL_ADJ', 'PADJ');
    const adj = await tx.salaryAdjustment.create({
      data: {
        companyId: req.companyId,
        payrollId: item.payrollId,
        payrollItemId: item.id,
        userId: item.userId,
        adjustmentNo,
        previousNet: prevNet.toFixed(2),
        adjustmentAmount: delta.toFixed(2),
        revisedNet: revisedNet.toFixed(2),
        reason: input.reason,
        adjustedByUid: req.user.uid
      }
    });

    const newBalanceDue = revisedNet.minus(item.paidAmount);
    await tx.payrollItem.update({
      where: { id: item.id },
      data: {
        netPayable: revisedNet.toFixed(2),
        balanceDue: newBalanceDue.toFixed(2),
        isAdjusted: true,
        adjustmentDelta: new Decimal(item.adjustmentDelta).plus(delta).toFixed(2),
        paymentStatus: newBalanceDue.eq(0) ? 'PAID' : (Number(item.paidAmount) > 0 ? 'PARTIALLY_PAID' : 'UNPAID')
      }
    });

    const newPayrollNet = new Decimal(item.payroll.totalNetPay).plus(delta);
    const newPayrollBal = newPayrollNet.minus(item.payroll.totalPaid);
    await tx.payroll.update({
      where: { id: item.payrollId },
      data: {
        totalNetPay: newPayrollNet.toFixed(2),
        balanceDue: newPayrollBal.toFixed(2)
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: item.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_PAYROLL',
        action: 'PAYROLL_ADJUSTED',
        entityId: adj.id,
        previousValue: { previousNet: prevNet.toNumber() },
        newValue: { adjustmentAmount: delta.toNumber(), revisedNet: revisedNet.toNumber(), reason: input.reason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return adj;
  });

  return result;
}

export async function recordSalaryPayment(req, input, meta) {
  if (input.idempotencyKey) {
    const dup = await prisma.salaryPayment.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } }
    });
    if (dup) return { payment: dup, duplicate: true };
  }

  const item = await prisma.payrollItem.findFirst({
    where: { id: input.payrollItemId, companyId: req.companyId },
    include: { payroll: true, branch: true }
  });
  if (!item) throw new AppError('Payroll employee line not found', 404, 'NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';
  if (!isOwner && !req.allowedBranchIds.includes(item.branchId)) {
    throw new AppError('Cannot record salary payment outside your branch', 403, 'BRANCH_FORBIDDEN');
  }
  if (!isOwner && item.userId === req.user.id) {
    throw new AppError('Cannot record or approve salary payout to yourself', 403, 'SELF_APPROVAL_FORBIDDEN');
  }

  if (!['APPROVED', 'PARTIALLY_PAID'].includes(item.payroll.status)) {
    throw new AppError('Salary payouts can only be recorded after Payroll is APPROVED', 400, 'PAYROLL_NOT_APPROVED');
  }

  const payAmt = new Decimal(input.amountPaid);
  const currentBal = new Decimal(item.balanceDue);
  if (payAmt.lte(0)) throw new AppError('Payment amount must be greater than zero', 400, 'INVALID_AMOUNT');
  if (payAmt.gt(currentBal)) {
    throw new AppError(`Payment ₹${payAmt.toFixed(2)} exceeds remaining balance due ₹${currentBal.toFixed(2)}`, 400, 'EXCEEDS_BALANCE_DUE');
  }

  const mappedMethod = input.paymentMethod === 'OTHER' ? 'BANK_TRANSFER' : (input.paymentMethod || 'BANK_TRANSFER');
  const paymentDate = input.paymentDate ? new Date(input.paymentDate) : new Date();

  const created = await prisma.$transaction(async (tx) => {
    const paymentNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'SALARY_PAY', 'SPAY');
    const expSeq = await nextCompanySeq(tx, req.companyId, 'EXPENSE_NO');
    const expenseNo = `EXP-${String(expSeq).padStart(5, '0')}`;

    const fy = await getActiveFY(tx, req.companyId);
    const paySourceLedger = await resolveSalaryPaySourceLedger(tx, req.companyId, item.branch, mappedMethod);
    const salaryExpenseLedger = await ensureStaffSalaryExpenseLedger(tx, req.companyId);

    // Record ONE balanced double-entry PAYMENT voucher & ONE linked Expense row (never duplicated)
    const voucher = await postDoubleEntryVoucher(tx, {
      companyId: req.companyId,
      branchId: item.branchId,
      financialYearId: fy.id,
      type: 'PAYMENT',
      date: paymentDate,
      narration: `Salary Payout ${paymentNo} (${item.payroll.payrollNo}) · ${item.employeeName} (${item.employeeUid})`,
      createdByUid: req.user.uid,
      entries: [
        { ledgerId: salaryExpenseLedger.id, debit: payAmt.toFixed(2) },
        { ledgerId: paySourceLedger.id, credit: payAmt.toFixed(2) }
      ]
    });

    const catRow = await tx.expenseCategory.findFirst({
      where: { companyId: req.companyId, name: { equals: 'Staff Salary', mode: 'insensitive' } }
    });

    const expense = await tx.expense.create({
      data: {
        companyId: req.companyId,
        branchId: item.branchId,
        locationType: item.locationType,
        expenseNo,
        title: `Salary Payout ${paymentNo} — ${item.employeeName}`,
        categoryId: catRow?.id || null,
        category: 'Staff Salary',
        amount: payAmt.toFixed(2),
        method: mappedMethod,
        expenseDate: paymentDate,
        vendorName: `${item.employeeName} (${item.employeeUid})`,
        description: `Payroll ${item.payroll.payrollNo} (${item.payroll.month}/${item.payroll.year})`,
        remarks: input.remarks || input.transactionRef || null,
        status: 'APPROVED',
        approvedByUid: req.user.uid,
        approvedAt: new Date(),
        createdByUid: req.user.uid,
        voucherId: voucher.id
      }
    });

    const payment = await tx.salaryPayment.create({
      data: {
        companyId: req.companyId,
        paymentNo,
        payrollId: item.payrollId,
        payrollItemId: item.id,
        userId: item.userId,
        employeeUid: item.employeeUid,
        branchId: item.branchId,
        paymentDate,
        amountPaid: payAmt.toFixed(2),
        paymentMethod: mappedMethod,
        transactionRef: input.transactionRef || null,
        remarks: input.remarks || null,
        expenseId: expense.id,
        voucherId: voucher.id,
        idempotencyKey: input.idempotencyKey || null,
        recordedByUid: req.user.uid
      }
    });

    const newPaidItem = new Decimal(item.paidAmount).plus(payAmt);
    const newBalItem = Decimal.max(0, new Decimal(item.netPayable).minus(newPaidItem));
    await tx.payrollItem.update({
      where: { id: item.id },
      data: {
        paidAmount: newPaidItem.toFixed(2),
        balanceDue: newBalItem.toFixed(2),
        paymentStatus: newBalItem.eq(0) ? 'PAID' : 'PARTIALLY_PAID'
      }
    });

    const newTotalPaid = new Decimal(item.payroll.totalPaid).plus(payAmt);
    const newPayrollBal = Decimal.max(0, new Decimal(item.payroll.totalNetPay).minus(newTotalPaid));
    await tx.payroll.update({
      where: { id: item.payrollId },
      data: {
        totalPaid: newTotalPaid.toFixed(2),
        balanceDue: newPayrollBal.toFixed(2),
        status: newPayrollBal.eq(0) ? 'PAID' : 'PARTIALLY_PAID'
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: item.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_PAYROLL',
        action: 'SALARY_PAYMENT_RECORDED',
        entityId: payment.id,
        newValue: { paymentNo, employeeUid: item.employeeUid, amountPaid: payAmt.toNumber(), method: mappedMethod, expenseId: expense.id, voucherId: voucher.id },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    await dispatchHrNotifications(tx, {
      companyId: req.companyId,
      recipientUserIds: [item.userId],
      branchId: item.branchId,
      type: 'SALARY_PAID',
      title: `Salary Credited (${paymentNo})`,
      message: `₹${payAmt.toFixed(2)} salary paid via ${mappedMethod} for ${item.payroll.month}/${item.payroll.year}.`,
      metadata: { payrollItemId: item.id, paymentId: payment.id }
    });

    return payment;
  });

  return { payment: created, duplicate: false };
}

export async function generateSalarySlipPdf(req, payrollItemId) {
  const item = await prisma.payrollItem.findFirst({
    where: { id: payrollItemId, companyId: req.companyId },
    include: {
      company: true,
      branch: true,
      payroll: true,
      user: { select: { id: true, uid: true, fullName: true, email: true, mobile: true, employeeProfile: true } },
      payments: { orderBy: { paymentDate: 'desc' } }
    }
  });
  if (!item) throw new AppError('Salary slip not found', 404, 'NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const isSelf = item.userId === req.user.id;

  if (!isOwner) {
    if (isSelf && !perms.has('salary.view_own') && !perms.has('salary.view_employees')) {
      throw new AppError('Permission salary.view_own required to download your salary slip', 403, 'SALARY_ACCESS_DENIED');
    }
    if (!isSelf && (!perms.has('salary.view_employees') || !req.allowedBranchIds.includes(item.branchId))) {
      throw new AppError('Unauthorized to access another employee salary slip', 403, 'SALARY_ACCESS_DENIED');
    }
  }

  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));

  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  const monthLabel = dayjs(`${item.payroll.year}-${String(item.payroll.month).padStart(2, '0')}-01`).format('MMMM YYYY');

  // Header
  doc.rect(40, 36, 515, 62).fill('#0F172A');
  doc.fillColor('#FFFFFF').fontSize(15).font('Helvetica-Bold').text(item.company.name, 54, 48);
  doc.fontSize(8.5).font('Helvetica').fillColor('#CBD5E1')
    .text(`${item.company.address}, ${item.company.city}, ${item.company.state} - ${item.company.pinCode}`, 54, 67)
    .text(`GSTIN: ${item.company.gstin || 'N/A'} | Email: ${item.company.email} | Phone: ${item.company.mobile}`, 54, 79);
  doc.fillColor('#38BDF8').fontSize(12).font('Helvetica-Bold').text('SALARY SLIP', 420, 50, { width: 120, align: 'right' });
  doc.fillColor('#FFFFFF').fontSize(9).font('Helvetica').text(monthLabel, 420, 68, { width: 120, align: 'right' });

  // Employee Details Box
  let y = 112;
  doc.rect(40, y, 515, 76).fill('#F8FAFC').strokeColor('#CBD5E1').lineWidth(0.7).stroke();
  doc.fillColor('#0F172A').fontSize(9.5).font('Helvetica-Bold').text('Employee Particulars', 50, y + 8);
  doc.fontSize(8.5).font('Helvetica').fillColor('#334155')
    .text(`Employee Name: ${item.employeeName}`, 50, y + 25)
    .text(`Employee ID: ${item.employeeUid}`, 50, y + 39)
    .text(`Designation: ${item.designation || 'Staff'}`, 50, y + 53)
    .text(`Location (${item.locationType}): ${item.branchName}`, 295, y + 25)
    .text(`Payroll Ref: ${item.payroll.payrollNo}`, 295, y + 39)
    .text(`Payment Status: ${item.paymentStatus}${item.payments[0] ? ` (${dayjs(item.payments[0].paymentDate).format('DD MMM YYYY')})` : ''}`, 295, y + 53);

  // Attendance Summary Row
  y += 88;
  doc.rect(40, y, 515, 36).fill('#EFF6FF').strokeColor('#BFDBFE').stroke();
  doc.fillColor('#1E3A8A').fontSize(8.5).font('Helvetica-Bold')
    .text(`Payable Days: ${item.payableDays} / ${item.totalWorkingDays}`, 50, y + 13)
    .text(`Present: ${item.presentDays}`, 195, y + 13)
    .text(`Paid Leaves: ${item.paidLeaveDays}`, 275, y + 13)
    .text(`Unpaid/Absent: ${Number(item.unpaidLeaveDays) + Number(item.absentDays)}`, 365, y + 13)
    .text(`OT Hrs: ${item.overtimeHours}`, 485, y + 13);

  // Earnings vs Deductions Two-Column Table
  y += 50;
  doc.rect(40, y, 252, 22).fill('#2563EB');
  doc.rect(303, y, 252, 22).fill('#0F172A');
  doc.fillColor('#FFFFFF').fontSize(9).font('Helvetica-Bold')
    .text('EARNINGS', 50, y + 7)
    .text('AMOUNT (INR)', 200, y + 7, { width: 82, align: 'right' })
    .text('DEDUCTIONS', 313, y + 7)
    .text('AMOUNT (INR)', 463, y + 7, { width: 82, align: 'right' });

  const earnings = Array.isArray(item.earningsBreakdown) ? item.earningsBreakdown : [];
  const deductions = Array.isArray(item.deductionsBreakdown) ? item.deductionsBreakdown : [];
  const rowsCount = Math.max(earnings.length, deductions.length, 3);

  y += 22;
  for (let i = 0; i < rowsCount; i += 1) {
    const e = earnings[i];
    const d = deductions[i];
    doc.rect(40, y, 252, 20).strokeColor('#E2E8F0').stroke();
    doc.rect(303, y, 252, 20).strokeColor('#E2E8F0').stroke();
    doc.fillColor('#1E293B').fontSize(8.5).font('Helvetica');
    if (e) {
      doc.text(e.name, 50, y + 6, { width: 145 });
      doc.text(Number(e.amount).toFixed(2), 200, y + 6, { width: 82, align: 'right' });
    }
    if (d) {
      doc.text(d.name, 313, y + 6, { width: 145 });
      doc.text(Number(d.amount).toFixed(2), 463, y + 6, { width: 82, align: 'right' });
    }
    y += 20;
  }

  // Totals Footer Row
  doc.rect(40, y, 252, 24).fill('#F1F5F9').stroke('#CBD5E1');
  doc.rect(303, y, 252, 24).fill('#F1F5F9').stroke('#CBD5E1');
  doc.fillColor('#0F172A').fontSize(9).font('Helvetica-Bold')
    .text('Gross Earnings', 50, y + 7)
    .text(`Rs. ${Number(item.grossEarnings).toFixed(2)}`, 190, y + 7, { width: 92, align: 'right' })
    .text('Total Deductions', 313, y + 7)
    .text(`Rs. ${Number(item.totalDeductions).toFixed(2)}`, 453, y + 7, { width: 92, align: 'right' });

  y += 38;
  doc.rect(40, y, 515, 34).fill('#EFF6FF').strokeColor('#2563EB').lineWidth(1).stroke();
  doc.fillColor('#1E3A8A').fontSize(11).font('Helvetica-Bold')
    .text(`NET PAYABLE SALARY: Rs. ${Number(item.netPayable).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 54, y + 11)
    .fontSize(9).text(`Paid: Rs. ${Number(item.paidAmount).toFixed(2)} | Balance: Rs. ${Number(item.balanceDue).toFixed(2)}`, 340, y + 12, { width: 205, align: 'right' });

  y += 56;
  doc.fillColor('#64748B').fontSize(8).font('Helvetica')
    .text(`Unpaid Leave / Absence Deductible Impact (info): Rs. ${Number(item.unpaidLeaveDeduction).toFixed(2)}`, 40, y)
    .text('This is a system-generated salary slip authorized by ' + item.company.name + '.', 40, y + 16);

  doc.end();
  return { buffer: await done, filename: `Salary_Slip_${item.employeeUid}_${monthLabel.replace(/\s+/g, '_')}.pdf` };
}
