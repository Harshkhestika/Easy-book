import { z } from 'zod';

const METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'OTHER'];

export const createExpenseCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name is required').max(80)
});

export const updateExpenseCategorySchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  isActive: z.boolean().optional()
});

export const createBranchExpenseSchema = z.object({
  branchId: z.string().uuid().optional(),
  title: z.string().trim().min(2, 'Expense title is required').max(140),
  category: z.string().trim().min(2, 'Expense category is required').max(100),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  method: z.enum(METHODS).default('CASH'),
  expenseDate: z.string().optional(),
  vendorName: z.string().trim().max(140).optional().or(z.literal('')).nullable(),
  description: z.string().trim().max(400).optional().or(z.literal('')).nullable(),
  remarks: z.string().trim().max(400).optional().or(z.literal('')).nullable(),
  idempotencyKey: z.string().trim().min(6).max(120).optional().nullable()
});

export const updateExpenseSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  category: z.string().trim().min(2).max(100).optional(),
  amount: z.coerce.number().positive().optional(),
  method: z.enum(METHODS).optional(),
  expenseDate: z.string().optional(),
  vendorName: z.string().trim().max(140).optional().or(z.literal('')).nullable(),
  description: z.string().trim().max(400).optional().or(z.literal('')).nullable(),
  remarks: z.string().trim().max(400).optional().or(z.literal('')).nullable()
});

export const approveExpenseSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']).default('APPROVE'),
  remarks: z.string().trim().max(300).optional().or(z.literal(''))
});

export const cancelExpenseSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(300)
});
