import * as reportsService from './reports.service.js';

export async function financials(req, res, next) {
  try {
    res.json(await reportsService.buildFinancialAndOperationalReport(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function exportExcel(req, res, next) {
  try {
    const { buffer, filename } = await reportsService.generateExcelReportBuffer(req, req.query);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function exportPdf(req, res, next) {
  try {
    const { buffer, filename } = await reportsService.generatePdfReportBuffer(req, req.query);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}
