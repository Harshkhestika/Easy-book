import bcrypt from 'bcryptjs';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextUserUid } from '../../utils/idGenerator.js';
import { sanitizeUser } from '../auth/auth.service.js';
import { OWNER_ONLY_ADMIN_KEYS, createCustomRole } from '../roles/roles.service.js';

const DEFAULT_EMPLOYEE_PERMISSIONS = [
  'dashboard.view',
  'inventory.view',
  'billing.create',
  'billing.history',
  'billing.print',
  'billing.pdf',
  'customer.view',
  'stock_request.create',
  'stock_request.view',
  'stock_receipt.confirm',
  'expenses.view',
  'expenses.create',
  'attendance.view_own',
  'attendance.mark',
  'leave.apply',
  'leave.view_own',
  'salary.view_own'
];

const DEFAULT_WAREHOUSE_PERMISSIONS = [
  'dashboard.view',
  'inventory.view',
  'product.create',
  'stock.inward',
  'stock.outward',
  'inventory.history',
  'warehouse.view',
  'warehouse.inward',
  'warehouse.manage',
  'warehouse.approve',
  'warehouse.dispatch',
  'warehouse.dispatch_history',
  'warehouse.receipts',
  'warehouse.sale',
  'billing.history',
  'billing.print',
  'billing.pdf',
  'customer.view',
  'supplier.view',
  'supplier.history',
  'discrepancy.manage',
  'dispatch.external_create',
  'dispatch.external_view',
  'dispatch.external_edit_draft',
  'dispatch.external_confirm',
  'dispatch.manage_destinations',
  'inward.bulk_create',
  'inward.edit_draft',
  'inward.confirm',
  'inward.history',
  'units.view',
  'expenses.view',
  'expenses.create',
  'attendance.view_own',
  'attendance.mark',
  'leave.apply',
  'leave.view_own',
  'salary.view_own'
];

function validateManagerPermissionCeiling(actorReq, targetKeys = []) {
  if (actorReq.user.userType === 'OWNER') return;
  const actorPerms = new Set(actorReq.permissionKeys || []);
  for (const key of targetKeys) {
    if (OWNER_ONLY_ADMIN_KEYS.has(key)) {
      throw new AppError(`Branch Managers cannot grant restricted admin permission: ${key}`, 403, 'PERMISSION_ESCALATION_FORBIDDEN');
    }
    if (!actorPerms.has(key)) {
      throw new AppError(`Cannot grant permission "${key}" exceeding your own authorized limit`, 403, 'PERMISSION_ESCALATION_FORBIDDEN');
    }
  }
}

async function resolveRoleAndPermissions(actorReq, branchType, { roleId, permissionKeys }) {
  let assignedRole = null;
  let resolvedKeys = permissionKeys;

  if (roleId) {
    assignedRole = await prisma.role.findFirst({
      where: { id: roleId, companyId: actorReq.companyId, isActive: true },
      include: { rolePermissions: { include: { permission: true } } }
    });
    if (!assignedRole) {
      throw new AppError('Selected custom role not found or inactive', 404, 'ROLE_NOT_FOUND');
    }
    if (
      assignedRole.applicableBranchType !== 'BOTH' &&
      branchType &&
      assignedRole.applicableBranchType !== branchType
    ) {
      throw new AppError(
        `Role "${assignedRole.name}" applies only to ${assignedRole.applicableBranchType} locations`,
        400,
        'ROLE_BRANCH_TYPE_MISMATCH'
      );
    }
    const roleKeys = assignedRole.rolePermissions.map((rp) => rp.permission.key);
    validateManagerPermissionCeiling(actorReq, roleKeys);
    if (!resolvedKeys?.length) {
      resolvedKeys = roleKeys;
    }
  }

  if (resolvedKeys?.length) {
    validateManagerPermissionCeiling(actorReq, resolvedKeys);
  }

  return { assignedRole, resolvedKeys };
}

