import { z } from 'zod';

const ATTENDANCE_TYPES = [
  'PRESENT', 'HALF_DAY', 'ABSENT', 'WEEKLY_OFF', 'PUBLIC_HOLIDAY',
  'PAID_LEAVE', 'UNPAID_LEAVE', 'MEDICAL_LEAVE', 'WORK_FROM_HOME', 'OFFICIAL_DUTY'
];

export const attendancePolicySchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  attendanceMode: z.enum(['SIMPLE', 'CHECKIN_CHECKOUT']).default('CHECKIN_CHECKOUT'),
  allowMultipleShifts: z.boolean().default(false),
  workStartTime: z.string().regex(/^\d{2}:\d{2}$/).default('09:30'),
  workEndTime: z.string().regex(/^\d{2}:\d{2}$/).default('18:30'),
  graceMinutes: z.coerce.number().int().min(0).max(180).default(15),
  breakMinutes: z.coerce.number().int().min(0).max(240).default(60),
  standardHoursPerDay: z.coerce.number().min(1).max(24).default(8),
  halfDayThresholdHours: z.coerce.number().min(0.5).max(12).default(4),
  enableLateArrival: z.boolean().default(true),
  enableEarlyDeparture: z.boolean().default(true),
  enableOvertime: z.boolean().default(true),
  overtimeMultiplier: z.coerce.number().min(1).max(5).default(1.5),
  enableWfh: z.boolean().default(false),
  enableOfficialDuty: z.boolean().default(true),
  allowCorrectionResubmit: z.boolean().default(true),
  salaryCalcBasis: z.enum(['CALENDAR_DAYS', 'FIXED_30', 'WORKING_DAYS']).default('CALENDAR_DAYS'),
  fixedPayableDays: z.coerce.number().int().min(1).max(31).default(30),
  holidayCompMode: z.enum(['NONE', 'EXTRA_PAY', 'COMP_OFF']).default('EXTRA_PAY'),
  holidayExtraPayMultiplier: z.coerce.number().min(0.5).max(5).default(1),
  alternateApproverUserId: z.string().uuid().optional().nullable(),
  enabledAttendanceTypes: z.array(z.enum(ATTENDANCE_TYPES)).optional()
});

export const weeklyOffSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2).max(100),
  offDays: z.array(z.coerce.number().int().min(0).max(6)),
  alternateSaturdays: z.array(z.coerce.number().int().min(1).max(5)).optional().default([]),
  applicableScope: z.enum(['REGULAR', 'WAREHOUSE', 'BOTH']).default('BOTH'),
  isActive: z.boolean().optional().default(true)
});

export const holidaySchema = z.object({
  name: z.string().trim().min(2).max(120),
  holidayDate: z.string().min(8),
  description: z.string().trim().max(300).optional().or(z.literal('')).nullable(),
  holidayType: z.enum(['PUBLIC', 'FESTIVAL', 'COMPANY', 'LOCAL', 'SPECIAL']).default('PUBLIC'),
  isPaid: z.boolean().default(true),
  isRecurringAnnual: z.boolean().default(false),
  locationScope: z.enum(['ALL', 'REGULAR', 'WAREHOUSE', 'SPECIFIC']).default('ALL'),
  applicableBranchIds: z.array(z.string().uuid()).optional().default([]),
  applicableGroup: z.string().trim().max(100).optional().or(z.literal('')).nullable(),
  requestApprovalOnly: z.boolean().optional()
});

export const reviewHolidaySchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().max(300).optional().or(z.literal(''))
});

export const salaryComponentSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(40),
  type: z.enum(['EARNING', 'DEDUCTION']),
  category: z.enum(['BASIC', 'ALLOWANCE', 'BONUS', 'INCENTIVE', 'STATUTORY', 'RECOVERY', 'OTHER']),
  calcMode: z.enum(['FIXED', 'PERCENT_OF_BASIC', 'PERCENT_OF_GROSS']).default('FIXED'),
  defaultValue: z.coerce.number().min(0).default(0),
  isStatutory: z.boolean().default(false),
  statutoryRule: z.record(z.any()).optional().nullable(),
  isActive: z.boolean().default(true)
});

export const submitAttendanceSchema = z.object({
  attendanceType: z.enum(ATTENDANCE_TYPES).default('PRESENT'),
  employeeRemarks: z.string().trim().max(300).optional().or(z.literal('')).nullable()
});

export const checkoutAttendanceSchema = z.object({
  employeeRemarks: z.string().trim().max(300).optional().or(z.literal('')).nullable()
});

export const correctionAttendanceSchema = z.object({
  attendanceType: z.enum(ATTENDANCE_TYPES).optional(),
  requestedCheckInAt: z.string().optional().nullable(),
  requestedCheckOutAt: z.string().optional().nullable(),
  reason: z.string().trim().min(3, 'Correction reason is required').max(300)
});

export const reviewAttendanceSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'CORRECT', 'CANCEL']),
  attendanceType: z.enum(ATTENDANCE_TYPES).optional(),
  reason: z.string().trim().max(300).optional().or(z.literal(''))
});

