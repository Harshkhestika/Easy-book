import { z } from 'zod';

export const createCustomerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required'),
  mobile: z.string().trim().optional().or(z.literal('')).nullable(),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  address: z.string().trim().optional().or(z.literal('')).nullable(),
  gstin: z.string().trim().optional().or(z.literal('')).nullable(),
  state: z.string().trim().min(2, 'State is required'),
  stateCode: z.string().trim().min(2).max(2)
});

export const invoiceItemSchema = z.object({
  productId: z.string().uuid('Valid productId is required'),
  quantity: z.coerce.number().positive('Quantity must be > 0'),
  unitSymbol: z.string().trim().max(16).optional(),
  rate: z.coerce.number().min(0).optional(),
  discount: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(28).optional()
});

export const createInvoiceSchema = z.object({
  branchId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  customerName: z.string().trim().optional(),
  customerMobile: z.string().trim().optional(),
  customerAddress: z.string().trim().optional(),
  customerGstin: z.string().trim().optional(),
  placeOfSupply: z.string().trim().optional(),
  placeOfSupplyCode: z.string().trim().min(2).max(2).optional(),
  isTaxInclusive: z.boolean().default(false),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT']).default('CASH'),
  amountPaid: z.coerce.number().min(0).optional(),
  cashTendered: z.preprocess((v) => (v === '' || v === undefined || v === null ? undefined : v), z.coerce.number().min(0).optional().nullable()),
  deliveryRef: z.string().trim().max(120).optional().or(z.literal('')).nullable(),
  dueDate: z.string().optional().nullable(),
  notes: z.string().trim().optional().or(z.literal('')).nullable(),
  idempotencyKey: z.string().trim().min(6).max(120).optional().nullable(),
  action: z.enum(['DRAFT', 'CONFIRM']).default('CONFIRM'),
  items: z.array(invoiceItemSchema).min(1, 'At least one line item is required')
});

export const salesReturnSchema = z.object({
  reason: z.string().trim().min(3, 'Return reason is required'),
  items: z.array(z.object({
    productId: z.string().uuid(),
    quantity: z.coerce.number().positive()
  })).optional()
});

export const cancelInvoiceSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required')
});
