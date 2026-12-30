import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getIO } from '../../sockets/index.js';

export async function listNotifications(req, { unreadOnly } = {}) {
  const recipientScope =
    req.user.userType === 'OWNER'
      ? { OR: [{ recipientUserId: null }, { recipientUserId: req.user.id }] }
      : { recipientUserId: req.user.id };

  const [notifications, unreadCount, pendingApprovals] = await Promise.all([
    prisma.notification.findMany({
      where: {
        companyId: req.companyId,
        ...recipientScope,
        ...(unreadOnly === 'true' ? { readAt: null } : {})
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    }),
    prisma.notification.count({
      where: {
        companyId: req.companyId,
        ...recipientScope,
        readAt: null
      }
    }),
    req.user.userType === 'OWNER'
      ? prisma.employeeRegistrationRequest.count({
          where: { companyId: req.companyId, status: 'PENDING_APPROVAL' }
        })
      : Promise.resolve(0)
  ]);

  return { notifications, unreadCount, pendingApprovals };
}

export async function markNotificationRead(req, id) {
  const existing = await prisma.notification.findFirst({
    where: {
      id,
      companyId: req.companyId,
      OR:
        req.user.userType === 'OWNER'
          ? [{ recipientUserId: null }, { recipientUserId: req.user.id }]
          : [{ recipientUserId: req.user.id }]
    }
  });
  if (!existing) throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');

  const updated = existing.readAt
    ? existing
    : await prisma.notification.update({
        where: { id: existing.id },
        data: { readAt: new Date() }
      });

  const io = getIO();
  if (io) io.to(`company:${req.companyId}`).emit('notification:updated', { id: updated.id });
  return updated;
}

export async function markAllNotificationsRead(req) {
  const recipientScope =
    req.user.userType === 'OWNER'
      ? { OR: [{ recipientUserId: null }, { recipientUserId: req.user.id }] }
      : { recipientUserId: req.user.id };

  const result = await prisma.notification.updateMany({
    where: {
      companyId: req.companyId,
      ...recipientScope,
      readAt: null
    },
    data: { readAt: new Date() }
  });

  const io = getIO();
  if (io) io.to(`company:${req.companyId}`).emit('notification:updated', { allRead: true });
  return { markedCount: result.count };
}

export async function listAuditAndActivity(req, { module, branchId, search, userUid } = {}) {
  const branchWhere = branchId && branchId !== 'ALL' ? { branchId } : {};
  const moduleWhere = module && module !== 'ALL' ? { module } : {};
  const uidWhere = userUid?.trim() ? { userUid: { contains: userUid.trim(), mode: 'insensitive' } } : {};

  const [auditLogs, activityLogs, loginHistory, modulesRaw] = await Promise.all([
    prisma.auditLog.findMany({
      where: {
        companyId: req.companyId,
        ...branchWhere,
        ...moduleWhere,
        ...uidWhere,
        ...(search?.trim()
          ? {
              OR: [
                { action: { contains: search.trim(), mode: 'insensitive' } },
                { module: { contains: search.trim(), mode: 'insensitive' } },
                { userUid: { contains: search.trim(), mode: 'insensitive' } }
              ]
            }
          : {})
      },
      include: {
        branch: { select: { branchCode: true, name: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 150
    }),
    prisma.activityLog.findMany({
      where: {
        companyId: req.companyId,
        ...branchWhere,
        ...moduleWhere,
        ...uidWhere,
        ...(search?.trim()
          ? {
              OR: [
                { description: { contains: search.trim(), mode: 'insensitive' } },
                { userUid: { contains: search.trim(), mode: 'insensitive' } }
              ]
            }
          : {})
      },
      include: {
        branch: { select: { branchCode: true, name: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 150
    }),
    prisma.loginHistory.findMany({
      where: {
        user: { companyId: req.companyId },
        ...(search?.trim()
          ? {
              OR: [
                { identifier: { contains: search.trim(), mode: 'insensitive' } },
                { user: { uid: { contains: search.trim(), mode: 'insensitive' } } }
              ]
            }
          : {})
      },
      include: {
        user: { select: { uid: true, fullName: true, userType: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    }),
    prisma.auditLog.findMany({
      where: { companyId: req.companyId },
      distinct: ['module'],
      select: { module: true }
    })
  ]);

  return {
    auditLogs,
    activityLogs,
    loginHistory,
    modules: modulesRaw.map((m) => m.module).sort()
  };
}
