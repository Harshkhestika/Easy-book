import { z } from 'zod';

export const transferItemSchema = z.object({
  productId: z.string().uuid('Valid productId is required'),
  quantity: z.coerce.number().positive('Transfer quantity must be greater than zero'),
  unitSymbol: z.string().trim().max(16).optional()
});

export const createTransferSchema = z
  .object({
    sourceBranchId: z.string().uuid('Valid sourceBranchId is required'),
    destinationBranchId: z.string().uuid('Valid destinationBranchId is required'),
    transferDate: z.string().optional(),
    reason: z.string().trim().max(300).optional().or(z.literal('')),
    mode: z.enum(['REQUESTED', 'IN_TRANSIT', 'RECEIVED']).default('IN_TRANSIT'),
    idempotencyKey: z.string().trim().min(6).optional(),
    items: z.array(transferItemSchema).min(1, 'At least one transfer item is required')
  })
  .refine((data) => data.sourceBranchId !== data.destinationBranchId, {
    message: 'Source and destination branches must be different',
    path: ['destinationBranchId']
  });

export const cancelTransferSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').optional()
});
