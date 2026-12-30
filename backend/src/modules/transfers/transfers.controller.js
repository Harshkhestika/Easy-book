import * as transfersService from './transfers.service.js';

function getRequestMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function list(req, res, next) {
  try {
    const data = await transfersService.listTransfers(req, req.query);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    const result = await transfersService.createTransfer(req, req.body, getRequestMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function dispatch(req, res, next) {
  try {
    const data = await transfersService.dispatchTransfer(req, req.params.id, getRequestMeta(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function receive(req, res, next) {
  try {
    const data = await transfersService.receiveTransfer(req, req.params.id, getRequestMeta(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function cancel(req, res, next) {
  try {
    const data = await transfersService.cancelTransfer(req, req.params.id, req.body?.reason, getRequestMeta(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
}
