import * as expensesService from './expenses.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function listCategories(req, res, next) {
  try {
    res.json(await expensesService.listExpenseCategories(req));
  } catch (err) {
    next(err);
  }
}

export async function createCategory(req, res, next) {
  try {
    res.status(201).json(await expensesService.createExpenseCategory(req.user, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function updateCategory(req, res, next) {
  try {
    res.json(await expensesService.updateExpenseCategory(req.user, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function list(req, res, next) {
  try {
    res.json(await expensesService.getExpensesDashboard(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    const result = await expensesService.createExpense(req, req.body, req.file?.filename || null, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    res.json(await expensesService.updateExpense(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function approve(req, res, next) {
  try {
    res.json(await expensesService.approveOrRejectExpense(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function cancel(req, res, next) {
  try {
    res.json(await expensesService.cancelExpense(req, req.params.id, req.body.reason, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function exportExcel(req, res, next) {
  try {
    const { buffer, filename } = await expensesService.generateExpenseExcel(req, req.query);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function exportPdf(req, res, next) {
  try {
    const { buffer, filename } = await expensesService.generateExpensePdf(req, req.query);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function exportCsv(req, res, next) {
  try {
    const { csv, filename } = await expensesService.generateExpenseCsv(req, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
}
