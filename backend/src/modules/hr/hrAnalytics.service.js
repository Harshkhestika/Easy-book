import dayjs from 'dayjs';
import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { listHolidays } from './hrPolicies.service.js';
import { ensureHrDefaults } from './hr.helpers.js';

export async function getHrDashboardSummary(req, query = {}) {
  await ensureHrDefaults(prisma, req.companyId);
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const canViewSalary = isOwner || perms.has('salary.view_employees') || perms.has('salary.reports') || perms.has('payroll.generate');
  const canViewBranch = isOwner || perms.has('attendance.view_branch') || perms.has('attendance.approve') || perms.has('leave.view_branch') || perms.has('staff.view');

  const todayKey = dayjs().format('YYYY-MM-DD');
  const month = Number(query.month || dayjs().month() + 1);
  const year = Number(query.year || dayjs().year());

  let branchIds = req.scopedBranchIds || [];
  if (isOwner && query.locationType && ['REGULAR', 'WAREHOUSE'].includes(query.locationType)) {
    const filteredBrs = await prisma.branch.findMany({
      where: { companyId: req.companyId, branchType: query.locationType, isActive: true },
      select: { id: true }
    });
    branchIds = filteredBrs.map((b) => b.id);
  }

  const [branches, staff, todayAttendances, pendingAttendanceCount, pendingLeaveCount, holidays, currentSalaries, payrolls] = await Promise.all([
    prisma.branch.findMany({
      where: { companyId: req.companyId, isActive: true, id: { in: branchIds } },
      select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true },
      orderBy: { branchCode: 'asc' }
    }),
    prisma.user.findMany({
      where: {
        companyId: req.companyId,
        isDeleted: false,
        isActive: true,
        userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] },
        ...(canViewBranch ? { branchAssignments: { some: { branchId: { in: branchIds }, isCurrent: true } } } : { id: req.user.id })
      },
      select: {
        id: true,
        uid: true,
        fullName: true,
        role: { select: { name: true } },
        employeeProfile: { select: { designation: true, dateOfBirth: true, joiningDate: true } },
        branchAssignments: {
          where: { isCurrent: true },
          select: { branchId: true, branch: { select: { id: true, branchCode: true, warehouseCode: true, name: true, branchType: true } } }
        }
      }
    }),
    prisma.attendance.findMany({
      where: {
        companyId: req.companyId,
        dateKey: todayKey,
        ...(canViewBranch ? { branchId: { in: branchIds } } : { userId: req.user.id })
      }
    }),
    prisma.attendance.count({
      where: {
        companyId: req.companyId,
        status: { in: ['PENDING_APPROVAL', 'CORRECTION_REQUESTED'] },
        ...(canViewBranch ? { branchId: { in: branchIds } } : { userId: req.user.id })
      }
    }),
    prisma.leaveRequest.count({
      where: {
        companyId: req.companyId,
        status: 'PENDING_APPROVAL',
        ...(canViewBranch ? { branchId: { in: branchIds } } : { userId: req.user.id })
      }
    }),
    listHolidays(req, { year }),
    canViewSalary
      ? prisma.employeeSalary.findMany({
          where: { companyId: req.companyId, isCurrent: true, status: 'ACTIVE', branchId: { in: branchIds } },
          select: { userId: true, branchId: true, grossMonthlySalary: true }
        })
      : Promise.resolve([]),
    canViewSalary
      ? prisma.payroll.findMany({
          where: {
            companyId: req.companyId,
            month,
            year,
            status: { not: 'CANCELLED' },
            ...(!isOwner ? { branchId: { in: branchIds } } : {})
          },
          include: { items: { where: { branchId: { in: branchIds } } } }
        })
      : Promise.resolve([])
  ]);

  const approvedToday = todayAttendances.filter((a) => a.status === 'APPROVED');
  const presentToday = new Set(approvedToday.filter((a) => ['PRESENT', 'HALF_DAY', 'WORK_FROM_HOME', 'OFFICIAL_DUTY'].includes(a.attendanceType)).map((a) => a.userId)).size;
  const onLeaveToday = new Set(approvedToday.filter((a) => ['PAID_LEAVE', 'MEDICAL_LEAVE', 'UNPAID_LEAVE'].includes(a.attendanceType)).map((a) => a.userId)).size;
  const absentToday = new Set(approvedToday.filter((a) => a.attendanceType === 'ABSENT').map((a) => a.userId)).size;

  const upcomingHolidays = holidays
    .filter((h) => h.status === 'APPROVED' && h.dateKey >= todayKey)
    .slice(0, 5);

  const upcomingBirthdays = staff
    .filter((u) => u.employeeProfile?.dateOfBirth)
    .map((u) => {
      const dob = dayjs(u.employeeProfile.dateOfBirth);
      let nextBday = dayjs(`${dayjs().year()}-${dob.format('MM-DD')}`);
      if (nextBday.isBefore(dayjs(), 'day')) nextBday = nextBday.add(1, 'year');
      return {
        userId: u.id,
        uid: u.uid,
        fullName: u.fullName,
        branchName: u.branchAssignments[0]?.branch?.name || '-',
        birthdayDate: nextBday.format('DD MMM'),
        daysAway: nextBday.diff(dayjs().startOf('day'), 'day')
      };
    })
    .filter((b) => b.daysAway <= 30)
    .sort((a, b) => a.daysAway - b.daysAway)
    .slice(0, 6);

  // Salary KPI totals (confidential)
  let totalMonthlySalary = null;
  let totalSalaryPaid = null;
  let pendingSalaryPayments = null;

  if (canViewSalary) {
    const activePayrollItems = payrolls.flatMap((p) => p.items || []);
    const scheduledGross = currentSalaries.reduce((s, sal) => s.plus(sal.grossMonthlySalary), new Decimal(0));
    const payrollNet = activePayrollItems.reduce((s, it) => s.plus(it.netPayable), new Decimal(0));
    const paid = activePayrollItems.reduce((s, it) => s.plus(it.paidAmount), new Decimal(0));
    const pending = activePayrollItems.reduce((s, it) => s.plus(it.balanceDue), new Decimal(0));

    totalMonthlySalary = Number((activePayrollItems.length ? payrollNet : scheduledGross).toFixed(2));
    totalSalaryPaid = Number(paid.toFixed(2));
    pendingSalaryPayments = Number(pending.toFixed(2));
  }

  const branchWiseSummary = branches.map((b) => {
    const bStaff = staff.filter((u) => u.branchAssignments.some((a) => a.branchId === b.id));
    const bPresent = new Set(approvedToday.filter((a) => a.branchId === b.id && ['PRESENT', 'HALF_DAY', 'WORK_FROM_HOME', 'OFFICIAL_DUTY'].includes(a.attendanceType)).map((a) => a.userId)).size;
    const bLeave = new Set(approvedToday.filter((a) => a.branchId === b.id && ['PAID_LEAVE', 'MEDICAL_LEAVE', 'UNPAID_LEAVE'].includes(a.attendanceType)).map((a) => a.userId)).size;
    const bMonthlySal = canViewSalary
      ? Number(currentSalaries.filter((s) => s.branchId === b.id).reduce((sum, s) => sum.plus(s.grossMonthlySalary), new Decimal(0)).toFixed(2))
      : null;

    return {
      branchId: b.id,
      branchCode: b.branchCode,
      warehouseCode: b.warehouseCode,
      branchType: b.branchType,
      name: b.name,
      totalEmployees: bStaff.length,
      presentToday: bPresent,
      onLeaveToday: bLeave,
      monthlySalaryLiability: bMonthlySal
    };
  });

  return {
    scope: { isOwner, canViewSalary, canViewBranch, month, year, todayKey },
    kpis: {
      totalEmployees: staff.length,
      presentToday,
      absentToday,
      onLeaveToday,
      pendingAttendanceApprovals: pendingAttendanceCount,
      pendingLeaveApprovals: pendingLeaveCount,
      totalMonthlySalary,
      totalSalaryPaid,
      pendingSalaryPayments
    },
    upcomingHolidays,
    upcomingBirthdays,
    branchWiseSummary
  };
}

