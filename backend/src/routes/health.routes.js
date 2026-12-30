import express from 'express';
import { checkPostgresHealth } from '../config/prisma.js';

const router = express.Router();

router.get('/health', async (_req, res, next) => {
  try {
    await checkPostgresHealth();
    res.json({
      status: 'ok',
      service: 'BillMaster API',
      version: '1.0.0',
      phase: 14,
      database: 'postgresql',
      dbState: 'connected',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    next(err);
  }
});

export default router;