function assertManagerScopeOnTarget(actorReq, targetEmployee) {
  if (actorReq.user.userType === 'OWNER') return;
  if (targetEmployee.id === actorReq.user.id) {
    throw new AppError('Branch Managers cannot modify their own role, status, or permissions', 403, 'SELF_MODIFICATION_FORBIDDEN');
  }
  if (targetEmployee.userType !== 'EMPLOYEE') {
    throw new AppError('Branch Managers can only manage regular/warehouse employees in their branch', 403, 'FORBIDDEN');
  }
  const targetBranchIds = (targetEmployee.branchAssignments || []).map((a) => a.branchId);
  const myBranchId = actorReq.allowedBranchIds?.[0];
  if (!myBranchId || !targetBranchIds.includes(myBranchId)) {
    throw new AppError('Cannot access or modify staff belonging to another branch', 403, 'CROSS_BRANCH_STAFF_FORBIDDEN');
  }
}

export async function getPermissionsCatalogue(req) {
  const all = await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { key: 'asc' }] });
  if (req?.user?.userType === 'OWNER') return all;
  const actorPerms = new Set(req?.permissionKeys || []);
  return all.filter((p) => actorPerms.has(p.key) && !OWNER_ONLY_ADMIN_KEYS.has(p.key));
}

export async function listCompanyStaff(req, { search, branchId, roleId, status, joiningFrom, joiningTo, includeDeleted } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const showDeleted = isOwner && includeDeleted === 'true';

  const users = await prisma.user.findMany({
    where: {
      companyId: req.companyId,
      userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] },
      ...(showDeleted ? {} : { isDeleted: false }),
      ...(status === 'active'
        ? { isActive: true, isDeleted: false }
        : status === 'inactive'
          ? { isActive: false, isDeleted: false }
          : status === 'deleted'
            ? { isDeleted: true }
            : {}),
      ...(roleId && roleId !== 'ALL' ? { roleId } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { uid: { contains: search.trim(), mode: 'insensitive' } },
              { username: { contains: search.trim(), mode: 'insensitive' } },
              { fullName: { contains: search.trim(), mode: 'insensitive' } },
              { email: { contains: search.trim(), mode: 'insensitive' } },
              { mobile: { contains: search.trim(), mode: 'insensitive' } }
            ]
          }
        : {})
    },
    include: {
      role: true,
      employeeProfile: true,
      branchAssignments: {
        where: { isCurrent: true },
        include: { branch: { select: { id: true, branchCode: true, branchType: true, warehouseCode: true, name: true, city: true } } }
      },
      userPermissions: {
        where: { granted: true },
        include: { permission: { select: { key: true, module: true, description: true } } }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  const effectiveBranchFilter = isOwner
    ? (branchId && branchId !== 'ALL' ? [branchId] : null)
    : req.allowedBranchIds;

  const filtered = users.filter((u) => {
    if (effectiveBranchFilter) {
      const assigned = u.branchAssignments.some((a) => effectiveBranchFilter.includes(a.branchId));
      if (!assigned) return false;
    }
    if (joiningFrom) {
      const jd = u.employeeProfile?.joiningDate ? new Date(u.employeeProfile.joiningDate) : u.createdAt;
      if (jd < new Date(joiningFrom)) return false;
    }
    if (joiningTo) {
      const jd = u.employeeProfile?.joiningDate ? new Date(u.employeeProfile.joiningDate) : u.createdAt;
      const endDt = new Date(joiningTo);
      endDt.setHours(23, 59, 59, 999);
      if (jd > endDt) return false;
    }
    return true;
  });

  return filtered.map((u) => sanitizeUser(u));
}

export async function createStaffMember(req, input, meta) {
  const actorUser = req.user;
  const isOwner = actorUser.userType === 'OWNER';

  if (!isOwner && input.userType !== 'EMPLOYEE') {
    throw new AppError('Branch Managers can only create Employee accounts', 403, 'MANAGER_CANNOT_CREATE_PRIVILEGED_TYPE');
  }
  if (!isOwner && input.newRole) {
    throw new AppError('Only the Company Owner may create new custom roles', 403, 'OWNER_ONLY');
  }

  const assignedBranchIds = input.userType === 'EMPLOYEE' ? [input.branchIds[0]] : input.branchIds;
  if (!isOwner) {
    const myBranchId = req.allowedBranchIds?.[0];
    if (!myBranchId || assignedBranchIds.some((bid) => bid !== myBranchId)) {
      throw new AppError('Branch Managers can only add staff to their own assigned branch', 403, 'CROSS_BRANCH_STAFF_FORBIDDEN');
    }
  }

  if (await prisma.user.findUnique({ where: { email: input.email } })) {
    throw new AppError('A user with this email already exists', 409, 'EMAIL_EXISTS');
  }
  if (input.username?.trim()) {
    const uTaken = await prisma.user.findUnique({ where: { username: input.username.trim() } });
    if (uTaken) throw new AppError('Username is already taken', 409, 'USERNAME_EXISTS');
  }

  const branches = await prisma.branch.findMany({
    where: { companyId: req.companyId, id: { in: assignedBranchIds }, isActive: true }
  });
  if (branches.length !== assignedBranchIds.length) {
    throw new AppError('One or more selected branches are invalid or inactive', 400, 'INVALID_BRANCH');
  }

  const isWarehouseStaff = branches.every((b) => b.branchType === 'WAREHOUSE');
  const primaryBranchType = branches.length === 1 ? branches[0].branchType : null;

  let roleIdToAssign = input.roleId || null;
  if (isOwner && input.newRole) {
    const newRoleCreated = await createCustomRole(actorUser, input.newRole, meta);
    roleIdToAssign = newRoleCreated.id;
  }

  const { assignedRole, resolvedKeys } = await resolveRoleAndPermissions(req, primaryBranchType, {
    roleId: roleIdToAssign,
    permissionKeys: input.permissionKeys
  });

  const permKeys = resolvedKeys?.length
    ? resolvedKeys
    : (isWarehouseStaff ? DEFAULT_WAREHOUSE_PERMISSIONS : DEFAULT_EMPLOYEE_PERMISSIONS);

  if (!isOwner) validateManagerPermissionCeiling(req, permKeys);

  const passwordHash = await bcrypt.hash(input.password, 12);

  const created = await prisma.$transaction(async (tx) => {
    const uid = await nextUserUid(tx, input.userType);

    const user = await tx.user.create({
      data: {
        companyId: req.companyId,
        roleId: assignedRole?.id || null,
        userType: input.userType,
        uid,
        username: input.username?.trim() || null,
        email: input.email,
        mobile: input.mobile,
        fullName: input.fullName,
        passwordHash,
        isActive: true,
        profileImageUrl: input.profileImageUrl || null,
        maxExpenseApprovalLimit: input.maxExpenseApprovalLimit != null ? Number(input.maxExpenseApprovalLimit).toFixed(2) : null,
        mustChangePassword: input.forcePasswordChange ?? false
      }
    });

    await tx.employeeProfile.create({
      data: {
        userId: user.id,
        designation: input.designation || assignedRole?.name || (input.userType === 'ACCOUNTANT' ? 'Accountant' : 'Branch Staff'),
        department: input.department || 'Operations',
        joiningDate: input.joiningDate ? new Date(input.joiningDate) : new Date(),
        notes: input.notes || null
      }
    });

    await tx.userBranchAssignment.createMany({
      data: assignedBranchIds.map((bid) => ({
        userId: user.id,
        branchId: bid,
        isCurrent: true,
        assignedBy: actorUser.uid
      }))
    });

    const perms = await tx.permission.findMany({ where: { key: { in: permKeys } } });
    if (perms.length) {
      await tx.userPermission.createMany({
        data: perms.map((p) => ({ userId: user.id, permissionId: p.id, granted: true }))
      });
    }

    await tx.notification.create({
      data: {
        companyId: req.companyId,
        recipientUserId: user.id,
        type: 'STAFF_CREATED',
        title: 'BillMaster Account Activated',
        message: `Your ${input.userType} UID is ${uid} for branch ${branches.map((b) => b.name).join(', ')}.`
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: assignedBranchIds[0],
        userId: actorUser.id,
        userUid: actorUser.uid,
        userRole: actorUser.userType,
        module: 'STAFF',
        action: 'STAFF_CREATED_DIRECT',
        entityId: user.id,
        newValue: { uid, userType: input.userType, roleName: assignedRole?.name || null, branchCodes: branches.map((b) => b.branchCode) },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return tx.user.findUnique({
      where: { id: user.id },
      include: {
        role: true,
        employeeProfile: true,
        branchAssignments: { where: { isCurrent: true }, include: { branch: true } },
        userPermissions: { where: { granted: true }, include: { permission: true } }
      }
    });
  });

  return sanitizeUser(created);
}

export async function getStaffDetail(req, targetUserId) {
  const requester = req.user;
  const user = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId },
    include: {
      role: true,
      employeeProfile: true,
      branchAssignments: {
        orderBy: { assignedAt: 'desc' },
        include: { branch: { select: { id: true, branchCode: true, branchType: true, name: true, city: true, state: true } } }
      },
      userPermissions: {
        where: { granted: true },
        include: { permission: true }
      }
    }
  });

  if (!user) throw new AppError('Staff member not found', 404, 'NOT_FOUND');

  if (requester.userType !== 'OWNER' && requester.id !== targetUserId) {
    const canView = (req.permissionKeys || []).includes('staff.view');
    const sameBranch = user.branchAssignments.some((a) => a.isCurrent && req.allowedBranchIds.includes(a.branchId));
    if (!canView || !sameBranch) {
      throw new AppError('You are not authorized to view another employee profile', 403, 'FORBIDDEN');
    }
  }

  const [auditLogs, loginHistory, invoiceCount, expenseCount, movementCount] = await Promise.all([
    prisma.auditLog.findMany({
      where: { companyId: req.companyId, OR: [{ userId: user.id }, { entityId: user.id }] },
      orderBy: { createdAt: 'desc' },
      take: 30
    }),
    prisma.loginHistory.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 15
    }),
    prisma.salesInvoice.count({ where: { companyId: req.companyId, createdByUid: user.uid } }),
    prisma.expense.count({ where: { companyId: req.companyId, createdByUid: user.uid } }),
    prisma.stockMovement.count({ where: { companyId: req.companyId, createdByUid: user.uid } })
  ]);

  return {
    staff: sanitizeUser(user),
    branchHistory: user.branchAssignments,
    auditLogs,
    loginHistory,
    activitySummary: { invoiceCount, expenseCount, movementCount }
  };
}

