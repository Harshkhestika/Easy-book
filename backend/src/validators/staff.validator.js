import { z } from 'zod';

const inlineRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().or(z.literal('')).nullable(),
  applicableBranchType: z.enum(['REGULAR', 'WAREHOUSE', 'BOTH']).default('BOTH'),
  permissionKeys: z.array(z.string().trim()).min(1)
});

export const createStaffSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  mobile: z.string().trim().min(10, 'Mobile number is required').max(15),
  username: z.string().trim().min(3).max(50).optional().or(z.literal('')).nullable(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  userType: z.enum(['EMPLOYEE', 'ACCOUNTANT']).default('EMPLOYEE'),
  branchIds: z.array(z.string().uuid()).min(1, 'At least one branch must be assigned'),
  roleId: z.string().uuid().optional().nullable(),
  newRole: inlineRoleSchema.optional().nullable(),
  permissionKeys: z.array(z.string()).optional(),
  forcePasswordChange: z.boolean().optional(),
  designation: z.string().trim().optional(),
  department: z.string().trim().optional(),
  joiningDate: z.string().optional().or(z.literal('')).nullable(),
  profileImageUrl: z.string().trim().max(500).optional().or(z.literal('')).nullable(),
  maxExpenseApprovalLimit: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? null : v),
    z.coerce.number().min(0).nullable().optional()
  ),
  notes: z.string().trim().optional()
});

export const updateStaffSchema = z.object({
  fullName: z.string().trim().min(2).optional(),
  email: z.string().trim().email().toLowerCase().optional(),
  mobile: z.string().trim().min(10).max(15).optional(),
  username: z.string().trim().min(3).max(50).optional().or(z.literal('')).nullable(),
  roleId: z.string().uuid().optional().nullable(),
  designation: z.string().trim().optional().nullable(),
  department: z.string().trim().optional().nullable(),
  joiningDate: z.string().optional().or(z.literal('')).nullable(),
  profileImageUrl: z.string().trim().max(500).optional().or(z.literal('')).nullable(),
  maxExpenseApprovalLimit: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.coerce.number().min(0).nullable().optional()
  ),
  notes: z.string().trim().optional().nullable()
});

export const changeStaffBranchSchema = z.object({
  branchId: z.string().uuid('Valid branch ID is required')
});

export const updateStaffPermissionsSchema = z.object({
  permissionKeys: z.array(z.string()),
  roleId: z.string().uuid().optional().nullable()
});

export const toggleStaffStatusSchema = z.object({
  isActive: z.boolean()
});

export const resetStaffPasswordSchema = z.object({
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
  forcePasswordChange: z.boolean().optional().default(true)
});

export const deleteStaffSchema = z.object({
  reason: z.string().trim().max(300).optional().or(z.literal(''))
});