export const leaveTypeSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(1).max(20),
  isPaid: z.boolean().default(true),
  annualAllowance: z.coerce.number().min(0).max(365).default(0),
  accrualFrequency: z.enum(['ANNUAL', 'MONTHLY']).default('ANNUAL'),
  monthlyAccrual: z.coerce.number().min(0).max(31).default(0),
  maxConsecutiveDays: z.coerce.number().int().min(1).max(365).optional().nullable(),
  carryForwardAllowed: z.boolean().default(false),
  maxCarryForward: z.coerce.number().min(0).max(365).default(0),
  requiresApproval: z.boolean().default(true),
  requiresDocument: z.boolean().default(false),
  applicableBranchType: z.enum(['REGULAR', 'WAREHOUSE', 'BOTH']).default('BOTH'),
  isActive: z.boolean().default(true)
});

export const adjustLeaveBalanceSchema = z.object({
  userId: z.string().uuid(),
  leaveTypeId: z.string().uuid(),
  year: z.coerce.number().int().min(2020).max(2100).optional(),
  deltaDays: z.coerce.number().min(-365).max(365),
  reason: z.string().trim().min(3, 'Adjustment reason is mandatory').max(300)
});

export const applyLeaveSchema = z.object({
  leaveTypeId: z.string().uuid(),
  startDate: z.string().min(8),
  endDate: z.string().optional(),
  isHalfDay: z.preprocess((v) => v === 'true' || v === true, z.boolean().default(false)),
  halfDaySession: z.enum(['FIRST_HALF', 'SECOND_HALF']).optional().nullable(),
  reason: z.string().trim().min(3, 'Leave reason is required').max(400)
});

export const reviewLeaveSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'CANCEL']),
  reason: z.string().trim().max(300).optional().or(z.literal(''))
});

export const saveSalarySchema = z.object({
  branchId: z.string().uuid().optional(),
  designation: z.string().trim().max(100).optional(),
  salaryType: z.enum(['MONTHLY', 'DAILY', 'HOURLY', 'CUSTOM']).default('MONTHLY'),
  basicSalary: z.coerce.number().min(0),
  dailyRate: z.coerce.number().min(0).optional(),
  hourlyRate: z.coerce.number().min(0).optional(),
  components: z.array(z.object({
    code: z.string(),
    name: z.string(),
    type: z.enum(['EARNING', 'DEDUCTION']),
    category: z.string().optional(),
    calcMode: z.enum(['FIXED', 'PERCENT_OF_BASIC', 'PERCENT_OF_GROSS']).optional(),
    value: z.coerce.number().min(0),
    isStatutory: z.boolean().optional()
  })).default([]),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT']).default('BANK_TRANSFER'),
  effectiveFrom: z.string().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE'),
  notes: z.string().trim().max(300).optional().or(z.literal('')).nullable(),
  bankAccountNo: z.string().trim().max(60).optional().or(z.literal('')).nullable(),
  bankIfsc: z.string().trim().max(30).optional().or(z.literal('')).nullable(),
  bankName: z.string().trim().max(100).optional().or(z.literal('')).nullable(),
  upiId: z.string().trim().max(100).optional().or(z.literal('')).nullable(),
  panNumber: z.string().trim().max(20).optional().or(z.literal('')).nullable(),
  dateOfBirth: z.string().optional().nullable()
});

export const createAdvanceSchema = z.object({
  userId: z.string().uuid().optional(),
  amount: z.coerce.number().positive('Advance amount must be > 0'),
  advanceDate: z.string().optional(),
  reason: z.string().trim().min(3, 'Advance reason is required').max(300),
  recoveryMethod: z.enum(['MONTHLY_INSTALLMENT', 'FULL_NEXT_PAYROLL', 'MANUAL']).default('MONTHLY_INSTALLMENT'),
  recoveryPerMonth: z.coerce.number().min(0).optional(),
  autoApprove: z.boolean().optional()
});

export const reviewAdvanceSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().max(300).optional().or(z.literal(''))
});

export const generatePayrollSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2020).max(2100),
  branchId: z.string().optional().nullable(),
  locationType: z.enum(['REGULAR', 'WAREHOUSE']).optional().nullable(),
  userId: z.string().uuid().optional().nullable(),
  notes: z.string().trim().max(300).optional().or(z.literal('')).nullable()
});

export const transitionPayrollSchema = z.object({
  action: z.enum(['SUBMIT_REVIEW', 'SUBMIT_APPROVAL', 'APPROVE', 'CANCEL']),
  acknowledgePending: z.boolean().optional().default(false),
  reason: z.string().trim().max(300).optional().or(z.literal(''))
});

export const adjustPayrollItemSchema = z.object({
  adjustmentAmount: z.coerce.number().refine((v) => v !== 0, 'Adjustment amount cannot be zero'),
  reason: z.string().trim().min(3, 'Adjustment reason is mandatory').max(300)
});

export const recordSalaryPaymentSchema = z.object({
  payrollItemId: z.string().uuid(),
  amountPaid: z.coerce.number().positive(),
  paymentDate: z.string().optional(),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'OTHER']).default('BANK_TRANSFER'),
  transactionRef: z.string().trim().max(120).optional().or(z.literal('')).nullable(),
  remarks: z.string().trim().max(300).optional().or(z.literal('')).nullable(),
  idempotencyKey: z.string().trim().min(6).max(120).optional().nullable()
});