export async function updateStaffDetails(req, targetUserId, input, meta) {
  const actorUser = req.user;
  const existing = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } },
    include: {
      employeeProfile: true,
      branchAssignments: { where: { isCurrent: true }, include: { branch: true } }
    }
  });
  if (!existing) throw new AppError('Staff member not found', 404, 'NOT_FOUND');
  assertManagerScopeOnTarget(req, existing);

  if (input.email && input.email !== existing.email) {
    const emailTaken = await prisma.user.findUnique({ where: { email: input.email } });
    if (emailTaken) throw new AppError('Email is already used by another account', 409, 'EMAIL_EXISTS');
  }
  if (input.username && input.username.trim() !== (existing.username || '')) {
    const unameTaken = await prisma.user.findUnique({ where: { username: input.username.trim() } });
    if (unameTaken) throw new AppError('Username is already taken', 409, 'USERNAME_EXISTS');
  }

  let roleSync = null;
  if (input.roleId !== undefined) {
    if (actorUser.userType !== 'OWNER' && !(req.permissionKeys || []).includes('staff.assign_role')) {
      throw new AppError('Missing permission to assign roles', 403, 'FORBIDDEN');
    }
    if (input.roleId) {
      const targetBranchType = existing.branchAssignments[0]?.branch?.branchType || null;
      const { assignedRole, resolvedKeys } = await resolveRoleAndPermissions(req, targetBranchType, { roleId: input.roleId });
      roleSync = { roleId: assignedRole.id, permKeys: resolvedKeys };
    } else {
      roleSync = { roleId: null, permKeys: null };
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: existing.id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
        ...(input.username !== undefined ? { username: input.username?.trim() || null } : {}),
        ...(input.profileImageUrl !== undefined ? { profileImageUrl: input.profileImageUrl || null } : {}),
        ...(input.maxExpenseApprovalLimit !== undefined && actorUser.userType === 'OWNER'
          ? { maxExpenseApprovalLimit: input.maxExpenseApprovalLimit != null ? Number(input.maxExpenseApprovalLimit).toFixed(2) : null }
          : {}),
        ...(roleSync ? { roleId: roleSync.roleId } : {})
      }
    });

    if (roleSync?.permKeys) {
      const validPerms = await tx.permission.findMany({ where: { key: { in: roleSync.permKeys } } });
      await tx.userPermission.deleteMany({ where: { userId: existing.id } });
      if (validPerms.length) {
        await tx.userPermission.createMany({
          data: validPerms.map((p) => ({ userId: existing.id, permissionId: p.id, granted: true }))
        });
      }
    }

    await tx.employeeProfile.upsert({
      where: { userId: existing.id },
      update: {
        ...(input.designation !== undefined ? { designation: input.designation } : {}),
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.joiningDate !== undefined ? { joiningDate: input.joiningDate ? new Date(input.joiningDate) : new Date() } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {})
      },
      create: {
        userId: existing.id,
        designation: input.designation || 'Branch Staff',
        department: input.department || 'Operations',
        joiningDate: input.joiningDate ? new Date(input.joiningDate) : new Date(),
        notes: input.notes || null
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.branchAssignments[0]?.branchId || null,
        userId: actorUser.id,
        userUid: actorUser.uid,
        userRole: actorUser.userType,
        module: 'STAFF',
        action: 'STAFF_DETAILS_UPDATED',
        entityId: existing.id,
        previousValue: { fullName: existing.fullName, email: existing.email, mobile: existing.mobile, roleId: existing.roleId },
        newValue: input,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return tx.user.findUnique({
      where: { id: existing.id },
      include: {
        role: true,
        employeeProfile: true,
        branchAssignments: { where: { isCurrent: true }, include: { branch: true } },
        userPermissions: { where: { granted: true }, include: { permission: true } }
      }
    });
  });

  return sanitizeUser(updated);
}

