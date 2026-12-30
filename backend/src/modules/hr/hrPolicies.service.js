import dayjs from 'dayjs';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { dispatchHrNotifications, ensureHrDefaults } from './hr.helpers.js';

export async function getHrPoliciesOverview(req) {
  await ensureHrDefaults(prisma, req.companyId);
  const isOwner = req.user.userType === 'OWNER';
  const branchScopeFilter = isOwner ? {} : { OR: [{ branchId: null }, { branchId: { in: req.allowedBranchIds } }] };

  const [attendancePolicies, weeklyOffPolicies, salaryComponents, leaveTypes, branches] = await Promise.all([
    prisma.attendancePolicy.findMany({
      where: { companyId: req.companyId, ...branchScopeFilter },
      include: { branch: { select: { id: true, branchCode: true, name: true, branchType: true } } },
      orderBy: [{ branchId: 'asc' }]
    }),
    prisma.weeklyOffPolicy.findMany({
      where: { companyId: req.companyId, isActive: true, ...branchScopeFilter },
      include: { branch: { select: { id: true, branchCode: true, name: true, branchType: true } } },
      orderBy: [{ createdAt: 'asc' }]
    }),
    prisma.salaryComponent.findMany({
      where: { companyId: req.companyId },
      orderBy: [{ type: 'asc' }, { name: 'asc' }]
    }),
    prisma.leaveType.findMany({
      where: { companyId: req.companyId },
      orderBy: { name: 'asc' }
    }),
    prisma.branch.findMany({
      where: { companyId: req.companyId, isActive: true, ...(isOwner ? {} : { id: { in: req.allowedBranchIds } }) },
      select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true },
      orderBy: { branchCode: 'asc' }
    })
  ]);

  return { attendancePolicies, weeklyOffPolicies, salaryComponents, leaveTypes, branches };
}

export async function saveAttendancePolicy(req, input, meta) {
  await ensureHrDefaults(prisma, req.companyId);
  const targetBranchId = input.branchId || null;
  if (targetBranchId) {
    const br = await prisma.branch.findFirst({ where: { id: targetBranchId, companyId: req.companyId } });
    if (!br) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');
  }

  const existing = await prisma.attendancePolicy.findFirst({
    where: { companyId: req.companyId, branchId: targetBranchId }
  });

  const data = {
    attendanceMode: input.attendanceMode,
    allowMultipleShifts: Boolean(input.allowMultipleShifts),
    workStartTime: input.workStartTime,
    workEndTime: input.workEndTime,
    graceMinutes: Number(input.graceMinutes),
    breakMinutes: Number(input.breakMinutes),
    standardHoursPerDay: Number(input.standardHoursPerDay).toFixed(2),
    halfDayThresholdHours: Number(input.halfDayThresholdHours).toFixed(2),
    enableLateArrival: Boolean(input.enableLateArrival),
    enableEarlyDeparture: Boolean(input.enableEarlyDeparture),
    enableOvertime: Boolean(input.enableOvertime),
    overtimeMultiplier: Number(input.overtimeMultiplier).toFixed(2),
    enableWfh: Boolean(input.enableWfh),
    enableOfficialDuty: Boolean(input.enableOfficialDuty),
    allowCorrectionResubmit: Boolean(input.allowCorrectionResubmit),
    salaryCalcBasis: input.salaryCalcBasis,
    fixedPayableDays: Number(input.fixedPayableDays),
    holidayCompMode: input.holidayCompMode,
    holidayExtraPayMultiplier: Number(input.holidayExtraPayMultiplier).toFixed(2),
    alternateApproverUserId: input.alternateApproverUserId || null,
    enabledAttendanceTypes: input.enabledAttendanceTypes || undefined
  };

  const saved = await prisma.$transaction(async (tx) => {
    const row = existing
      ? await tx.attendancePolicy.update({ where: { id: existing.id }, data })
      : await tx.attendancePolicy.create({ data: { companyId: req.companyId, branchId: targetBranchId, ...data } });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: targetBranchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_SETTINGS',
        action: 'ATTENDANCE_POLICY_SAVED',
        entityId: row.id,
        newValue: data,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
    return row;
  });

  return saved;
}

