import { z } from 'zod';

const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'];

export const settleReceivableSchema = z.object({
  salesInvoiceId: z.string().uuid('Valid salesInvoiceId is required'),
  amount: z.coerce.number().positive('Settlement amount must be greater than zero'),
  method: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
  paymentDate: z.string().optional(),
  notes: z.string().trim().max(300).optional().or(z.literal(''))
});

export const settlePayableSchema = z.object({
  purchaseId: z.string().uuid('Valid purchaseId is required'),
  amount: z.coerce.number().positive('Payment amount must be greater than zero'),
  method: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
  paymentDate: z.string().optional(),
  notes: z.string().trim().max(300).optional().or(z.literal(''))
});

export const createExpenseSchema = z.object({
  branchId: z.string().uuid('Valid branchId is required'),
  category: z.string().trim().min(2, 'Expense category is required').max(100),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  method: z.enum(PAYMENT_METHODS).default('CASH'),
  expenseDate: z.string().optional(),
  description: z.string().trim().max(300).optional().or(z.literal(''))
});

export const createIncomeSchema = z.object({
  branchId: z.string().uuid('Valid branchId is required'),
  category: z.string().trim().min(2, 'Income category is required').max(100),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  method: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
  incomeDate: z.string().optional(),
  description: z.string().trim().max(300).optional().or(z.literal(''))
});

export const createLedgerSchema = z.object({
  name: z.string().trim().min(2, 'Ledger name is required').max(120),
  ledgerGroupId: z.string().uuid('Valid ledgerGroupId is required'),
  branchId: z.string().uuid().optional().nullable(),
  openingBalance: z.coerce.number().default(0)
});

export const createVoucherSchema = z.object({
  branchId: z.string().uuid('Valid branchId is required'),
  type: z.enum(['JOURNAL', 'CONTRA', 'PAYMENT', 'RECEIPT']),
  date: z.string().optional(),
  narration: z.string().trim().min(3, 'Narration is required').max(400),
  entries: z
    .array(
      z.object({
        ledgerId: z.string().uuid('Valid ledgerId is required'),
        debit: z.coerce.number().min(0).default(0),
        credit: z.coerce.number().min(0).default(0)
      })
    )
    .min(2, 'At least two voucher entries are required')
});
