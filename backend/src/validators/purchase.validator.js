import { z } from 'zod';

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required'),
  contactPerson: z.string().trim().max(120).optional().or(z.literal('')).nullable(),
  mobile: z.string().trim().optional().or(z.literal('')).nullable(),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  address: z.string().trim().optional().or(z.literal('')).nullable(),
  gstin: z.string().trim().optional().or(z.literal('')).nullable(),
  state: z.string().trim().min(2, 'State is required'),
  stateCode: z.string().trim().min(2).max(2),
  openingBalance: z.preprocess((v) => (v === '' || v === undefined ? 0 : v), z.coerce.number().min(0).default(0)),
  isActive: z.boolean().optional().default(true),
  notes: z.string().trim().max(300).optional().or(z.literal('')).nullable()
});

export const updateSupplierSchema = createSupplierSchema.partial();

export const purchaseItemSchema = z.object({
  productId: z.string().uuid('Valid productId is required'),
  quantity: z.coerce.number().positive('Quantity must be > 0'),
  unitSymbol: z.string().trim().max(16).optional(),
  rate: z.coerce.number().min(0, 'Purchase rate must be >= 0'),
  discount: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(28).optional()
});

export const createPurchaseSchema = z.object({
  branchId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  supplierName: z.string().trim().optional(),
  supplierContact: z.string().trim().optional(),
  supplierGstin: z.string().trim().optional(),
  supplierStateCode: z.string().trim().min(2).max(2).optional(),
  supplierInvNo: z.string().trim().min(1, 'Supplier invoice number is required'),
  purchaseDate: z.string().optional(),
  dueDate: z.string().optional().nullable(),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT']).default('CREDIT'),
  paidAmount: z.coerce.number().min(0).optional(),
  remarks: z.string().trim().optional().or(z.literal('')).nullable(),
  idempotencyKey: z.string().trim().min(6).optional(),
  items: z.array(purchaseItemSchema).min(1, 'At least one purchase item is required')
});

export const debitNoteSchema = z.object({
  reason: z.string().trim().min(3, 'Return reason is required'),
  items: z.array(z.object({
    productId: z.string().uuid(),
    quantity: z.coerce.number().positive()
  })).optional()
});
