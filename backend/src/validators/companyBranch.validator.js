import { z } from 'zod';

export const updateCompanySchema = z.object({
  name: z.string().trim().min(2).optional(),
  businessType: z.string().trim().min(2).optional(),
  gstin: z.string().trim().optional().nullable(),
  pan: z.string().trim().optional().nullable(),
  address: z.string().trim().min(4).optional(),
  state: z.string().trim().min(2).optional(),
  stateCode: z.string().trim().min(2).max(2).optional(),
  city: z.string().trim().min(2).optional(),
  pinCode: z.string().trim().min(4).max(10).optional(),
  email: z.string().trim().email().optional(),
  mobile: z.string().trim().min(10).max(15).optional(),
  allowNegativeStock: z.boolean().optional(),
  forceFirstPwdReset: z.boolean().optional(),
  requireOwnerApprovalForWarehouseRequests: z.boolean().optional(),
  allowWarehouseDirectSales: z.boolean().optional(),
  gstApplicableOnInternalTransfers: z.boolean().optional(),
  inventoryValuationPolicy: z.enum(['WEIGHTED_AVERAGE', 'FIFO']).optional(),
  thermalPaperWidth: z.coerce.number().refine((v) => v === 58 || v === 80, 'Paper width must be 58 or 80 mm').optional(),
  thermalInvoiceTitle: z.string().trim().min(2).max(60).optional(),
  thermalShowCustomerDetails: z.boolean().optional(),
  thermalShowGstBreakdown: z.boolean().optional(),
  thermalShowDiscount: z.boolean().optional(),
  thermalShowPaymentDetails: z.boolean().optional(),
  thermalShowFooter: z.boolean().optional(),
  thermalFooterMessage: z.string().trim().max(240).optional().nullable(),
  expenseApprovalThreshold: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? null : v),
    z.coerce.number().min(0).nullable().optional()
  ),
  businessCategories: z.array(z.string()).optional(),
  manufacturingEnabled: z.boolean().optional(),
  allowFractionalPieceSales: z.boolean().optional(),
  allowSelfDispatchReceive: z.boolean().optional(),
  manufacturingOverheadPolicy: z.enum(['PROPORTIONAL_ACCEPTED', 'PLANNED_DIVISOR']).optional()
});

export const createBranchSchema = z.object({
  branchType: z.enum(['REGULAR', 'WAREHOUSE']).default('REGULAR'),
  name: z.string().trim().min(2, 'Branch name is required'),
  address: z.string().trim().min(4, 'Branch address is required'),
  contactNumber: z.string().trim().min(8, 'Contact number is required'),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  managerName: z.string().trim().optional().or(z.literal('')).nullable(),
  gstin: z.string().trim().optional().or(z.literal('')).nullable(),
  state: z.string().trim().min(2, 'State is required'),
  stateCode: z.string().trim().min(2).max(2),
  city: z.string().trim().min(2, 'City is required'),
  pinCode: z.string().trim().min(4, 'PIN code is required').max(10),
  storageCapacity: z.string().trim().max(120).optional().or(z.literal('')).nullable(),
  openingDate: z.string().optional().nullable()
});

export const updateBranchSchema = createBranchSchema.partial();

export const convertBranchTypeSchema = z.object({
  targetType: z.enum(['REGULAR', 'WAREHOUSE']),
  storageCapacity: z.string().trim().max(120).optional().or(z.literal('')).nullable(),
  confirm: z.literal(true, { errorMap: () => ({ message: 'Explicit confirmation is required to convert branch type' }) })
});

export const assignEmployeeBranchSchema = z.object({
  userId: z.string().uuid('Valid employee userId is required')
});