export async function generateHrReportData(req, query = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const perms = new Set(req.permissionKeys || []);
  const reportGroup = query.reportGroup || 'ATTENDANCE'; // ATTENDANCE | SALARY
  const reportType = query.reportType || (reportGroup === 'SALARY' ? 'MONTHLY_SALARY' : 'MONTHLY');

  if (reportGroup === 'SALARY' && !isOwner && !perms.has('salary.reports') && !perms.has('salary.view_employees')) {
    throw new AppError('You do not have permission to access salary reports', 403, 'SALARY_ACCESS_DENIED');
  }
  if (reportGroup === 'ATTENDANCE' && !isOwner && !perms.has('attendance.view_branch') && !perms.has('attendance.export') && !perms.has('attendance.approve')) {
    throw new AppError('You do not have permission to access team attendance reports', 403, 'FORBIDDEN');
  }

  const month = Number(query.month || dayjs().month() + 1);
  const year = Number(query.year || dayjs().year());
  const startKey = query.startDate ? dayjs(query.startDate).format('YYYY-MM-DD') : dayjs(`${year}-${String(month).padStart(2, '0')}-01`).format('YYYY-MM-DD');
  const endKey = query.endDate ? dayjs(query.endDate).format('YYYY-MM-DD') : dayjs(startKey).endOf('month').format('YYYY-MM-DD');

  let branchIds = req.scopedBranchIds || [];
  if (isOwner && query.locationType && ['REGULAR', 'WAREHOUSE'].includes(query.locationType)) {
    const brs = await prisma.branch.findMany({
      where: { companyId: req.companyId, branchType: query.locationType, isActive: true },
      select: { id: true }
    });
    branchIds = brs.map((b) => b.id);
  }

  if (reportGroup === 'ATTENDANCE') {
    const where = {
      companyId: req.companyId,
      branchId: { in: branchIds },
      dateKey: { gte: startKey, lte: endKey },
      ...(query.userId ? { userId: query.userId } : {})
    };
    if (reportType === 'LATE_ARRIVAL') where.isLate = true;
    else if (reportType === 'EARLY_DEPARTURE') where.isEarlyDeparture = true;
    else if (reportType === 'HALF_DAY') where.attendanceType = 'HALF_DAY';
    else if (reportType === 'ABSENCE') where.attendanceType = { in: ['ABSENT', 'UNPAID_LEAVE'] };
    else if (reportType === 'PENDING_APPROVAL') where.status = { in: ['PENDING_APPROVAL', 'CORRECTION_REQUESTED'] };
    else if (reportType === 'DAILY') where.dateKey = query.date ? dayjs(query.date).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD');

    if (reportType === 'LEAVE') {
      const leaves = await prisma.leaveRequest.findMany({
        where: {
          companyId: req.companyId,
          branchId: { in: branchIds },
          startDateKey: { lte: endKey },
          endDateKey: { gte: startKey }
        },
        include: {
          user: { select: { uid: true, fullName: true } },
          branch: { select: { name: true, branchCode: true } },
          leaveType: { select: { name: true, isPaid: true } }
        },
        orderBy: { startDateKey: 'desc' }
      });
      return {
        reportGroup,
        reportType,
        title: `Leave Report (${startKey} to ${endKey})`,
        columns: ['Request #', 'Employee UID', 'Employee', 'Branch', 'Leave Type', 'Paid', 'From', 'To', 'Days', 'Status'],
        rows: leaves.map((l) => [
          l.requestNo, l.employeeUid, l.user?.fullName || '-', l.branch?.name || '-',
          l.leaveType?.name || '-', l.leaveType?.isPaid ? 'Paid' : 'Unpaid',
          l.startDateKey, l.endDateKey, Number(l.totalDays), l.status
        ])
      };
    }

    const attendances = await prisma.attendance.findMany({
      where,
      include: { branch: { select: { name: true, branchCode: true, branchType: true } } },
      orderBy: [{ dateKey: 'desc' }, { employeeUid: 'asc' }]
    });

    if (reportType === 'BRANCH_WISE' || reportType === 'WAREHOUSE_WISE') {
      const targetType = reportType === 'WAREHOUSE_WISE' ? 'WAREHOUSE' : 'REGULAR';
      const byBranch = new Map();
      for (const a of attendances) {
        if (a.branch?.branchType !== targetType) continue;
        const cur = byBranch.get(a.branchId) || { name: a.branch?.name || '-', total: 0, approved: 0, pending: 0, late: 0, hours: 0 };
        cur.total += 1;
        if (a.status === 'APPROVED') cur.approved += 1;
        if (['PENDING_APPROVAL', 'CORRECTION_REQUESTED'].includes(a.status)) cur.pending += 1;
        if (a.isLate) cur.late += 1;
        cur.hours += (a.workingMinutes || 0) / 60;
        byBranch.set(a.branchId, cur);
      }
      return {
        reportGroup,
        reportType,
        title: `${targetType === 'WAREHOUSE' ? 'Warehouse' : 'Branch'}-Wise Attendance Report`,
        columns: ['Location', 'Submissions', 'Approved', 'Pending', 'Late Arrivals', 'Total Hours'],
        rows: Array.from(byBranch.values()).map((r) => [r.name, r.total, r.approved, r.pending, r.late, Number(r.hours.toFixed(2))])
      };
    }

    return {
      reportGroup,
      reportType,
      title: `Attendance Report — ${reportType} (${startKey} to ${endKey})`,
      columns: ['Date', 'Employee UID', 'Employee Name', 'Location', 'Type', 'Check-In', 'Check-Out', 'Hrs', 'Late (m)', 'Status'],
      rows: attendances.map((a) => [
        a.dateKey,
        a.employeeUid,
        a.employeeName,
        a.branch?.name || '-',
        a.attendanceType,
        a.checkInAt ? dayjs(a.checkInAt).format('HH:mm') : '-',
        a.checkOutAt ? dayjs(a.checkOutAt).format('HH:mm') : '-',
        Number(((a.workingMinutes || 0) / 60).toFixed(2)),
        a.lateMinutes || 0,
        a.status
      ])
    };
  }

  // SALARY REPORTS
  if (reportType === 'SALARY_ADVANCE') {
    const advances = await prisma.salaryAdvance.findMany({
      where: { companyId: req.companyId, branchId: { in: branchIds } },
      include: { user: { select: { uid: true, fullName: true } }, branch: { select: { name: true } } },
      orderBy: { advanceDate: 'desc' }
    });
    return {
      reportGroup,
      reportType,
      title: 'Salary Advances Report',
      columns: ['Advance #', 'Employee UID', 'Employee', 'Branch', 'Date', 'Amount', 'Recovered', 'Remaining', 'Status'],
      rows: advances.map((a) => [
        a.advanceNo, a.employeeUid, a.user?.fullName || '-', a.branch?.name || '-',
        dayjs(a.advanceDate).format('YYYY-MM-DD'),
        Number(a.amount), Number(a.recoveredAmount), Number(a.remainingBalance), a.status
      ])
    };
  }

  const payrollItems = await prisma.payrollItem.findMany({
    where: {
      companyId: req.companyId,
      branchId: { in: branchIds },
      payroll: {
        status: { not: 'CANCELLED' },
        ...(query.year ? { year: Number(query.year) } : {}),
        ...(query.month ? { month: Number(query.month) } : {})
      },
      ...(query.userId ? { userId: query.userId } : {}),
      ...(reportType === 'PAID_SALARY' ? { paymentStatus: 'PAID' } : {}),
      ...(reportType === 'PENDING_SALARY' ? { paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] } } : {}),
      ...(reportType === 'WAREHOUSE_SALARY' ? { locationType: 'WAREHOUSE' } : {}),
      ...(reportType === 'BRANCH_SALARY' ? { locationType: 'REGULAR' } : {})
    },
    include: { payroll: { select: { payrollNo: true, month: true, year: true, status: true } } },
    orderBy: [{ payroll: { year: 'desc' } }, { payroll: { month: 'desc' } }, { employeeUid: 'asc' }]
  });

  return {
    reportGroup,
    reportType,
    title: `Salary Report — ${reportType}`,
    columns: ['Payroll #', 'Month/Year', 'UID', 'Employee', 'Location', 'Payable Days', 'Gross', 'Deductions', 'Net Payable', 'Paid', 'Balance', 'Pay Status'],
    rows: payrollItems.map((it) => [
      it.payroll.payrollNo,
      `${it.payroll.month}/${it.payroll.year}`,
      it.employeeUid,
      it.employeeName,
      it.branchName,
      `${Number(it.payableDays)}/${Number(it.totalWorkingDays)}`,
      Number(it.grossEarnings),
      Number(it.totalDeductions),
      Number(it.netPayable),
      Number(it.paidAmount),
      Number(it.balanceDue),
      it.paymentStatus
    ])
  };
}

