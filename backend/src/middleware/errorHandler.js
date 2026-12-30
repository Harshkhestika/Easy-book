import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';

export class AppError extends Error {
  constructor(message, statusCode = 400, code = 'BAD_REQUEST', details = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(_req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Requested API endpoint does not exist' }
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message }))
      }
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res.status(409).json({
        error: { code: 'UNIQUE_VIOLATION', message: 'A record with this unique value already exists.' }
      });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({
        error: { code: 'RECORD_NOT_FOUND', message: 'Target database record was not found.' }
      });
    }
  }

  const status = err.statusCode || 500;
  if (status >= 500) {
    console.error('[BillMaster API Error]', err);
  }

  const isProdInternal = status >= 500 && process.env.NODE_ENV === 'production';

  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: isProdInternal ? 'Internal server error' : (err.message || 'Internal server error'),
      ...(!isProdInternal && err.details ? { details: err.details } : {})
    }
  });
}
