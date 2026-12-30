import * as analyticsService from './analytics.service.js';

export async function ownerOverview(req, res, next) {
  try {
    const data = await analyticsService.getOwnerOverviewAnalytics(req.companyId, req.query);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function employeeOverview(req, res, next) {
  try {
    const data = await analyticsService.getEmployeeOverviewAnalytics(req);
    res.json(data);
  } catch (err) {
    next(err);
  }
}
