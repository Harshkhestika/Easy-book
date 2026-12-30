import { z } from 'zod';

export const bomItemInputSchema = z.object({
  rawMaterialId: z.string().uuid('Valid rawMaterialId is required'),
  requiredQty: z.coerce.number().positive('Required quantity must be > 0'),
  unitSymbol: z.string().trim().max(16).optional(),
  wastagePercent: z.coerce.number().min(0).max(95).default(0),
  isOptional: z.boolean().default(false),
  itemRole: z.enum(['RAW_MATERIAL', 'PACKAGING', 'CONSUMABLE', 'SEMI_FINISHED']).default('RAW_MATERIAL'),
  remarks: z.string().trim().max(250).optional().nullable().or(z.literal(''))
});

export const createBomSchema = z.object({
  finishedProductId: z.string().uuid('Valid finishedProductId is required'),
  name: z.string().trim().min(2, 'BOM name is required').max(150),
  outputQty: z.coerce.number().positive('BOM output quantity must be > 0').default(1),
  instructions: z.string().trim().max(1000).optional().nullable().or(z.literal('')),
  isDefault: z.boolean().default(true),
  isActive: z.boolean().default(true),
  items: z.array(bomItemInputSchema).min(1, 'At least one raw material item is required')
});

export const updateBomSchema = createBomSchema.partial().extend({
  items: z.array(bomItemInputSchema).min(1).optional()
});

export const createProductionOrderSchema = z.object({
  finishedProductId: z.string().uuid('Valid finishedProductId is required'),
  bomId: z.string().uuid().optional().nullable(),
  warehouseId: z.string().uuid('Valid warehouseId is required'),
  plannedQty: z.coerce.number().positive('Planned quantity must be > 0'),
  plannedStartDate: z.string().optional(),
  expectedCompletionDate: z.string().optional().nullable(),
  batchCode: z.string().trim().max(60).optional().nullable().or(z.literal('')),
  managerUserId: z.string().uuid().optional().nullable(),
  assignedEmployeeUids: z.array(z.string()).optional(),
  allowPartialMaterialIssue: z.boolean().default(false),
  action: z.enum(['DRAFT', 'SUBMIT', 'APPROVE']).default('DRAFT'),
  remarks: z.string().trim().max(500).optional().nullable().or(z.literal('')),
  idempotencyKey: z.string().trim().min(6).optional().nullable()
});

export const transitionProductionOrderSchema = z.object({
  action: z.enum(['SUBMIT', 'APPROVE', 'RESERVE_MATERIALS', 'START', 'CANCEL']),
  allowPartialMaterialIssue: z.boolean().optional(),
  remarks: z.string().trim().max(400).optional().nullable().or(z.literal(''))
});

export const consumeMaterialSchema = z.object({
  idempotencyKey: z.string().trim().min(6).optional().nullable(),
  items: z
    .array(
      z.object({
        rawMaterialId: z.string().uuid('Valid rawMaterialId is required'),
        movementType: z.enum(['CONSUME', 'RETURN', 'WASTAGE']).default('CONSUME'),
        quantity: z.coerce.number().positive('Quantity must be > 0'),
        unitSymbol: z.string().trim().max(16).optional(),
        wastageQty: z.coerce.number().min(0).default(0),
        remarks: z.string().trim().max(300).optional().nullable().or(z.literal(''))
      })
    )
    .min(1, 'At least one material entry is required')
});

export const addProductionExpenseSchema = z.object({
  productionOrderId: z.string().uuid('Valid productionOrderId is required'),
  costCategory: z
    .enum(['LABOUR', 'WAGES', 'MACHINE', 'ELECTRICITY', 'FUEL', 'RENT', 'MAINTENANCE', 'PACKAGING', 'TRANSPORT', 'JOB_WORK', 'QC', 'OTHER'])
    .default('LABOUR'),
  description: z.string().trim().min(2, 'Expense description is required').max(300),
  allocationMethod: z.enum(['PER_UNIT', 'PER_BATCH', 'PER_HOUR', 'PERCENT_MATERIAL', 'CUSTOM']).default('PER_BATCH'),
  allocationRate: z.coerce.number().min(0).optional().nullable(),
  hoursOrUnits: z.coerce.number().min(0).optional().nullable(),
  amount: z.coerce.number().min(0).optional(),
  alreadyInExpenses: z.boolean().default(false),
  linkedExpenseId: z.string().uuid().optional().nullable(),
  incurredAt: z.string().optional()
});

export const completeProductionSchema = z.object({
  actualProducedQty: z.coerce.number().min(0).optional(),
  acceptedQty: z.coerce.number().min(0, 'Accepted quantity cannot be negative'),
  rejectedQty: z.coerce.number().min(0).default(0),
  reworkQty: z.coerce.number().min(0).default(0),
  wastageQty: z.coerce.number().min(0).default(0),
  rejectedScrapValue: z.coerce.number().min(0).default(0),
  inspectionStatus: z.enum(['PASSED', 'PARTIAL_PASS', 'FAILED', 'PENDING_REWORK']).default('PASSED'),
  inspectionNotes: z.string().trim().max(500).optional().nullable().or(z.literal('')),
  markCompleted: z.boolean().default(true),
  idempotencyKey: z.string().trim().min(6).optional().nullable()
});