export async function changeStaffBranch(ownerUser, targetUserId, branchId, meta) {
  const employee = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: ownerUser.companyId, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } }
  });
  if (!employee) throw new AppError('Staff member not found', 404, 'NOT_FOUND');

  const branch = await prisma.branch.findFirst({
    where: { id: branchId, companyId: ownerUser.companyId, isActive: true }
  });
  if (!branch) throw new AppError('Active branch not found', 404, 'BRANCH_NOT_FOUND');

  return prisma.$transaction(async (tx) => {
    const prev = await tx.userBranchAssignment.findFirst({
      where: { userId: employee.id, isCurrent: true },
      include: { branch: true }
    });

    await tx.userBranchAssignment.updateMany({
      where: { userId: employee.id, isCurrent: true },
      data: { isCurrent: false, revokedAt: new Date() }
    });

    await tx.userBranchAssignment.create({
      data: {
        userId: employee.id,
        branchId: branch.id,
        isCurrent: true,
        assignedBy: ownerUser.uid
      }
    });

    await tx.user.update({
      where: { id: employee.id },
      data: { tokenVersion: { increment: 1 } }
    });

    await tx.userSession.updateMany({
      where: { userId: employee.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });

    await tx.notification.create({
      data: {
        companyId: ownerUser.companyId,
        recipientUserId: employee.id,
        type: 'BRANCH_CHANGED',
        title: 'Assigned Branch Changed',
        message: `Owner reassigned your account (${employee.uid}) to ${branch.name} (${branch.branchCode}).`
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        branchId: branch.id,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'STAFF',
        action: 'STAFF_BRANCH_CHANGED',
        entityId: employee.id,
        previousValue: prev ? { branchCode: prev.branch.branchCode } : null,
        newValue: { employeeUid: employee.uid, branchCode: branch.branchCode },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { uid: employee.uid, branch };
  });
}

export async function updateStaffPermissions(req, targetUserId, input, meta) {
  const actorUser = req.user;
  const employee = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } },
    include: {
      branchAssignments: { where: { isCurrent: true }, include: { branch: true } },
      userPermissions: { where: { granted: true }, include: { permission: true } }
    }
  });
  if (!employee) throw new AppError('Staff member not found', 404, 'NOT_FOUND');
  assertManagerScopeOnTarget(req, employee);

  const branchType = employee.branchAssignments[0]?.branch?.branchType || null;
  const { assignedRole, resolvedKeys } = await resolveRoleAndPermissions(req, branchType, {
    roleId: input.roleId,
    permissionKeys: input.permissionKeys
  });

  const finalKeys = resolvedKeys || [];
  validateManagerPermissionCeiling(req, finalKeys);

  const validPerms = await prisma.permission.findMany({ where: { key: { in: finalKeys } } });
  const prevKeys = employee.userPermissions.map((p) => p.permission.key);

  await prisma.$transaction(async (tx) => {
    if (input.roleId !== undefined) {
      await tx.user.update({ where: { id: employee.id }, data: { roleId: assignedRole?.id || null } });
    }
    await tx.userPermission.deleteMany({ where: { userId: employee.id } });
    if (validPerms.length) {
      await tx.userPermission.createMany({
        data: validPerms.map((p) => ({ userId: employee.id, permissionId: p.id, granted: true }))
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: employee.branchAssignments[0]?.branchId || null,
        userId: actorUser.id,
        userUid: actorUser.uid,
        userRole: actorUser.userType,
        module: 'STAFF',
        action: 'STAFF_PERMISSIONS_UPDATED',
        entityId: employee.id,
        previousValue: { permissions: prevKeys, roleId: employee.roleId },
        newValue: { permissions: validPerms.map((p) => p.key), roleId: input.roleId ?? employee.roleId },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
  });

  return { uid: employee.uid, permissions: validPerms.map((p) => p.key) };
}

export async function toggleStaffStatus(req, targetUserId, isActive, meta) {
  const actorUser = req.user;
  const employee = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } },
    include: { branchAssignments: { where: { isCurrent: true } } }
  });
  if (!employee) throw new AppError('Staff member not found', 404, 'NOT_FOUND');
  if (employee.isDeleted) throw new AppError('Deleted staff account must be restored first', 400, 'STAFF_DELETED');
  assertManagerScopeOnTarget(req, employee);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: employee.id },
      data: { isActive, tokenVersion: { increment: 1 } }
    });
    if (!isActive) {
      await tx.userSession.updateMany({
        where: { userId: employee.id, revokedAt: null },
        data: { revokedAt: new Date() }
      });
    }
    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: employee.branchAssignments[0]?.branchId || null,
        userId: actorUser.id,
        userUid: actorUser.uid,
        userRole: actorUser.userType,
        module: 'STAFF',
        action: isActive ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED',
        entityId: employee.id,
        previousValue: { isActive: employee.isActive },
        newValue: { isActive, uid: employee.uid },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
  });

  return { uid: employee.uid, isActive };
}