export async function exportHrReportFile(req, format, query = {}) {
  const report = await generateHrReportData(req, query);
  const safeName = `${report.reportGroup}_${report.reportType}_${dayjs().format('YYYYMMDD')}`;

  if (format === 'csv') {
    const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      report.columns.map(csvEscape).join(','),
      ...report.rows.map((r) => r.map(csvEscape).join(','))
    ];
    return { buffer: Buffer.from(lines.join('\n'), 'utf8'), filename: `${safeName}.csv`, mime: 'text/csv' };
  }

  if (format === 'excel') {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(report.reportGroup);
    ws.addRow([report.title]).font = { bold: true, size: 13 };
    ws.addRow(report.columns).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    });
    for (const r of report.rows) ws.addRow(r);
    ws.columns.forEach((c) => { c.width = 16; });
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      buffer,
      filename: `${safeName}.xlsx`,
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };
  }

  // PDF
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  doc.fontSize(14).font('Helvetica-Bold').fillColor('#0F172A').text(report.title, 30, 30);
  doc.fontSize(8.5).font('Helvetica').fillColor('#64748B').text(`Generated on ${dayjs().format('DD MMM YYYY HH:mm')}`, 30, 48);

  const colWidth = Math.floor((780) / Math.max(1, report.columns.length));
  let y = 68;
  doc.rect(30, y, 780, 20).fill('#2563EB');
  doc.fillColor('#FFFFFF').fontSize(7.5).font('Helvetica-Bold');
  report.columns.forEach((col, idx) => {
    doc.text(String(col), 34 + idx * colWidth, y + 6, { width: colWidth - 6, ellipsis: true });
  });
  y += 22;

  doc.font('Helvetica').fontSize(7.5).fillColor('#1E293B');
  for (const row of report.rows) {
    if (y > 540) {
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 30 });
      y = 36;
    }
    row.forEach((val, idx) => {
      doc.text(String(val ?? ''), 34 + idx * colWidth, y + 3, { width: colWidth - 6, ellipsis: true });
    });
    doc.moveTo(30, y + 16).lineTo(810, y + 16).strokeColor('#E2E8F0').lineWidth(0.4).stroke();
    y += 17;
  }

  doc.end();
  return { buffer: await done, filename: `${safeName}.pdf`, mime: 'application/pdf' };
}
