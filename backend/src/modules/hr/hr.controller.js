import * as hrPolicies from './hrPolicies.service.js';
import * as attendance from './attendance.service.js';
import * as leave from './leave.service.js';
import * as salary from './salary.service.js';
import * as payroll from './payroll.service.js';
import * as hrAnalytics from './hrAnalytics.service.js';

const getMeta = (req) => ({ ipAddress: req.ip, userAgent: req.headers['user-agent'] || null });

// Dashboard & Reports
export const dashboardSummary = async (req, res, next) => {
  try { res.json(await hrAnalytics.getHrDashboardSummary(req, req.query)); } catch (e) { next(e); }
};
export const reports = async (req, res, next) => {
  try { res.json(await hrAnalytics.generateHrReportData(req, req.query)); } catch (e) { next(e); }
};
export const exportReport = async (req, res, next) => {
  try {
    const format = req.params.format || 'excel';
    const { buffer, filename, mime } = await hrAnalytics.exportHrReportFile(req, format, req.query);
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (e) { next(e); }
};

// Policies, Weekly Offs, Holidays, Components
export const getPolicies = async (req, res, next) => {
  try { res.json(await hrPolicies.getHrPoliciesOverview(req)); } catch (e) { next(e); }
};
export const saveAttendancePolicy = async (req, res, next) => {
  try { res.json(await hrPolicies.saveAttendancePolicy(req, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const saveWeeklyOff = async (req, res, next) => {
  try { res.json(await hrPolicies.saveWeeklyOffPolicy(req, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const listHolidays = async (req, res, next) => {
  try { res.json(await hrPolicies.listHolidays(req, req.query)); } catch (e) { next(e); }
};
export const createHoliday = async (req, res, next) => {
  try { res.status(201).json(await hrPolicies.createHoliday(req, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const reviewHoliday = async (req, res, next) => {
  try { res.json(await hrPolicies.reviewHoliday(req, req.params.id, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const deleteHoliday = async (req, res, next) => {
  try { res.json(await hrPolicies.deleteHoliday(req, req.params.id, getMeta(req))); } catch (e) { next(e); }
};
export const saveSalaryComponent = async (req, res, next) => {
  try { res.json(await hrPolicies.upsertSalaryComponent(req, req.body, getMeta(req))); } catch (e) { next(e); }
};

// Attendance
export const myTodayAttendance = async (req, res, next) => {
  try { res.json(await attendance.getMyTodayAttendance(req)); } catch (e) { next(e); }
};
export const submitAttendance = async (req, res, next) => {
  try { res.status(201).json(await attendance.submitDailyAttendance(req, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const checkOutAttendance = async (req, res, next) => {
  try { res.json(await attendance.checkOutAttendance(req, req.params.id, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const submitCorrection = async (req, res, next) => {
  try { res.json(await attendance.submitAttendanceCorrection(req, req.params.id, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const reviewAttendance = async (req, res, next) => {
  try { res.json(await attendance.reviewAttendanceRecord(req, req.params.id, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const listAttendance = async (req, res, next) => {
  try { res.json(await attendance.listAttendanceRecords(req, req.query)); } catch (e) { next(e); }
};

// Leaves
export const listLeaveTypes = async (req, res, next) => {
  try { res.json(await leave.listLeaveTypes(req)); } catch (e) { next(e); }
};
export const saveLeaveType = async (req, res, next) => {
  try { res.json(await leave.saveLeaveType(req, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const getLeaveBalances = async (req, res, next) => {
  try { res.json(await leave.getLeaveBalances(req, req.query)); } catch (e) { next(e); }
};
export const adjustLeaveBalance = async (req, res, next) => {
  try { res.json(await leave.adjustLeaveBalance(req, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const listLeaves = async (req, res, next) => {
  try { res.json(await leave.listLeaveRequests(req, req.query)); } catch (e) { next(e); }
};
export const applyLeave = async (req, res, next) => {
  try { res.status(201).json(await leave.applyForLeave(req, req.body, req.file?.filename || null, getMeta(req))); } catch (e) { next(e); }
};
export const reviewLeave = async (req, res, next) => {
  try { res.json(await leave.reviewLeaveRequest(req, req.params.id, req.body, getMeta(req))); } catch (e) { next(e); }
};

// Salary Profiles & Advances
export const listSalaries = async (req, res, next) => {
  try { res.json(await salary.listEmployeeSalaries(req, req.query)); } catch (e) { next(e); }
};
export const mySalary = async (req, res, next) => {
  try { res.json(await salary.getEmployeeSalaryDetail(req, req.user.id)); } catch (e) { next(e); }
};
export const employeeSalaryDetail = async (req, res, next) => {
  try { res.json(await salary.getEmployeeSalaryDetail(req, req.params.userId)); } catch (e) { next(e); }
};
export const saveSalary = async (req, res, next) => {
  try { res.json(await salary.saveEmployeeSalary(req, req.params.userId, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const listAdvances = async (req, res, next) => {
  try { res.json(await salary.listSalaryAdvances(req, req.query)); } catch (e) { next(e); }
};
export const createAdvance = async (req, res, next) => {
  try { res.status(201).json(await salary.createSalaryAdvance(req, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const reviewAdvance = async (req, res, next) => {
  try { res.json(await salary.reviewSalaryAdvance(req, req.params.id, req.body, getMeta(req))); } catch (e) { next(e); }
};

// Payroll, Adjustments, Slips & Payouts
export const previewPayroll = async (req, res, next) => {
  try { res.json(await payroll.previewPayroll(req, req.query)); } catch (e) { next(e); }
};
export const generatePayroll = async (req, res, next) => {
  try { res.status(201).json(await payroll.generatePayrollRun(req, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const listPayrolls = async (req, res, next) => {
  try { res.json(await payroll.listPayrolls(req, req.query)); } catch (e) { next(e); }
};
export const transitionPayroll = async (req, res, next) => {
  try { res.json(await payroll.transitionPayrollWorkflow(req, req.params.id, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const adjustPayrollItem = async (req, res, next) => {
  try { res.status(201).json(await payroll.adjustApprovedPayrollItem(req, req.params.itemId, req.body, getMeta(req))); } catch (e) { next(e); }
};
export const recordPayment = async (req, res, next) => {
  try {
    const out = await payroll.recordSalaryPayment(req, req.body, getMeta(req));
    res.status(out.duplicate ? 200 : 201).json(out);
  } catch (e) { next(e); }
};
export const salarySlipPdf = async (req, res, next) => {
  try {
    const { buffer, filename } = await payroll.generateSalarySlipPdf(req, req.params.itemId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  } catch (e) { next(e); }
};
