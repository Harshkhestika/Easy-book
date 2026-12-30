import dayjs from 'dayjs';
import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  dispatchHrNotifications,
  doesHolidayApplyToBranch,
  findBranchApproverIds,
  getEffectiveAttendancePolicy,
  getEffectiveWeeklyOffPolicy,
  getHolidaysForRange,
  isDateWeeklyOff
} from './hr.helpers.js';

function combineDateAndHm(dateKey, hm) {
  const [hh, mm] = (hm || '09:30').split(':').map(Number);
  return dayjs(dateKey).hour(hh || 9).minute(mm || 0).second(0).millisecond(0);
}

export async function getMyTodayAttendance(req) {
  const serverNow = new Date();
  const dateKey = dayjs(serverNow).format('YYYY-MM-DD');
  const branch = req.user.branchAssignments?.[0]?.branch;
  const branchId = branch?.id || req.allowedBranchIds?.[0];

  const [policy, weeklyOff, holidays, todayRecords, monthRecords] = await Promise.all([
    getEffectiveAttendancePolicy(req.companyId, branchId),
    getEffectiveWeeklyOffPolicy(req.companyId, branchId, branch?.branchType),
    getHolidaysForRange(req.companyId, dayjs(serverNow).startOf('month').format('YYYY-MM-DD'), dayjs(serverNow).endOf('month').format('YYYY-MM-DD')),
    prisma.attendance.findMany({
      where: { companyId: req.companyId, userId: req.user.id, dateKey },
      orderBy: { shiftNumber: 'asc' }
    }),
    prisma.attendance.findMany({
      where: {
        companyId: req.companyId,
        userId: req.user.id,
        dateKey: {
          gte: dayjs(serverNow).startOf('month').format('YYYY-MM-DD'),
          lte: dayjs(serverNow).endOf('month').format('YYYY-MM-DD')
        }
      }
    })
  ]);

  const isWeeklyOffToday = isDateWeeklyOff(dateKey, weeklyOff);
  const holidayToday = holidays.find((h) => doesHolidayApplyToBranch(h, branchId, branch?.branchType || 'REGULAR', dateKey)) || null;

  const approvedMonth = monthRecords.filter((r) => r.status === 'APPROVED');
  const presentDays = approvedMonth.filter((r) => ['PRESENT', 'WORK_FROM_HOME', 'OFFICIAL_DUTY'].includes(r.attendanceType)).length;
  const halfDays = approvedMonth.filter((r) => r.attendanceType === 'HALF_DAY').length;
  const leaveDays = approvedMonth.filter((r) => ['PAID_LEAVE', 'MEDICAL_LEAVE', 'UNPAID_LEAVE'].includes(r.attendanceType)).length;
  const pendingCount = monthRecords.filter((r) => ['PENDING_APPROVAL', 'CORRECTION_REQUESTED'].includes(r.status)).length;
  const rejectedCount = monthRecords.filter((r) => r.status === 'REJECTED').length;
  const totalWorkingHours = Number((approvedMonth.reduce((s, r) => s + (r.workingMinutes || 0), 0) / 60).toFixed(2));

  return {
    serverNow,
    dateKey,
    branch: branch || null,
    policy,
    isWeeklyOffToday,
    holidayToday,
    todayRecords,
    latestRecord: todayRecords[todayRecords.length - 1] || null,
    monthlySummary: {
      month: dayjs(serverNow).format('MMMM YYYY'),
      presentDays,
      halfDays,
      leaveDays,
      pendingCount,
      rejectedCount,
      totalWorkingHours
    }
  };
}

