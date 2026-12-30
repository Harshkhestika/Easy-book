import { prisma } from '../../config/prisma.js';
import { streamInvoicePdf } from '../../billing/invoicePdf.js';
import * as billingService from './billing.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function listCustomers(req, res, next) {
  try {
    res.json(await billingService.listCustomers(req.companyId, req.query.search));
  } catch (err) {
    next(err);
  }
}

export async function createCustomer(req, res, next) {
  try {
    res.status(201).json(await billingService.createCustomer(prisma, req.companyId, req.body));
  } catch (err) {
    next(err);
  }
}

export async function listInvoices(req, res, next) {
  try {
    res.json(await billingService.listInvoices(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function getInvoice(req, res, next) {
  try {
    res.json(await billingService.getInvoiceById(req, req.params.id));
  } catch (err) {
    next(err);
  }
}

export async function createInvoice(req, res, next) {
  try {
    const created = await billingService.createInvoice(req, req.body, getMeta(req));
    res.status(created.duplicate ? 200 : 201).json(created);
  } catch (err) {
    next(err);
  }
}

export async function confirmDraft(req, res, next) {
  try {
    res.json(await billingService.confirmDraftInvoice(req, req.params.id, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function cancelInvoice(req, res, next) {
  try {
    res.json(await billingService.cancelInvoice(req, req.params.id, req.body.reason, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function returnInvoice(req, res, next) {
  try {
    res.status(201).json(await billingService.createSalesReturn(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function downloadPdf(req, res, next) {
  try {
    const invoice = await billingService.getInvoiceById(req, req.params.id);
    const format = req.query.format === 'thermal'
      ? 'thermal'
      : req.query.format === 'pattern'
        ? 'pattern'
        : 'a4';
    const paperWidth = req.query.paperWidth === '58' ? 58 : req.query.paperWidth === '80' ? 80 : undefined;
    const disposition = req.query.disposition === 'attachment' ? 'attachment' : 'inline';
    streamInvoicePdf(res, invoice, format, { paperWidth, disposition });
  } catch (err) {
    next(err);
  }
}
