import dayjs from 'dayjs';
import { prisma } from '../../config/prisma.js';
import { getIO } from '../../sockets/index.js';

export const DEFAULT_LEAVE_TYPES = [
  { name: 'Casual Leave', code: 'CL', isPaid: true, annualAllowance: 12, accrualFrequency: 'ANNUAL', monthlyAccrual: 1, maxConsecutiveDays: 5, carryForwardAllowed: false, requiresApproval: true },
  { name: 'Medical / Sick Leave', code: 'SL', isPaid: true, annualAllowance: 6, accrualFrequency: 'ANNUAL', monthlyAccrual: 0.5, maxConsecutiveDays: 7, carryForwardAllowed: false, requiresApproval: true },
  { name: 'Earned Leave', code: 'EL', isPaid: true, annualAllowance: 12, accrualFrequency: 'MONTHLY', monthlyAccrual: 1, maxConsecutiveDays: 15, carryForwardAllowed: true, maxCarryForward: 12, requiresApproval: true },
  { name: 'Privilege Leave', code: 'PL', isPaid: true, annualAllowance: 10, accrualFrequency: 'ANNUAL', monthlyAccrual: 0, maxConsecutiveDays: 10, carryForwardAllowed: true, maxCarryForward: 10, requiresApproval: true },
  { name: 'Emergency Leave', code: 'EML', isPaid: true, annualAllowance: 3, accrualFrequency: 'ANNUAL', monthlyAccrual: 0, maxConsecutiveDays: 3, carryForwardAllowed: false, requiresApproval: true },
  { name: 'Unpaid Leave', code: 'LWP', isPaid: false, annualAllowance: 0, accrualFrequency: 'ANNUAL', monthlyAccrual: 0, maxConsecutiveDays: 30, carryForwardAllowed: false, requiresApproval: true },
  { name: 'Maternity Leave', code: 'ML', isPaid: true, annualAllowance: 180, accrualFrequency: 'ANNUAL', monthlyAccrual: 0, maxConsecutiveDays: 180, carryForwardAllowed: false, requiresApproval: true },
  { name: 'Paternity Leave', code: 'PTL', isPaid: true, annualAllowance: 15, accrualFrequency: 'ANNUAL', monthlyAccrual: 0, maxConsecutiveDays: 15, carryForwardAllowed: false, requiresApproval: true },
  { name: 'Compensatory Off', code: 'CO', isPaid: true, annualAllowance: 0, accrualFrequency: 'ANNUAL', monthlyAccrual: 0, maxConsecutiveDays: 5, carryForwardAllowed: false, requiresApproval: true }
];

export const DEFAULT_SALARY_COMPONENTS = [
  { name: 'Basic Salary', code: 'BASIC', type: 'EARNING', category: 'BASIC', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true },
  { name: 'House Rent Allowance (HRA)', code: 'HRA', type: 'EARNING', category: 'ALLOWANCE', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true },
  { name: 'Conveyance Allowance', code: 'CONVEYANCE', type: 'EARNING', category: 'ALLOWANCE', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true },
  { name: 'Medical Allowance', code: 'MEDICAL', type: 'EARNING', category: 'ALLOWANCE', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true },
  { name: 'Special Allowance', code: 'SPECIAL', type: 'EARNING', category: 'ALLOWANCE', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true },
  { name: 'Overtime', code: 'OVERTIME', type: 'EARNING', category: 'OTHER', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true },
  { name: 'Bonus / Incentive', code: 'BONUS', type: 'EARNING', category: 'BONUS', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true },
  { name: 'Provident Fund (PF)', code: 'PF', type: 'DEDUCTION', category: 'STATUTORY', calcMode: 'PERCENT_OF_BASIC', defaultValue: 12, isStatutory: true, statutoryRule: { version: '2026.1', enabledByConfig: true, wageCeiling: 15000 }, isDefault: true, isActive: false },
  { name: 'Employee State Insurance (ESI)', code: 'ESI', type: 'DEDUCTION', category: 'STATUTORY', calcMode: 'PERCENT_OF_GROSS', defaultValue: 0.75, isStatutory: true, statutoryRule: { version: '2026.1', grossLimit: 21000 }, isDefault: true, isActive: false },
  { name: 'Professional Tax (PT)', code: 'PT', type: 'DEDUCTION', category: 'STATUTORY', calcMode: 'FIXED', defaultValue: 200, isStatutory: true, statutoryRule: { version: '2026.1' }, isDefault: true, isActive: false },
  { name: 'TDS Deduction', code: 'TDS', type: 'DEDUCTION', category: 'STATUTORY', calcMode: 'FIXED', defaultValue: 0, isStatutory: true, statutoryRule: { version: '2026.1' }, isDefault: true, isActive: false },
  { name: 'Advance Salary Recovery', code: 'ADVANCE_RECOVERY', type: 'DEDUCTION', category: 'RECOVERY', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true },
  { name: 'Loan / Other Deduction', code: 'OTHER_DEDUCTION', type: 'DEDUCTION', category: 'RECOVERY', calcMode: 'FIXED', defaultValue: 0, isStatutory: false, isDefault: true, isActive: true }
];

