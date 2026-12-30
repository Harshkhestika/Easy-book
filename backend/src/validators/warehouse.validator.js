import { z } from 'zod';

export const createStockRequestSchema = z.object({
  warehouseId: z.string().uuid('Valid warehouseId is required'),
  requestingBranchId: z.string().uuid().optional(),
  requiredDate: z.string().optional().nullable(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  reason: z.string().trim().max(400).optional().or(z.literal('')),
  isDraft: z.boolean().default(false),
  idempotencyKey: z.string().trim().min(6).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid('Valid productId is required'),
        quantity: z.coerce.number().positive('Requested quantity must be > 0'),
        unitSymbol: z.string().trim().max(16).optional(),
        remarks: z.string().trim().max(250).optional().or(z.literal(''))
      })
    )
    .min(1, 'At least one product must be added to the request')
});

export const reviewStockRequestSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'CANCEL', 'SUBMIT_DRAFT']),
  reviewRemarks: z.string().trim().max(400).optional().or(z.literal('')),
  plannedDispatchDate: z.string().optional().nullable(),
  assignedDispatchUid: z.string().trim().max(40).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        approvedQty: z.coerce.number().min(0),
        remarks: z.string().trim().max(250).optional().or(z.literal(''))
      })
    )
    .optional()
});

export const createDispatchSchema = z
  .object({
    stockRequestId: z.string().uuid().optional().nullable(),
    warehouseId: z.string().uuid().optional().nullable(),
    destinationBranchId: z.string().uuid().optional().nullable(),
    dispatchDate: z.string().optional(),
    transportDetails: z.string().trim().max(200).optional().or(z.literal('')),
    vehicleNumber: z.string().trim().max(60).optional().or(z.literal('')),
    expectedDeliveryDate: z.string().optional().nullable(),
    remarks: z.string().trim().max(400).optional().or(z.literal('')),
    idempotencyKey: z.string().trim().min(6).optional(),
    items: z
      .array(
        z.object({
          productId: z.string().uuid('Valid productId is required'),
          dispatchedQty: z.coerce.number().positive('Dispatched quantity must be > 0'),
          unitSymbol: z.string().trim().max(16).optional(),
          batchNumber: z.string().trim().max(80).optional().or(z.literal('')),
          remarks: z.string().trim().max(250).optional().or(z.literal(''))
        })
      )
      .min(1, 'At least one product must be dispatched')
  })
  .refine((d) => Boolean(d.stockRequestId || d.destinationBranchId), {
    message: 'Either stockRequestId or destinationBranchId is required',
    path: ['destinationBranchId']
  });

export const confirmReceiptSchema = z.object({
  receiptDate: z.string().optional(),
  isPartialDelivery: z.preprocess(
    (val) => (val === 'true' ? true : val === 'false' ? false : Boolean(val)),
    z.boolean().default(false)
  ),
  remarks: z.string().trim().max(400).optional().or(z.literal('')),
  idempotencyKey: z.string().trim().min(6).optional(),
  items: z.preprocess(
    (val) => (typeof val === 'string' ? JSON.parse(val) : val),
    z
      .array(
        z.object({
          productId: z.string().uuid('Valid productId is required'),
          receivedQty: z.coerce.number().min(0, 'Received quantity cannot be negative'),
          damagedQty: z.coerce.number().min(0, 'Damaged quantity cannot be negative').default(0),
          condition: z.enum(['GOOD', 'PARTIAL_DAMAGE', 'DAMAGED']).default('GOOD'),
          shortageReason: z
            .enum(['NONE', 'MISSING_PRODUCT', 'TRANSPORT_DAMAGE', 'PACKAGING_DAMAGE', 'QUANTITY_MISMATCH', 'OTHER'])
            .default('NONE'),
          remarks: z.string().trim().max(300).optional().or(z.literal(''))
        })
      )
      .min(1, 'At least one item verification is required')
  )
});

export const investigateDiscrepancySchema = z.object({
  status: z.enum(['UNDER_INVESTIGATION', 'ACCEPTED', 'REJECTED']),
  notes: z.string().trim().min(3, 'Investigation notes are required').max(500)
});

export const resolveDiscrepancySchema = z.object({
  resolutionAction: z.enum([
    'ACCEPT_EXCESS',
    'RETURN_EXCESS',
    'WRITE_OFF_DAMAGE',
    'REPLACEMENT_DISPATCH',
    'ADJUST_STOCK',
    'NONE'
  ]),
  finalStatus: z.enum(['RESOLVED', 'CLOSED']).default('RESOLVED'),
  notes: z.string().trim().min(3, 'Resolution notes are required').max(500)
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

const boolMaybe = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : Boolean(v)), z.boolean());