export async function saveWeeklyOffPolicy(req, input, meta) {
  await ensureHrDefaults(prisma, req.companyId);
  const branchId = input.branchId || null;
  if (branchId && req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Cannot manage weekly offs for another branch', 403, 'BRANCH_FORBIDDEN');
  }

  const saved = await prisma.$transaction(async (tx) => {
    const existing = input.id
      ? await tx.weeklyOffPolicy.findFirst({ where: { id: input.id, companyId: req.companyId } })
      : await tx.weeklyOffPolicy.findFirst({ where: { companyId: req.companyId, branchId } });

    const payload = {
      name: input.name,
      offDays: input.offDays.map(Number),
      alternateSaturdays: (input.alternateSaturdays || []).map(Number),
      applicableScope: input.applicableScope || 'BOTH',
      isActive: input.isActive ?? true
    };

    const row = existing
      ? await tx.weeklyOffPolicy.update({ where: { id: existing.id }, data: payload })
      : await tx.weeklyOffPolicy.create({
          data: {
            companyId: req.companyId,
            branchId,
            createdByUid: req.user.uid,
            ...payload
          }
        });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_SETTINGS',
        action: 'WEEKLY_OFF_POLICY_SAVED',
        entityId: row.id,
        newValue: payload,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
    return row;
  });

  return saved;
}

export async function listHolidays(req, query = {}) {
  const { year, branchId, includeInactive = 'false' } = query;
  const where = {
    companyId: req.companyId,
    ...(includeInactive === 'true' ? {} : { isActive: true })
  };

  const rows = await prisma.holiday.findMany({
    where,
    orderBy: [{ dateKey: 'asc' }]
  });

  const isOwner = req.user.userType === 'OWNER';
  const myBranchIds = req.allowedBranchIds || [];

  const branches = await prisma.branch.findMany({
    where: { companyId: req.companyId, isActive: true },
    select: { id: true, branchType: true }
  });
  const brTypeMap = new Map(branches.map((b) => [b.id, b.branchType]));

  return rows.filter((h) => {
    if (year && !h.isRecurringAnnual && !h.dateKey.startsWith(String(year))) return false;
    if (branchId && branchId !== 'ALL') {
      const bt = brTypeMap.get(branchId);
      if (h.locationScope === 'REGULAR' && bt !== 'REGULAR') return false;
      if (h.locationScope === 'WAREHOUSE' && bt !== 'WAREHOUSE') return false;
      if (h.locationScope === 'SPECIFIC' && Array.isArray(h.applicableBranchIds) && !h.applicableBranchIds.includes(branchId)) {
        return false;
      }
    } else if (!isOwner) {
      if (h.locationScope === 'SPECIFIC' && Array.isArray(h.applicableBranchIds)) {
        if (!myBranchIds.some((bid) => h.applicableBranchIds.includes(bid))) return false;
      }
    }
    return true;
  });
}

