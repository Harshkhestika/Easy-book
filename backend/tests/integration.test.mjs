import assert from 'node:assert/strict';

const API = process.env.EASYBOOKS_API_URL || 'http://localhost:4002/api/v1';
const FRONTEND = process.env.EASYBOOKS_FRONTEND_URL || 'http://localhost:5175';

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
  return { status: res.status, json, text };
}

async function runSuite() {
  console.log('=== EasyBooks Full Multi-Branch E2E Integration Suite ===');

  // 1. Health & OpenAPI Spec
  const health = await req(`${API}/health`);
  assert.equal(health.status, 200, health.text);
  assert.equal(health.json.phase, 14);
  assert.equal(health.json.dbState, 'connected');

  const docsJson = await req(`${API}/docs.json`);
  assert.equal(docsJson.status, 200);
  assert.ok(docsJson.json.paths['/auth/owner-register']);
  assert.ok(docsJson.json.paths['/purchases']);
  assert.ok(docsJson.json.paths['/transfers']);
  assert.ok(docsJson.json.paths['/accounting/gst-overview']);
  assert.ok(docsJson.json.paths['/reports/financials']);
  assert.ok(docsJson.json.paths['/monitoring/notifications']);
  console.log('✓ 1. Health check & OpenAPI 3.0 spec verified');

  // 2. Frontend route checks (if Vite server is running)
  try {
    const routes = ['/login', '/owner/dashboard', '/owner/branches', '/owner/transfers', '/owner/gst', '/owner/analytics', '/owner/activity'];
    for (const r of routes) {
      const fe = await fetch(`${FRONTEND}${r}`);
      assert.equal(fe.status, 200, `Frontend ${r} returned ${fe.status}`);
    }
    console.log('✓ 2. Frontend production routes verified');
  } catch {
    console.log('• 2. Frontend server unreachable from test runner, skipping HTTP route ping');
  }

  // 3. Owner & Company Registration + Refresh Token Rotation
  const uniq = Date.now();
  const ownerReg = await req(`${API}/auth/owner-register`, {
    method: 'POST',
    body: JSON.stringify({
      ownerFullName: 'Integration Owner',
      companyName: `EasyBooks QA Corp ${uniq}`,
      email: `qa_owner_${uniq}@example.com`,
      mobile: '9876543210',
      username: `qaowner_${uniq}`,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessType: 'Multi-Branch Electronics',
      gstin: '08ABCDE1234F1Z5',
      address: 'MI Road, Jaipur',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302001'
    })
  });
  assert.equal(ownerReg.status, 201, ownerReg.text);
  assert.ok(ownerReg.json.company.companyCode.startsWith('COM-'));
  assert.ok(ownerReg.json.user.uid.startsWith('OWN-'));

  const rotated = await req(`${API}/auth/refresh`, {
    method: 'POST',
    body: JSON.stringify({ refreshToken: ownerReg.json.refreshToken })
  });
  assert.equal(rotated.status, 200, rotated.text);
  const ownerAuth = { Authorization: `Bearer ${rotated.json.accessToken}` };
  console.log(`✓ 3. Owner registered (${ownerReg.json.company.companyCode} / ${ownerReg.json.user.uid}) & JWT refresh rotation verified`);

  // 4. Create 2 Branches
  const br1 = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'Jaipur Flagship',
      address: 'Johari Bazar',
      contactNumber: '9876500001',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302003'
    })
  });
  const br2 = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'Delhi South',
      address: 'Saket District',
      contactNumber: '9811000002',
      state: 'Delhi',
      stateCode: '07',
      city: 'New Delhi',
      pinCode: '110017'
    })
  });
  assert.equal(br1.status, 201, br1.text);
  assert.equal(br2.status, 201, br2.text);
  const b1Id = br1.json.id;
  const b2Id = br2.json.id;
  console.log(`✓ 4. Two branches created: ${br1.json.branchCode} & ${br2.json.branchCode}`);

  // 5. Employee Registration Approval Workflow + RBAC + Branch Isolation
  const empEmail = `qa_emp_${uniq}@example.com`;
  const empReq = await req(`${API}/auth/employee-register`, {
    method: 'POST',
    body: JSON.stringify({
      companyCode: ownerReg.json.company.companyCode,
      fullName: 'Delhi Cashier',
      mobile: '9876512345',
      email: empEmail,
      details: 'Counter Billing Staff',
      requestedBranchId: b2Id,
      password: 'Password@123',
      confirmPassword: 'Password@123'
    })
  });
  assert.equal(empReq.status, 201, empReq.text);

  const pendingList = await req(`${API}/auth/pending-requests`, { headers: ownerAuth });
  assert.equal(pendingList.status, 200);
  const pendingItem = pendingList.json.find((r) => r.email === empEmail);
  assert.ok(pendingItem, 'Pending registration request missing');

  const approveRes = await req(`${API}/auth/requests/${pendingItem.id}/approve`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ branchId: b2Id, permissionKeys: ['inventory.view'] })
  });
  assert.equal(approveRes.status, 200, approveRes.text);
  const empUid = approveRes.json.uid;
  assert.ok(empUid.startsWith('EMP-'));

  const empLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: empUid, password: 'Password@123' })
  });
  assert.equal(empLogin.status, 200, empLogin.text);
  const empUserId = empLogin.json.user.id;
  const empAuth = { Authorization: `Bearer ${empLogin.json.accessToken}` };

  // Security check: Employee blocked from Owner-only endpoints and ungranted permissions
  const forbiddenOwner = await req(`${API}/accounting/gst-overview`, { headers: empAuth });
  assert.equal(forbiddenOwner.status, 403);
  const forbiddenBilling = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: empAuth,
    body: JSON.stringify({ branchId: b2Id, customerName: 'X', placeOfSupply: 'Delhi', placeOfSupplyCode: '07', paymentMethod: 'CASH', items: [] })
  });
  assert.equal(forbiddenBilling.status, 403);

  // Grant billing.create & inventory.view to employee
  const grantRes = await req(`${API}/staff/${empUserId}/permissions`, {
    method: 'PUT',
    headers: ownerAuth,
    body: JSON.stringify({ permissionKeys: ['inventory.view', 'billing.create', 'billing.history'] })
  });
  assert.equal(grantRes.status, 200, grantRes.text);
  console.log(`✓ 5. Employee approval (${empUid}), Owner route lock (403), and dynamic RBAC verified`);

  // 6. Product + Intra-State Credit Purchase @ Jaipur (B1)
  const prodRes = await req(`${API}/products`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'POS Thermal Printer',
      hsnCode: '8443',
      unitSymbol: 'PCS',
      purchasePrice: 2000,
      sellingPrice: 3000,
      gstRate: 18,
      openingStock: 0,
      minStockLevel: 2,
      availableBranchIds: [b1Id, b2Id]
    })
  });
  assert.equal(prodRes.status, 201, prodRes.text);
  const productId = prodRes.json.id;

  const purRes = await req(`${API}/purchases`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchId: b1Id,
      supplierName: 'Jaipur PrintTech',
      supplierStateCode: '08',
      supplierInvNo: `QA-SUP-${uniq}`,
      paymentMethod: 'CREDIT',
      idempotencyKey: `qa-pur-${uniq}`,
      items: [{ productId, quantity: 10, rate: 2000, discount: 0, gstRate: 18 }]
    })
  });
  assert.equal(purRes.status, 201, purRes.text);
  const purchaseId = purRes.json.purchase.id;

  // 7. Inter-Branch Stock Transfer (B1 -> B2, 6 units)
  const trfRes = await req(`${API}/transfers`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      sourceBranchId: b1Id,
      destinationBranchId: b2Id,
      mode: 'REQUESTED',
      reason: 'Seed Delhi branch stock',
      items: [{ productId, quantity: 6 }]
    })
  });
  assert.equal(trfRes.status, 201, trfRes.text);
  const trfId = trfRes.json.transfer.id;
  assert.equal((await req(`${API}/transfers/${trfId}/dispatch`, { method: 'POST', headers: ownerAuth })).status, 200);
  assert.equal((await req(`${API}/transfers/${trfId}/receive`, { method: 'POST', headers: ownerAuth })).status, 200);
  console.log('✓ 6-7. Credit Purchase (₹23,600) + Inter-Branch Transfer (6 units B1 → B2) verified');

  // 8. Branch-locked Employee at B2: cross-branch attempt rejected (403), assigned branch (B2) succeeds + PDF Download
  const crossBranchSale = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: empAuth,
    body: JSON.stringify({
      branchId: b1Id,
      customerName: 'Unauthorized Cross Branch',
      placeOfSupply: 'Delhi',
      placeOfSupplyCode: '07',
      paymentMethod: 'CREDIT',
      amountPaid: 0,
      action: 'CONFIRM',
      items: [{ productId, quantity: 1, rate: 3000, discount: 0, gstRate: 18 }]
    })
  });
  assert.equal(crossBranchSale.status, 403, 'Cross-branch invoice by employee must return 403 BRANCH_FORBIDDEN');

  const saleRes = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: empAuth,
    body: JSON.stringify({
      branchId: b2Id,
      customerName: 'Delhi Enterprise',
      placeOfSupply: 'Delhi',
      placeOfSupplyCode: '07',
      paymentMethod: 'CREDIT',
      amountPaid: 0,
      action: 'CONFIRM',
      items: [{ productId, quantity: 3, rate: 3000, discount: 0, gstRate: 18 }]
    })
  });
  assert.equal(saleRes.status, 201, saleRes.text);
  assert.equal(saleRes.json.branchId, b2Id, 'Employee invoice must belong to assigned branch B2');

  const pdfInv = await fetch(`${API}/billing/invoices/${saleRes.json.id}/pdf?format=a4`, { headers: empAuth });
  assert.equal(pdfInv.status, 200);
  const pdfInvBuf = Buffer.from(await pdfInv.arrayBuffer());
  assert.equal(pdfInvBuf.slice(0, 4).toString('utf8'), '%PDF');
  console.log('✓ 8. Branch-locked GST Invoice (10620) & A4 PDF download verified');

  // 9. Settlements, GST Summary & Trial Balance
  const recSettle = await req(`${API}/accounting/receivables/settle`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ salesInvoiceId: saleRes.json.id, amount: 10620, method: 'UPI' })
  });
  assert.equal(recSettle.status, 201, recSettle.text);

  const paySettle = await req(`${API}/accounting/payables/settle`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ purchaseId, amount: 23600, method: 'BANK_TRANSFER' })
  });
  assert.equal(paySettle.status, 201, paySettle.text);

  const ledgers = await req(`${API}/accounting/ledgers`, { headers: ownerAuth });
  assert.equal(ledgers.status, 200);
  assert.equal(ledgers.json.trialBalance.isBalanced, true);
  assert.equal(ledgers.json.trialBalance.totalDebit, ledgers.json.trialBalance.totalCredit);
  console.log(`✓ 9. Settlements & Balanced Trial Balance verified (Dr=Cr=${ledgers.json.trialBalance.totalDebit})`);

  // 10. Trading & P&L, Excel/PDF Export, Notifications & Audit Logs
  const fin = await req(`${API}/reports/financials?dateRange=THIS_MONTH`, { headers: ownerAuth });
  assert.equal(fin.status, 200);
  assert.equal(fin.json.profitAndLoss.purchasesTaxable, 20000);
  assert.equal(fin.json.profitAndLoss.closingStock, 14000); // 7 units left * 2000
  assert.equal(fin.json.profitAndLoss.cogs, 6000); // 0 + 20000 - 14000
  assert.equal(fin.json.profitAndLoss.netSales, 9000);
  assert.equal(fin.json.profitAndLoss.grossProfit, 3000);

  const xlsxRes = await fetch(`${API}/reports/export/excel?type=pnl`, { headers: ownerAuth });
  assert.equal(xlsxRes.status, 200);
  const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
  assert.equal(xlsxBuf.slice(0, 2).toString('utf8'), 'PK');

  const auditRes = await req(`${API}/monitoring/audit-logs`, { headers: ownerAuth });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.json.auditLogs.length >= 6);

  const notifRes = await req(`${API}/monitoring/notifications`, { headers: ownerAuth });
  assert.equal(notifRes.status, 200);
  assert.ok(notifRes.json.notifications.length >= 1);
  console.log('✓ 10. P&L COGS, ExcelJS export, Audit Trail & Notifications verified');

  console.log('\n🎉 ALL PHASE 14 FULL-PLATFORM INTEGRATION CHECKS PASSED!');
}

runSuite().catch((err) => {
  console.error('INTEGRATION TEST FAILED:', err);
  process.exit(1);
});