export const externalDestinationSchema = z.object({
  destinationName: z.string().trim().min(2, 'Destination name is required').max(150),
  companyName: z.string().trim().max(150).optional().nullable().or(z.literal('')),
  contactPerson: z.string().trim().max(120).optional().nullable().or(z.literal('')),
  mobile: z.string().trim().min(6, 'Contact mobile is required').max(20),
  email: z.string().trim().email('Invalid email').optional().nullable().or(z.literal('')),
  address: z.string().trim().min(3, 'Address is required').max(300),
  city: z.string().trim().min(2, 'City is required').max(100),
  state: z.string().trim().min(2, 'State is required').max(100),
  stateCode: z.string().trim().max(10).optional().nullable().or(z.literal('')),
  pinCode: z.string().trim().min(3, 'PIN code is required').max(12),
  gstin: z.string().trim().max(20).optional().nullable().or(z.literal('')),
  destinationType: z.enum(['CUSTOMER', 'FACTORY', 'DEALER', 'DISTRIBUTOR', 'PROJECT_SITE', 'OTHER']).default('CUSTOMER'),
  isActive: z.boolean().optional()
});

export const updateExternalDestinationSchema = externalDestinationSchema.partial();

export const createExternalDispatchSchema = z
  .object({
    warehouseId: z.string().uuid('Valid warehouseId is required'),
    action: z.enum(['DRAFT', 'CONFIRM']).default('CONFIRM'),
    dispatchPurpose: z
      .enum(['CUSTOMER_SALE', 'AGAINST_INVOICE', 'SAMPLE_FREE_GOODS', 'PROJECT_JOB_WORK', 'RETURNABLE_GOODS'])
      .default('CUSTOMER_SALE'),
    linkedInvoiceId: z.string().uuid().optional().nullable().or(z.literal('')),
    externalDestinationId: z.string().uuid().optional().nullable().or(z.literal('')),
    externalDestination: z.preprocess(parseJsonMaybe, externalDestinationSchema.optional().nullable()),
    saveToDirectory: boolMaybe.default(false),
    dispatchDate: z.string().optional().nullable(),
    expectedDeliveryDate: z.string().optional().nullable(),
    vehicleType: z.string().trim().max(60).optional().nullable().or(z.literal('')),
    vehicleNumber: z.string().trim().max(60).optional().nullable().or(z.literal('')),
    driverName: z.string().trim().max(100).optional().nullable().or(z.literal('')),
    driverMobile: z.string().trim().max(20).optional().nullable().or(z.literal('')),
    transportCompany: z.string().trim().max(120).optional().nullable().or(z.literal('')),
    lrNumber: z.string().trim().max(80).optional().nullable().or(z.literal('')),
    transportDetails: z.string().trim().max(250).optional().nullable().or(z.literal('')),
    transportCharges: z.coerce.number().min(0).default(0),
    otherCharges: z.coerce.number().min(0).default(0),
    remarks: z.string().trim().max(500).optional().nullable().or(z.literal('')),
    idempotencyKey: z.string().trim().min(6).optional().nullable(),
    items: z.preprocess(
      parseJsonMaybe,
      z
        .array(
          z.object({
            productId: z.string().uuid('Valid productId is required'),
            dispatchedQty: z.coerce.number().positive('Dispatched quantity must be > 0'),
            unitSymbol: z.string().trim().max(16).optional().nullable(),
            sellingPrice: z.coerce.number().min(0).optional().nullable(),
            batchNumber: z.string().trim().max(80).optional().nullable().or(z.literal('')),
            remarks: z.string().trim().max(250).optional().nullable().or(z.literal(''))
          })
        )
        .min(1, 'At least one product is required')
    )
  })
  .refine((d) => Boolean(d.externalDestinationId || d.externalDestination), {
    message: 'Select a saved destination or provide manual external destination details',
    path: ['externalDestination']
  });

export const updateExternalDispatchStatusSchema = z.object({
  status: z.enum([
    'PENDING_APPROVAL',
    'READY_FOR_DISPATCH',
    'DISPATCHED',
    'IN_TRANSIT',
    'DELIVERED',
    'DELIVERY_FAILED',
    'CANCELLED',
    'RETURNED'
  ]),
  remarks: z.string().trim().max(400).optional().nullable().or(z.literal('')),
  vehicleNumber: z.string().trim().max(60).optional().nullable(),
  driverName: z.string().trim().max(100).optional().nullable(),
  driverMobile: z.string().trim().max(20).optional().nullable(),
  lrNumber: z.string().trim().max(80).optional().nullable()
});

export const manualDispatchReceiptSchema = z.object({
  receivedAt: z.string().optional().nullable(),
  isPartial: boolMaybe.default(false),
  remarks: z.string().trim().max(500).optional().nullable().or(z.literal('')),
  idempotencyKey: z.string().trim().min(6).optional().nullable(),
  items: z.preprocess(
    parseJsonMaybe,
    z
      .array(
        z.object({
          productId: z.string().uuid('Valid productId is required'),
          receivedQty: z.coerce.number().min(0, 'Received quantity cannot be negative'),
          shortageQty: z.coerce.number().min(0).default(0),
          damagedQty: z.coerce.number().min(0).default(0),
          remarks: z.string().trim().max(300).optional().nullable().or(z.literal(''))
        })
      )
      .min(1, 'At least one item verification is required')
  )
});

export const reverseDispatchReceiptSchema = z.object({
  reason: z.string().trim().min(3, 'Reversal reason is required').max(400)
});
