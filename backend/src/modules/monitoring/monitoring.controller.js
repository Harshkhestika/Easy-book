import * as monitoringService from './monitoring.service.js';

export async function listNotifications(req, res, next) {
  try {
    res.json(await monitoringService.listNotifications(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function markRead(req, res, next) {
  try {
    res.json(await monitoringService.markNotificationRead(req, req.params.id));
  } catch (err) {
    next(err);
  }
}

export async function markAllRead(req, res, next) {
  try {
    res.json(await monitoringService.markAllNotificationsRead(req));
  } catch (err) {
    next(err);
  }
}

export async function auditLogs(req, res, next) {
  try {
    res.json(await monitoringService.listAuditAndActivity(req, req.query));
  } catch (err) {
    next(err);
  }
}