export async function createHoliday(req, input, meta) {
  const isOwner = req.user.userType === 'OWNER';
  const dateKey = dayjs(input.holidayDate).format('YYYY-MM-DD');
  const holidayDate = dayjs(dateKey).startOf('day').toDate();

  let locationScope = input.locationScope || 'ALL';
  let applicableBranchIds = input.applicableBranchIds || [];

  if (!isOwner) {
    // Non-owner manager with hr.manage_holidays requests holiday scoped cleanly to their assigned branch
    locationScope = 'SPECIFIC';
    applicableBranchIds = req.allowedBranchIds;
  }

  const status = isOwner ? 'APPROVED' : (input.requestApprovalOnly === false && req.permissionKeys?.includes('hr.manage_holidays') ? 'PENDING_APPROVAL' : 'PENDING_APPROVAL');

  const holiday = await prisma.$transaction(async (tx) => {
    const created = await tx.holiday.create({
      data: {
        companyId: req.companyId,
        name: input.name,
        holidayDate,
        dateKey,
        description: input.description || null,
        holidayType: input.holidayType || 'PUBLIC',
        isPaid: input.isPaid ?? true,
        isRecurringAnnual: Boolean(input.isRecurringAnnual),
        locationScope,
        applicableBranchIds,
        applicableGroup: input.applicableGroup || null,
        status,
        requestedByUid: req.user.uid,
        approvedByUid: status === 'APPROVED' ? req.user.uid : null
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_HOLIDAYS',
        action: status === 'APPROVED' ? 'HOLIDAY_ANNOUNCED' : 'HOLIDAY_REQUESTED',
        entityId: created.id,
        newValue: { name: created.name, dateKey, locationScope, status },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    if (status === 'APPROVED') {
      const staff = await tx.user.findMany({
        where: { companyId: req.companyId, isActive: true, isDeleted: false, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } },
        select: { id: true }
      });
      await dispatchHrNotifications(tx, {
        companyId: req.companyId,
        recipientUserIds: staff.map((s) => s.id),
        type: 'HOLIDAY_ANNOUNCED',
        title: `Holiday Announced: ${created.name}`,
        message: `${created.name} on ${dateKey} (${created.isPaid ? 'Paid' : 'Unpaid'}) has been added to the holiday calendar.`,
        metadata: { holidayId: created.id, route: '/employee/hr-holidays' }
      });
    } else {
      await dispatchHrNotifications(tx, {
        companyId: req.companyId,
        notifyOwners: true,
        type: 'HOLIDAY_REQUESTED',
        title: `Holiday Approval Request: ${created.name}`,
        message: `${req.user.uid} requested a branch holiday on ${dateKey}.`,
        metadata: { holidayId: created.id, route: '/owner/hr/holidays' }
      });
    }

    return created;
  });

  return holiday;
}

export async function reviewHoliday(req, holidayId, { action, reason }, meta) {
  const existing = await prisma.holiday.findFirst({ where: { id: holidayId, companyId: req.companyId } });
  if (!existing) throw new AppError('Holiday not found', 404, 'NOT_FOUND');

  const updated = await prisma.holiday.update({
    where: { id: holidayId },
    data: {
      status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      approvedByUid: req.user.uid,
      rejectionReason: action === 'REJECT' ? (reason || 'Rejected by Owner') : null
    }
  });

  await prisma.auditLog.create({
    data: {
      companyId: req.companyId,
      userId: req.user.id,
      userUid: req.user.uid,
      userRole: req.user.userType,
      module: 'HR_HOLIDAYS',
      action: action === 'APPROVE' ? 'HOLIDAY_APPROVED' : 'HOLIDAY_REJECTED',
      entityId: holidayId,
      newValue: { status: updated.status, reason },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });

  return updated;
}

export async function deleteHoliday(req, holidayId, meta) {
  const existing = await prisma.holiday.findFirst({ where: { id: holidayId, companyId: req.companyId } });
  if (!existing) throw new AppError('Holiday not found', 404, 'NOT_FOUND');

  const updated = await prisma.holiday.update({
    where: { id: holidayId },
    data: { isActive: false }
  });

  await prisma.auditLog.create({
    data: {
      companyId: req.companyId,
      userId: req.user.id,
      userUid: req.user.uid,
      userRole: req.user.userType,
      module: 'HR_HOLIDAYS',
      action: 'HOLIDAY_REMOVED',
      entityId: holidayId,
      previousValue: { name: existing.name, dateKey: existing.dateKey },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });

  return updated;
}

export async function upsertSalaryComponent(req, input, meta) {
  await ensureHrDefaults(prisma, req.companyId);
  const code = input.code.toUpperCase().replace(/[^A-Z0-9_]/g, '_');

  const existing = input.id
    ? await prisma.salaryComponent.findFirst({ where: { id: input.id, companyId: req.companyId } })
    : await prisma.salaryComponent.findFirst({ where: { companyId: req.companyId, code } });

  const payload = {
    name: input.name,
    code,
    type: input.type,
    category: input.category,
    calcMode: input.calcMode || 'FIXED',
    defaultValue: Number(input.defaultValue || 0).toFixed(2),
    isStatutory: Boolean(input.isStatutory),
    statutoryRule: input.statutoryRule || null,
    isActive: input.isActive ?? true
  };

  const saved = existing
    ? await prisma.salaryComponent.update({ where: { id: existing.id }, data: payload })
    : await prisma.salaryComponent.create({ data: { companyId: req.companyId, ...payload } });

  await prisma.auditLog.create({
    data: {
      companyId: req.companyId,
      userId: req.user.id,
      userUid: req.user.uid,
      userRole: req.user.userType,
      module: 'HR_SALARY',
      action: existing ? 'SALARY_COMPONENT_UPDATED' : 'SALARY_COMPONENT_CREATED',
      entityId: saved.id,
      newValue: payload,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });

  return saved;
}
