import dayjs from 'dayjs';
import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextYearlyCompanyDocNo } from '../../utils/idGenerator.js';
import {
  dispatchHrNotifications,
  doesHolidayApplyToBranch,
  ensureHrDefaults,
  findBranchApproverIds,
  getEffectiveWeeklyOffPolicy,
  getHolidaysForRange,
  isDateWeeklyOff
} from './hr.helpers.js';

export async function listLeaveTypes(req) {
  await ensureHrDefaults(prisma, req.companyId);
  return prisma.leaveType.findMany({
    where: { companyId: req.companyId },
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }]
  });
}

export async function saveLeaveType(req, input, meta) {
  await ensureHrDefaults(prisma, req.companyId);
  const code = input.code.toUpperCase().replace(/[^A-Z0-9_]/g, '_');

  const existing = input.id
    ? await prisma.leaveType.findFirst({ where: { id: input.id, companyId: req.companyId } })
    : await prisma.leaveType.findFirst({ where: { companyId: req.companyId, code } });

  const payload = {
    name: input.name,
    code,
    isPaid: input.isPaid ?? true,
    annualAllowance: Number(input.annualAllowance || 0).toFixed(2),
    accrualFrequency: input.accrualFrequency || 'ANNUAL',
    monthlyAccrual: Number(input.monthlyAccrual || 0).toFixed(2),
    maxConsecutiveDays: input.maxConsecutiveDays ? Number(input.maxConsecutiveDays) : null,
    carryForwardAllowed: Boolean(input.carryForwardAllowed),
    maxCarryForward: Number(input.maxCarryForward || 0).toFixed(2),
    requiresApproval: input.requiresApproval ?? true,
    requiresDocument: Boolean(input.requiresDocument),
    applicableBranchType: input.applicableBranchType || 'BOTH',
    isActive: input.isActive ?? true
  };

  const saved = existing
    ? await prisma.leaveType.update({ where: { id: existing.id }, data: payload })
    : await prisma.leaveType.create({ data: { companyId: req.companyId, ...payload } });

  await prisma.auditLog.create({
    data: {
      companyId: req.companyId,
      userId: req.user.id,
      userUid: req.user.uid,
      userRole: req.user.userType,
      module: 'HR_LEAVE',
      action: existing ? 'LEAVE_TYPE_UPDATED' : 'LEAVE_TYPE_CREATED',
      entityId: saved.id,
      newValue: payload,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });

  return saved;
}

export async function ensureUserLeaveBalancesForYear(tx, companyId, userId, branchType, year) {
  await ensureHrDefaults(tx, companyId);
  const leaveTypes = await tx.leaveType.findMany({
    where: {
      companyId,
      isActive: true,
      applicableBranchType: { in: [branchType || 'BOTH', 'BOTH'] }
    }
  });

  const existing = await tx.leaveBalance.findMany({
    where: { companyId, userId, year }
  });
  const byType = new Map(existing.map((b) => [b.leaveTypeId, b]));
  const currentMonth = dayjs().month() + 1;

  for (const lt of leaveTypes) {
    if (!byType.has(lt.id)) {
      const initialAlloc = lt.accrualFrequency === 'MONTHLY'
        ? new Decimal(lt.monthlyAccrual || 0).mul(currentMonth).toFixed(2)
        : new Decimal(lt.annualAllowance || 0).toFixed(2);
      await tx.leaveBalance.create({
        data: {
          companyId,
          userId,
          leaveTypeId: lt.id,
          year,
          allocated: initialAlloc
        }
      });
    }
  }

  return tx.leaveBalance.findMany({
    where: { companyId, userId, year },
    include: { leaveType: true },
    orderBy: { leaveType: { name: 'asc' } }
  });
}

export async function getLeaveBalances(req, query = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const canViewBranch = isOwner || perms.has('leave.view_branch') || perms.has('leave.approve') || perms.has('leave.manage_balances');
  const year = query.year ? Number(query.year) : dayjs().year();

  const targetUserId = query.userId && canViewBranch ? query.userId : req.user.id;
  const user = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId },
    include: { branchAssignments: { where: { isCurrent: true }, include: { branch: true } } }
  });
  if (!user) throw new AppError('Employee not found', 404, 'NOT_FOUND');

  if (!isOwner && user.id !== req.user.id) {
    const userBranchId = user.branchAssignments?.[0]?.branchId;
    if (!canViewBranch || !userBranchId || !req.allowedBranchIds.includes(userBranchId)) {
      throw new AppError('Unauthorized to view another branch employee leave balance', 403, 'BRANCH_FORBIDDEN');
    }
  }

  const branchType = user.branchAssignments?.[0]?.branch?.branchType || 'REGULAR';
  const balances = await ensureUserLeaveBalancesForYear(prisma, req.companyId, user.id, branchType, year);

  return balances.map((b) => {
    const totalAllowance = new Decimal(b.allocated).plus(b.adjusted);
    const remaining = totalAllowance.minus(b.used).minus(b.pending);
    return {
      ...b,
      totalAllowance: Number(totalAllowance.toFixed(2)),
      used: Number(b.used),
      pending: Number(b.pending),
      remaining: Number(remaining.toFixed(2))
    };
  });
}

