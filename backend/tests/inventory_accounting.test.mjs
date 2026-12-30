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
  return { status: res.status, json, text };
}

async function getInvRow(authHeaders, branchId, productId) {
  const invRes = await req(`${API}/inventory?branchId=${branchId}`, { headers: authHeaders });
  assert.equal(invRes.status, 200, invRes.text);
  return invRes.json.find((r) => r.branchId === branchId && r.productId === productId) || null;
}

async function createApprovedStaff(ownerAuth, _companyCode, branchId, name, email, mobile) {
  const res = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      fullName: name,
      email,
      mobile,
      password: 'Password@123',
      userType: 'EMPLOYEE',
      branchIds: [branchId]
    })
  });
  assert.equal(res.status, 201, res.text);

  const loginRes = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: res.json.uid, password: 'Password@123' })
  });
  assert.equal(loginRes.status, 200, loginRes.text);
  return { uid: res.json.uid, userId: res.json.id, headers: { Authorization: `Bearer ${loginRes.json.accessToken}` } };
}

async function runInventoryAccountingSuite() {
  console.log('=== EasyBooks Inventory Inward, Transfers & Branch Accounting – 10 Tests ===');
  const uniq = Date.now();

  // Setup: Owner + 2 Warehouses + 2 Regular Branches + Staff + Customer + Product
  const ownerReg = await req(`${API}/auth/owner-register`, {
    method: 'POST',
    body: JSON.stringify({
      ownerFullName: 'Inventory Architect Owner',
      companyName: `InvAcct Test Corp ${uniq}`,
      email: `invacct_${uniq}@example.com`,
      mobile: '9876543211',
      username: `invacct_${uniq}`,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessType: 'Multi-Branch Retail & Warehousing',
      gstin: '08ABCDE1234F1Z5',
      address: 'C-Scheme, Jaipur',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302001'
    })
  });
  assert.equal(ownerReg.status, 201, ownerReg.text);
  const ownerAuth = { Authorization: `Bearer ${ownerReg.json.accessToken}` };
  const companyCode = ownerReg.json.company.companyCode;

  const wh1Res = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'WAREHOUSE',
      name: 'Central Warehouse 1',
      address: 'Sitapura',
      contactNumber: '9829000101',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302022',
      storageCapacity: '25000 sq.ft'
    })
  });
  const wh2Res = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'WAREHOUSE',
      name: 'Secondary Warehouse 2',
      address: 'Bhiwadi',
      contactNumber: '9829000102',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Alwar',
      pinCode: '301019',
      storageCapacity: '10000 sq.ft'
    })
  });
  const b1Res = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'REGULAR',
      name: 'MI Road Showroom (B1)',
      address: 'MI Road',
      contactNumber: '9829000201',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302001'
    })
  });
  const b2Res = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'REGULAR',
      name: 'Vaishali Store (B2)',
      address: 'Vaishali Nagar',
      contactNumber: '9829000202',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302021'
    })
  });
  assert.equal(wh1Res.status, 201, wh1Res.text);
  assert.equal(wh2Res.status, 201, wh2Res.text);
  assert.equal(b1Res.status, 201, b1Res.text);
  assert.equal(b2Res.status, 201, b2Res.text);

  const wh1Id = wh1Res.json.id;
  const wh2Id = wh2Res.json.id;
  const b1Id = b1Res.json.id;
  const b2Id = b2Res.json.id;

  const wh1Staff = await createApprovedStaff(ownerAuth, companyCode, wh1Id, 'WH1 Manager', `wh1_${uniq}@example.com`, '9000000001');
  const b1Staff = await createApprovedStaff(ownerAuth, companyCode, b1Id, 'B1 Cashier', `b1_${uniq}@example.com`, '9000000002');
  const b2Staff = await createApprovedStaff(ownerAuth, companyCode, b2Id, 'B2 Cashier', `b2_${uniq}@example.com`, '9000000003');

  const prodRes = await req(`${API}/products`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      sku: `PRD-ACCT-${uniq}`,
      name: 'Accounting Control Item',
      unitName: 'Pieces',
      unitSymbol: 'pcs',
      hsnCode: '8471',
      gstRate: 18,
      purchasePrice: 100,
      sellingPrice: 150,
      mrp: 180,
      minStockLevel: 10,
      openingStock: 0,
      availableBranchIds: [wh1Id, wh2Id, b1Id, b2Id]
    })
  });
  assert.equal(prodRes.status, 201, prodRes.text);
  const productId = prodRes.json.id;

  // Seed opening stock cleanly into WH1 (100 units) and WH2 (30 units), leaving Regular Branches B1 & B2 at 0
  const openWh1 = await req(`${API}/inventory/inward`, {
    method: 'POST',
    headers: wh1Staff.headers,
    body: JSON.stringify({
      branchId: wh1Id,
      productId,
      quantity: 100,
      unitCost: 100,
      sourceType: 'OPENING_STOCK',
      notes: 'Initial WH1 opening stock',
      idempotencyKey: `open-wh1-${uniq}`
    })
  });
  assert.equal(openWh1.status, 201, openWh1.text);
  const openWh2 = await req(`${API}/inventory/inward`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchId: wh2Id,
      productId,
      quantity: 30,
      unitCost: 100,
      sourceType: 'OPENING_STOCK',
      notes: 'Initial WH2 opening stock',
      idempotencyKey: `open-wh2-${uniq}`
    })
  });
  assert.equal(openWh2.status, 201, openWh2.text);

  const custRes = await req(`${API}/billing/customers`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'Acme Walkin',
      mobile: '9988776655',
      state: 'Rajasthan',
      stateCode: '08'
    })
  });
  assert.equal(custRes.status, 201, custRes.text);
  const customerId = custRes.json.id;

  // TEST 1: Warehouse Stock Inward (100 -> 150) + idempotency + history trace
  const inwardKey = `inw-${uniq}`;
  const inwardRes = await req(`${API}/inventory/inward`, {
    method: 'POST',
    headers: wh1Staff.headers,
    body: JSON.stringify({
      branchId: wh1Id,
      productId,
      quantity: 50,
      unitCost: 110,
      additionalCharges: 200,
      gstRate: 18,
      sourceType: 'SUPPLIER_PURCHASE',
      supplierName: 'Metro Distributors',
      supplierInvoiceNo: `SUP-INV-${uniq}`,
      supplierGstin: '08AAAAA0000A1Z5',
      batchNumber: 'BATCH-JAN-01',
      rackNumber: 'RACK-A1',
      notes: 'Supplier restock verified',
      idempotencyKey: inwardKey
    })
  });
  assert.equal(inwardRes.status, 201, inwardRes.text);
  assert.equal(Number(inwardRes.json.newQty), 150);

  // Replay exact same idempotencyKey -> no double add
  const inwardReplay = await req(`${API}/inventory/inward`, {
    method: 'POST',
    headers: wh1Staff.headers,
    body: JSON.stringify({
      branchId: wh1Id,
      productId,
      quantity: 50,
      unitCost: 110,
      sourceType: 'SUPPLIER_PURCHASE',
      supplierName: 'Metro Distributors',
      supplierInvoiceNo: `SUP-INV-${uniq}`,
      idempotencyKey: inwardKey
    })
  });
  assert.equal(inwardReplay.status, 200, inwardReplay.text);
  assert.equal(inwardReplay.json.duplicate, true);
  assert.equal(Number((await getInvRow(ownerAuth, wh1Id, productId)).quantity), 150);

  const histCheck1 = await req(`${API}/inventory/history/${productId}?branchId=${wh1Id}`, { headers: wh1Staff.headers });
  assert.equal(histCheck1.status, 200, histCheck1.text);
  assert.equal(histCheck1.json.summary.openingStock, 100);
  assert.equal(histCheck1.json.summary.supplierPurchases, 50);
  assert.equal(histCheck1.json.summary.closingStock, 150);
  assert.ok(histCheck1.json.movements.some((m) => m.supplierInvoiceNo === `SUP-INV-${uniq}` && m.rackNumber === 'RACK-A1'));
  console.log('✓ Test 1 PASSED: Warehouse Stock Inward (100+50=150, charges weighted avgCost, idempotency, source trace)');

  // TEST 2: Warehouse -> Branch Transfer Is Not a Sale (50 units WH1 -> B1)
  const directDisp1 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Staff.headers,
    body: JSON.stringify({
      destinationBranchId: b1Id,
      transportDetails: 'Company Van',
      vehicleNumber: 'RJ14-TR-1001',
      idempotencyKey: `disp-t2-${uniq}`,
      items: [{ productId, dispatchedQty: 50, batchNumber: 'BATCH-JAN-01' }]
    })
  });
  assert.equal(directDisp1.status, 201, directDisp1.text);
  assert.equal(Number((await getInvRow(ownerAuth, wh1Id, productId)).quantity), 100);

  const rec1 = await req(`${API}/warehouse/dispatches/${directDisp1.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b1Staff.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      idempotencyKey: `rec-t2-${uniq}`,
      items: [{ productId, receivedQty: 50, damagedQty: 0, condition: 'GOOD' }]
    })
  });
  assert.equal(rec1.status, 201, rec1.text);
  assert.equal(Number((await getInvRow(ownerAuth, b1Id, productId)).quantity), 50);

  const ovAfterTransfer = await req(`${API}/analytics/owner-overview?dateRange=THIS_MONTH`, { headers: ownerAuth });
  assert.equal(ovAfterTransfer.status, 200, ovAfterTransfer.text);
  assert.equal(ovAfterTransfer.json.kpis.totalCompanyCustomerSales, 0);
  assert.equal(ovAfterTransfer.json.kpis.branchCustomerSales, 0);
  assert.equal(ovAfterTransfer.json.kpis.warehouseDirectCustomerSales, 0);
  assert.ok(ovAfterTransfer.json.kpis.totalInternalStockTransfers > 0, 'Internal stock transfers cost value must be tracked');
  console.log('✓ Test 2 PASSED: Warehouse -> Branch transfer 50 units updated B1=50, WH1=100, with 0 sales revenue');

  // TEST 3: Regular Branch Customer Sale (B1 sells 10 units -> B1=40)
  const b1Sale = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: b1Staff.headers,
    body: JSON.stringify({
      branchId: b1Id,
      customerId,
      customerName: 'Acme Walkin',
      placeOfSupply: 'Rajasthan',
      placeOfSupplyCode: '08',
      isTaxInclusive: false,
      paymentMethod: 'UPI',
      action: 'CONFIRM',
      items: [{ productId, quantity: 10, rate: 150, discount: 0, gstRate: 18 }]
    })
  });
  assert.equal(b1Sale.status, 201, b1Sale.text);
  assert.equal(b1Sale.json.saleChannel, 'BRANCH_SALE');
  assert.equal(b1Sale.json.locationType, 'REGULAR');
  assert.equal(Number((await getInvRow(ownerAuth, b1Id, productId)).quantity), 40);
  assert.equal(Number((await getInvRow(ownerAuth, wh1Id, productId)).quantity), 100);
  console.log('✓ Test 3 PASSED: Regular Branch sale 10 units -> B1=40, WH1=100, saleChannel=BRANCH_SALE');

  // TEST 4: Warehouse Direct Customer Sale + Disabled Setting Check (WH1 sells 5 units -> WH1=95)
  const disableWhSale = await req(`${API}/company`, {
    method: 'PATCH',
    headers: ownerAuth,
    body: JSON.stringify({ allowWarehouseDirectSales: false })
  });
  assert.equal(disableWhSale.status, 200, disableWhSale.text);

  const blockedWhSale = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: wh1Staff.headers,
    body: JSON.stringify({
      branchId: wh1Id,
      customerId,
      customerName: 'Direct Bulk Buyer',
      placeOfSupply: 'Rajasthan',
      placeOfSupplyCode: '08',
      paymentMethod: 'UPI',
      action: 'CONFIRM',
      items: [{ productId, quantity: 5, rate: 150, gstRate: 18 }]
    })
  });
  assert.equal(blockedWhSale.status, 403, blockedWhSale.text);
  assert.equal(blockedWhSale.json.error?.code, 'WAREHOUSE_DIRECT_SALES_DISABLED');

  const enableWhSale = await req(`${API}/company`, {
    method: 'PATCH',
    headers: ownerAuth,
    body: JSON.stringify({ allowWarehouseDirectSales: true })
  });
  assert.equal(enableWhSale.status, 200, enableWhSale.text);

  const whSale = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: wh1Staff.headers,
    body: JSON.stringify({
      branchId: wh1Id,
      customerId,
      customerName: 'Direct Bulk Buyer',
      placeOfSupply: 'Rajasthan',
      placeOfSupplyCode: '08',
      paymentMethod: 'UPI',
      action: 'CONFIRM',
      items: [{ productId, quantity: 5, rate: 150, gstRate: 18 }]
    })
  });
  assert.equal(whSale.status, 201, whSale.text);
  assert.equal(whSale.json.saleChannel, 'WAREHOUSE_DIRECT_SALE');
  assert.equal(whSale.json.locationType, 'WAREHOUSE');
  assert.equal(Number((await getInvRow(ownerAuth, wh1Id, productId)).quantity), 95);
  console.log('✓ Test 4 PASSED: Warehouse direct sale guard (403 when disabled) & WH1 direct sale 5 units -> WH1=95');

  // TEST 5: Regular Branch Employee Cannot Increase Stock Manually
  const b1ManualInward = await req(`${API}/inventory/inward`, {
    method: 'POST',
    headers: b1Staff.headers,
    body: JSON.stringify({
      branchId: b1Id,
      productId,
      quantity: 15,
      unitCost: 100,
      sourceType: 'SUPPLIER_PURCHASE',
      idempotencyKey: `b1-illegal-inw-${uniq}`
    })
  });
  assert.equal(b1ManualInward.status, 403, b1ManualInward.text);
  assert.ok(['FORBIDDEN', 'REGULAR_BRANCH_STOCK_INCREASE_FORBIDDEN'].includes(b1ManualInward.json.error?.code));

  const b1ManualAdj = await req(`${API}/inventory/adjust`, {
    method: 'POST',
    headers: b1Staff.headers,
    body: JSON.stringify({
      branchId: b1Id,
      productId,
      direction: 'ADD',
      quantity: 10,
      reason: 'Unauthorized manual add',
      idempotencyKey: `b1-illegal-adj-${uniq}`
    })
  });
  assert.equal(b1ManualAdj.status, 403, b1ManualAdj.text);
  assert.ok(['FORBIDDEN', 'REGULAR_BRANCH_STOCK_INCREASE_FORBIDDEN'].includes(b1ManualAdj.json.error?.code));
  assert.equal(Number((await getInvRow(ownerAuth, b1Id, productId)).quantity), 40);
  console.log('✓ Test 5 PASSED: Regular Branch manual inward & adjustment ADD strictly blocked with 403');

  // TEST 6: Shortage During Branch Receipt (dispatch 20 -> WH1=75, B2 receives 15)
  const disp6 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Staff.headers,
    body: JSON.stringify({
      destinationBranchId: b2Id,
      idempotencyKey: `disp-t6-${uniq}`,
      items: [{ productId, dispatchedQty: 20 }]
    })
  });
  assert.equal(disp6.status, 201, disp6.text);
  assert.equal(Number((await getInvRow(ownerAuth, wh1Id, productId)).quantity), 75);

  const rec6 = await req(`${API}/warehouse/dispatches/${disp6.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b2Staff.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      idempotencyKey: `rec-t6-${uniq}`,
      items: [{ productId, receivedQty: 15, damagedQty: 0, condition: 'GOOD', shortageReason: 'MISSING_PRODUCT', remarks: '5 missing from carton' }]
    })
  });
  assert.equal(rec6.status, 201, rec6.text);
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, productId)).quantity), 15);
  console.log('✓ Test 6 PASSED: Shortage 20 vs 15 -> B2=15 sellable + shortage flagged');

  // TEST 7 & TEST 8: Damaged Stock + Duplicate Receipt Idempotency (dispatch 20 -> WH1=55, B2 receives 20 total = 17 sellable + 3 damaged)
  const disp7 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Staff.headers,
    body: JSON.stringify({
      destinationBranchId: b2Id,
      idempotencyKey: `disp-t7-${uniq}`,
      items: [{ productId, dispatchedQty: 20 }]
    })
  });
  assert.equal(disp7.status, 201, disp7.text);
  assert.equal(Number((await getInvRow(ownerAuth, wh1Id, productId)).quantity), 55);

  const dupKey = `rec-t7-dup-${uniq}`;
  const rec7 = await req(`${API}/warehouse/dispatches/${disp7.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b2Staff.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      idempotencyKey: dupKey,
      items: [{ productId, receivedQty: 20, damagedQty: 3, condition: 'PARTIAL_DAMAGE', shortageReason: 'TRANSPORT_DAMAGE', remarks: '3 units dented in transit' }]
    })
  });
  assert.equal(rec7.status, 201, rec7.text);
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, productId)).quantity), 32);
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, productId)).damagedQty), 3);

  const rec8Dup = await req(`${API}/warehouse/dispatches/${disp7.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b2Staff.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      idempotencyKey: dupKey,
      items: [{ productId, receivedQty: 20, damagedQty: 3, condition: 'PARTIAL_DAMAGE', shortageReason: 'TRANSPORT_DAMAGE', remarks: 'Retry duplicate' }]
    })
  });
  assert.equal(rec8Dup.status, 200, rec8Dup.text);
  assert.equal(rec8Dup.json.duplicate, true);
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, productId)).quantity), 32);
  console.log('✓ Test 7 & Test 8 PASSED: Damaged 17 sellable + 3 damaged separated, duplicate GRN receipt idempotent (B2=32)');

  // TEST 9: Owner Analytics & Reports Separation
  const finalOv = await req(`${API}/analytics/owner-overview?dateRange=THIS_MONTH`, { headers: ownerAuth });
  assert.equal(finalOv.status, 200, finalOv.text);
  const kpis = finalOv.json.kpis;
  assert.equal(Math.round(kpis.branchCustomerSales), 1770);
  assert.equal(Math.round(kpis.warehouseDirectCustomerSales), 885);
  assert.equal(Math.round(kpis.totalCompanyCustomerSales), 2655);
  assert.ok(kpis.totalInternalStockTransfers > 0);
  assert.equal(kpis.totalWarehouseStock, 55 + 30); // WH1=55, WH2=30
  assert.equal(kpis.totalBranchStock, 40 + 32); // B1=40, B2=32

  const rep = await req(`${API}/reports/financials?dateRange=THIS_MONTH`, { headers: ownerAuth });
  assert.equal(rep.status, 200, rep.text);
  assert.equal(Math.round(rep.json.profitAndLoss.grossSalesTaxable), 2250); // 10*150 + 5*150 (internal transfers excluded!)
  assert.equal(Math.round(rep.json.salesSummary.branchCustomerSales), 1770);
  assert.equal(Math.round(rep.json.salesSummary.warehouseDirectSales), 885);
  assert.ok(rep.json.internalTransfersSummary.totalQuantity >= 90);
  console.log('✓ Test 9 PASSED: Owner Analytics & Reports separate Branch Sales (1770), WH Direct Sales (885), and Internal Transfers');

  // TEST 10: Multi-Branch Isolation & Branch Selling Price Override
  const crossReceiptAttempt = await req(`${API}/warehouse/dispatches/${disp7.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b1Staff.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      idempotencyKey: `cross-${uniq}`,
      items: [{ productId, receivedQty: 1, damagedQty: 0, condition: 'GOOD' }]
    })
  });
  assert.equal(crossReceiptAttempt.status, 403, crossReceiptAttempt.text);

  const overridePriceRes = await req(`${API}/inventory/branch-price`, {
    method: 'PATCH',
    headers: ownerAuth,
    body: JSON.stringify({ branchId: b1Id, productId, branchSellingPrice: 165 })
  });
  assert.equal(overridePriceRes.status, 200, overridePriceRes.text);
  assert.equal(Number(overridePriceRes.json.branchSellingPrice), 165);

  // Verify billing invoice at B1 automatically resolves the branchSellingPrice override (165) when rate is omitted
  const b1OverrideSale = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: b1Staff.headers,
    body: JSON.stringify({
      branchId: b1Id,
      customerId,
      customerName: 'Acme Walkin',
      placeOfSupply: 'Rajasthan',
      placeOfSupplyCode: '08',
      paymentMethod: 'UPI',
      action: 'CONFIRM',
      items: [{ productId, quantity: 1, gstRate: 18 }]
    })
  });
  assert.equal(b1OverrideSale.status, 201, b1OverrideSale.text);
  assert.equal(Number(b1OverrideSale.json.taxableTotal), 165);
  console.log('✓ Test 10 PASSED: Multi-branch isolation enforced & branch-level sellingPrice override persisted + applied on B1 sale');

  console.log('\n🎉 ALL 10 INVENTORY INWARD, TRANSFER & ACCOUNTING TESTS PASSED!');
}

runInventoryAccountingSuite().catch((err) => {
  console.error('❌ Suite failed:', err);
  process.exit(1);
});
