import { z } from 'zod';

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name is required')
});

const unitConvInputSchema = z.object({
  unitName: z.string().trim().min(1, 'Unit name is required').max(60),
  unitSymbol: z.string().trim().min(1, 'Unit symbol is required').max(16),
  conversionFactor: z.coerce.number().positive('Conversion factor must be strictly greater than zero'),
  parentUnitSymbol: z.string().trim().max(16).optional().nullable(),
  isDefaultPurchase: z.boolean().optional().default(false),
  isDefaultSales: z.boolean().optional().default(false),
  isDefaultDispatch: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true)
});

export const createUnitSchema = z.object({
  name: z.string().trim().min(1, 'Unit name is required').max(60),
  symbol: z.string().trim().min(1, 'Unit symbol is required').max(16)
});

export const productUnitsPayloadSchema = z.object({
  defaultPurchaseUnit: z.string().trim().max(16).optional().nullable(),
  defaultSalesUnit: z.string().trim().max(16).optional().nullable(),
  defaultDispatchUnit: z.string().trim().max(16).optional().nullable(),
  allowFractionalBase: z.boolean().optional(),
  conversions: z.array(unitConvInputSchema).default([])
});

export const createProductSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required'),
  sku: z.string().trim().optional().or(z.literal('')),
  barcode: z.string().trim().optional().or(z.literal('')).nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  categoryName: z.string().trim().optional().or(z.literal('')),
  brand: z.string().trim().optional().or(z.literal('')).nullable(),
  hsnCode: z.string().trim().min(2, 'HSN code is required'),
  unitSymbol: z.string().trim().min(1).default('PCS'),
  productClass: z.enum(['FINISHED_PRODUCT', 'RAW_MATERIAL', 'SEMI_FINISHED', 'CONSUMABLE', 'PACKAGING_MATERIAL', 'TRADING_GOOD']).default('FINISHED_PRODUCT'),
  preferredSupplierId: z.string().uuid().optional().nullable(),
  storageLocation: z.string().trim().max(120).optional().or(z.literal('')).nullable(),
  allowFractionalBase: z.boolean().optional().default(false),
  defaultPurchaseUnit: z.string().trim().max(16).optional().nullable(),
  defaultSalesUnit: z.string().trim().max(16).optional().nullable(),
  defaultDispatchUnit: z.string().trim().max(16).optional().nullable(),
  purchasePrice: z.coerce.number().min(0, 'Purchase price must be >= 0'),
  sellingPrice: z.coerce.number().min(0, 'Selling price must be >= 0').default(0),
  mrp: z.preprocess((v) => (v === '' || v === undefined || v === null ? null : v), z.coerce.number().min(0).nullable().optional()),
  gstRate: z.coerce.number().min(0).max(28),
  openingStock: z.coerce.number().min(0).default(0),
  minStockLevel: z.coerce.number().min(0).default(5),
  description: z.string().trim().optional().or(z.literal('')).nullable(),
  availableBranchIds: z.array(z.string().uuid()).optional(),
  unitConversions: z.array(unitConvInputSchema).optional()
});

export const updateProductSchema = createProductSchema.partial();

export const branchAvailabilitySchema = z.object({
  branchIds: z.array(z.string().uuid())
});

export const branchSellingPriceSchema = z.object({
  branchId: z.string().uuid('Valid branchId is required'),
  productId: z.string().uuid('Valid productId is required'),
  branchSellingPrice: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? null : v),
    z.coerce.number().positive('Branch selling price must be > 0').nullable()
  )
});

