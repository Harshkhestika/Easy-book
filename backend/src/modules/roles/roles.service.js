import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export const OWNER_ONLY_ADMIN_KEYS = new Set([
  'roles.manage',
  'settings.company',
  'dashboard.company_stats',
  'audit.view',
  'inventory.manual_adjust_add',
  'hr.manage_attendance_policy',
  'hr.manage_salary_components',
  'hr.manage_leave_policies',
  'payroll.approve',
  'manufacturing.settings'
]);

export const ROLE_PRESET_TEMPLATES = [
  {
    name: 'Branch Manager',
    description: 'Full regular branch operations, daily expenses, and branch staff supervision',
    applicableBranchType: 'REGULAR',
    permissionKeys: [
      'dashboard.view', 'dashboard.branch_stats', 'reports.branch',
      'billing.create', 'billing.edit_draft', 'billing.cancel', 'billing.history', 'billing.print', 'billing.pdf', 'billing.discount', 'billing.edit_price', 'billing.return', 'customer.view',
      'inventory.view', 'inventory.history', 'stock_request.create', 'stock_request.view', 'stock_receipt.confirm',
      'supplier.view', 'purchase.view', 'purchase.reports',
      'staff.view', 'staff.create', 'staff.edit', 'staff.deactivate', 'staff.assign_role', 'staff.manage_permissions',
      'expenses.view', 'expenses.create', 'expenses.edit', 'expenses.cancel', 'expenses.approve', 'expenses.export',
      'reports.sales', 'reports.expense', 'reports.payment', 'reports.export', 'settings.view', 'settings.branch',
      'attendance.view_own', 'attendance.mark', 'attendance.view_branch', 'attendance.approve', 'attendance.reject', 'attendance.export',
      'leave.apply', 'leave.view_own', 'leave.view_branch', 'leave.approve', 'leave.reject',
      'salary.view_own'
    ]
  },
  {
    name: 'Supervisor',
    description: 'Shift supervision, billing overrides, receipts, and branch expense entry',
    applicableBranchType: 'REGULAR',
    permissionKeys: [
      'dashboard.view', 'dashboard.branch_stats', 'billing.create', 'billing.edit_draft', 'billing.history', 'billing.print', 'billing.pdf', 'billing.discount', 'customer.view',
      'inventory.view', 'inventory.history', 'stock_request.create', 'stock_request.view', 'stock_receipt.confirm',
      'staff.view', 'expenses.view', 'expenses.create', 'reports.branch'
    ]
  },
  {
    name: 'Cashier',
    description: 'POS billing counter, thermal/A4 receipt printing, and customer lookup',
    applicableBranchType: 'REGULAR',
    permissionKeys: ['dashboard.view', 'billing.create', 'billing.history', 'billing.print', 'billing.pdf', 'customer.view', 'inventory.view', 'expenses.view', 'expenses.create']
  },
  {
    name: 'Sales Executive',
    description: 'Customer billing, quotations/drafts, and sales history',
    applicableBranchType: 'REGULAR',
    permissionKeys: ['dashboard.view', 'billing.create', 'billing.edit_draft', 'billing.history', 'billing.print', 'billing.pdf', 'customer.view', 'inventory.view']
  },
  {
    name: 'Inventory Manager',
    description: 'Catalogue, stock inward/outward, audits, and supplier history',
    applicableBranchType: 'BOTH',
    permissionKeys: ['dashboard.view', 'inventory.view', 'product.create', 'product.edit', 'stock.inward', 'stock.outward', 'stock.adjust', 'inventory.history', 'product.view_cost', 'supplier.view', 'supplier.history', 'purchase.view']
  },
  {
    name: 'Warehouse Manager',
    description: 'Full warehouse stock inward, branch dispatch approval, supplier management & direct sales',
    applicableBranchType: 'WAREHOUSE',
    permissionKeys: [
      'dashboard.view', 'dashboard.branch_stats', 'reports.branch',
      'inventory.view', 'product.create', 'product.edit', 'stock.inward', 'stock.outward', 'inventory.history', 'product.view_cost',
      'supplier.view', 'supplier.create', 'supplier.edit', 'purchase.create', 'purchase.view', 'purchase.receive', 'supplier.history', 'purchase.reports', 'supplier.export',
      'warehouse.view', 'warehouse.inward', 'warehouse.manage', 'warehouse.approve', 'warehouse.dispatch', 'warehouse.dispatch_history', 'warehouse.receipts', 'warehouse.sale', 'discrepancy.manage',
      'dispatch.external_create', 'dispatch.external_view', 'dispatch.external_edit_draft', 'dispatch.external_confirm', 'dispatch.manage_destinations',
      'inward.bulk_create', 'inward.edit_draft', 'inward.confirm', 'inward.history', 'inward.export',
      'units.view', 'units.create', 'units.edit_conversion', 'units.manage_product',
      'billing.create', 'billing.history', 'billing.print', 'billing.pdf', 'customer.view',
      'staff.view', 'staff.create', 'staff.edit', 'staff.deactivate', 'staff.assign_role',
      'expenses.view', 'expenses.create', 'expenses.edit', 'expenses.approve', 'expenses.export',
      'attendance.view_own', 'attendance.mark', 'attendance.view_branch', 'attendance.approve', 'attendance.reject', 'attendance.export',
      'leave.apply', 'leave.view_own', 'leave.view_branch', 'leave.approve', 'leave.reject',
      'salary.view_own'
    ]
  },
  {
    name: 'Warehouse Staff',
    description: 'Warehouse inward, packing, dispatching, and discrepancy recording',
    applicableBranchType: 'WAREHOUSE',
    permissionKeys: ['dashboard.view', 'inventory.view', 'stock.inward', 'stock.outward', 'inventory.history', 'warehouse.view', 'warehouse.inward', 'warehouse.dispatch', 'warehouse.dispatch_history', 'warehouse.receipts', 'discrepancy.manage', 'supplier.view', 'supplier.history', 'expenses.view', 'expenses.create']
  },
  {
    name: 'Accountant',
    description: 'Financial reports, expenses review, GST ledgers, and settlements',
    applicableBranchType: 'BOTH',
    permissionKeys: ['dashboard.view', 'dashboard.branch_stats', 'reports.branch', 'reports.sales', 'reports.profit', 'reports.purchase', 'reports.expense', 'reports.gst', 'reports.payment', 'reports.export', 'expenses.view', 'expenses.approve', 'expenses.export', 'billing.history', 'purchase.view', 'supplier.view', 'supplier.history']
  },
  {
    name: 'Purchase Manager',
    description: 'Supplier onboarding, purchase bills, warehouse stock receipt, and supplier exports',
    applicableBranchType: 'BOTH',
    permissionKeys: ['dashboard.view', 'inventory.view', 'product.view_cost', 'supplier.view', 'supplier.create', 'supplier.edit', 'purchase.create', 'purchase.view', 'purchase.receive', 'supplier.history', 'purchase.reports', 'supplier.export']
  }
];

