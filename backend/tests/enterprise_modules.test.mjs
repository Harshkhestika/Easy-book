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

function parseMediaBox(pdfBuf) {
  const str = pdfBuf.toString('latin1');
  const m = str.match(/\/MediaBox\s*\[\s*0\s+0\s+([0-9.]+)\s+([0-9.]+)\s*\]/);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

async function runEnterpriseSuite() {
  console.log('=== EasyBooks Enterprise Modules (Staff/Roles, Idempotency, Pattern PDF, Expenses, Suppliers & Analytics) E2E Suite ===');
  const uniq = Date.now();

  // 1. Register Company + Owner
  const ownerReg = await req(`${API}/auth/owner-register`, {
    method: 'POST',
    body: JSON.stringify({
      ownerFullName: 'Enterprise Test Owner',
      companyName: `Enterprise Test Corp ${uniq}`,
      email: `ent_${uniq}@example.com`,
      mobile: '9829012345',
      username: `ent_owner_${uniq}`,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessType: 'Multi-Branch Distribution',
      gstin: '27ABCDE1234F1Z5',
      address: 'Andheri East Industrial Estate',
      state: 'Maharashtra',
      stateCode: '27',
      city: 'Mumbai',
      pinCode: '400069'
    })
  });
  assert.equal(ownerReg.status, 201, ownerReg.text);
  const ownerAuth = { Authorization: `Bearer ${ownerReg.json.accessToken}` };

  // Set expense approval threshold = 1000 so low expense auto-approves & high expense waits approval
  const companyPatch = await req(`${API}/company`, {
    method: 'PATCH',
    headers: ownerAuth,
    body: JSON.stringify({ expenseApprovalThreshold: 1000 })
  });
  assert.equal(companyPatch.status, 200, companyPatch.text);

  // Create Regular Branch A, Regular Branch B, and Warehouse W1
  const brARes = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'REGULAR',
      name: 'Mumbai West Retail',
      address: 'Bandra Link Road',
      contactNumber: '9829011111',
      state: 'Maharashtra',
      stateCode: '27',
      city: 'Mumbai',
      pinCode: '400050'
    })
  });
  assert.equal(brARes.status, 201, brARes.text);
  const branchA = brARes.json;

  const brBRes = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'REGULAR',
      name: 'Pune Retail Branch',
      address: 'FC Road',
      contactNumber: '9829022222',
      state: 'Maharashtra',
      stateCode: '27',
      city: 'Pune',
      pinCode: '411004'
    })
  });
  assert.equal(brBRes.status, 201, brBRes.text);
  const branchB = brBRes.json;

  const whRes = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'WAREHOUSE',
      name: 'Central Bhiwandi Warehouse',
      address: 'NH-3 Logistics Park',
      contactNumber: '9829033333',
      state: 'Maharashtra',
      stateCode: '27',
      city: 'Thane',
      pinCode: '421302'
    })
  });
  assert.equal(whRes.status, 201, whRes.text);
  const warehouse = whRes.json;

  // -------------------------------------------------------------------------
  // MODULE 1: CUSTOM ROLES, STAFF MANAGEMENT & BRANCH MANAGER BOUNDARIES
  // -------------------------------------------------------------------------
  console.log('1) Testing Custom Roles, Staff CRUD, Manager Boundaries & Soft Delete...');

  // Verify 70 permissions catalogue loaded & default system roles listed
  const catRes = await req(`${API}/staff/permissions/catalogue`, { headers: ownerAuth });
  assert.equal(catRes.status, 200, catRes.text);
  assert.ok(catRes.json.length >= 65, `Expected >=65 permissions, got ${catRes.json.length}`);

  const rolesListRes = await req(`${API}/roles`, { headers: ownerAuth });
  assert.equal(rolesListRes.status, 200, rolesListRes.text);
  assert.ok(Array.isArray(rolesListRes.json.roles), 'Expected roles array');
  assert.ok(rolesListRes.json.presets.length >= 4, 'Expected preset role templates');

  // Owner creates custom role "Branch Counter Lead"
  const customRoleRes = await req(`${API}/roles`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: `Branch Counter Lead ${uniq}`,
      description: 'Billing + Expense recording',
      applicableBranchType: 'REGULAR',
      permissionKeys: ['billing.create', 'billing.history', 'inventory.view', 'customer.view', 'expenses.view', 'expenses.create']
    })
  });
  assert.equal(customRoleRes.status, 201, customRoleRes.text);
  const customRole = customRoleRes.json;

  // Duplicate custom role -> clone works
  const dupRoleRes = await req(`${API}/roles/${customRole.id}/duplicate`, { method: 'POST', headers: ownerAuth });
  assert.equal(dupRoleRes.status, 201, dupRoleRes.text);
  const clonedRole = dupRoleRes.json;

  // Owner creates Branch Manager for Branch A with scoped staff management permissions
  const mgrRes = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      fullName: 'Aarav Branch Manager',
      email: `mgr_${uniq}@example.com`,
      mobile: '9820010001',
      username: `mgr_${uniq}`,
      password: 'Password@123',
      branchIds: [branchA.id],
      maxExpenseApprovalLimit: 10000,
      permissionKeys: [
        'staff.view', 'staff.create', 'staff.edit', 'staff.assign_role', 'staff.deactivate',
        'billing.create', 'billing.history', 'inventory.view', 'customer.view', 'billing.print',
        'expenses.view', 'expenses.create', 'expenses.edit', 'expenses.approve'
      ]
    })
  });
  assert.equal(mgrRes.status, 201, mgrRes.text);
  const mgrLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: mgrRes.json.uid, password: 'Password@123' })
  });
  assert.equal(mgrLogin.status, 200, mgrLogin.text);
  const mgrAuth = { Authorization: `Bearer ${mgrLogin.json.accessToken}` };

  // Manager creates Cashier in OWN Branch A -> must succeed (201)
  const cashierRes = await req(`${API}/staff`, {
    method: 'POST',
    headers: mgrAuth,
    body: JSON.stringify({
      fullName: 'Riya Counter Cashier',
      email: `cashier_${uniq}@example.com`,
      mobile: '9820010002',
      username: `cashier_${uniq}`,
      password: 'Password@123',
      branchIds: [branchA.id],
      roleId: customRole.id
    })
  });
  assert.equal(cashierRes.status, 201, cashierRes.text);
  const cashier = cashierRes.json;

  // Manager tries to create staff in OTHER Branch B -> MUST FAIL 403
  const crossBranchStaffRes = await req(`${API}/staff`, {
    method: 'POST',
    headers: mgrAuth,
    body: JSON.stringify({
      fullName: 'Rogue Staff',
      email: `rogue_${uniq}@example.com`,
      mobile: '9820010003',
      password: 'Password@123',
      branchIds: [branchB.id],
      roleId: customRole.id
    })
  });
  assert.equal(crossBranchStaffRes.status, 403, `Expected 403 cross-branch block, got ${crossBranchStaffRes.status}: ${crossBranchStaffRes.text}`);

  // Manager tries to grant Owner-only/higher permission (company.settings / roles.manage) -> MUST FAIL 403
  const escalationRes = await req(`${API}/staff/${cashier.id}/permissions`, {
    method: 'PUT',
    headers: mgrAuth,
    body: JSON.stringify({ permissionKeys: ['billing.create', 'roles.manage', 'company.settings'] })
  });
  assert.equal(escalationRes.status, 403, `Expected 403 privilege escalation block, got ${escalationRes.status}: ${escalationRes.text}`);

  // Owner updates customRole permissions -> verify active assigned staff syncs immediately
  const updRoleRes = await req(`${API}/roles/${customRole.id}`, {
    method: 'PATCH',
    headers: ownerAuth,
    body: JSON.stringify({
      permissionKeys: ['billing.create', 'billing.history', 'inventory.view', 'customer.view', 'expenses.view', 'expenses.create', 'billing.print']
    })
  });
  assert.equal(updRoleRes.status, 200, updRoleRes.text);

  const cashierDetailAfterRoleSync = await req(`${API}/staff/${cashier.id}`, { headers: ownerAuth });
  assert.equal(cashierDetailAfterRoleSync.status, 200, cashierDetailAfterRoleSync.text);
  const syncedKeys = cashierDetailAfterRoleSync.json.staff.permissions || [];
  assert.ok(syncedKeys.includes('billing.print'), 'Expected role edit to immediately sync billing.print to assigned staff');

  // Cannot delete role while active staff remain assigned without reassignToRoleId -> 409; with reassignToRoleId -> 200
  const delRoleConflict = await req(`${API}/roles/${customRole.id}`, { method: 'DELETE', headers: ownerAuth });
  assert.equal(delRoleConflict.status, 409, delRoleConflict.text);
  const delRoleReassign = await req(`${API}/roles/${customRole.id}?reassignToRoleId=${clonedRole.id}`, { method: 'DELETE', headers: ownerAuth });
  assert.equal(delRoleReassign.status, 200, delRoleReassign.text);

  // Create Warehouse Staff with inline custom role creation
  const whStaffRes = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      fullName: 'Vikram Warehouse Supervisor',
      email: `whstaff_${uniq}@example.com`,
      mobile: '9820010004',
      username: `wh_${uniq}`,
      password: 'Password@123',
      branchIds: [warehouse.id],
      newRole: {
        name: `WH Stock & Expense Lead ${uniq}`,
        description: 'Inline role test',
        applicableBranchType: 'WAREHOUSE',
        permissionKeys: [
          'warehouse.view', 'stock.inward', 'warehouse.dispatch',
          'supplier.view', 'supplier.create', 'supplier.history', 'supplier.export',
          'purchase.view', 'purchase.create', 'inventory.view', 'inventory.history',
          'expenses.view', 'expenses.create', 'expenses.export'
        ]
      }
    })
  });
  assert.equal(whStaffRes.status, 201, whStaffRes.text);
  const whStaffLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: whStaffRes.json.uid, password: 'Password@123' })
  });
  assert.equal(whStaffLogin.status, 200, whStaffLogin.text);
  const whAuth = { Authorization: `Bearer ${whStaffLogin.json.accessToken}` };

  // Create Branch B employee for cross-branch expense isolation test
  const brBStaffRes = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      fullName: 'Pune Cashier',
      email: `pune_${uniq}@example.com`,
      mobile: '9820010005',
      password: 'Password@123',
      branchIds: [branchB.id],
      roleId: clonedRole.id
    })
  });
  assert.equal(brBStaffRes.status, 201, brBStaffRes.text);
  const brBLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: brBStaffRes.json.uid, password: 'Password@123' })
  });
  assert.equal(brBLogin.status, 200, brBLogin.text);
  const brBAuth = { Authorization: `Bearer ${brBLogin.json.accessToken}` };

  // Cashier logs in for billing tests
  const cashierLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: cashier.uid, password: 'Password@123' })
  });
  assert.equal(cashierLogin.status, 200, cashierLogin.text);
  const cashierAuth = { Authorization: `Bearer ${cashierLogin.json.accessToken}` };

  // -------------------------------------------------------------------------
  // MODULE 2 & PATTERN INVOICE: BILLING IDEMPOTENCY & PATTERN A4 PDF
  // -------------------------------------------------------------------------
  console.log('2) Testing Pattern A4 Invoice PDF & Billing Idempotency...');

  const prod1Res = await req(`${API}/products`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'Ergonomic Office Chair',
      sku: `CHAIR-${uniq}`,
      hsnCode: '94013000',
      categoryName: 'Furniture',
      unit: 'NOS',
      purchasePrice: 3000,
      sellingPrice: 5000,
      gstRate: 18,
      minStockLevel: 5,
      branchId: branchA.id,
      openingStock: 20
    })
  });
  assert.equal(prod1Res.status, 201, prod1Res.text);
  const product1 = prod1Res.json;

  // Legacy unattributed product (opening stock without supplier) for fallback test in Module 4
  const prodLegacyRes = await req(`${API}/products`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'Legacy Opening Wire',
      sku: `LEG-${uniq}`,
      hsnCode: '854411',
      categoryName: 'Electricals',
      unit: 'PCS',
      purchasePrice: 50,
      sellingPrice: 90,
      gstRate: 18,
      minStockLevel: 2,
      branchId: warehouse.id,
      openingStock: 10
    })
  });
  assert.equal(prodLegacyRes.status, 201, prodLegacyRes.text);
  const productLegacy = prodLegacyRes.json;

  const custRes = await req(`${API}/billing/customers`, {
    method: 'POST',
    headers: cashierAuth,
    body: JSON.stringify({
      name: 'Acme Corporate Buyers',
      mobile: '9820099988',
      address: 'Nariman Point',
      state: 'Maharashtra',
      stateCode: '27'
    })
  });
  assert.equal(custRes.status, 201, custRes.text);
  const customer = custRes.json;

  const billKey = `BILL-IDEMP-${uniq}`;
  const invPayload = {
    branchId: branchA.id,
    customerId: customer.id,
    paymentMethod: 'UPI',
    paidAmount: 11800,
    action: 'CONFIRM',
    idempotencyKey: billKey,
    notes: 'Delivered to corporate reception.',
    items: [{ productId: product1.id, quantity: 2, rate: 5000, discount: 0 }]
  };

  const inv1 = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: cashierAuth,
    body: JSON.stringify(invPayload)
  });
  assert.equal(inv1.status, 201, inv1.text);
  assert.ok(inv1.json.invoiceNo);

  // Repeat same idempotencyKey -> must return 200 duplicate without second invoice or second stock deduction
  const invDup = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: cashierAuth,
    body: JSON.stringify(invPayload)
  });
  assert.equal(invDup.status, 200, invDup.text);
  assert.equal(invDup.json.duplicate, true);
  assert.equal(invDup.json.id, inv1.json.id);

  // Verify stock reduced only once (20 - 2 = 18)
  const invBranchRes = await req(`${API}/inventory?branchId=${branchA.id}`, { headers: ownerAuth });
  assert.equal(invBranchRes.status, 200, invBranchRes.text);
  const invItemA = invBranchRes.json.find((row) => row.productId === product1.id && row.branchId === branchA.id);
  assert.equal(Number(invItemA.quantity), 18, `Expected remaining qty 18 after idempotent retry, got ${invItemA.quantity}`);

  // Pattern Invoice PDF (?format=pattern)
  const patternPdf = await fetchBinary(`${API}/billing/invoices/${inv1.json.id}/pdf?format=pattern`, cashierAuth);
  assert.equal(patternPdf.status, 200);
  assert.equal(patternPdf.buf.slice(0, 4).toString('utf8'), '%PDF');
  const patternBox = parseMediaBox(patternPdf.buf);
  assert.ok(patternBox && patternBox.width > 590 && patternBox.height > 830, `Expected A4 MediaBox, got ${JSON.stringify(patternBox)}`);

  // Soft delete & deactivate Cashier -> login blocked 403, historical invoice remains intact, then restore works!
  const delCashier = await req(`${API}/staff/${cashier.id}`, {
    method: 'DELETE',
    headers: ownerAuth,
    body: JSON.stringify({ reason: 'End of contract test' })
  });
  assert.equal(delCashier.status, 200, delCashier.text);

  const blockedLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: cashier.uid, password: 'Password@123' })
  });
  assert.equal(blockedLogin.status, 403, 'Deleted/deactivated employee login must fail with 403');

  const histInvoiceCheck = await req(`${API}/billing/invoices?branchId=${branchA.id}`, { headers: ownerAuth });
  assert.ok(histInvoiceCheck.json.some((i) => i.id === inv1.json.id), 'Historical invoice must remain intact after soft delete');

  const restoreCashier = await req(`${API}/staff/${cashier.id}/restore`, { method: 'POST', headers: ownerAuth });
  assert.equal(restoreCashier.status, 200, restoreCashier.text);

  // -------------------------------------------------------------------------
  // MODULE 3: DAILY BRANCH & WAREHOUSE EXPENSES + APPROVAL + EXPORTS
  // -------------------------------------------------------------------------
  console.log('3) Testing Daily Branch/Warehouse Expenses, Approvals & Exports...');

  const expCatsRes = await req(`${API}/expenses/categories`, { headers: mgrAuth });
  assert.equal(expCatsRes.status, 200, expCatsRes.text);
  assert.ok(expCatsRes.json.length >= 13, 'Expected >= 13 seeded expense categories');

  const customCatRes = await req(`${API}/expenses/categories`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ name: `Cold Storage Handling ${uniq}` })
  });
  assert.equal(customCatRes.status, 201, customCatRes.text);

  // Auto-approved expense (below threshold 1000) in Branch A
  const lowExpRes = await req(`${API}/expenses`, {
    method: 'POST',
    headers: mgrAuth,
    body: JSON.stringify({
      title: 'Store Cleaning Supplies',
      category: 'Cleaning & Sanitation',
      amount: 450,
      method: 'CASH',
      vendorName: 'CleanCo',
      idempotencyKey: `EXP-LOW-${uniq}`
    })
  });
  assert.equal(lowExpRes.status, 201, lowExpRes.text);
  const lowExp = lowExpRes.json.expense;
  assert.equal(lowExp.status, 'APPROVED');

  // Re-login Cashier after restore so cashierAuth is active, or use Branch A mgr/owner; let's create high expense (>1000) as restored cashier
  const cashierReLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: cashier.uid, password: 'Password@123' })
  });
  assert.equal(cashierReLogin.status, 200, cashierReLogin.text);
  const cashierAuth2 = { Authorization: `Bearer ${cashierReLogin.json.accessToken}` };

  const highExpRes = await req(`${API}/expenses`, {
    method: 'POST',
    headers: cashierAuth2,
    body: JSON.stringify({
      title: 'Annual Shop Signage Repair',
      category: 'Branch Maintenance & Repairs',
      amount: 2500,
      method: 'UPI',
      vendorName: 'Neon Craft',
      idempotencyKey: `EXP-HIGH-${uniq}`
    })
  });
  assert.equal(highExpRes.status, 201, highExpRes.text);
  const highExp = highExpRes.json.expense;
  assert.equal(highExp.status, 'PENDING_APPROVAL', 'Expense above threshold without approve permission should require approval');

  // Branch B staff tries to approve/edit Branch A's expense -> MUST FAIL 403
  const crossExpApprove = await req(`${API}/expenses/${highExp.id}/approve`, {
    method: 'POST',
    headers: brBAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  assert.equal(crossExpApprove.status, 403, `Expected 403 cross-branch expense approval block, got ${crossExpApprove.status}`);

  // Branch A Manager approves Branch A high expense -> APPROVED + ledger voucher created
  const mgrApproveExp = await req(`${API}/expenses/${highExp.id}/approve`, {
    method: 'POST',
    headers: mgrAuth,
    body: JSON.stringify({ action: 'APPROVE', remarks: 'Verified vendor bill' })
  });
  assert.equal(mgrApproveExp.status, 200, mgrApproveExp.text);
  assert.equal(mgrApproveExp.json.status, 'APPROVED');

  // Warehouse employee records warehouse expense
  const whExpRes = await req(`${API}/expenses`, {
    method: 'POST',
    headers: whAuth,
    body: JSON.stringify({
      title: 'Forklift Diesel Refill',
      category: 'Fuel & Diesel',
      amount: 800,
      method: 'CASH',
      idempotencyKey: `EXP-WH-${uniq}`
    })
  });
  assert.equal(whExpRes.status, 201, whExpRes.text);
  assert.equal(whExpRes.json.expense.locationType, 'WAREHOUSE');

  // Cancel low expense -> status CANCELLED (history preserved)
  const cancelExpRes = await req(`${API}/expenses/${lowExp.id}/cancel`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ reason: 'Entered duplicate test bill' })
  });
  assert.equal(cancelExpRes.status, 200, cancelExpRes.text);
  assert.equal(cancelExpRes.json.status, 'CANCELLED');

  // Branch B user listing expenses sees ONLY Branch B (0 expenses, never Branch A or Warehouse)
  const brBExpList = await req(`${API}/expenses`, { headers: brBAuth });
  assert.equal(brBExpList.status, 200, brBExpList.text);
  assert.equal(brBExpList.json.expenses.length, 0, 'Branch B must not see Branch A or Warehouse expenses');

  // Owner Expenses list shows Branch (2500 active approved) + Warehouse (800 approved) = 3300
  const ownerExpList = await req(`${API}/expenses`, { headers: ownerAuth });
  assert.equal(ownerExpList.status, 200, ownerExpList.text);
  assert.equal(ownerExpList.json.summary.totalExpenses, 3300, `Expected approved active expense total 3300, got ${ownerExpList.json.summary.totalExpenses}`);

  // Expense exports (Excel, PDF, CSV)
  const expXlsx = await fetchBinary(`${API}/expenses/export/excel`, ownerAuth);
  assert.equal(expXlsx.status, 200);
  assert.ok(expXlsx.buf.length > 500, 'Expense XLSX buffer empty');
  const expPdf = await fetchBinary(`${API}/expenses/export/pdf`, ownerAuth);
  assert.equal(expPdf.status, 200);
  assert.equal(expPdf.buf.slice(0, 4).toString('utf8'), '%PDF');
  const expCsv = await fetchBinary(`${API}/expenses/export/csv`, ownerAuth);
  assert.equal(expCsv.status, 200);
  assert.ok(expCsv.buf.toString('utf8').includes('Forklift Diesel Refill'));

  // -------------------------------------------------------------------------
  // MODULE 4: SUPPLIER HISTORY, PRODUCT TRACEABILITY & EXPORTS
  // -------------------------------------------------------------------------
  console.log('4) Testing Supplier History, Product Traceability, Legacy Fallback & Exports...');

  const supRes = await req(`${API}/purchases/suppliers`, {
    method: 'POST',
    headers: whAuth,
    body: JSON.stringify({
      name: `Bharat Steel Distributors ${uniq}`,
      contactPerson: 'Suresh Mehta',
      mobile: '9821112233',
      email: `sup_${uniq}@bharatsteel.in`,
      address: 'Kalamboli Steel Market, Navi Mumbai',
      gstin: '27AAACB1234F1Z2',
      state: 'Maharashtra',
      stateCode: '27',
      openingBalance: 1500
    })
  });
  assert.equal(supRes.status, 201, supRes.text);
  const supplier = supRes.json;

  // Record a Warehouse Purchase from Supplier
  const purRes = await req(`${API}/purchases`, {
    method: 'POST',
    headers: whAuth,
    body: JSON.stringify({
      branchId: warehouse.id,
      supplierId: supplier.id,
      supplierInvNo: `BS-${uniq}-01`,
      paymentMethod: 'CREDIT',
      paidAmount: 0,
      items: [
        { productId: product1.id, quantity: 10, rate: 2800, discount: 0 }
      ]
    })
  });
  assert.equal(purRes.status, 201, purRes.text);

  // Also record a Warehouse Supplier Stock Inward directly attributed to Supplier
  const inwardRes = await req(`${API}/inventory/inward`, {
    method: 'POST',
    headers: whAuth,
    body: JSON.stringify({
      branchId: warehouse.id,
      productId: product1.id,
      quantity: 5,
      stockSource: 'SUPPLIER_PURCHASE',
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierInvoiceNo: `BS-INW-${uniq}`,
      unitCost: 2900,
      batchNumber: 'BATCH-2026-A',
      reason: 'Express warehouse restock'
    })
  });
  assert.equal(inwardRes.status, 201, inwardRes.text);

  // Query unified Supplier History
  const supHistRes = await req(`${API}/purchases/supplier-history?supplierId=${supplier.id}`, { headers: whAuth });
  assert.equal(supHistRes.status, 200, supHistRes.text);
  assert.ok(supHistRes.json.items.length >= 2, 'Expected both purchase item and stock inward in supplier history');
  assert.equal(supHistRes.json.summary.totalQuantity, 15);

  // Query Supplier Profile
  const supProfRes = await req(`${API}/purchases/suppliers/${supplier.id}/profile`, { headers: whAuth });
  assert.equal(supProfRes.status, 200, supProfRes.text);
  assert.equal(supProfRes.json.summary.totalQuantitySupplied, 15);
  assert.ok(supProfRes.json.productBreakdown.length === 1);

  // Query Product Traceability for product1 (attributed) and productLegacy (unattributed)
  const p1TraceRes = await req(`${API}/purchases/products/${product1.id}/suppliers`, { headers: ownerAuth });
  assert.equal(p1TraceRes.status, 200, p1TraceRes.text);
  assert.equal(p1TraceRes.json.suppliers.length, 1);
  assert.equal(p1TraceRes.json.suppliers[0].supplierName, supplier.name);

  const legTraceRes = await req(`${API}/purchases/products/${productLegacy.id}/suppliers`, { headers: ownerAuth });
  assert.equal(legTraceRes.status, 200, legTraceRes.text);
  assert.equal(legTraceRes.json.unattributedMessage, 'Supplier information unavailable');

  // Supplier Exports (Excel + PDF across reportTypes)
  for (const rptType of ['ALL_HISTORY', 'SUPPLIER_SUMMARY', 'PRODUCT_TRACEABILITY']) {
    const xRes = await fetchBinary(`${API}/purchases/suppliers/export/excel?reportType=${rptType}`, whAuth);
    assert.equal(xRes.status, 200, `XLSX ${rptType} failed`);
    assert.ok(xRes.buf.length > 500, `XLSX ${rptType} empty`);
    const pRes = await fetchBinary(`${API}/purchases/suppliers/export/pdf?reportType=${rptType}`, whAuth);
    assert.equal(pRes.status, 200, `PDF ${rptType} failed`);
    assert.equal(pRes.buf.slice(0, 4).toString('utf8'), '%PDF');
  }

  // -------------------------------------------------------------------------
  // MODULE 5: OWNER DASHBOARD ANALYTICS INTEGRATION
  // -------------------------------------------------------------------------
  console.log('5) Testing Owner Dashboard Enterprise Analytics...');
  const ovRes = await req(`${API}/analytics/owner-overview?dateRange=THIS_MONTH`, { headers: ownerAuth });
  assert.equal(ovRes.status, 200, ovRes.text);
  assert.ok(ovRes.json.staffAnalytics.totalStaff >= 4, 'Expected >= 4 staff in staffAnalytics');
  assert.ok(ovRes.json.staffAnalytics.customRolesCount >= 2, 'Expected >= 2 custom roles in staffAnalytics');
  assert.equal(ovRes.json.expenseAnalytics.periodTotalExpenses, 3300, 'Expected expenseAnalytics period total 3300');
  assert.equal(ovRes.json.expenseAnalytics.branchTotalExpenses, 2500);
  assert.equal(ovRes.json.expenseAnalytics.warehouseTotalExpenses, 800);
  assert.equal(ovRes.json.supplierAnalytics.totalSuppliers, 1);
  assert.equal(ovRes.json.supplierAnalytics.totalSupplyQty, 15);
  assert.ok(ovRes.json.supplierAnalytics.topSuppliers[0].name === supplier.name);

  console.log('ALL_ENTERPRISE_MODULES_TESTS_PASSED');
}

runEnterpriseSuite().catch((err) => {
  console.error('Enterprise suite failed:', err);
  process.exit(1);
});
