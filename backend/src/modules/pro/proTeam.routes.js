import crypto from 'crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { authenticatePro, requireProOwner, requireProPermission } from '../../middleware/proAuth.js';
import { hashProToken } from '../../utils/proCrypto.js';
import { sendTableExport } from './proExportHelper.js';
import { PRO_PERMISSION_CATALOG, generateNextProMemberId, logProActivity, notifyProWorkspace } from './proPermissions.js';
import { getSuperEmployeesForPortal } from '../super-admin/superEmployeeAccess.helper.js';

const router = express.Router();
router.use(authenticatePro);

// ============================================================================
// ROLES & GRANULAR PERMISSIONS
// ============================================================================
router.get('/roles', async (req, res, next) => {
  try {
    const roles = await prisma.proRole.findMany({
      where: { workspaceId: req.proWorkspaceId },
      include: { _count: { select: { users: { where: { isDeleted: false } } } } },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }]
    });
    res.json({ roles, permissionCatalog: PRO_PERMISSION_CATALOG });
  } catch (err) {
    next(err);
  }
});

router.post('/roles', requireProPermission('pro.role.manage'), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2),
      description: z.string().optional(),
      permissionKeys: z.array(z.string()).default([])
    }).parse(req.body);

    const role = await prisma.proRole.create({
      data: {
        workspaceId: req.proWorkspaceId,
        name: body.name.trim(),
        description: body.description || null,
        roleKey: 'CUSTOM',
        permissionKeys: body.permissionKeys,
        isSystem: false
      }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      action: 'ROLE_CREATED',
      entityType: 'ProRole',
      entityId: role.id,
      summary: `Created role "${role.name}" with ${role.permissionKeys.length} permissions`,
      req
    });

    res.status(201).json(role);
  } catch (err) {
    next(err);
  }
});