const ALL_ATTENDANCE_TYPES = [
  'PRESENT', 'HALF_DAY', 'ABSENT', 'WEEKLY_OFF', 'PUBLIC_HOLIDAY',
  'PAID_LEAVE', 'UNPAID_LEAVE', 'MEDICAL_LEAVE', 'WORK_FROM_HOME', 'OFFICIAL_DUTY'
];

export async function ensureHrDefaults(tx, companyId) {
  const client = tx || prisma;

  const existingPolicy = await client.attendancePolicy.findFirst({
    where: { companyId, branchId: null }
  });
  if (!existingPolicy) {
    await client.attendancePolicy.create({
      data: {
        companyId,
        branchId: null,
        enabledAttendanceTypes: ALL_ATTENDANCE_TYPES
      }
    });
  }

  const existingWeeklyOff = await client.weeklyOffPolicy.findFirst({
    where: { companyId, branchId: null }
  });
  if (!existingWeeklyOff) {
    await client.weeklyOffPolicy.create({
      data: {
        companyId,
        branchId: null,
        name: 'Default Sunday Closed',
        offDays: [0],
        alternateSaturdays: [],
        applicableScope: 'BOTH',
        isActive: true
      }
    });
  }

  const ltCount = await client.leaveType.count({ where: { companyId } });
  if (ltCount === 0) {
    await client.leaveType.createMany({
      data: DEFAULT_LEAVE_TYPES.map((lt) => ({
        companyId,
        ...lt,
        isDefault: true,
        isActive: true
      })),
      skipDuplicates: true
    });
  }

  const compCount = await client.salaryComponent.count({ where: { companyId } });
  if (compCount === 0) {
    await client.salaryComponent.createMany({
      data: DEFAULT_SALARY_COMPONENTS.map((c) => ({
        companyId,
        ...c
      })),
      skipDuplicates: true
    });
  }
}

export async function getEffectiveAttendancePolicy(companyId, branchId = null) {
  await ensureHrDefaults(prisma, companyId);
  if (branchId) {
    const branchPolicy = await prisma.attendancePolicy.findFirst({
      where: { companyId, branchId, isActive: true }
    });
    if (branchPolicy) return branchPolicy;
  }
  return prisma.attendancePolicy.findFirst({
    where: { companyId, branchId: null }
  });
}

export async function getEffectiveWeeklyOffPolicy(companyId, branchId = null, branchType = 'BOTH') {
  await ensureHrDefaults(prisma, companyId);
  if (branchId) {
    const branchPolicy = await prisma.weeklyOffPolicy.findFirst({
      where: { companyId, branchId, isActive: true },
      orderBy: { updatedAt: 'desc' }
    });
    if (branchPolicy) return branchPolicy;
  }
  const scopedPolicy = await prisma.weeklyOffPolicy.findFirst({
    where: {
      companyId,
      branchId: null,
      isActive: true,
      applicableScope: { in: [branchType || 'BOTH', 'BOTH'] }
    },
    orderBy: { createdAt: 'asc' }
  });
  return scopedPolicy || prisma.weeklyOffPolicy.findFirst({ where: { companyId, isActive: true } });
}

/**
 * Evaluate whether a date (Date or YYYY-MM-DD) is a scheduled weekly off.
 */