export async function resetStaffPassword(req, targetUserId, { newPassword, forcePasswordChange }, meta) {
  const actorUser = req.user;
  const employee = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: req.companyId, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } },
    include: { branchAssignments: { where: { isCurrent: true } } }
  });
  if (!employee) throw new AppError('Staff member not found', 404, 'NOT_FOUND');
  assertManagerScopeOnTarget(req, employee);

  const passwordHash = await bcrypt.hash(newPassword, 12);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: employee.id },
      data: { passwordHash, mustChangePassword: forcePasswordChange, tokenVersion: { increment: 1 } }
    }),
    prisma.userSession.updateMany({
      where: { userId: employee.id, revokedAt: null },
      data: { revokedAt: new Date() }
    }),
    prisma.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: employee.branchAssignments[0]?.branchId || null,
        userId: actorUser.id,
        userUid: actorUser.uid,
        userRole: actorUser.userType,
        module: 'STAFF',
        action: 'OWNER_RESET_STAFF_PASSWORD',
        entityId: employee.id,
        newValue: { uid: employee.uid, forcePasswordChange },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    })
  ]);

  return { uid: employee.uid, message: `Password reset for ${employee.uid}` };
}

export async function softDeleteStaffMember(ownerUser, targetUserId, reason, meta) {
  const employee = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: ownerUser.companyId, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } }
  });
  if (!employee) throw new AppError('Staff member not found', 404, 'NOT_FOUND');

  const [invoices, movements, purchases, expenses] = await Promise.all([
    prisma.salesInvoice.count({ where: { companyId: ownerUser.companyId, createdByUid: employee.uid } }),
    prisma.stockMovement.count({ where: { companyId: ownerUser.companyId, createdByUid: employee.uid } }),
    prisma.purchase.count({ where: { companyId: ownerUser.companyId, createdByUid: employee.uid } }),
    prisma.expense.count({ where: { companyId: ownerUser.companyId, createdByUid: employee.uid } })
  ]);

  const historicalCount = invoices + movements + purchases + expenses;

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: employee.id },
      data: {
        isActive: false,
        isDeleted: true,
        deletedAt: new Date(),
        deletedByUid: ownerUser.uid,
        tokenVersion: { increment: 1 }
      }
    });

    await tx.userSession.updateMany({
      where: { userId: employee.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'STAFF',
        action: 'STAFF_SOFT_DELETED',
        entityId: employee.id,
        newValue: {
          uid: employee.uid,
          fullName: employee.fullName,
          reason: reason || 'Owner safe soft deletion',
          preservedTransactions: { invoices, movements, purchases, expenses }
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
  });

  return {
    deleted: true,
    softDeleted: true,
    uid: employee.uid,
    preservedHistoryCount: historicalCount,
    message: `${employee.fullName} (${employee.uid}) soft-deleted and locked from login while preserving ${historicalCount} historical records.`
  };
}

export async function restoreStaffMember(ownerUser, targetUserId, meta) {
  const employee = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: ownerUser.companyId, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } }
  });
  if (!employee) throw new AppError('Staff member not found', 404, 'NOT_FOUND');

  await prisma.$transaction([
    prisma.user.update({
      where: { id: employee.id },
      data: {
        isActive: true,
        isDeleted: false,
        deletedAt: null,
        deletedByUid: null,
        tokenVersion: { increment: 1 }
      }
    }),
    prisma.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'STAFF',
        action: 'STAFF_RESTORED',
        entityId: employee.id,
        newValue: { uid: employee.uid, restoredBy: ownerUser.uid },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    })
  ]);

  return { restored: true, uid: employee.uid };
}
