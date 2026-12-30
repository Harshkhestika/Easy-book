import { AppError } from '../../middleware/errorHandler.js';
import * as companyService from './company.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function getCompany(req, res, next) {
  try {
    const company = await companyService.getCompanyProfile(req.companyId);
    res.json(company);
  } catch (err) {
    next(err);
  }
}

export async function patchCompany(req, res, next) {
  try {
    const updated = await companyService.updateCompanyProfile(req.user, req.body, getMeta(req));
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

export async function uploadLogo(req, res, next) {
  try {
    if (!req.file) {
      throw new AppError('Logo image file is required', 400, 'FILE_REQUIRED');
    }
    const updated = await companyService.updateCompanyLogo(req.user, req.file.filename, getMeta(req));
    res.json(updated);
  } catch (err) {
    next(err);
  }
}
