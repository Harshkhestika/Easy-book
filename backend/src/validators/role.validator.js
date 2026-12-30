import { z } from 'zod';

export const createRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name is required').max(80),
  description: z.string().trim().max(300).optional().or(z.literal('')).nullable(),
  applicableBranchType: z.enum(['REGULAR', 'WAREHOUSE', 'BOTH']).default('BOTH'),
  isActive: z.boolean().optional().default(true),
  permissionKeys: z.array(z.string().trim()).min(1, 'Select at least one permission for the role')
});

export const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional().or(z.literal('')).nullable(),
  applicableBranchType: z.enum(['REGULAR', 'WAREHOUSE', 'BOTH']).optional(),
  isActive: z.boolean().optional(),
  permissionKeys: z.array(z.string().trim()).min(1, 'At least one permission is required').optional()
});

export const deleteRoleSchema = z.object({
  reassignToRoleId: z.string().uuid().optional().nullable()
});
