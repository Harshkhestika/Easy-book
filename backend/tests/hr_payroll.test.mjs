import assert from 'node:assert/strict';

const API = process.env.EASYBOOKS_API_URL || 'http://localhost:4002/api/v1';

async function req(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function fetchBinary(url, headers) {
  const res = await fetch(url, { headers });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buf };
}

async function runHrPayrollSuite() {
  console.log('=== EasyBooks HR, Attendance, Leave, Holidays, Salary & Payroll E2E Test Suite (Module 13) ===');
  const uniq = Date.now();

  // 1. Setup Company, Owner, Branch A, Branch B, and Warehouse W1
  const ownerReg = await req(`${API}/auth/owner-register`, {
    method: 'POST',
    body: JSON.stringify({
      ownerFullName: 'HR Test Owner',
      companyName: `HR Payroll Corp ${uniq}`,
      email: `hr_owner_${uniq}@example.com`,
      mobile: '9829098765',
      username: `hr_owner_${uniq}`,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessType: 'Retail & Distribution',
      gstin: '27ABCDE1234F1Z5',
      address: 'BKC Financial Plaza',
      state: 'Maharashtra',
      stateCode: '27',
      city: 'Mumbai',
      pinCode: '400051'
    })
  });
  assert.equal(ownerReg.status, 201, ownerReg.text);
  const ownerAuth = { Authorization: `Bearer ${ownerReg.json.accessToken}` };

  const brARes = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'REGULAR',
      name: 'Andheri Branch A',
      address: 'Link Road',
      contactNumber: '9829011001',
      state: 'Maharashtra',
      stateCode: '27',
      city: 'Mumbai',
      pinCode: '400053'
    })
  });
  assert.equal(brARes.status, 201, brARes.text);
  const branchA = brARes.json;

  const brBRes = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'REGULAR',
      name: 'Pune Branch B',
      address: 'MG Road',
      contactNumber: '9829011002',
      state: 'Maharashtra',
      stateCode: '27',
      city: 'Pune',
      pinCode: '411001'
    })
  });
  assert.equal(brBRes.status, 201, brBRes.text);
  const branchB = brBRes.json;

  const whRes = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'WAREHOUSE',
      name: 'Bhiwandi Warehouse',
      address: 'NH-3',
      contactNumber: '9829011003',
      state: 'Maharashtra',
      stateCode: '27',
      city: 'Thane',
      pinCode: '421302'
    })
  });
  assert.equal(whRes.status, 201, whRes.text);
  const warehouse = whRes.json;

  // Create Branch Manager A (with attendance/leave review + branch salary view), Staff A1, Staff A2 (same branch), Manager B
  const mgrARes = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      fullName: 'Karan Manager A',
      email: `mhra_${uniq}@example.com`,
      mobile: '9820088001',
      password: 'Password@123',
      branchIds: [branchA.id],
      permissionKeys: [
        'dashboard.view', 'attendance.view_own', 'attendance.mark',
        'attendance.view_branch', 'attendance.approve', 'attendance.reject', 'attendance.export',
        'leave.apply', 'leave.view_own', 'leave.view_branch', 'leave.approve', 'leave.reject',
        'salary.view_own', 'salary.view_employees'
      ]
    })
  });
  assert.equal(mgrARes.status, 201, mgrARes.text);
  const mgrALogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: mgrARes.json.uid, password: 'Password@123' })
  });
  assert.equal(mgrALogin.status, 200, mgrALogin.text);
  const mgrAAuth = { Authorization: `Bearer ${mgrALogin.json.accessToken}` };

  const mgrBRes = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      fullName: 'Sneha Manager B',
      email: `mhrb_${uniq}@example.com`,
      mobile: '9820088002',
      password: 'Password@123',
      branchIds: [branchB.id],
      permissionKeys: [
        'dashboard.view', 'attendance.view_own', 'attendance.mark',
        'attendance.view_branch', 'attendance.approve', 'attendance.reject',
        'leave.view_branch', 'leave.approve', 'leave.reject', 'salary.view_employees'
      ]
    })
  });
  assert.equal(mgrBRes.status, 201, mgrBRes.text);
  const mgrBLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: mgrBRes.json.uid, password: 'Password@123' })
  });
  assert.equal(mgrBLogin.status, 200, mgrBLogin.text);
  const mgrBAuth = { Authorization: `Bearer ${mgrBLogin.json.accessToken}` };

  const empA1Res = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      fullName: 'Rohan Staff A1',
      email: `empa1_${uniq}@example.com`,
      mobile: '9820088003',
      password: 'Password@123',
      branchIds: [branchA.id]
    })
  });
  assert.equal(empA1Res.status, 201, empA1Res.text);
  const empA1 = empA1Res.json;
  const empA1Login = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: empA1.uid, password: 'Password@123' })
  });
  assert.equal(empA1Login.status, 200, empA1Login.text);
  const empA1Auth = { Authorization: `Bearer ${empA1Login.json.accessToken}` };

  const empA2Res = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      fullName: 'Neha Staff A2',
      email: `empa2_${uniq}@example.com`,
      mobile: '9820088004',
      password: 'Password@123',
      branchIds: [branchA.id]
    })
  });
  assert.equal(empA2Res.status, 201, empA2Res.text);
  const empA2 = empA2Res.json;
  const empA2Login = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: empA2.uid, password: 'Password@123' })
  });
  assert.equal(empA2Login.status, 200, empA2Login.text);
  const empA2Auth = { Authorization: `Bearer ${empA2Login.json.accessToken}` };

  // -------------------------------------------------------------------------
  // TEST 1: ATTENDANCE SUBMISSION, PENDING STATUS, APPROVALS & SECURITY GUARDS
  // -------------------------------------------------------------------------
  console.log('1) Testing Attendance Submission, Approval Workflow, Duplicate Prevention & Self-Approval Guards...');

  // Set FIXED_30 policy cleanly so monthly calculation formula is deterministic regardless of calendar day count
  const polPut = await req(`${API}/hr/policies/attendance`, {
    method: 'PUT',
    headers: ownerAuth,
    body: JSON.stringify({
      attendanceMode: 'CHECKIN_CHECKOUT',
      salaryCalcBasis: 'FIXED_30',
      fixedPayableDays: 30,
      enableLateArrival: true,
      enableOvertime: true,
      allowCorrectionResubmit: true
    })
  });
  assert.equal(polPut.status, 200, polPut.text);

  // Employee A1 marks attendance -> MUST start as PENDING_APPROVAL
  const attA1Res = await req(`${API}/hr/attendance/mark`, {
    method: 'POST',
    headers: empA1Auth,
    body: JSON.stringify({ attendanceType: 'PRESENT', employeeRemarks: 'On shift at counter 1' })
  });
  assert.equal(attA1Res.status, 201, attA1Res.text);
  const attA1 = attA1Res.json;
  assert.equal(attA1.status, 'PENDING_APPROVAL', 'Employee attendance must NOT auto-approve on submission');

  // Duplicate attendance submission for same date/shift MUST be rejected (409)
  const dupAtt = await req(`${API}/hr/attendance/mark`, {
    method: 'POST',
    headers: empA1Auth,
    body: JSON.stringify({ attendanceType: 'PRESENT' })
  });
  assert.equal(dupAtt.status, 409, 'Duplicate daily attendance must be prevented');

  // Employee A2 submits attendance & stays PENDING_APPROVAL (to test pending attendance never counts toward salary!)
  const attA2Res = await req(`${API}/hr/attendance/mark`, {
    method: 'POST',
    headers: empA2Auth,
    body: JSON.stringify({ attendanceType: 'PRESENT' })
  });
  assert.equal(attA2Res.status, 201, attA2Res.text);
  const attA2 = attA2Res.json;
  assert.equal(attA2.status, 'PENDING_APPROVAL');

  // Manager A submits their own attendance and tries to self-approve -> MUST FAIL 403
  const attMgrRes = await req(`${API}/hr/attendance/mark`, {
    method: 'POST',
    headers: mgrAAuth,
    body: JSON.stringify({ attendanceType: 'PRESENT' })
  });
  assert.equal(attMgrRes.status, 201, attMgrRes.text);
  const selfApproveAtt = await req(`${API}/hr/attendance/${attMgrRes.json.id}/review`, {
    method: 'POST',
    headers: mgrAAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  assert.equal(selfApproveAtt.status, 403, `Expected 403 self-approval block, got ${selfApproveAtt.status}`);

  // Manager B (different branch) tries to approve Branch A employee A1 -> MUST FAIL 403
  const crossBranchAtt = await req(`${API}/hr/attendance/${attA1.id}/review`, {
    method: 'POST',
    headers: mgrBAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  assert.equal(crossBranchAtt.status, 403, `Expected 403 cross-branch attendance approval block, got ${crossBranchAtt.status}`);

  // Manager A approves A1 check-in and verifies check-out works
  const coRes = await req(`${API}/hr/attendance/${attA1.id}/checkout`, {
    method: 'POST',
    headers: empA1Auth,
    body: JSON.stringify({ employeeRemarks: 'End of day checkout' })
  });
  assert.equal(coRes.status, 200, coRes.text);
  assert.ok(coRes.json.checkOutAt);

  // Manager A tries to reject A2 without reason -> MUST FAIL 400; then test Owner approval of A1
  const rejectNoReason = await req(`${API}/hr/attendance/${attA2.id}/review`, {
    method: 'POST',
    headers: mgrAAuth,
    body: JSON.stringify({ action: 'REJECT', reason: '' })
  });
  assert.equal(rejectNoReason.status, 400, 'Rejecting attendance without reason must fail');

  const mgrApproveA1 = await req(`${API}/hr/attendance/${attA1.id}/review`, {
    method: 'POST',
    headers: mgrAAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  assert.equal(mgrApproveA1.status, 200, mgrApproveA1.text);
  assert.equal(mgrApproveA1.json.status, 'APPROVED');

  // Verify approved attendance appears on A1's official attendance calendar
  const calA1 = await req(`${API}/hr/attendance`, { headers: empA1Auth });
  assert.equal(calA1.status, 200, calA1.text);
  const todayCell = calA1.json.calendarDays.find((d) => d.dateKey === attA1.dateKey);
  assert.ok(todayCell && todayCell.records.some((r) => r.status === 'APPROVED'), 'Approved attendance must appear in calendar');

  // -------------------------------------------------------------------------
  // TEST 2: WEEKLY OFFS, HOLIDAYS & LEAVE BALANCES / AUTO-CALENDAR SYNC
  // -------------------------------------------------------------------------
  console.log('2) Testing Weekly Offs, Holidays, Paid/Unpaid Leaves & Auto Calendar Sync...');

  // Branch A gets Sunday off; Warehouse gets Tuesday off (different weekly offs per branch/warehouse!)
  const woBranchA = await req(`${API}/hr/policies/weekly-offs`, {
    method: 'PUT',
    headers: ownerAuth,
    body: JSON.stringify({ branchId: branchA.id, name: 'Branch A Sun Off', offDays: [0], applicableScope: 'REGULAR' })
  });
  assert.equal(woBranchA.status, 200, woBranchA.text);

  const woWh = await req(`${API}/hr/policies/weekly-offs`, {
    method: 'PUT',
    headers: ownerAuth,
    body: JSON.stringify({ branchId: warehouse.id, name: 'Warehouse Tue Off', offDays: [2], applicableScope: 'WAREHOUSE' })
  });
  assert.equal(woWh.status, 200, woWh.text);

  // Pick a guaranteed non-Sunday future date in current month or next year for Holiday + Leave
  const now = new Date();
  const yr = now.getFullYear();
  const mo = now.getMonth() + 1;
  // Find a Monday/Wednesday/Thursday in current month for clean holiday + leave tests (not conflicting with today's attA1)
  const findDayInMonth = (startDay, forbiddenDayKey) => {
    for (let d = startDay; d <= 28; d += 1) {
      const dt = new Date(yr, mo - 1, d);
      if (dt.getDay() === 0) continue; // skip Sunday
      const dk = `${yr}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (dk !== forbiddenDayKey) return dk;
    }
    return `${yr}-${String(mo).padStart(2, '0')}-15`;
  };
  const holDateKey = findDayInMonth(10, attA1.dateKey);
  const paidLeaveKey = findDayInMonth(12, attA1.dateKey) === holDateKey ? findDayInMonth(14, attA1.dateKey) : findDayInMonth(12, attA1.dateKey);
  const unpaidLeaveKey = findDayInMonth(18, attA1.dateKey) === holDateKey || findDayInMonth(18, attA1.dateKey) === paidLeaveKey
    ? findDayInMonth(20, attA1.dateKey)
    : findDayInMonth(18, attA1.dateKey);

  // Owner creates Paid Holiday
  const holRes = await req(`${API}/hr/holidays`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'Founder Annual Day',
      holidayDate: holDateKey,
      holidayType: 'COMPANY',
      isPaid: true,
      locationScope: 'ALL'
    })
  });
  assert.equal(holRes.status, 201, holRes.text);

  // Get Leave Types & initial balances for Employee A1
  const ltRes = await req(`${API}/hr/leave-types`, { headers: empA1Auth });
  assert.equal(ltRes.status, 200, ltRes.text);
  const casualType = ltRes.json.find((t) => t.code === 'CL');
  const unpaidType = ltRes.json.find((t) => t.code === 'LWP');
  assert.ok(casualType && unpaidType);

  const balBeforeRes = await req(`${API}/hr/leave-balances`, { headers: empA1Auth });
  const clBefore = balBeforeRes.json.find((b) => b.leaveType.code === 'CL');
  assert.equal(clBefore.remaining, 12);

  // Employee A1 applies for 1 Paid Casual Leave on paidLeaveKey
  const applyClRes = await req(`${API}/hr/leaves`, {
    method: 'POST',
    headers: empA1Auth,
    body: JSON.stringify({ leaveTypeId: casualType.id, startDate: paidLeaveKey, endDate: paidLeaveKey, reason: 'Family function' })
  });
  assert.equal(applyClRes.status, 201, applyClRes.text);
  assert.equal(Number(applyClRes.json.totalDays), 1);

  // Manager A tries to approve own leave (apply then self-approve) -> MUST FAIL 403
  const mgrLeaveRes = await req(`${API}/hr/leaves`, {
    method: 'POST',
    headers: mgrAAuth,
    body: JSON.stringify({ leaveTypeId: casualType.id, startDate: unpaidLeaveKey, endDate: unpaidLeaveKey, reason: 'Personal' })
  });
  assert.equal(mgrLeaveRes.status, 201, mgrLeaveRes.text);
  const selfApproveLeave = await req(`${API}/hr/leaves/${mgrLeaveRes.json.id}/review`, {
    method: 'POST',
    headers: mgrAAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  assert.equal(selfApproveLeave.status, 403, 'Manager must not approve own leave');

  // Manager A rejects Manager B? Or Owner rejects Mgr A's leave with reason -> verify balance unchanged
  const rejectMgrLeave = await req(`${API}/hr/leaves/${mgrLeaveRes.json.id}/review`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ action: 'REJECT', reason: 'Peak billing week' })
  });
  assert.equal(rejectMgrLeave.status, 200, rejectMgrLeave.text);
  const mgrBalAfterReject = await req(`${API}/hr/leave-balances`, { headers: mgrAAuth });
  assert.equal(mgrBalAfterReject.json.find((b) => b.leaveType.code === 'CL').used, 0, 'Rejected leave must not deduct used leave balance');

  // Manager A approves Employee A1 Paid Leave -> CL used becomes 1, calendar reflects PAID_LEAVE
  const approveCl = await req(`${API}/hr/leaves/${applyClRes.json.id}/review`, {
    method: 'POST',
    headers: mgrAAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  assert.equal(approveCl.status, 200, approveCl.text);

  const balAfterCl = await req(`${API}/hr/leave-balances`, { headers: empA1Auth });
  const clAfter = balAfterCl.json.find((b) => b.leaveType.code === 'CL');
  assert.equal(clAfter.used, 1);
  assert.equal(clAfter.remaining, 11);

  // Employee A1 also applies & gets approved for 1 Unpaid Leave on unpaidLeaveKey
  const applyLwp = await req(`${API}/hr/leaves`, {
    method: 'POST',
    headers: empA1Auth,
    body: JSON.stringify({ leaveTypeId: unpaidType.id, startDate: unpaidLeaveKey, endDate: unpaidLeaveKey, reason: 'Extra day off' })
  });
  assert.equal(applyLwp.status, 201, applyLwp.text);
  const approveLwp = await req(`${API}/hr/leaves/${applyLwp.json.id}/review`, {
    method: 'POST',
    headers: mgrAAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  assert.equal(approveLwp.status, 200, approveLwp.text);

  // -------------------------------------------------------------------------
  // TEST 3: SALARY PROFILES, CONFIDENTIALITY, PAYROLL, ADJUSTMENTS & PAYOUTS
  // -------------------------------------------------------------------------
  console.log('3) Testing Confidential Salary Profiles, Payroll Calculation, Advances, Slips & Payouts...');

  // Security check: Regular Employee A1 CANNOT view another employee's salary (403)
  const unauthSalaryView = await req(`${API}/hr/salaries/${empA2.id}`, { headers: empA1Auth });
  assert.equal(unauthSalaryView.status, 403, `Employee must never access another employee's salary: got ${unauthSalaryView.status}`);

  // Security check: Manager B CANNOT view Branch A employee A1's salary (403)
  const crossSalaryView = await req(`${API}/hr/salaries/${empA1.id}`, { headers: mgrBAuth });
  assert.equal(crossSalaryView.status, 403, `Manager B must not access Branch A salary: got ${crossSalaryView.status}`);

  // Owner sets Employee A1 salary to Monthly Fixed ₹30,000 & Employee A2 salary to ₹30,000
  const salA1Res = await req(`${API}/hr/salaries/${empA1.id}`, {
    method: 'PUT',
    headers: ownerAuth,
    body: JSON.stringify({
      salaryType: 'MONTHLY',
      basicSalary: 20000,
      components: [
        { code: 'HRA', name: 'House Rent Allowance (HRA)', type: 'EARNING', category: 'ALLOWANCE', calcMode: 'FIXED', value: 10000 }
      ],
      paymentMethod: 'BANK_TRANSFER'
    })
  });
  assert.equal(salA1Res.status, 200, salA1Res.text);
  assert.equal(Number(salA1Res.json.grossMonthlySalary), 30000);

  const salA2Res = await req(`${API}/hr/salaries/${empA2.id}`, {
    method: 'PUT',
    headers: ownerAuth,
    body: JSON.stringify({
      salaryType: 'MONTHLY',
      basicSalary: 30000,
      components: [],
      paymentMethod: 'UPI'
    })
  });
  assert.equal(salA2Res.status, 200, salA2Res.text);

  // Record a ₹1,000 Salary Advance for A1 with FULL_NEXT_PAYROLL recovery
  const advRes = await req(`${API}/hr/advances`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      userId: empA1.id,
      amount: 1000,
      reason: 'Medical emergency advance',
      recoveryMethod: 'FULL_NEXT_PAYROLL'
    })
  });
  assert.equal(advRes.status, 201, advRes.text);

  // Preview Payroll -> verify:
  // - A2 has pendingAttendanceCount >= 1 AND presentDays === 0 (pending attendance DOES NOT count toward salary!)
  // - A1 has approved presentDays === 1, paidLeaveDays === 1, unpaidLeaveDays === 1, unpaidLeaveDeduction === 1000 (₹30,000 / 30 * 1), advanceRecovery === 1000!
  const pvRes = await req(`${API}/hr/payroll/preview?month=${mo}&year=${yr}`, { headers: ownerAuth });
  assert.equal(pvRes.status, 200, pvRes.text);

  const pvA1 = pvRes.json.items.find((i) => i.userId === empA1.id);
  const pvA2 = pvRes.json.items.find((i) => i.userId === empA2.id);
  assert.ok(pvA1 && pvA2);
  assert.equal(pvA2.hasPendingApprovals, true, 'Employee A2 pending attendance must flag payroll incomplete');
  assert.equal(pvA2.presentDays, 0, 'Pending attendance MUST NOT count as present day in payroll');
  assert.equal(pvA1.presentDays, 1);
  assert.equal(pvA1.paidLeaveDays, 1);
  assert.equal(pvA1.unpaidLeaveDays, 1);
  assert.equal(pvA1.unpaidLeaveDeduction, 1000, `Expected ₹1000 unpaid leave impact on ₹30,000/30, got ${pvA1.unpaidLeaveDeduction}`);
  assert.equal(pvA1.advanceRecoveryAmount, 1000, 'Expected ₹1000 advance recovery on A1 preview');

  // Compare payable days before/after paid leave check:
  // Approved paidDays for A1 = 1 present + 1 paidLeave + scheduledWeeklyOffs + 1 paidHoliday > A2's payableDays (which has only scheduled offs/holiday, +1000/day difference!)
  assert.equal(pvA1.payableDays - pvA2.payableDays, 2, 'A1 must earn exactly +2 payable days (1 approved Present + 1 approved Paid Leave) over A2 whose pending attendance & unpaid absence add 0');

  // Generate Payroll Run
  const genRes = await req(`${API}/hr/payroll/generate`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ month: mo, year: yr, branchId: branchA.id })
  });
  assert.equal(genRes.status, 201, genRes.text);
  const payroll = genRes.json;
  const itemA1 = payroll.items.find((i) => i.userId === empA1.id);

  // Approve Payroll (requires acknowledgePending when incompleteEmployeesCount > 0)
  const approveBlock = await req(`${API}/hr/payroll/${payroll.id}/transition`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ action: 'APPROVE', acknowledgePending: false })
  });
  assert.equal(approveBlock.status, 400, 'Approving payroll with pending attendance should warn unless acknowledged');

  const approveOk = await req(`${API}/hr/payroll/${payroll.id}/transition`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ action: 'APPROVE', acknowledgePending: true })
  });
  assert.equal(approveOk.status, 200, approveOk.text);
  assert.equal(approveOk.json.status, 'APPROVED');

  // Cannot re-approve already approved payroll silently (400)
  const reApprove = await req(`${API}/hr/payroll/${payroll.id}/transition`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ action: 'SUBMIT_REVIEW' })
  });
  assert.equal(reApprove.status, 400, 'Approved payroll must be locked from silent mutation');

  // Create immutable Payroll Adjustment (+₹500 incentive bonus) preserving original history
  const adjRes = await req(`${API}/hr/payroll/items/${itemA1.id}/adjust`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ adjustmentAmount: 500, reason: 'Customer appreciation bonus' })
  });
  assert.equal(adjRes.status, 201, adjRes.text);
  const revisedNetA1 = Number(adjRes.json.revisedNet);
  assert.equal(revisedNetA1, Number((Number(itemA1.netPayable) + 500).toFixed(2)));

  // Partial salary payout (₹2,000) -> status must become PARTIALLY_PAID, NOT PAID
  const partialPay = await req(`${API}/hr/payroll/payments`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      payrollItemId: itemA1.id,
      amountPaid: 2000,
      paymentMethod: 'UPI',
      transactionRef: `UPI-${uniq}`,
      idempotencyKey: `PAY1-${uniq}`
    })
  });
  assert.equal(partialPay.status, 201, partialPay.text);

  // Verify payroll item & expense accounting recorded cleanly without duplication
  const payrollsAfterPartial = await req(`${API}/hr/payroll?month=${mo}&year=${yr}`, { headers: ownerAuth });
  const pAfter = payrollsAfterPartial.json.find((p) => p.id === payroll.id);
  const itAfter = pAfter.items.find((i) => i.id === itemA1.id);
  assert.equal(itAfter.paymentStatus, 'PARTIALLY_PAID');
  assert.equal(pAfter.status, 'PARTIALLY_PAID');

  const expCheck = await req(`${API}/expenses?branchId=${branchA.id}`, { headers: ownerAuth });
  const salaryExps = expCheck.json.expenses.filter((e) => e.category === 'Staff Salary');
  assert.equal(salaryExps.length, 1, 'Recording one salary payout must create exactly ONE expense voucher, never duplicate');

  // Download Employee A1 Salary Slip PDF -> valid %PDF
  const slipPdf = await fetchBinary(`${API}/hr/salary-slips/${itemA1.id}/pdf`, empA1Auth);
  assert.equal(slipPdf.status, 200);
  assert.equal(slipPdf.buf.slice(0, 4).toString('utf8'), '%PDF');

  // Security check: Employee A2 CANNOT download Employee A1's salary slip (403)
  const unauthSlip = await fetchBinary(`${API}/hr/salary-slips/${itemA1.id}/pdf`, empA2Auth);
  assert.equal(unauthSlip.status, 403, 'Unauthorized employee must not download another employee salary slip');

  // -------------------------------------------------------------------------
  // TEST 4: HR DASHBOARD, REPORTS & EXPORTS (EXCEL, PDF, CSV)
  // -------------------------------------------------------------------------
  console.log('4) Testing HR Dashboard KPIs, Attendance/Salary Reports & Exports...');

  const hrDashOwner = await req(`${API}/hr/dashboard`, { headers: ownerAuth });
  assert.equal(hrDashOwner.status, 200, hrDashOwner.text);
  assert.equal(hrDashOwner.json.kpis.totalEmployees, 4);
  assert.equal(hrDashOwner.json.kpis.totalSalaryPaid, 2000);

  const attReportXlsx = await fetchBinary(`${API}/hr/reports/export/excel?reportGroup=ATTENDANCE&reportType=MONTHLY&month=${mo}&year=${yr}`, mgrAAuth);
  assert.equal(attReportXlsx.status, 200);
  assert.ok(attReportXlsx.buf.length > 500);

  const salReportPdf = await fetchBinary(`${API}/hr/reports/export/pdf?reportGroup=SALARY&reportType=MONTHLY_SALARY&month=${mo}&year=${yr}`, ownerAuth);
  assert.equal(salReportPdf.status, 200);
  assert.equal(salReportPdf.buf.slice(0, 4).toString('utf8'), '%PDF');

  const salReportCsv = await fetchBinary(`${API}/hr/reports/export/csv?reportGroup=SALARY&reportType=PAID_SALARY&month=${mo}&year=${yr}`, ownerAuth);
  assert.equal(salReportCsv.status, 200);

  // Restricted employee cannot access salary reports (403)
  const unauthSalReport = await req(`${API}/hr/reports?reportGroup=SALARY&reportType=MONTHLY_SALARY`, { headers: empA1Auth });
  assert.equal(unauthSalReport.status, 403);

  console.log('ALL_HR_PAYROLL_MODULE_TESTS_PASSED');
}

runHrPayrollSuite().catch((err) => {
  console.error('HR & Payroll suite failed:', err);
  process.exit(1);
});
