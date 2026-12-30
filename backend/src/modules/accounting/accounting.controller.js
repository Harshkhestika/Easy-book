import * as accountingService from './accounting.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function gstOverview(req, res, next) {
  try {
    res.json(await accountingService.getGstOverview(req.companyId, req.query));
  } catch (err) {
    next(err);
  }
}

export async function ledgers(req, res, next) {
  try {
    res.json(await accountingService.listLedgersAndTrialBalance(req.companyId, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createLedger(req, res, next) {
  try {
    res.status(201).json(await accountingService.createLedger(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function vouchers(req, res, next) {
  try {
    res.json(await accountingService.listVouchers(req.companyId, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createVoucher(req, res, next) {
  try {
    res.status(201).json(await accountingService.createManualVoucher(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function pendingPayments(req, res, next) {
  try {
    res.json(await accountingService.listPendingPayments(req.companyId, req.query));
  } catch (err) {
    next(err);
  }
}

export async function settleReceivable(req, res, next) {
  try {
    res.status(201).json(await accountingService.settleReceivable(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function settlePayable(req, res, next) {
  try {
    res.status(201).json(await accountingService.settlePayable(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function cashbook(req, res, next) {
  try {
    res.json(await accountingService.listCashbook(req.companyId, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createExpense(req, res, next) {
  try {
    res.status(201).json(await accountingService.recordExpense(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function createIncome(req, res, next) {
  try {
    res.status(201).json(await accountingService.recordIncome(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}
