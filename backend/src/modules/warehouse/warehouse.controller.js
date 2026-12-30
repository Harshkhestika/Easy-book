import * as warehouseService from './warehouse.service.js';
import * as externalDispatchService from './externalDispatch.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function directory(req, res, next) {
  try {
    res.json(await warehouseService.getWarehouseDirectory(req));
  } catch (err) {
    next(err);
  }
}

export async function catalog(req, res, next) {
  try {
    res.json(await warehouseService.getWarehouseCatalog(req, req.params.warehouseId));
  } catch (err) {
    next(err);
  }
}

export async function overview(req, res, next) {
  try {
    res.json(await warehouseService.getWarehouseOverview(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function listRequests(req, res, next) {
  try {
    res.json(await warehouseService.listStockRequests(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createRequest(req, res, next) {
  try {
    const result = await warehouseService.createStockRequest(req, req.body, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function requestDetail(req, res, next) {
  try {
    res.json(await warehouseService.getStockRequestDetail(req, req.params.id));
  } catch (err) {
    next(err);
  }
}

export async function reviewRequest(req, res, next) {
  try {
    res.json(await warehouseService.reviewStockRequest(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listDispatches(req, res, next) {
  try {
    res.json(await warehouseService.listDispatches(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createDispatch(req, res, next) {
  try {
    const result = await warehouseService.createDispatch(req, req.body, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function confirmReceipt(req, res, next) {
  try {
    const evidenceMap = new Map();
    if (Array.isArray(req.files)) {
      for (const file of req.files) {
        if (file.fieldname?.startsWith('evidence_')) {
          const productId = file.fieldname.replace('evidence_', '');
          evidenceMap.set(productId, `/uploads/${file.filename}`);
        }
      }
    }
    const result = await warehouseService.confirmReceipt(req, req.params.id, req.body, evidenceMap, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function listReceipts(req, res, next) {
  try {
    res.json(await warehouseService.listReceipts(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function listDiscrepancies(req, res, next) {
  try {
    res.json(await warehouseService.listDiscrepancies(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function investigateDiscrepancy(req, res, next) {
  try {
    res.json(await warehouseService.investigateDiscrepancy(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function resolveDiscrepancy(req, res, next) {
  try {
    res.json(await warehouseService.resolveDiscrepancy(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listDestinations(req, res, next) {
  try {
    res.json(await externalDispatchService.listDestinations(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createDestination(req, res, next) {
  try {
    res.status(201).json(await externalDispatchService.createDestination(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function updateDestination(req, res, next) {
  try {
    res.json(await externalDispatchService.updateDestination(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function dispatchesDashboard(req, res, next) {
  try {
    res.json(await externalDispatchService.listAllDispatchesDashboard(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createExternalDispatch(req, res, next) {
  try {
    const filesMap = {};
    if (Array.isArray(req.files)) {
      for (const file of req.files) {
        if (file.fieldname === 'challan') filesMap.challanUrl = `/uploads/${file.filename}`;
        if (file.fieldname === 'transportReceipt') filesMap.transportReceiptUrl = `/uploads/${file.filename}`;
        if (file.fieldname === 'supportingDoc') filesMap.supportingDocUrl = `/uploads/${file.filename}`;
      }
    }
    const result = await externalDispatchService.createExternalDispatch(req, req.body, filesMap, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function confirmExternalDispatchDraft(req, res, next) {
  try {
    res.json(await externalDispatchService.confirmExternalDispatchDraft(req, req.params.id, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function updateExternalDispatchStatus(req, res, next) {
  try {
    res.json(await externalDispatchService.updateExternalDispatchStatus(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function recordManualDispatchReceipt(req, res, next) {
  try {
    const podFile = Array.isArray(req.files) ? req.files.find((f) => f.fieldname === 'pod') : req.file;
    const podUrl = podFile ? `/uploads/${podFile.filename}` : null;
    const result = await externalDispatchService.recordManualDispatchReceipt(req, req.params.id, req.body, podUrl, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function reverseManualDispatchReceipt(req, res, next) {
  try {
    res.json(
      await externalDispatchService.reverseManualDispatchReceipt(
        req,
        req.params.id,
        req.params.receiptId,
        req.body.reason,
        getMeta(req)
      )
    );
  } catch (err) {
    next(err);
  }
}

export async function exportDispatches(req, res, next) {
  try {
    const { buffer, filename, contentType } = await externalDispatchService.exportDispatchesReport(req, req.params.format, req.query);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}