router.patch('/roles/:roleId', requireProPermission('pro.role.manage'), async (req, res, next) => {
  try {
    const existing = await prisma.proRole.findFirst({
      where: { id: req.params.roleId, workspaceId: req.proWorkspaceId }
    });
    if (!existing) throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
    if (existing.roleKey === 'WORKSPACE_OWNER') {
      throw new AppError('Workspace Owner role cannot be downgraded', 400, 'SYSTEM_ROLE_LOCKED');
    }

    const updated = await prisma.proRole.update({
      where: { id: existing.id },
      data: {
        ...(req.body.name ? { name: req.body.name.trim() } : {}),
        ...(req.body.description !== undefined ? { description: req.body.description } : {}),
        ...(Array.isArray(req.body.permissionKeys) ? { permissionKeys: req.body.permissionKeys } : {}),
        ...(typeof req.body.isActive === 'boolean' ? { isActive: req.body.isActive } : {})
      }
    });

    // Immediately force token refresh/recheck by bumping tokenVersion for users in this role
    await prisma.proUser.updateMany({
      where: { workspaceId: req.proWorkspaceId, roleId: existing.id },
      data: { tokenVersion: { increment: 1 } }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      action: 'ROLE_UPDATED',
      entityType: 'ProRole',
      entityId: updated.id,
      summary: `Updated role "${updated.name}" permissions`,
      req
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// EMPLOYEES & INVITATIONS
// ============================================================================
router.get('/employees', requireProPermission('pro.employee.manage', 'pro.client.view', 'pro.audit.manage'), async (req, res, next) => {
  try {
    const { search, roleId, isActive, department } = req.query;
    const empWhere = {
      workspaceId: req.proWorkspaceId,
      isDeleted: false,
      ...(roleId && roleId !== 'ALL' ? { roleId: String(roleId) } : {}),
      ...(isActive === 'true' ? { isActive: true } : isActive === 'false' ? { isActive: false } : {}),
      ...(department && department !== 'ALL' ? { department: { contains: String(department), mode: 'insensitive' } } : {}),
      ...(search ? {
        OR: [
          { fullName: { contains: String(search), mode: 'insensitive' } },
          { email: { contains: String(search), mode: 'insensitive' } },
          { employeeId: { contains: String(search), mode: 'insensitive' } }
        ]
      } : {})
    };
    const [employees, invitations, superEmployees] = await Promise.all([
      prisma.proUser.findMany({
        where: empWhere,
        include: {
          role: { select: { id: true, name: true, roleKey: true, permissionKeys: true } },
          clientAssignments: {
            include: { client: { select: { id: true, clientCode: true, companyName: true } } }
          }
        },
        orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }]
      }),
      prisma.proEmployeeInvitation.findMany({
        where: { workspaceId: req.proWorkspaceId },
        include: { role: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      getSuperEmployeesForPortal('CA_AUDIT')
    ]);

    res.json({
      employees: employees.map((u) => ({
        id: u.id,
        employeeId: u.employeeId,
        fullName: u.fullName,
        email: u.email,
        mobile: u.mobile,
        designation: u.designation,
        department: u.department,
        roleKey: u.roleKey,
        roleId: u.roleId,
        roleName: u.role?.name || u.roleKey,
        permissionKeys: u.permissionKeys,
        isOwner: u.isOwner,
        isActive: u.isActive,
        joiningDate: u.joiningDate,
        lastLoginAt: u.lastLoginAt,
        clientAssignments: u.clientAssignments
      })),
      invitations,
      superEmployees
    });
  } catch (err) {
    next(err);
  }
});

router.post('/employees', requireProPermission('pro.employee.manage'), async (req, res, next) => {
  try {
    const body = z.object({
      mode: z.enum(['DIRECT', 'INVITE']).default('DIRECT'),
      fullName: z.string().min(2),
      email: z.string().email(),
      mobile: z.string().min(6),
      designation: z.string().optional(),
      department: z.string().optional(),
      roleId: z.string().optional(),
      permissionKeys: z.array(z.string()).default([]),
      password: z.string().optional(),
      clientIds: z.array(z.string()).default([])
    }).parse(req.body);

    const emailNorm = body.email.trim().toLowerCase();
    const existing = await prisma.proUser.findUnique({
      where: { workspaceId_email: { workspaceId: req.proWorkspaceId, email: emailNorm } }
    });
    if (existing && !existing.isDeleted) {
      throw new AppError('An employee with this email already exists in this workspace', 409, 'DUPLICATE_EMAIL');
    }

    const role = body.roleId
      ? await prisma.proRole.findFirst({ where: { id: body.roleId, workspaceId: req.proWorkspaceId } })
      : await prisma.proRole.findFirst({ where: { workspaceId: req.proWorkspaceId, roleKey: 'AUDIT_EMPLOYEE' } });

    if (body.mode === 'INVITE') {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const invitation = await prisma.proEmployeeInvitation.create({
        data: {
          workspaceId: req.proWorkspaceId,
          email: emailNorm,
          fullName: body.fullName.trim(),
          mobile: body.mobile.trim(),
          designation: body.designation || null,
          department: body.department || null,
          roleId: role?.id || null,
          permissionKeys: body.permissionKeys.length ? body.permissionKeys : (role?.permissionKeys || []),
          tokenHash: hashProToken(rawToken),
          invitedById: req.proUser.id,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        },
        include: { role: true }
      });

      await logProActivity(prisma, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        action: 'EMPLOYEE_INVITED',
        entityType: 'ProEmployeeInvitation',
        entityId: invitation.id,
        summary: `Invited ${invitation.fullName} (${invitation.email})`,
        req
      });

      return res.status(201).json({
        mode: 'INVITE',
        invitation,
        inviteToken: rawToken,
        invitePath: `/professional/accept-invitation?token=${rawToken}`
      });
    }

    const passwordRaw = body.password || `Pro@${Math.floor(100000 + Math.random() * 900000)}`;
    const passwordHash = await bcrypt.hash(passwordRaw, 10);

    const created = await prisma.$transaction(async (tx) => {
      const employeeId = await generateNextProMemberId(tx, false);

      const emp = await tx.proUser.create({
        data: {
          workspaceId: req.proWorkspaceId,
          employeeId,
          fullName: body.fullName.trim(),
          email: emailNorm,
          mobile: body.mobile.trim(),
          passwordHash,
          designation: body.designation || null,
          department: body.department || null,
          roleKey: role?.roleKey || 'AUDIT_EMPLOYEE',
          roleId: role?.id || null,
          permissionKeys: body.permissionKeys.length ? body.permissionKeys : (role?.permissionKeys || []),
          isOwner: false,
          emailVerified: true
        },
        include: { role: true }
      });

      for (const cId of body.clientIds) {
        const client = await tx.proClient.findFirst({ where: { id: cId, workspaceId: req.proWorkspaceId } });
        if (client) {
          await tx.proClientAssignment.create({
            data: {
              workspaceId: req.proWorkspaceId,
              clientId: client.id,
              userId: emp.id,
              responsibility: emp.designation || 'Assigned Staff',
              canViewFinancials: true,
              canEditFinancials: emp.permissionKeys.includes('pro.finance.edit'),
              canManageDocs: emp.permissionKeys.includes('pro.doc.upload'),
              canManageAudit: emp.permissionKeys.includes('pro.audit.manage') || emp.permissionKeys.includes('pro.wp.edit'),
              canReview: emp.permissionKeys.includes('pro.audit.review'),
              canPublish: emp.permissionKeys.includes('pro.report.publish'),
              assignedById: req.proUser.id
            }
          });
        }
      }

      await logProActivity(tx, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        action: 'EMPLOYEE_CREATED',
        entityType: 'ProUser',
        entityId: emp.id,
        summary: `Created team member ${emp.fullName} (${employeeId})`,
        req
      });

      return emp;
    });

    res.status(201).json({
      mode: 'DIRECT',
      employee: created,
      temporaryPassword: body.password ? undefined : passwordRaw
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/employees/:userId', requireProPermission('pro.employee.manage'), async (req, res, next) => {
  try {
    const target = await prisma.proUser.findFirst({
      where: { id: req.params.userId, workspaceId: req.proWorkspaceId, isDeleted: false }
    });
    if (!target) throw new AppError('Employee not found', 404, 'EMPLOYEE_NOT_FOUND');
    if (target.isOwner && !req.proUser.isOwner) {
      throw new AppError('Cannot modify Primary Administrator', 403, 'FORBIDDEN');
    }

    const updates = {};
    for (const f of ['fullName', 'mobile', 'designation', 'department', 'roleId']) {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    }
    if (Array.isArray(req.body.permissionKeys)) {
      updates.permissionKeys = req.body.permissionKeys;
    }
    if (typeof req.body.isActive === 'boolean' && !target.isOwner) {
      updates.isActive = req.body.isActive;
    }
    if (req.body.roleId) {
      const role = await prisma.proRole.findFirst({ where: { id: req.body.roleId, workspaceId: req.proWorkspaceId } });
      if (role) {
        updates.roleKey = role.roleKey;
        if (!Array.isArray(req.body.permissionKeys)) updates.permissionKeys = role.permissionKeys;
      }
    }
    updates.tokenVersion = { increment: 1 };

    const updated = await prisma.proUser.update({
      where: { id: target.id },
      data: updates,
      include: { role: true }
    });

    if (updates.isActive === false) {
      await prisma.proSession.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() }
      });
    }

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'ProUser',
      entityId: updated.id,
      summary: `Updated permissions/status for ${updated.fullName} (${updated.employeeId})`,
      req
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/employees/:userId', requireProOwner, async (req, res, next) => {
  try {
    const target = await prisma.proUser.findFirst({
      where: { id: req.params.userId, workspaceId: req.proWorkspaceId, isDeleted: false }
    });
    if (!target) throw new AppError('Employee not found', 404, 'EMPLOYEE_NOT_FOUND');
    if (target.isOwner) throw new AppError('Cannot delete Primary Administrator', 400, 'CANNOT_DELETE_OWNER');

    await prisma.$transaction([
      prisma.proUser.update({
        where: { id: target.id },
        data: { isActive: false, isDeleted: true, tokenVersion: { increment: 1 } }
      }),
      prisma.proSession.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() }
      }),
      prisma.proClientAssignment.deleteMany({
        where: { userId: target.id }
      })
    ]);

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: 'WORKSPACE_OWNER',
      action: 'EMPLOYEE_REMOVED',
      entityType: 'ProUser',
      entityId: target.id,
      summary: `Removed ${target.fullName} (${target.employeeId}) and revoked all sessions & client assignments`,
      req
    });

    res.json({ message: 'Employee access revoked cleanly' });
  } catch (err) {
    next(err);
  }
});

