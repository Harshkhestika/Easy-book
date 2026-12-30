import express from 'express';
import { authenticate, requireAnyPermission, requireOwner, requirePermission } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { upload } from '../../config/multer.js';
import {
  adjustLeaveBalanceSchema,
  adjustPayrollItemSchema,
  applyLeaveSchema,
  attendancePolicySchema,
  checkoutAttendanceSchema,
  correctionAttendanceSchema,
  createAdvanceSchema,
  generatePayrollSchema,
  holidaySchema,
  leaveTypeSchema,
  recordSalaryPaymentSchema,
  reviewAdvanceSchema,
  reviewAttendanceSchema,
  reviewHolidaySchema,
  reviewLeaveSchema,
  salaryComponentSchema,
  saveSalarySchema,
  submitAttendanceSchema,
  transitionPayrollSchema,
  weeklyOffSchema
} from '../../validators/hr.validator.js';
import * as ctrl from './hr.controller.js';

const router = express.Router();

// HR Dashboard & Reports
router.get('/dashboard', authenticate, ctrl.dashboardSummary);
router.get('/reports', authenticate, requireAnyPermission('attendance.view_branch', 'attendance.export', 'salary.reports', 'salary.view_employees'), ctrl.reports);
router.get('/reports/export/:format', authenticate, requireAnyPermission('attendance.export', 'salary.export', 'reports.export'), ctrl.exportReport);

// HR Settings, Weekly Offs, Holidays, Components
router.get('/policies', authenticate, ctrl.getPolicies);
router.put('/policies/attendance', authenticate, requireAnyPermission('hr.manage_attendance_policy'), validateBody(attendancePolicySchema), ctrl.saveAttendancePolicy);
router.put('/policies/weekly-offs', authenticate, requireAnyPermission('hr.manage_weekly_offs'), validateBody(weeklyOffSchema), ctrl.saveWeeklyOff);
router.put('/policies/salary-components', authenticate, requireAnyPermission('hr.manage_salary_components'), validateBody(salaryComponentSchema), ctrl.saveSalaryComponent);

router.get('/holidays', authenticate, ctrl.listHolidays);
router.post('/holidays', authenticate, requireAnyPermission('hr.manage_holidays'), validateBody(holidaySchema), ctrl.createHoliday);
router.post('/holidays/:id/review', authenticate, requireOwner, validateBody(reviewHolidaySchema), ctrl.reviewHoliday);
router.delete('/holidays/:id', authenticate, requireOwner, ctrl.deleteHoliday);

// Attendance
router.get('/attendance/my-today', authenticate, ctrl.myTodayAttendance);
router.post('/attendance/mark', authenticate, requireAnyPermission('attendance.mark'), validateBody(submitAttendanceSchema), ctrl.submitAttendance);
router.post('/attendance/:id/checkout', authenticate, requireAnyPermission('attendance.mark'), validateBody(checkoutAttendanceSchema), ctrl.checkOutAttendance);
router.post('/attendance/:id/correction', authenticate, requireAnyPermission('attendance.mark'), validateBody(correctionAttendanceSchema), ctrl.submitCorrection);
router.post('/attendance/:id/review', authenticate, requireAnyPermission('attendance.approve', 'attendance.reject', 'attendance.correct'), validateBody(reviewAttendanceSchema), ctrl.reviewAttendance);
router.get('/attendance', authenticate, requireAnyPermission('attendance.view_own', 'attendance.view_branch', 'attendance.approve', 'attendance.export'), ctrl.listAttendance);

// Leave Types, Balances & Requests
router.get('/leave-types', authenticate, ctrl.listLeaveTypes);
router.put('/leave-types', authenticate, requireAnyPermission('leave.manage_policies', 'hr.manage_leave_policies'), validateBody(leaveTypeSchema), ctrl.saveLeaveType);
router.get('/leave-balances', authenticate, requireAnyPermission('leave.view_own', 'leave.view_branch', 'leave.manage_balances'), ctrl.getLeaveBalances);
router.post('/leave-balances/adjust', authenticate, requirePermission('leave.manage_balances'), validateBody(adjustLeaveBalanceSchema), ctrl.adjustLeaveBalance);
router.get('/leaves', authenticate, requireAnyPermission('leave.view_own', 'leave.view_branch', 'leave.approve'), ctrl.listLeaves);
router.post('/leaves', authenticate, requireAnyPermission('leave.apply'), upload.single('document'), validateBody(applyLeaveSchema), ctrl.applyLeave);
router.post('/leaves/:id/review', authenticate, requireAnyPermission('leave.approve', 'leave.reject', 'leave.apply'), validateBody(reviewLeaveSchema), ctrl.reviewLeave);

// Confidential Salary Structures & Advances
router.get('/salaries/me', authenticate, ctrl.mySalary);
router.get('/salaries', authenticate, requireAnyPermission('salary.view_employees', 'payroll.generate', 'salary.reports'), ctrl.listSalaries);
router.get('/salaries/:userId', authenticate, ctrl.employeeSalaryDetail);
router.put('/salaries/:userId', authenticate, requireAnyPermission('salary.create', 'salary.edit'), validateBody(saveSalarySchema), ctrl.saveSalary);

router.get('/advances', authenticate, requireAnyPermission('salary.view_own', 'salary.manage_advances', 'salary.view_employees'), ctrl.listAdvances);
router.post('/advances', authenticate, requireAnyPermission('salary.view_own', 'salary.manage_advances'), validateBody(createAdvanceSchema), ctrl.createAdvance);
router.post('/advances/:id/review', authenticate, requirePermission('salary.manage_advances'), validateBody(reviewAdvanceSchema), ctrl.reviewAdvance);

// Payroll Processing, Adjustments, Slips & Payouts
router.get('/payroll/preview', authenticate, requireAnyPermission('payroll.generate', 'payroll.review', 'payroll.approve'), ctrl.previewPayroll);
router.post('/payroll/generate', authenticate, requireAnyPermission('payroll.generate'), validateBody(generatePayrollSchema), ctrl.generatePayroll);
router.get('/payroll', authenticate, requireAnyPermission('payroll.generate', 'payroll.review', 'payroll.approve', 'salary.reports'), ctrl.listPayrolls);
router.post('/payroll/:id/transition', authenticate, requireAnyPermission('payroll.review', 'payroll.approve'), validateBody(transitionPayrollSchema), ctrl.transitionPayroll);
router.post('/payroll/items/:itemId/adjust', authenticate, requireOwner, validateBody(adjustPayrollItemSchema), ctrl.adjustPayrollItem);
router.post('/payroll/payments', authenticate, requireAnyPermission('salary.record_payment'), validateBody(recordSalaryPaymentSchema), ctrl.recordPayment);
router.get('/salary-slips/:itemId/pdf', authenticate, ctrl.salarySlipPdf);

export default router;