export function isDateWeeklyOff(dateInput, weeklyOffPolicy) {
  if (!weeklyOffPolicy) return false;
  const d = dayjs(dateInput);
  const dow = d.day(); // 0 = Sunday .. 6 = Saturday
  const offDays = Array.isArray(weeklyOffPolicy.offDays) ? weeklyOffPolicy.offDays.map(Number) : [0];
  if (offDays.includes(dow)) return true;

  if (dow === 6 && Array.isArray(weeklyOffPolicy.alternateSaturdays) && weeklyOffPolicy.alternateSaturdays.length > 0) {
    const weekOfMonth = Math.ceil(d.date() / 7);
    if (weeklyOffPolicy.alternateSaturdays.map(Number).includes(weekOfMonth)) return true;
  }
  return false;
}

/**
 * Check if a specific holiday applies to a branch and dateKey.
 */
export function doesHolidayApplyToBranch(holiday, branchId, branchType, dateKey) {
  if (!holiday || !holiday.isActive || holiday.status !== 'APPROVED') return false;
  const exactMatch = holiday.dateKey === dateKey;
  const recurringMatch = holiday.isRecurringAnnual && holiday.dateKey.slice(5) === dateKey.slice(5);
  if (!exactMatch && !recurringMatch) return false;

  if (holiday.locationScope === 'ALL') return true;
  if (holiday.locationScope === 'REGULAR' && branchType === 'REGULAR') return true;
  if (holiday.locationScope === 'WAREHOUSE' && branchType === 'WAREHOUSE') return true;
  if (holiday.locationScope === 'SPECIFIC' && Array.isArray(holiday.applicableBranchIds)) {
    return holiday.applicableBranchIds.includes(branchId);
  }
  return false;
}

export async function getHolidaysForRange(companyId, startKey, endKey) {
  return prisma.holiday.findMany({
    where: {
      companyId,
      isActive: true,
      status: 'APPROVED',
      OR: [
        { dateKey: { gte: startKey, lte: endKey } },
        { isRecurringAnnual: true }
      ]
    },
    orderBy: { dateKey: 'asc' }
  });
}

/**
 * Persist Notification rows and broadcast via Socket.IO cleanly.
 */
export async function dispatchHrNotifications(tx, {
  companyId,
  recipientUserIds = [],
  branchId = null,
  type,
  title,
  message,
  metadata = {},
  notifyOwners = false
}) {
  const client = tx || prisma;
  let targets = Array.from(new Set(recipientUserIds.filter(Boolean)));

  if (notifyOwners) {
    const owners = await client.user.findMany({
      where: { companyId, userType: 'OWNER', isActive: true, isDeleted: false },
      select: { id: true }
    });
    for (const o of owners) {
      if (!targets.includes(o.id)) targets.push(o.id);
    }
  }

  if (targets.length > 0) {
    await client.notification.createMany({
      data: targets.map((uid) => ({
        companyId,
        recipientUserId: uid,
        type,
        title,
        message,
        metadata
      }))
    });
  }

  const io = getIO();
  if (io) {
    for (const uid of targets) {
      io.to(`user:${uid}`).emit('notification:updated', { type, title });
      io.to(`user:${uid}`).emit('hr:updated', { type, branchId });
    }
    io.to(`company:${companyId}:owners`).emit('hr:updated', { type, branchId });
    if (branchId) {
      io.to(`branch:${branchId}`).emit('hr:updated', { type, branchId });
    }
  }
}

/**
 * Find eligible Manager/Supervisor/Alternate approver user IDs for a branch.
 */
export async function findBranchApproverIds(tx, companyId, branchId, requiredPermKey, excludeUserId = null) {
  const client = tx || prisma;
  const branchStaff = await client.user.findMany({
    where: {
      companyId,
      isActive: true,
      isDeleted: false,
      userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] },
      branchAssignments: { some: { branchId, isCurrent: true } },
      userPermissions: {
        some: { granted: true, permission: { key: requiredPermKey } }
      }
    },
    select: { id: true }
  });

  const ids = branchStaff.map((u) => u.id);
  const policy = await client.attendancePolicy.findFirst({
    where: { companyId, OR: [{ branchId }, { branchId: null }] },
    orderBy: { branchId: 'desc' },
    select: { alternateApproverUserId: true }
  });
  if (policy?.alternateApproverUserId && !ids.includes(policy.alternateApproverUserId)) {
    ids.push(policy.alternateApproverUserId);
  }
  return excludeUserId ? ids.filter((id) => id !== excludeUserId) : ids;
}