router.post('/invitations/:id/revoke', requireProPermission('pro.employee.manage'), async (req, res, next) => {
  try {
    await prisma.proEmployeeInvitation.updateMany({
      where: { id: req.params.id, workspaceId: req.proWorkspaceId, status: 'PENDING' },
      data: { status: 'REVOKED' }
    });
    res.json({ message: 'Invitation revoked' });
  } catch (err) {
    next(err);
  }
});

router.get('/employees/export/:format', requireProPermission('pro.employee.manage'), async (req, res, next) => {
  try {
    const employees = await prisma.proUser.findMany({
      where: { workspaceId: req.proWorkspaceId, isDeleted: false },
      include: {
        role: { select: { name: true } },
        clientAssignments: { include: { client: { select: { companyName: true } } } }
      },
      orderBy: [{ isOwner: 'desc' }, { fullName: 'asc' }]
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Professional Workspace Team & Permissions Directory',
      subtitle: `${employees.length} staff member(s)`,
      filename: 'pro-team-directory',
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'employeeId', label: 'Emp ID', width: 16 },
        { key: 'fullName', label: 'Name', width: 22 },
        { key: 'email', label: 'Email', width: 26 },
        { key: 'role', label: 'Role', width: 22 },
        { key: 'department', label: 'Department', width: 16 },
        { key: 'clients', label: 'Assigned Clients', width: 28 },
        { key: 'status', label: 'Status', width: 12 }
      ],
      rows: employees.map((u) => ({
        employeeId: u.employeeId,
        fullName: u.fullName,
        email: u.email,
        role: u.role?.name || u.roleKey,
        department: u.department || '',
        clients: u.isOwner ? 'All Workspace Clients' : u.clientAssignments.map((a) => a.client?.companyName).join(', '),
        status: u.isActive ? 'ACTIVE' : 'SUSPENDED'
      }))
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// ACTIVITY LOGS & NOTIFICATIONS
// ============================================================================
router.get('/activity', requireProPermission('pro.activity.view'), async (req, res, next) => {
  try {
    const { clientId, action, search, dateFrom, dateTo } = req.query;
    const logs = await prisma.proActivityLog.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        ...(clientId && clientId !== 'ALL' ? { clientId: String(clientId) } : {}),
        ...(action && action !== 'ALL' ? { action: String(action) } : {}),
        ...(dateFrom || dateTo ? {
          createdAt: {
            ...(dateFrom ? { gte: new Date(String(dateFrom)) } : {}),
            ...(dateTo ? { lte: new Date(String(dateTo)) } : {})
          }
        } : {}),
        ...(search ? {
          OR: [
            { summary: { contains: String(search), mode: 'insensitive' } },
            { actorName: { contains: String(search), mode: 'insensitive' } },
            { action: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      orderBy: { createdAt: 'desc' },
      take: 250
    });
    res.json(logs);
  } catch (err) {
    next(err);
  }
});

router.get('/activity/export/:format', requireProPermission('pro.activity.view'), async (req, res, next) => {
  try {
    const logs = await prisma.proActivityLog.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        ...(req.query.clientId && req.query.clientId !== 'ALL' ? { clientId: String(req.query.clientId) } : {}),
        ...(req.query.action && req.query.action !== 'ALL' ? { action: String(req.query.action) } : {})
      },
      orderBy: { createdAt: 'desc' },
      take: 500
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Workspace Audit Activity Log',
      subtitle: `${logs.length} audit events`,
      filename: 'pro-activity-logs',
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'time', label: 'Timestamp', width: 20 },
        { key: 'actorName', label: 'Actor', width: 20 },
        { key: 'actorRole', label: 'Role', width: 18 },
        { key: 'action', label: 'Event', width: 22 },
        { key: 'summary', label: 'Summary', width: 42 }
      ],
      rows: logs.map((l) => ({
        time: new Date(l.createdAt).toISOString().slice(0, 19).replace('T', ' '),
        actorName: l.actorName,
        actorRole: l.actorRole,
        action: l.action,
        summary: l.summary
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', async (req, res, next) => {
  try {
    const items = await prisma.proNotification.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        OR: [{ userId: req.proUser.id }, { userId: null }]
      },
      orderBy: { createdAt: 'desc' },
      take: 60
    });
    res.json(items);
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/:id/read', async (req, res, next) => {
  try {
    await prisma.proNotification.updateMany({
      where: { id: req.params.id, workspaceId: req.proWorkspaceId },
      data: { readAt: new Date() }
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', async (req, res, next) => {
  try {
    await prisma.proNotification.updateMany({
      where: { workspaceId: req.proWorkspaceId, OR: [{ userId: req.proUser.id }, { userId: null }], readAt: null },
      data: { readAt: new Date() }
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