export async function submitDailyAttendance(req, input, meta) {
  const user = req.user;
  const assignment = user.branchAssignments?.[0];
  const branchId = assignment?.branchId || req.allowedBranchIds?.[0];
  const branch = assignment?.branch || (branchId ? await prisma.branch.findUnique({ where: { id: branchId } }) : null);
  if (!branch) {
    throw new AppError('No active branch or warehouse assigned to this account', 403, 'NO_ASSIGNED_BRANCH');
  }

  const serverNow = new Date();
  const dateKey = dayjs(serverNow).format('YYYY-MM-DD');
  const attendanceDate = dayjs(dateKey).startOf('day').toDate();

  const [policy, weeklyOff, holidays, existingForDay] = await Promise.all([
    getEffectiveAttendancePolicy(req.companyId, branch.id),
    getEffectiveWeeklyOffPolicy(req.companyId, branch.id, branch.branchType),
    getHolidaysForRange(req.companyId, dateKey, dateKey),
    prisma.attendance.findMany({
      where: { companyId: req.companyId, userId: user.id, dateKey },
      orderBy: { shiftNumber: 'asc' }
    })
  ]);

  const requestedType = input.attendanceType || 'PRESENT';
  if (requestedType === 'WORK_FROM_HOME' && !policy.enableWfh) {
    throw new AppError('Work From Home attendance is disabled by company policy', 400, 'ATTENDANCE_TYPE_DISABLED');
  }
  if (requestedType === 'OFFICIAL_DUTY' && !policy.enableOfficialDuty) {
    throw new AppError('Official Duty attendance is disabled by company policy', 400, 'ATTENDANCE_TYPE_DISABLED');
  }
  if (Array.isArray(policy.enabledAttendanceTypes) && !policy.enabledAttendanceTypes.includes(requestedType)) {
    throw new AppError(`Attendance type ${requestedType} is disabled by company policy`, 400, 'ATTENDANCE_TYPE_DISABLED');
  }

  // Prevent duplicate submission unless multiple shifts explicitly enabled
  const activeExisting = existingForDay.filter((r) => r.status !== 'CANCELLED');
  if (!policy.allowMultipleShifts && activeExisting.length > 0) {
    throw new AppError('Attendance has already been submitted for today. Wait for approval or request a correction if rejected.', 409, 'DUPLICATE_ATTENDANCE');
  }
  if (activeExisting.some((r) => policy.attendanceMode === 'CHECKIN_CHECKOUT' && !r.checkOutAt && r.status !== 'REJECTED')) {
    throw new AppError('Please check out from your active shift before starting another shift.', 409, 'OPEN_SHIFT_EXISTS');
  }

  const shiftNumber = activeExisting.length + 1;
  const isWeeklyOff = isDateWeeklyOff(dateKey, weeklyOff);
  const matchingHoliday = holidays.find((h) => doesHolidayApplyToBranch(h, branch.id, branch.branchType, dateKey)) || null;
  const workedOnHoliday = Boolean(matchingHoliday || isWeeklyOff);

  let isLate = false;
  let lateMinutes = 0;
  if (policy.enableLateArrival && ['PRESENT', 'WORK_FROM_HOME', 'OFFICIAL_DUTY'].includes(requestedType)) {
    const startCutoff = combineDateAndHm(dateKey, policy.workStartTime).add(policy.graceMinutes || 0, 'minute');
    const diffMin = dayjs(serverNow).diff(startCutoff, 'minute');
    if (diffMin > 0) {
      isLate = true;
      lateMinutes = diffMin;
    }
  }

  const isSimpleMode = policy.attendanceMode === 'SIMPLE';
  const missingCheckout = !isSimpleMode && ['PRESENT', 'HALF_DAY', 'WORK_FROM_HOME', 'OFFICIAL_DUTY'].includes(requestedType);
  const defaultMinutes = requestedType === 'HALF_DAY'
    ? Math.round(Number(policy.standardHoursPerDay || 8) * 30)
    : Math.round(Number(policy.standardHoursPerDay || 8) * 60);

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.attendance.create({
      data: {
        companyId: req.companyId,
        userId: user.id,
        employeeUid: user.uid,
        employeeName: user.fullName,
        branchId: branch.id,
        locationType: branch.branchType,
        dateKey,
        attendanceDate,
        shiftNumber,
        attendanceType: requestedType,
        status: 'PENDING_APPROVAL',
        checkInAt: serverNow,
        submittedAt: serverNow,
        workingMinutes: isSimpleMode ? defaultMinutes : 0,
        isLate,
        lateMinutes,
        missingCheckout,
        employeeRemarks: input.employeeRemarks || null,
        holidayId: matchingHoliday?.id || null,
        workedOnHoliday,
        holidayCompType: workedOnHoliday ? policy.holidayCompMode : null
      }
    });

    await tx.attendanceApprovalLog.create({
      data: {
        companyId: req.companyId,
        attendanceId: row.id,
        action: 'SUBMITTED',
        newStatus: 'PENDING_APPROVAL',
        newType: requestedType,
        reason: input.employeeRemarks || 'Daily attendance submitted',
        actorUserId: user.id,
        actorUid: user.uid,
        actorRole: user.userType
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'HR_ATTENDANCE',
        action: 'ATTENDANCE_SUBMITTED',
        entityId: row.id,
        newValue: { dateKey, shiftNumber, attendanceType: requestedType, status: 'PENDING_APPROVAL', isLate, lateMinutes },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    const approvers = await findBranchApproverIds(tx, req.companyId, branch.id, 'attendance.approve', user.id);
    await dispatchHrNotifications(tx, {
      companyId: req.companyId,
      recipientUserIds: approvers,
      notifyOwners: true,
      branchId: branch.id,
      type: 'ATTENDANCE_SUBMITTED',
      title: `Attendance Approval Needed: ${user.fullName}`,
      message: `${user.uid} at ${branch.name} marked ${requestedType.replace(/_/g, ' ')} for ${dateKey}.`,
      metadata: { attendanceId: row.id, branchId: branch.id, route: '/owner/hr/attendance-approvals' }
    });

    return row;
  });

  return created;
}

export async function checkOutAttendance(req, attendanceId, input, meta) {
  const existing = await prisma.attendance.findFirst({
    where: { id: attendanceId, companyId: req.companyId },
    include: { branch: true }
  });
  if (!existing) throw new AppError('Attendance record not found', 404, 'NOT_FOUND');
  if (existing.userId !== req.user.id && req.user.userType !== 'OWNER') {
    throw new AppError('Only the employee or Owner can record check-out', 403, 'FORBIDDEN');
  }
  if (existing.checkOutAt) {
    throw new AppError('Check-out has already been recorded for this shift', 409, 'ALREADY_CHECKED_OUT');
  }

  const serverNow = new Date();
  const policy = await getEffectiveAttendancePolicy(req.companyId, existing.branchId);
  const checkInAt = existing.checkInAt || existing.submittedAt;
  const rawMinutes = Math.max(0, dayjs(serverNow).diff(dayjs(checkInAt), 'minute'));
  const breakDeduct = rawMinutes > 240 ? (policy.breakMinutes || 0) : 0;
  const workingMinutes = Math.max(0, rawMinutes - breakDeduct);

  const stdMinutes = Math.round(Number(policy.standardHoursPerDay || 8) * 60);
  const overtimeMinutes = policy.enableOvertime && workingMinutes > stdMinutes
    ? workingMinutes - stdMinutes
    : 0;

  let isEarlyDeparture = false;
  let earlyMinutes = 0;
  if (policy.enableEarlyDeparture) {
    const endTarget = combineDateAndHm(existing.dateKey, policy.workEndTime);
    const diffEarly = endTarget.diff(dayjs(serverNow), 'minute');
    if (diffEarly > 0) {
      isEarlyDeparture = true;
      earlyMinutes = diffEarly;
    }
  }

  const halfDayMinutes = Math.round(Number(policy.halfDayThresholdHours || 4) * 60);
  const nextType = existing.attendanceType === 'PRESENT' && workingMinutes < halfDayMinutes && workingMinutes > 0
    ? 'HALF_DAY'
    : existing.attendanceType;

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.attendance.update({
      where: { id: existing.id },
      data: {
        checkOutAt: serverNow,
        workingMinutes,
        overtimeMinutes,
        isEarlyDeparture,
        earlyMinutes,
        missingCheckout: false,
        attendanceType: nextType,
        status: existing.status === 'APPROVED' ? 'APPROVED' : 'PENDING_APPROVAL',
        employeeRemarks: input.employeeRemarks
          ? `${existing.employeeRemarks ? `${existing.employeeRemarks} | ` : ''}Out: ${input.employeeRemarks}`
          : existing.employeeRemarks
      }
    });

    await tx.attendanceApprovalLog.create({
      data: {
        companyId: req.companyId,
        attendanceId: existing.id,
        action: 'CHECKOUT',
        previousStatus: existing.status,
        newStatus: row.status,
        previousType: existing.attendanceType,
        newType: nextType,
        reason: `Worked ${workingMinutes} mins (OT ${overtimeMinutes} mins)`,
        actorUserId: req.user.id,
        actorUid: req.user.uid,
        actorRole: req.user.userType
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_ATTENDANCE',
        action: 'ATTENDANCE_CHECKOUT',
        entityId: existing.id,
        newValue: { workingMinutes, overtimeMinutes, isEarlyDeparture, earlyMinutes },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  return updated;
}

export async function submitAttendanceCorrection(req, attendanceId, input, meta) {
  const existing = await prisma.attendance.findFirst({
    where: { id: attendanceId, companyId: req.companyId },
    include: { branch: true }
  });
  if (!existing) throw new AppError('Attendance record not found', 404, 'NOT_FOUND');
  if (existing.userId !== req.user.id && req.user.userType !== 'OWNER') {
    throw new AppError('Cannot submit correction for another employee', 403, 'FORBIDDEN');
  }

  const policy = await getEffectiveAttendancePolicy(req.companyId, existing.branchId);
  if (!policy.allowCorrectionResubmit && req.user.userType !== 'OWNER') {
    throw new AppError('Correction requests are disabled by attendance policy', 403, 'CORRECTION_DISABLED');
  }
  if (existing.status === 'APPROVED' && req.user.userType !== 'OWNER' && !existing.missingCheckout) {
    throw new AppError('Approved attendance cannot be altered by employee directly', 403, 'APPROVED_LOCKED');
  }

  const nextCheckOut = input.requestedCheckOutAt ? new Date(input.requestedCheckOutAt) : existing.checkOutAt;
  const nextCheckIn = input.requestedCheckInAt ? new Date(input.requestedCheckInAt) : existing.checkInAt;
  let workingMinutes = existing.workingMinutes;
  if (nextCheckIn && nextCheckOut) {
    const rawMin = Math.max(0, dayjs(nextCheckOut).diff(dayjs(nextCheckIn), 'minute'));
    const brk = rawMin > 240 ? (policy.breakMinutes || 0) : 0;
    workingMinutes = Math.max(0, rawMin - brk);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.attendance.update({
      where: { id: existing.id },
      data: {
        status: 'CORRECTION_REQUESTED',
        attendanceType: input.attendanceType || existing.attendanceType,
        checkInAt: nextCheckIn,
        checkOutAt: nextCheckOut,
        workingMinutes,
        missingCheckout: !nextCheckOut && policy.attendanceMode === 'CHECKIN_CHECKOUT',
        correctionReason: input.reason
      }
    });

    await tx.attendanceApprovalLog.create({
      data: {
        companyId: req.companyId,
        attendanceId: existing.id,
        action: 'CORRECTION_SUBMITTED',
        previousStatus: existing.status,
        newStatus: 'CORRECTION_REQUESTED',
        previousType: existing.attendanceType,
        newType: row.attendanceType,
        reason: input.reason,
        actorUserId: req.user.id,
        actorUid: req.user.uid,
        actorRole: req.user.userType
      }
    });

    const approvers = await findBranchApproverIds(tx, req.companyId, existing.branchId, 'attendance.approve', existing.userId);
    await dispatchHrNotifications(tx, {
      companyId: req.companyId,
      recipientUserIds: approvers,
      notifyOwners: true,
      branchId: existing.branchId,
      type: 'ATTENDANCE_CORRECTION_REQUESTED',
      title: `Attendance Correction: ${existing.employeeName}`,
      message: `${existing.employeeUid} requested attendance correction for ${existing.dateKey}: ${input.reason}`,
      metadata: { attendanceId: existing.id, branchId: existing.branchId }
    });

    return row;
  });

  return updated;
}

export async function reviewAttendanceRecord(req, attendanceId, input, meta) {
  const existing = await prisma.attendance.findFirst({
    where: { id: attendanceId, companyId: req.companyId },
    include: { branch: true }
  });
  if (!existing) throw new AppError('Attendance record not found', 404, 'NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';
  if (!isOwner) {
    // Strictly prevent self-approval
    if (existing.userId === req.user.id) {
      throw new AppError('You cannot approve or reject your own attendance record', 403, 'SELF_APPROVAL_FORBIDDEN');
    }
    const policy = await getEffectiveAttendancePolicy(req.companyId, existing.branchId);
    const isAlternate = policy?.alternateApproverUserId === req.user.id;
    if (!req.allowedBranchIds.includes(existing.branchId) && !isAlternate) {
      throw new AppError('Managers can only review attendance within their assigned branch', 403, 'BRANCH_FORBIDDEN');
    }

    const perms = new Set(req.permissionKeys || []);
    if (input.action === 'APPROVE' && !perms.has('attendance.approve')) {
      throw new AppError('Missing permission attendance.approve', 403, 'FORBIDDEN');
    }
    if (input.action === 'REJECT' && !perms.has('attendance.reject')) {
      throw new AppError('Missing permission attendance.reject', 403, 'FORBIDDEN');
    }
    if ((existing.status === 'APPROVED' || input.action === 'CORRECT') && !perms.has('attendance.correct')) {
      throw new AppError('Missing permission attendance.correct to modify approved attendance', 403, 'FORBIDDEN');
    }
  }

  if (input.action === 'REJECT' && !input.reason?.trim()) {
    throw new AppError('Rejection reason is mandatory when rejecting attendance', 400, 'REASON_REQUIRED');
  }
  if (input.action === 'CORRECT' && !input.reason?.trim()) {
    throw new AppError('Correction reason is mandatory', 400, 'REASON_REQUIRED');
  }

  const nextStatus = input.action === 'REJECT'
    ? 'REJECTED'
    : input.action === 'CANCEL'
      ? 'CANCELLED'
      : 'APPROVED';

  const nextType = input.attendanceType || existing.attendanceType;
  const isOverride = isOwner && ['APPROVED', 'REJECTED'].includes(existing.status) && existing.reviewedByUid && existing.reviewedByUid !== req.user.uid;

  const updated = await prisma.$transaction(async (tx) => {
    const policy = await getEffectiveAttendancePolicy(req.companyId, existing.branchId);
    const stdMins = Math.round(Number(policy.standardHoursPerDay || 8) * 60);
    let workingMinutes = existing.workingMinutes;
    if (nextStatus === 'APPROVED' && workingMinutes === 0 && ['PRESENT', 'HALF_DAY', 'WORK_FROM_HOME', 'OFFICIAL_DUTY'].includes(nextType)) {
      workingMinutes = nextType === 'HALF_DAY' ? Math.round(stdMins / 2) : stdMins;
    }

    const row = await tx.attendance.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        attendanceType: nextType,
        workingMinutes,
        rejectionReason: nextStatus === 'REJECTED' ? input.reason.trim() : null,
        correctionReason: input.action === 'CORRECT' ? input.reason.trim() : existing.correctionReason,
        overrideReason: isOverride ? (input.reason?.trim() || 'Owner decision override') : existing.overrideReason,
        reviewedByUserId: req.user.id,
        reviewedByUid: req.user.uid,
        reviewedAt: new Date()
      }
    });

    await tx.attendanceApprovalLog.create({
      data: {
        companyId: req.companyId,
        attendanceId: existing.id,
        action: isOverride ? 'OWNER_OVERRIDE' : input.action,
        previousStatus: existing.status,
        newStatus: nextStatus,
        previousType: existing.attendanceType,
        newType: nextType,
        reason: input.reason || null,
        actorUserId: req.user.id,
        actorUid: req.user.uid,
        actorRole: req.user.userType
      }
    });

    // If approved workedOnHoliday & policy = COMP_OFF, credit 1 Compensatory Off day cleanly
    if (nextStatus === 'APPROVED' && existing.status !== 'APPROVED' && existing.workedOnHoliday && policy.holidayCompMode === 'COMP_OFF') {
      const compType = await tx.leaveType.findFirst({ where: { companyId: req.companyId, code: 'CO' } });
      if (compType) {
        const yr = dayjs(existing.dateKey).year();
        await tx.leaveBalance.upsert({
          where: { companyId_userId_leaveTypeId_year: { companyId: req.companyId, userId: existing.userId, leaveTypeId: compType.id, year: yr } },
          update: { allocated: { increment: 1 } },
          create: { companyId: req.companyId, userId: existing.userId, leaveTypeId: compType.id, year: yr, allocated: 1 }
        });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'HR_ATTENDANCE',
        action: isOverride ? 'ATTENDANCE_OWNER_OVERRIDE' : `ATTENDANCE_${nextStatus}`,
        entityId: existing.id,
        previousValue: { status: existing.status, attendanceType: existing.attendanceType },
        newValue: { status: nextStatus, attendanceType: nextType, reason: input.reason || null },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    await dispatchHrNotifications(tx, {
      companyId: req.companyId,
      recipientUserIds: [existing.userId],
      branchId: existing.branchId,
      type: `ATTENDANCE_${nextStatus}`,
      title: `Attendance ${nextStatus === 'APPROVED' ? 'Approved' : nextStatus === 'REJECTED' ? 'Rejected' : 'Updated'}`,
      message: nextStatus === 'REJECTED'
        ? `Your attendance for ${existing.dateKey} was rejected: ${input.reason}`
        : `Your ${nextType.replace(/_/g, ' ')} attendance for ${existing.dateKey} has been ${nextStatus.toLowerCase()} by ${req.user.uid}.`,
      metadata: { attendanceId: existing.id, dateKey: existing.dateKey }
    });

    return row;
  });

  return updated;
}

export async function listAttendanceRecords(req, query = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const canViewBranch = isOwner || perms.has('attendance.view_branch') || perms.has('attendance.approve') || perms.has('attendance.export');

  const month = query.month ? Number(query.month) : dayjs().month() + 1;
  const year = query.year ? Number(query.year) : dayjs().year();
  const monthStartKey = dayjs(`${year}-${String(month).padStart(2, '0')}-01`).format('YYYY-MM-DD');
  const monthEndKey = dayjs(monthStartKey).endOf('month').format('YYYY-MM-DD');

  const dateStartKey = query.startDate ? dayjs(query.startDate).format('YYYY-MM-DD') : monthStartKey;
  const dateEndKey = query.endDate ? dayjs(query.endDate).format('YYYY-MM-DD') : monthEndKey;

  let branchIds = req.scopedBranchIds || [];
  if (isOwner && query.locationType && ['REGULAR', 'WAREHOUSE'].includes(query.locationType)) {
    const brs = await prisma.branch.findMany({
      where: { companyId: req.companyId, branchType: query.locationType, isActive: true },
      select: { id: true }
    });
    branchIds = brs.map((b) => b.id);
  }

  const where = {
    companyId: req.companyId,
    dateKey: { gte: dateStartKey, lte: dateEndKey },
    ...(canViewBranch ? { branchId: { in: branchIds } } : { userId: req.user.id }),
    ...(query.userId && canViewBranch ? { userId: query.userId } : {}),
    ...(query.status && query.status !== 'ALL' ? { status: query.status } : {}),
    ...(query.attendanceType && query.attendanceType !== 'ALL' ? { attendanceType: query.attendanceType } : {}),
    ...(query.pendingOnly === 'true' ? { status: { in: ['PENDING_APPROVAL', 'CORRECTION_REQUESTED'] } } : {})
  };

  const [records, holidays, weeklyOffPolicies] = await Promise.all([
    prisma.attendance.findMany({
      where,
      include: {
        branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } },
        approvalLogs: { orderBy: { createdAt: 'desc' }, take: 5 }
      },
      orderBy: [{ dateKey: 'desc' }, { shiftNumber: 'asc' }]
    }),
    getHolidaysForRange(req.companyId, dateStartKey, dateEndKey),
    prisma.weeklyOffPolicy.findMany({ where: { companyId: req.companyId, isActive: true } })
  ]);

  // Build calendar map if single user requested or employee own calendar
  const targetUserId = query.userId && canViewBranch ? query.userId : req.user.id;
  const targetUser = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId },
    include: { branchAssignments: { where: { isCurrent: true }, include: { branch: true } } }
  });
  const targetBranch = targetUser?.branchAssignments?.[0]?.branch || null;
  const userWeeklyOff = targetBranch
    ? (weeklyOffPolicies.find((p) => p.branchId === targetBranch.id) || weeklyOffPolicies.find((p) => !p.branchId && p.applicableScope === targetBranch.branchType) || weeklyOffPolicies.find((p) => !p.branchId))
    : weeklyOffPolicies[0];

  const daysInMonth = dayjs(monthStartKey).daysInMonth();
  const calendarDays = [];
  const recByDate = new Map();
  for (const r of records) {
    if (r.userId === targetUserId) {
      if (!recByDate.has(r.dateKey)) recByDate.set(r.dateKey, []);
      recByDate.get(r.dateKey).push(r);
    }
  }

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateKey = dayjs(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`).format('YYYY-MM-DD');
    const dayRecords = recByDate.get(dateKey) || [];
    const holiday = holidays.find((h) => targetBranch && doesHolidayApplyToBranch(h, targetBranch.id, targetBranch.branchType, dateKey)) || null;
    const weeklyOff = isDateWeeklyOff(dateKey, userWeeklyOff);

    let visualStatus = 'UNMARKED';
    if (dayRecords.length > 0) {
      const primary = dayRecords[0];
      if (primary.status === 'PENDING_APPROVAL' || primary.status === 'CORRECTION_REQUESTED') visualStatus = 'PENDING_APPROVAL';
      else if (primary.status === 'REJECTED') visualStatus = 'REJECTED';
      else if (primary.status === 'APPROVED') visualStatus = primary.attendanceType;
      else visualStatus = primary.status;
    } else if (holiday) {
      visualStatus = 'PUBLIC_HOLIDAY';
    } else if (weeklyOff) {
      visualStatus = 'WEEKLY_OFF';
    }

    calendarDays.push({
      dateKey,
      day: d,
      weekday: dayjs(dateKey).format('ddd'),
      visualStatus,
      isWeeklyOff: weeklyOff,
      holiday: holiday ? { id: holiday.id, name: holiday.name, isPaid: holiday.isPaid } : null,
      records: dayRecords
    });
  }

  return {
    period: { month, year, dateStartKey, dateEndKey },
    records,
    calendarDays,
    summary: {
      totalRecords: records.length,
      approved: records.filter((r) => r.status === 'APPROVED').length,
      pending: records.filter((r) => ['PENDING_APPROVAL', 'CORRECTION_REQUESTED'].includes(r.status)).length,
      rejected: records.filter((r) => r.status === 'REJECTED').length,
      lateCount: records.filter((r) => r.isLate).length,
      missingCheckoutCount: records.filter((r) => r.missingCheckout).length
    }
  };
}