export async function adjustLeaveBalance(req, input, meta) {
  const user = await prisma.user.findFirst({
    where: { id: input.userId, companyId: req.companyId, isDeleted: false },
    include: { branchAssignments: { where: { isCurrent: true }, include: { branch: true } } }
  });
  if (!user) throw new AppError('Employee not found', 404, 'NOT_FOUND');

  if (req.user.userType !== 'OWNER') {
    const uBr = user.branchAssignments?.[0]?.branchId;
    if (!uBr || !req.allowedBranchIds.includes(uBr)) {
      throw new AppError('Cannot modify leave balance outside your branch', 403, 'BRANCH_FORBIDDEN');
    }
  }

  const year = Number(input.year || dayjs().year());
  const branchType = user.branchAssignments?.[0]?.branch?.branchType || 'REGULAR';
  await ensureUserLeaveBalancesForYear(prisma, req.companyId, user.id, branchType, year);

  const updated = await prisma.$transaction(async (tx) => {
    const bal = await tx.leaveBalance.findUnique({
      where: {
        companyId_userId_leaveTypeId_year: {
          companyId: req.companyId,
          userId: user.id,
          leaveTypeId: input.leaveTypeId,
          year
        }
      },
      include: { leaveType: true }
    });
    if (!bal) throw new AppError('Leave balance record not found', 404, 'NOT_FOUND');

    const nextAdjusted = new Decimal(bal.adjusted).plus(input.deltaDays);
    const row = await tx.leaveBalance.update({
      where: { id: bal.id },
      data: {
        adjusted: nextAdjusted.toFixed(2),
        adjustmentReason: input.reason
      },
      include: { leaveType: true }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_LEAVE',
        action: 'LEAVE_BALANCE_ADJUSTED',
        entityId: row.id,
        previousValue: { adjusted: Number(bal.adjusted) },
        newValue: { deltaDays: Number(input.deltaDays), adjusted: Number(nextAdjusted), reason: input.reason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  return updated;
}

/**
 * Compute working leave dates excluding weekly offs and approved holidays.
 */
async function resolveEffectiveLeaveDateKeys(companyId, branchId, branchType, startKey, endKey) {
  const [weeklyOff, holidays] = await Promise.all([
    getEffectiveWeeklyOffPolicy(companyId, branchId, branchType),
    getHolidaysForRange(companyId, startKey, endKey)
  ]);

  const workingKeys = [];
  let cursor = dayjs(startKey);
  const endD = dayjs(endKey);
  while (cursor.isBefore(endD) || cursor.isSame(endD, 'day')) {
    const dk = cursor.format('YYYY-MM-DD');
    const isOff = isDateWeeklyOff(dk, weeklyOff);
    const isHol = holidays.some((h) => doesHolidayApplyToBranch(h, branchId, branchType, dk));
    if (!isOff && !isHol) {
      workingKeys.push(dk);
    }
    cursor = cursor.add(1, 'day');
  }
  return workingKeys;
}

export async function applyForLeave(req, input, filename, meta) {
  const user = req.user;
  const assignment = user.branchAssignments?.[0];
  const branchId = assignment?.branchId || req.allowedBranchIds?.[0];
  const branch = assignment?.branch || (branchId ? await prisma.branch.findUnique({ where: { id: branchId } }) : null);
  if (!branch) throw new AppError('No active branch assigned to submit leave', 403, 'NO_ASSIGNED_BRANCH');

  const startKey = dayjs(input.startDate).format('YYYY-MM-DD');
  const endKey = input.isHalfDay ? startKey : dayjs(input.endDate || input.startDate).format('YYYY-MM-DD');
  if (dayjs(endKey).isBefore(dayjs(startKey))) {
    throw new AppError('End date cannot be earlier than start date', 400, 'INVALID_DATE_RANGE');
  }

  const leaveType = await prisma.leaveType.findFirst({
    where: { id: input.leaveTypeId, companyId: req.companyId, isActive: true }
  });
  if (!leaveType) throw new AppError('Leave type not found or inactive', 404, 'LEAVE_TYPE_NOT_FOUND');

  if (leaveType.requiresDocument && !filename) {
    throw new AppError(`${leaveType.name} requires a supporting document`, 400, 'DOCUMENT_REQUIRED');
  }

  const workingKeys = await resolveEffectiveLeaveDateKeys(req.companyId, branch.id, branch.branchType, startKey, endKey);
  if (workingKeys.length === 0) {
    throw new AppError('Selected dates fall exclusively on weekly offs or holidays', 400, 'NO_WORKING_LEAVE_DAYS');
  }

  const requestedDays = input.isHalfDay ? new Decimal(0.5) : new Decimal(workingKeys.length);
  if (leaveType.maxConsecutiveDays && requestedDays.gt(leaveType.maxConsecutiveDays)) {
    throw new AppError(`Maximum consecutive days allowed for ${leaveType.name} is ${leaveType.maxConsecutiveDays}`, 400, 'EXCEEDS_CONSECUTIVE_LIMIT');
  }

  // Prevent overlapping active leave requests
  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      companyId: req.companyId,
      userId: user.id,
      status: { in: ['PENDING_APPROVAL', 'APPROVED'] },
      startDateKey: { lte: endKey },
      endDateKey: { gte: startKey }
    }
  });
  if (overlap) {
    throw new AppError(`You already have a ${overlap.status.toLowerCase()} leave overlapping ${startKey}..${endKey}`, 409, 'OVERLAPPING_LEAVE');
  }

  const year = dayjs(startKey).year();
  const documentUrl = filename ? `/uploads/${filename}` : null;

  const created = await prisma.$transaction(async (tx) => {
    await ensureUserLeaveBalancesForYear(tx, req.companyId, user.id, branch.branchType, year);
    const bal = await tx.leaveBalance.findUnique({
      where: {
        companyId_userId_leaveTypeId_year: { companyId: req.companyId, userId: user.id, leaveTypeId: leaveType.id, year }
      }
    });

    const isUnpaidOrCompZero = !leaveType.isPaid && Number(leaveType.annualAllowance) === 0;
    if (!isUnpaidOrCompZero && bal) {
      const available = new Decimal(bal.allocated).plus(bal.adjusted).minus(bal.used).minus(bal.pending);
      if (available.lt(requestedDays)) {
        throw new AppError(`Insufficient ${leaveType.name} balance. Available: ${available.toFixed(1)} days, Requested: ${requestedDays.toFixed(1)} days`, 400, 'INSUFFICIENT_LEAVE_BALANCE');
      }
      await tx.leaveBalance.update({
        where: { id: bal.id },
        data: { pending: new Decimal(bal.pending).plus(requestedDays).toFixed(2) }
      });
    }

    const requestNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'LEAVE_REQ', 'LVR');
    const reqRow = await tx.leaveRequest.create({
      data: {
        companyId: req.companyId,
        requestNo,
        userId: user.id,
        employeeUid: user.uid,
        branchId: branch.id,
        leaveTypeId: leaveType.id,
        startDate: dayjs(startKey).startOf('day').toDate(),
        endDate: dayjs(endKey).endOf('day').toDate(),
        startDateKey: startKey,
        endDateKey: endKey,
        isHalfDay: Boolean(input.isHalfDay),
        halfDaySession: input.isHalfDay ? (input.halfDaySession || 'FIRST_HALF') : null,
        totalDays: requestedDays.toFixed(2),
        reason: input.reason,
        documentUrl,
        status: 'PENDING_APPROVAL'
      },
      include: { leaveType: true, branch: true }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'HR_LEAVE',
        action: 'LEAVE_APPLIED',
        entityId: reqRow.id,
        newValue: { requestNo, leaveType: leaveType.name, startKey, endKey, totalDays: Number(requestedDays) },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    const approvers = await findBranchApproverIds(tx, req.companyId, branch.id, 'leave.approve', user.id);
    await dispatchHrNotifications(tx, {
      companyId: req.companyId,
      recipientUserIds: approvers,
      notifyOwners: true,
      branchId: branch.id,
      type: 'LEAVE_APPLIED',
      title: `Leave Request ${requestNo}: ${user.fullName}`,
      message: `${user.uid} applied for ${requestedDays.toFixed(1)} day(s) of ${leaveType.name} (${startKey} to ${endKey}).`,
      metadata: { leaveRequestId: reqRow.id, branchId: branch.id, route: '/owner/hr/leaves' }
    });

    return reqRow;
  });

  return created;
}

export async function reviewLeaveRequest(req, requestId, input, meta) {
  const existing = await prisma.leaveRequest.findFirst({
    where: { id: requestId, companyId: req.companyId },
    include: {
      leaveType: true,
      branch: true,
      user: { select: { id: true, uid: true, fullName: true } }
    }
  });
  if (!existing) throw new AppError('Leave request not found', 404, 'NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';
  if (!isOwner) {
    if (existing.userId === req.user.id && input.action !== 'CANCEL') {
      throw new AppError('You cannot approve or reject your own leave request', 403, 'SELF_APPROVAL_FORBIDDEN');
    }
    if (!req.allowedBranchIds.includes(existing.branchId)) {
      throw new AppError('Managers can only review leave requests for their own branch', 403, 'BRANCH_FORBIDDEN');
    }
    const perms = new Set(req.permissionKeys || []);
    if (input.action === 'APPROVE' && !perms.has('leave.approve')) {
      throw new AppError('Missing permission leave.approve', 403, 'FORBIDDEN');
    }
    if (input.action === 'REJECT' && !perms.has('leave.reject')) {
      throw new AppError('Missing permission leave.reject', 403, 'FORBIDDEN');
    }
  }

  if (input.action === 'REJECT' && !input.reason?.trim()) {
    throw new AppError('Rejection reason is mandatory', 400, 'REASON_REQUIRED');
  }

  if (input.action === 'CANCEL') {
    if (!isOwner && existing.userId !== req.user.id && !(req.permissionKeys || []).includes('leave.approve')) {
      throw new AppError('Unauthorized to cancel this leave request', 403, 'FORBIDDEN');
    }
    if (existing.status === 'CANCELLED' || existing.status === 'REJECTED') {
      throw new AppError(`Leave request is already ${existing.status}`, 400, 'INVALID_STATUS');
    }

    const cancelled = await prisma.$transaction(async (tx) => {
      const year = dayjs(existing.startDateKey).year();
      const bal = await tx.leaveBalance.findUnique({
        where: { companyId_userId_leaveTypeId_year: { companyId: req.companyId, userId: existing.userId, leaveTypeId: existing.leaveTypeId, year } }
      });

      const days = new Decimal(existing.totalDays);
      if (bal) {
        if (existing.status === 'PENDING_APPROVAL') {
          await tx.leaveBalance.update({
            where: { id: bal.id },
            data: { pending: Decimal.max(0, new Decimal(bal.pending).minus(days)).toFixed(2) }
          });
        } else if (existing.status === 'APPROVED') {
          await tx.leaveBalance.update({
            where: { id: bal.id },
            data: { used: Decimal.max(0, new Decimal(bal.used).minus(days)).toFixed(2) }
          });
        }
      }

      // Safely reverse auto-reflected leave attendance records
      await tx.attendance.updateMany({
        where: { companyId: req.companyId, leaveRequestId: existing.id },
        data: { status: 'CANCELLED', rejectionReason: input.reason || 'Leave request cancelled' }
      });

      const row = await tx.leaveRequest.update({
        where: { id: existing.id },
        data: {
          status: 'CANCELLED',
          cancelReason: input.reason || 'Cancelled',
          cancelledAt: new Date()
        }
      });

      await tx.auditLog.create({
        data: {
          companyId: req.companyId,
          branchId: existing.branchId,
          userId: req.user.id,
          userUid: req.user.uid,
          userRole: req.user.userType,
          module: 'HR_LEAVE',
          action: 'LEAVE_CANCELLED',
          entityId: existing.id,
          previousValue: { status: existing.status, totalDays: Number(existing.totalDays) },
          newValue: { status: 'CANCELLED', reason: input.reason || 'Cancelled' },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent
        }
      });

      return row;
    });
    return cancelled;
  }

  // Approve or Reject (prevent duplicate execution if already finalized unless Owner override)
  const isOverride = isOwner && ['APPROVED', 'REJECTED'].includes(existing.status);
  if (!isOverride && existing.status !== 'PENDING_APPROVAL') {
    throw new AppError(`Leave request has already been processed (${existing.status})`, 400, 'INVALID_STATUS');
  }

  const workingKeys = input.action === 'APPROVE'
    ? await resolveEffectiveLeaveDateKeys(req.companyId, existing.branchId, existing.branch.branchType, existing.startDateKey, existing.endDateKey)
    : [];

  const updated = await prisma.$transaction(async (tx) => {
    const year = dayjs(existing.startDateKey).year();
    const bal = await tx.leaveBalance.findUnique({
      where: { companyId_userId_leaveTypeId_year: { companyId: req.companyId, userId: existing.userId, leaveTypeId: existing.leaveTypeId, year } }
    });
    const days = new Decimal(existing.totalDays);

    if (input.action === 'APPROVE') {
      const isUnpaidZero = !existing.leaveType.isPaid && Number(existing.leaveType.annualAllowance) === 0;
      if (bal && !isUnpaidZero) {
        if (existing.status === 'PENDING_APPROVAL') {
          await tx.leaveBalance.update({
            where: { id: bal.id },
            data: {
              pending: Decimal.max(0, new Decimal(bal.pending).minus(days)).toFixed(2),
              used: new Decimal(bal.used).plus(days).toFixed(2)
            }
          });
        } else if (existing.status === 'REJECTED') {
          await tx.leaveBalance.update({
            where: { id: bal.id },
            data: { used: new Decimal(bal.used).plus(days).toFixed(2) }
          });
        }
      }

      // Reflect approved leave into Attendance calendar without duplicating leave deductions
      let attType = 'PAID_LEAVE';
      if (!existing.leaveType.isPaid) attType = 'UNPAID_LEAVE';
      else if (existing.leaveType.code === 'SL') attType = 'MEDICAL_LEAVE';
      if (existing.isHalfDay) attType = 'HALF_DAY';

      for (const dk of workingKeys) {
        await tx.attendance.upsert({
          where: {
            companyId_userId_dateKey_shiftNumber: {
              companyId: req.companyId,
              userId: existing.userId,
              dateKey: dk,
              shiftNumber: 1
            }
          },
          update: {
            attendanceType: attType,
            status: 'APPROVED',
            leaveRequestId: existing.id,
            reviewedByUserId: req.user.id,
            reviewedByUid: req.user.uid,
            reviewedAt: new Date(),
            employeeRemarks: `${existing.leaveType.name} (${existing.requestNo})`
          },
          create: {
            companyId: req.companyId,
            userId: existing.userId,
            employeeUid: existing.employeeUid,
            employeeName: existing.user.fullName,
            branchId: existing.branchId,
            locationType: existing.branch.branchType,
            dateKey: dk,
            attendanceDate: dayjs(dk).startOf('day').toDate(),
            shiftNumber: 1,
            attendanceType: attType,
            status: 'APPROVED',
            leaveRequestId: existing.id,
            reviewedByUserId: req.user.id,
            reviewedByUid: req.user.uid,
            reviewedAt: new Date(),
            employeeRemarks: `${existing.leaveType.name} (${existing.requestNo})`
          }
        });
      }
    } else {
      // REJECT: clear pending without deducting used or altering Attendance
      if (bal && existing.status === 'PENDING_APPROVAL') {
        await tx.leaveBalance.update({
          where: { id: bal.id },
          data: { pending: Decimal.max(0, new Decimal(bal.pending).minus(days)).toFixed(2) }
        });
      } else if (bal && existing.status === 'APPROVED') {
        // Owner overriding previously approved leave to REJECTED
        await tx.leaveBalance.update({
          where: { id: bal.id },
          data: { used: Decimal.max(0, new Decimal(bal.used).minus(days)).toFixed(2) }
        });
        await tx.attendance.updateMany({
          where: { companyId: req.companyId, leaveRequestId: existing.id },
          data: { status: 'CANCELLED', rejectionReason: input.reason }
        });
      }
    }

    const row = await tx.leaveRequest.update({
      where: { id: existing.id },
      data: {
        status: input.action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        rejectionReason: input.action === 'REJECT' ? input.reason.trim() : null,
        overrideReason: isOverride ? (input.reason || 'Owner override') : existing.overrideReason,
        reviewedByUserId: req.user.id,
        reviewedByUid: req.user.uid,
        reviewedAt: new Date()
      },
      include: { leaveType: true, branch: true }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_LEAVE',
        action: isOverride ? `LEAVE_OWNER_OVERRIDE_${row.status}` : `LEAVE_${row.status}`,
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: row.status, reason: input.reason || null },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    await dispatchHrNotifications(tx, {
      companyId: req.companyId,
      recipientUserIds: [existing.userId],
      branchId: existing.branchId,
      type: `LEAVE_${row.status}`,
      title: `Leave Request ${existing.requestNo} ${row.status === 'APPROVED' ? 'Approved' : 'Rejected'}`,
      message: row.status === 'APPROVED'
        ? `Your ${existing.leaveType.name} request (${existing.startDateKey} to ${existing.endDateKey}) was approved.`
        : `Your ${existing.leaveType.name} request was rejected: ${input.reason}`,
      metadata: { leaveRequestId: existing.id }
    });

    return row;
  });

  return updated;
}

export async function listLeaveRequests(req, query = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const canViewBranch = isOwner || perms.has('leave.view_branch') || perms.has('leave.approve');

  const where = {
    companyId: req.companyId,
    ...(canViewBranch ? { branchId: { in: req.scopedBranchIds } } : { userId: req.user.id }),
    ...(query.userId && canViewBranch ? { userId: query.userId } : {}),
    ...(query.status && query.status !== 'ALL' ? { status: query.status } : {})
  };

  return prisma.leaveRequest.findMany({
    where,
    include: {
      user: { select: { id: true, uid: true, fullName: true } },
      branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } },
      leaveType: true
    },
    orderBy: [{ createdAt: 'desc' }]
  });
}