function slugifyRoleKey(name) {
  return `ROLE_${name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32)}_${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

export async function listRoles(req) {
  const isOwner = req.user.userType === 'OWNER';
  const branchType = req.user.branchAssignments?.[0]?.branch?.branchType || null;
  const requesterPerms = new Set(req.permissionKeys || []);

  const roles = await prisma.role.findMany({
    where: {
      companyId: req.companyId,
      ...(isOwner ? {} : { isActive: true })
    },
    include: {
      rolePermissions: { include: { permission: true } },
      _count: { select: { users: { where: { isDeleted: false } } } }
    },
    orderBy: [{ createdAt: 'desc' }]
  });

  const formatted = roles.map((r) => ({
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    applicableBranchType: r.applicableBranchType,
    isSystem: r.isSystem,
    isActive: r.isActive,
    createdByUid: r.createdByUid,
    createdAt: r.createdAt,
    assignedEmployeesCount: r._count.users,
    permissionKeys: r.rolePermissions.map((rp) => rp.permission.key),
    permissions: r.rolePermissions.map((rp) => rp.permission)
  }));

  if (isOwner) {
    return { roles: formatted, presets: ROLE_PRESET_TEMPLATES };
  }

  // Branch Managers only see active roles applicable to their branch type whose permissions stay within their own granted ceiling
  const allowedRoles = formatted.filter((r) => {
    const branchMatch = r.applicableBranchType === 'BOTH' || (branchType && r.applicableBranchType === branchType);
    const withinLimit = r.permissionKeys.every((k) => !OWNER_ONLY_ADMIN_KEYS.has(k) && requesterPerms.has(k));
    return branchMatch && withinLimit;
  });
  return { roles: allowedRoles, presets: [] };
}

export async function createCustomRole(ownerUser, input, meta) {
  const nameExists = await prisma.role.findFirst({
    where: { companyId: ownerUser.companyId, name: { equals: input.name, mode: 'insensitive' } }
  });
  if (nameExists) {
    throw new AppError(`A role named "${input.name}" already exists`, 409, 'ROLE_NAME_EXISTS');
  }

  const validPerms = await prisma.permission.findMany({
    where: { key: { in: input.permissionKeys } }
  });
  if (!validPerms.length) {
    throw new AppError('At least one valid permission key must be provided', 400, 'INVALID_PERMISSIONS');
  }

  const role = await prisma.$transaction(async (tx) => {
    const created = await tx.role.create({
      data: {
        companyId: ownerUser.companyId,
        key: slugifyRoleKey(input.name),
        name: input.name,
        description: input.description || null,
        applicableBranchType: input.applicableBranchType || 'BOTH',
        isActive: input.isActive ?? true,
        isSystem: false,
        createdByUid: ownerUser.uid,
        rolePermissions: {
          create: validPerms.map((p) => ({ permissionId: p.id }))
        }
      },
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { users: { where: { isDeleted: false } } } }
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'STAFF',
        action: 'ROLE_CREATED',
        entityId: created.id,
        newValue: { name: created.name, applicableBranchType: created.applicableBranchType, permissions: validPerms.map((p) => p.key) },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return created;
  });

  return {
    id: role.id,
    key: role.key,
    name: role.name,
    description: role.description,
    applicableBranchType: role.applicableBranchType,
    isActive: role.isActive,
    assignedEmployeesCount: role._count.users,
    permissionKeys: role.rolePermissions.map((rp) => rp.permission.key),
    permissions: role.rolePermissions.map((rp) => rp.permission)
  };
}

export async function updateCustomRole(ownerUser, roleId, input, meta) {
  const existing = await prisma.role.findFirst({
    where: { id: roleId, companyId: ownerUser.companyId },
    include: { rolePermissions: { include: { permission: true } } }
  });
  if (!existing) throw new AppError('Custom role not found', 404, 'ROLE_NOT_FOUND');

  if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
    const dup = await prisma.role.findFirst({
      where: { companyId: ownerUser.companyId, name: { equals: input.name, mode: 'insensitive' }, id: { not: roleId } }
    });
    if (dup) throw new AppError(`Role "${input.name}" already exists`, 409, 'ROLE_NAME_EXISTS');
  }

  let validPerms = null;
  if (input.permissionKeys) {
    validPerms = await prisma.permission.findMany({ where: { key: { in: input.permissionKeys } } });
    if (!validPerms.length) throw new AppError('At least one valid permission is required', 400, 'INVALID_PERMISSIONS');
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.role.update({
      where: { id: roleId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.applicableBranchType !== undefined ? { applicableBranchType: input.applicableBranchType } : {}),
        ...(typeof input.isActive === 'boolean' ? { isActive: input.isActive } : {})
      }
    });

    if (validPerms) {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      await tx.rolePermission.createMany({
        data: validPerms.map((p) => ({ roleId, permissionId: p.id }))
      });

      // Immediately propagate permission updates to all staff assigned to this role
      const roleUsers = await tx.user.findMany({
        where: { companyId: ownerUser.companyId, roleId, isDeleted: false },
        select: { id: true }
      });
      if (roleUsers.length) {
        const userIds = roleUsers.map((u) => u.id);
        await tx.userPermission.deleteMany({ where: { userId: { in: userIds } } });
        const rows = [];
        for (const uid of userIds) {
          for (const p of validPerms) {
            rows.push({ userId: uid, permissionId: p.id, granted: true });
          }
        }
        if (rows.length) await tx.userPermission.createMany({ data: rows });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'STAFF',
        action: 'ROLE_UPDATED',
        entityId: roleId,
        previousValue: { name: existing.name, permissions: existing.rolePermissions.map((rp) => rp.permission.key) },
        newValue: { ...input },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return tx.role.findUnique({
      where: { id: roleId },
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { users: { where: { isDeleted: false } } } }
      }
    });
  });

  return {
    id: updated.id,
    key: updated.key,
    name: updated.name,
    description: updated.description,
    applicableBranchType: updated.applicableBranchType,
    isActive: updated.isActive,
    assignedEmployeesCount: updated._count.users,
    permissionKeys: updated.rolePermissions.map((rp) => rp.permission.key),
    permissions: updated.rolePermissions.map((rp) => rp.permission)
  };
}

export async function duplicateCustomRole(ownerUser, roleId, meta) {
  const source = await prisma.role.findFirst({
    where: { id: roleId, companyId: ownerUser.companyId },
    include: { rolePermissions: { include: { permission: true } } }
  });
  if (!source) throw new AppError('Source role not found', 404, 'ROLE_NOT_FOUND');

  let copyName = `${source.name} (Copy)`;
  let counter = 2;
  while (await prisma.role.findFirst({ where: { companyId: ownerUser.companyId, name: { equals: copyName, mode: 'insensitive' } } })) {
    copyName = `${source.name} (Copy ${counter})`;
    counter += 1;
  }

  return createCustomRole(
    ownerUser,
    {
      name: copyName,
      description: source.description || '',
      applicableBranchType: source.applicableBranchType,
      isActive: source.isActive,
      permissionKeys: source.rolePermissions.map((rp) => rp.permission.key)
    },
    meta
  );
}

export async function deleteCustomRole(ownerUser, roleId, { reassignToRoleId } = {}, meta) {
  const role = await prisma.role.findFirst({
    where: { id: roleId, companyId: ownerUser.companyId },
    include: { _count: { select: { users: { where: { isDeleted: false } } } } }
  });
  if (!role) throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');

  if (role._count.users > 0 && !reassignToRoleId) {
    throw new AppError(
      `Role "${role.name}" is assigned to ${role._count.users} employee(s). Reassign those employees to another role before deleting.`,
      409,
      'ROLE_IN_USE'
    );
  }

  let targetRole = null;
  if (reassignToRoleId) {
    if (reassignToRoleId === roleId) throw new AppError('Cannot reassign role to itself', 400, 'INVALID_REASSIGNMENT');
    targetRole = await prisma.role.findFirst({
      where: { id: reassignToRoleId, companyId: ownerUser.companyId, isActive: true },
      include: { rolePermissions: true }
    });
    if (!targetRole) throw new AppError('Replacement active role not found', 404, 'TARGET_ROLE_NOT_FOUND');
  }

  await prisma.$transaction(async (tx) => {
    if (targetRole) {
      const affectedUsers = await tx.user.findMany({
        where: { companyId: ownerUser.companyId, roleId },
        select: { id: true }
      });
      await tx.user.updateMany({
        where: { companyId: ownerUser.companyId, roleId },
        data: { roleId: targetRole.id }
      });
      if (affectedUsers.length && targetRole.rolePermissions.length) {
        const userIds = affectedUsers.map((u) => u.id);
        await tx.userPermission.deleteMany({ where: { userId: { in: userIds } } });
        const rows = [];
        for (const uid of userIds) {
          for (const rp of targetRole.rolePermissions) {
            rows.push({ userId: uid, permissionId: rp.permissionId, granted: true });
          }
        }
        await tx.userPermission.createMany({ data: rows });
      }
    } else {
      await tx.user.updateMany({
        where: { companyId: ownerUser.companyId, roleId },
        data: { roleId: null }
      });
    }

    await tx.role.delete({ where: { id: roleId } });

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'STAFF',
        action: 'ROLE_DELETED',
        entityId: roleId,
        previousValue: { name: role.name, assignedUsersCount: role._count.users },
        newValue: { reassignedToRoleId: reassignToRoleId || null },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
  });

  return { deleted: true, roleId, reassignedToRoleId: reassignToRoleId || null };
}
