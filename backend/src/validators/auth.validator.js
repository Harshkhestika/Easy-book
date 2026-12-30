import { z } from 'zod';

export const ownerRegisterSchema = z.object({
  ownerFullName: z.string().trim().min(2, 'Owner full name is required'),
  companyName: z.string().trim().min(2, 'Company name is required'),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  mobile: z.string().trim().min(10, 'Valid mobile number is required').max(15),
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Username can contain letters, numbers, dot, underscore, hyphen'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  confirmPassword: z.string(),
  businessType: z.string().trim().min(2, 'Business type is required'),
  gstin: z.string().trim().optional().or(z.literal('')),
  address: z.string().trim().min(4, 'Company address is required'),
  state: z.string().trim().min(2, 'State is required'),
  stateCode: z.string().trim().min(2).max(2),
  city: z.string().trim().min(2, 'City is required'),
  pinCode: z.string().trim().min(4, 'PIN code is required').max(10)
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword']
});

export const ownerLoginSchema = z.object({
  identifier: z.string().trim().min(2, 'Email, Username, or Owner UID is required'),
  password: z.string().min(1, 'Password is required')
});

export const employeeRegisterSchema = z.object({
  companyCode: z.string().trim().min(4, 'Company ID (e.g. COM-2026-0001) is required').toUpperCase(),
  fullName: z.string().trim().min(2, 'Full name is required'),
  mobile: z.string().trim().min(10, 'Valid mobile number is required').max(15),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  details: z.string().trim().max(500).optional().or(z.literal('')),
  requestedBranchId: z.string().uuid().optional().or(z.literal('')).nullable(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  confirmPassword: z.string()
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword']
});

export const employeeLoginSchema = z.object({
  uid: z.string().trim().min(3, 'Employee UID is required').toUpperCase(),
  password: z.string().min(1, 'Password is required')
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10, 'Refresh token is required')
});

export const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(2, 'Email, Username, or UID is required')
});

export const resetPasswordSchema = z.object({
  identifier: z.string().trim().min(2, 'Email, Username, or UID is required'),
  resetToken: z.string().trim().min(4, 'Reset code/token is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
  confirmPassword: z.string()
}).refine((d) => d.newPassword === d.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword']
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
  confirmPassword: z.string()
}).refine((d) => d.newPassword === d.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword']
});

export const approveRequestSchema = z.object({
  branchId: z.string().uuid('Valid branch ID is required'),
  permissionKeys: z.array(z.string()).optional(),
  forcePasswordChange: z.boolean().optional(),
  designation: z.string().trim().optional(),
  department: z.string().trim().optional()
});

export const rejectRequestSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required')
});

export const firstBranchSchema = z.object({
  name: z.string().trim().min(2, 'Branch name is required'),
  address: z.string().trim().min(4, 'Branch address is required'),
  contactNumber: z.string().trim().min(8, 'Contact number is required'),
  email: z.string().trim().email().optional().or(z.literal('')),
  managerName: z.string().trim().optional().or(z.literal('')),
  gstin: z.string().trim().optional().or(z.literal('')),
  state: z.string().trim().min(2, 'State is required'),
  stateCode: z.string().trim().min(2).max(2),
  city: z.string().trim().min(2, 'City is required'),
  pinCode: z.string().trim().min(4).max(10),
  openingDate: z.string().optional()
});