export const stockInwardSchema = z.object({
  productId: z.string().uuid('Valid productId is required'),
  branchId: z.string().uuid().optional(),
  quantity: z.coerce.number().positive('Quantity must be greater than zero'),
  unitSymbol: z.string().trim().max(16).optional(),
  purchaseRate: z.preprocess((v) => (v === '' || v === undefined || v === null ? undefined : v), z.coerce.number().min(0, 'Purchase rate must be >= 0').optional()),
  unitCost: z.preprocess((v) => (v === '' || v === undefined || v === null ? undefined : v), z.coerce.number().min(0).optional()),
  sourceType: z
    .enum([
      'SUPPLIER_PURCHASE',
      'OPENING_STOCK',
      'CUSTOMER_RETURN',
      'BRANCH_RETURN',
      'WAREHOUSE_TRANSFER',
      'AUTHORIZED_ADJUSTMENT',
      'OTHER'
    ])
    .default('SUPPLIER_PURCHASE'),
  supplierId: z.string().uuid().optional().nullable(),
  supplierName: z.string().trim().optional().or(z.literal('')),
  supplierContact: z.string().trim().optional().or(z.literal('')),
  supplierInvoiceNo: z.string().trim().optional().or(z.literal('')),
  supplierGstin: z.string().trim().optional().or(z.literal('')),
  purchaseOrderNo: z.string().trim().optional().or(z.literal('')),
  purchaseDate: z.string().optional(),
  additionalCharges: z.preprocess((v) => (v === '' || v === undefined || v === null ? 0 : v), z.coerce.number().min(0).default(0)),
  gstRate: z.preprocess((v) => (v === '' || v === undefined || v === null ? undefined : v), z.coerce.number().min(0).max(28).optional()),
  batchNumber: z.string().trim().optional().or(z.literal('')),
  expiryDate: z.string().optional().or(z.literal('')).nullable(),
  storageLocation: z.string().trim().optional().or(z.literal('')),
  rackNumber: z.string().trim().optional().or(z.literal('')),
  sourceLocation: z.string().trim().optional().or(z.literal('')),
  sourceRefId: z.string().trim().optional().or(z.literal('')),
  remarks: z.string().trim().optional().or(z.literal('')),
  notes: z.string().trim().optional().or(z.literal('')),
  idempotencyKey: z.string().trim().min(6).optional()
});

export const stockAdjustmentSchema = z.object({
  productId: z.string().uuid('Valid productId is required'),
  branchId: z.string().uuid().optional(),
  direction: z.enum(['ADD', 'SUBTRACT']).default('SUBTRACT'),
  quantity: z.coerce.number().positive('Quantity must be greater than zero'),
  unitSymbol: z.string().trim().max(16).optional(),
  reason: z.string().trim().min(3, 'Reason for stock adjustment is required'),
  idempotencyKey: z.string().trim().min(6).optional()
});

const parseJsonMaybe = (val) => {
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
};

export const bulkInwardItemSchema = z.object({
  productId: z.string().uuid('Valid productId is required'),
  quantity: z.coerce.number().positive('Quantity must be > 0'),
  unitSymbol: z.string().trim().max(16).optional(),
  purchaseRate: z.coerce.number().min(0, 'Purchase rate must be >= 0'),
  discount: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(28).optional(),
  batchNumber: z.string().trim().max(80).optional().nullable().or(z.literal('')),
  expiryDate: z.string().optional().nullable().or(z.literal('')),
  remarks: z.string().trim().max(250).optional().nullable().or(z.literal(''))
});

export const createBulkInwardSchema = z.object({
  warehouseId: z.string().uuid('Valid warehouseId is required'),
  action: z.enum(['DRAFT', 'CONFIRM']).default('CONFIRM'),
  supplierId: z.string().uuid().optional().nullable().or(z.literal('')),
  supplierName: z.string().trim().min(2, 'Supplier name is required').max(150),
  supplierContact: z.string().trim().max(30).optional().nullable().or(z.literal('')),
  supplierGstin: z.string().trim().max(20).optional().nullable().or(z.literal('')),
  supplierStateCode: z.string().trim().max(10).optional().nullable(),
  supplierInvNo: z.string().trim().min(1, 'Supplier invoice / bill number is required').max(80),
  inwardDate: z.string().optional(),
  purchaseRef: z.string().trim().max(80).optional().nullable().or(z.literal('')),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CREDIT', 'MIXED']).default('CREDIT'),
  paidAmount: z.coerce.number().min(0).default(0),
  otherCharges: z.coerce.number().min(0).default(0),
  remarks: z.string().trim().max(500).optional().nullable().or(z.literal('')),
  createPurchaseRecord: z.preprocess((v) => (v === 'false' ? false : true), z.boolean().default(true)),
  idempotencyKey: z.string().trim().min(6).optional().nullable(),
  items: z.preprocess(parseJsonMaybe, z.array(bulkInwardItemSchema).min(1, 'At least one product row is required'))
});

export const updateBulkInwardDraftSchema = createBulkInwardSchema.partial().extend({
  items: z.preprocess(parseJsonMaybe, z.array(bulkInwardItemSchema).min(1)).optional()
});
