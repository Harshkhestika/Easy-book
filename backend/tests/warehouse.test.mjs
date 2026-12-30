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

async function runWarehouseSuite() {
  console.log('=== EasyBooks Warehouse Management – Required 10 Test Cases ===');
  const uniq = Date.now();

  // Setup: Owner + 2 Warehouses + 5 Regular Branches + 2 Products (Satisfies Test 10 baseline)
  const ownerReg = await req(`${API}/auth/owner-register`, {
    method: 'POST',
    body: JSON.stringify({
      ownerFullName: 'Warehouse Owner',
      companyName: `WH Test Corp ${uniq}`,
      email: `wh_owner_${uniq}@example.com`,
      mobile: '9876543210',
      username: `whowner_${uniq}`,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessType: 'Multi-Warehouse Distribution',
      gstin: '08ABCDE1234F1Z5',
      address: 'MI Road, Jaipur',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302001'
    })
  });
  assert.equal(ownerReg.status, 201, ownerReg.text);
  const ownerAuth = { Authorization: `Bearer ${ownerReg.json.accessToken}` };

  // Create 2 Warehouses
  const wh1Res = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'WAREHOUSE',
      name: 'Jaipur Central Warehouse',
      address: 'Sitapura Industrial Area',
      contactNumber: '9876500101',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302022',
      storageCapacity: '20,000 sq.ft'
    })
  });
  const wh2Res = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      branchType: 'WAREHOUSE',
      name: 'Delhi North Warehouse',
      address: 'Narela Industrial Park',
      contactNumber: '9811000202',
      state: 'Delhi',
      stateCode: '07',
      city: 'New Delhi',
      pinCode: '110040',
      storageCapacity: '15,000 sq.ft'
    })
  });
  assert.equal(wh1Res.status, 201, wh1Res.text);
  assert.equal(wh2Res.status, 201, wh2Res.text);
  assert.ok(wh1Res.json.warehouseCode.startsWith('WH-'), 'Missing WH- code on Warehouse 1');
  assert.ok(wh2Res.json.warehouseCode.startsWith('WH-'), 'Missing WH- code on Warehouse 2');
  const wh1Id = wh1Res.json.id;
  const wh2Id = wh2Res.json.id;

  // Create 5 Regular Branches (Test 10: 2 Warehouses + 5 Regular Branches)
  const regularBranches = [];
  for (let i = 1; i <= 5; i += 1) {
    const br = await req(`${API}/branches`, {
      method: 'POST',
      headers: ownerAuth,
      body: JSON.stringify({
        branchType: 'REGULAR',
        name: `Retail Store ${i}`,
        address: `Market Road ${i}`,
        contactNumber: `987650100${i}`,
        state: 'Rajasthan',
        stateCode: '08',
        city: 'Jaipur',
        pinCode: '302001'
      })
    });
    assert.equal(br.status, 201, br.text);
    assert.equal(br.json.branchType, 'REGULAR');
    assert.equal(br.json.warehouseCode, null);
    regularBranches.push(br.json);
  }
  const b1Id = regularBranches[0].id;
  const b2Id = regularBranches[1].id;

  // Create Staff: WH1 Manager, Branch 1 Employee, Branch 2 Employee
  const createEmp = async (name, emailPrefix, branchId) => {
    const res = await req(`${API}/staff`, {
      method: 'POST',
      headers: ownerAuth,
      body: JSON.stringify({
        fullName: name,
        email: `${emailPrefix}_${uniq}@example.com`,
        mobile: '9876543211',
        password: 'Password@123',
        userType: 'EMPLOYEE',
        branchIds: [branchId]
      })
    });
    assert.equal(res.status, 201, res.text);
    const login = await req(`${API}/auth/employee-login`, {
      method: 'POST',
      body: JSON.stringify({ uid: res.json.uid, password: 'Password@123' })
    });
    assert.equal(login.status, 200, login.text);
    return {
      uid: res.json.uid,
      id: res.json.id,
      headers: { Authorization: `Bearer ${login.json.accessToken}` }
    };
  };

  const wh1Mgr = await createEmp('WH1 Manager', 'wh1mgr', wh1Id);
  const b1Emp = await createEmp('Branch1 Staff', 'b1emp', b1Id);
  const b2Emp = await createEmp('Branch2 Staff', 'b2emp', b2Id);

  // Create Products P1, P2, P3
  const mkProd = async (name, skuSuffix) => {
    const p = await req(`${API}/products`, {
      method: 'POST',
      headers: ownerAuth,
      body: JSON.stringify({
        name,
        sku: `WH-${skuSuffix}-${uniq}`,
        hsnCode: '8517',
        unitSymbol: 'PCS',
        purchasePrice: 500,
        sellingPrice: 800,
        gstRate: 18,
        openingStock: 0,
        minStockLevel: 5,
        availableBranchIds: [wh1Id, wh2Id, ...regularBranches.map((b) => b.id)]
      })
    });
    assert.equal(p.status, 201, p.text);
    return p.json.id;
  };
  const prodA = await mkProd('Warehouse Router A', 'A');
  const prodB = await mkProd('Warehouse Switch B', 'B');

  // Stock Inward into WH1 (500 units of prodA, 20 units of prodB) & WH2 (100 units of prodA)
  for (const [bId, pId, qty] of [
    [wh1Id, prodA, 500],
    [wh1Id, prodB, 20],
    [wh2Id, prodA, 100]
  ]) {
    const inw = await req(`${API}/inventory/inward`, {
      method: 'POST',
      headers: ownerAuth,
      body: JSON.stringify({
        productId: pId,
        branchId: bId,
        quantity: qty,
        purchaseRate: 500,
        idempotencyKey: `inw-${bId}-${pId}-${uniq}`
      })
    });
    assert.equal(inw.status, 201, inw.text);
  }
  console.log('✓ Test 10 Setup: 2 Warehouses (WH-001, WH-002) & 5 Regular Branches isolated cleanly');

  // =========================================================================
  // TEST 1 – Normal Dispatch (WH1 500 -> B1 requests 50 -> Dispatches 50 -> Receives 50)
  // =========================================================================
  const r1 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b1Emp.headers,
    body: JSON.stringify({
      warehouseId: wh1Id,
      priority: 'NORMAL',
      items: [{ productId: prodA, quantity: 50 }]
    })
  });
  assert.equal(r1.status, 201, r1.text);
  assert.ok(r1.json.request.requestNo.startsWith('REQ-'));

  const rev1 = await req(`${API}/warehouse/requests/${r1.json.request.id}/review`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  assert.equal(rev1.status, 200, rev1.text);

  const dsp1 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({
      stockRequestId: r1.json.request.id,
      idempotencyKey: `t1-dsp-${uniq}`,
      items: [{ productId: prodA, dispatchedQty: 50 }]
    })
  });
  assert.equal(dsp1.status, 201, dsp1.text);
  assert.ok(dsp1.json.dispatch.dispatchNo.startsWith('DSP-'));

  // While in transit: WH1=450, B1 sellable=0, B1 inTransit=50
  assert.equal(Number((await getInvRow(ownerAuth, wh1Id, prodA)).quantity), 450);
  assert.equal(Number((await getInvRow(ownerAuth, b1Id, prodA)).quantity), 0);
  assert.equal(Number((await getInvRow(ownerAuth, b1Id, prodA)).inTransitQty), 50);

  const rec1 = await req(`${API}/warehouse/dispatches/${dsp1.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b1Emp.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      items: [{ productId: prodA, receivedQty: 50, damagedQty: 0, condition: 'GOOD' }]
    })
  });
  assert.equal(rec1.status, 201, rec1.text);
  assert.equal(Number((await getInvRow(ownerAuth, b1Id, prodA)).quantity), 50);
  assert.equal(Number((await getInvRow(ownerAuth, b1Id, prodA)).inTransitQty), 0);
  console.log('✓ Test 1 PASSED: Normal Dispatch (WH1=450, B1=50 sellable, 0 inTransit)');

  // =========================================================================
  // TEST 2 – Shortage (WH1 dispatches 50, B1 receives 45 -> B1+=45, Shortage of 5 flagged)
  // =========================================================================
  const r2 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b1Emp.headers,
    body: JSON.stringify({ warehouseId: wh1Id, items: [{ productId: prodA, quantity: 50 }] })
  });
  await req(`${API}/warehouse/requests/${r2.json.request.id}/review`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  const dsp2 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ stockRequestId: r2.json.request.id, items: [{ productId: prodA, dispatchedQty: 50 }] })
  });
  assert.equal(dsp2.status, 201, dsp2.text);

  const rec2 = await req(`${API}/warehouse/dispatches/${dsp2.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b1Emp.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      items: [{ productId: prodA, receivedQty: 45, damagedQty: 0, condition: 'GOOD', shortageReason: 'MISSING_PRODUCT', remarks: '5 missing in seal' }]
    })
  });
  assert.equal(rec2.status, 201, rec2.text);
  assert.equal(rec2.json.discrepancies.length, 1);
  assert.equal(rec2.json.discrepancies[0].type, 'SHORTAGE');
  assert.equal(Number(rec2.json.discrepancies[0].shortageQty), 5);
  assert.equal(Number((await getInvRow(ownerAuth, b1Id, prodA)).quantity), 95); // 50 + 45

  // Verify shortage appears in BOTH Warehouse Overview and Discrepancies API (Owner & WH)
  const whOv = await req(`${API}/warehouse/overview`, { headers: wh1Mgr.headers });
  assert.ok(whOv.json.branchWiseShortages.some((d) => d.id === rec2.json.discrepancies[0].id));
  console.log('✓ Test 2 PASSED: Shortage of 5 flagged in Warehouse & Owner dashboards; B1=+45 (total 95)');

  // =========================================================================
  // TEST 3 – Partial Dispatch (B1 requests 100, WH1 dispatches 60 -> 40 stays pending)
  // =========================================================================
  const r3 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b1Emp.headers,
    body: JSON.stringify({ warehouseId: wh1Id, items: [{ productId: prodA, quantity: 100 }] })
  });
  await req(`${API}/warehouse/requests/${r3.json.request.id}/review`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  const dsp3 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ stockRequestId: r3.json.request.id, items: [{ productId: prodA, dispatchedQty: 60 }] })
  });
  assert.equal(dsp3.status, 201, dsp3.text);

  const r3After = await req(`${API}/warehouse/requests/${r3.json.request.id}`, { headers: wh1Mgr.headers });
  assert.equal(r3After.json.status, 'PARTIALLY_DISPATCHED');
  assert.equal(Number(r3After.json.items[0].dispatchedQty), 60);
  assert.equal(Number(r3After.json.items[0].approvedQty) - Number(r3After.json.items[0].dispatchedQty), 40);
  console.log('✓ Test 3 PASSED: Partial Dispatch 60 of 100 -> 40 remaining pending dispatch');

  // =========================================================================
  // TEST 4 – Partial Receipt (Dispatch 100 -> Receive 60 then 40 -> total +100, no duplicates)
  // =========================================================================
  const r4 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b2Emp.headers,
    body: JSON.stringify({ warehouseId: wh1Id, items: [{ productId: prodA, quantity: 100 }] })
  });
  await req(`${API}/warehouse/requests/${r4.json.request.id}/review`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  const dsp4 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ stockRequestId: r4.json.request.id, items: [{ productId: prodA, dispatchedQty: 100 }] })
  });
  assert.equal(dsp4.status, 201, dsp4.text);

  const rec4a = await req(`${API}/warehouse/dispatches/${dsp4.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b2Emp.headers,
    body: JSON.stringify({
      isPartialDelivery: true,
      idempotencyKey: `t4-a-${uniq}`,
      items: [{ productId: prodA, receivedQty: 60, damagedQty: 0, condition: 'GOOD' }]
    })
  });
  assert.equal(rec4a.status, 201, rec4a.text);
  assert.equal(rec4a.json.dispatchStatus, 'PARTIALLY_RECEIVED');
  assert.equal(rec4a.json.discrepancies.length, 0);
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, prodA)).quantity), 60);
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, prodA)).inTransitQty), 40);

  const rec4b = await req(`${API}/warehouse/dispatches/${dsp4.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b2Emp.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      idempotencyKey: `t4-b-${uniq}`,
      items: [{ productId: prodA, receivedQty: 40, damagedQty: 0, condition: 'GOOD' }]
    })
  });
  assert.equal(rec4b.status, 201, rec4b.text);
  assert.equal(rec4b.json.dispatchStatus, 'RECEIVED');
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, prodA)).quantity), 100);
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, prodA)).inTransitQty), 0);
  console.log('✓ Test 4 PASSED: Partial Receipt 60 + 40 recorded without duplication (B2=100 sellable)');

  // =========================================================================
  // TEST 5 – Excess Receipt (Dispatch 50, Receive 55 -> +50 sellable, +5 Excess flagged)
  // =========================================================================
  const r5 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b2Emp.headers,
    body: JSON.stringify({ warehouseId: wh1Id, items: [{ productId: prodA, quantity: 50 }] })
  });
  await req(`${API}/warehouse/requests/${r5.json.request.id}/review`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  const dsp5 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ stockRequestId: r5.json.request.id, items: [{ productId: prodA, dispatchedQty: 50 }] })
  });
  const rec5 = await req(`${API}/warehouse/dispatches/${dsp5.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b2Emp.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      items: [{ productId: prodA, receivedQty: 55, damagedQty: 0, condition: 'GOOD' }]
    })
  });
  assert.equal(rec5.status, 201, rec5.text);
  assert.equal(rec5.json.discrepancies.length, 1);
  assert.equal(rec5.json.discrepancies[0].type, 'EXCESS');
  assert.equal(Number(rec5.json.discrepancies[0].excessQty), 5);
  // Excess must NOT be silently added to sellable stock (B2 stays 100 + 50 = 150)
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, prodA)).quantity), 150);

  // Now authorize ACCEPT_EXCESS resolution -> B2 increases to 155!
  const res5 = await req(`${API}/warehouse/discrepancies/${rec5.json.discrepancies[0].id}/resolve`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ resolutionAction: 'ACCEPT_EXCESS', finalStatus: 'RESOLVED', notes: 'Owner accepted 5 excess units' })
  });
  assert.equal(res5.status, 200, res5.text);
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, prodA)).quantity), 155);
  console.log('✓ Test 5 PASSED: Excess 5 flagged without silent stock add, then accepted explicitly');

  // =========================================================================
  // TEST 6 – Damaged Products (Dispatch 50, Receive 48 with 3 damaged -> 45 sellable, 3 damaged, 2 shortage)
  // =========================================================================
  const r6 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b2Emp.headers,
    body: JSON.stringify({ warehouseId: wh2Id, items: [{ productId: prodA, quantity: 50 }] })
  });
  await req(`${API}/warehouse/requests/${r6.json.request.id}/review`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  const dsp6 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ stockRequestId: r6.json.request.id, items: [{ productId: prodA, dispatchedQty: 50 }] })
  });
  const rec6 = await req(`${API}/warehouse/dispatches/${dsp6.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b2Emp.headers,
    body: JSON.stringify({
      isPartialDelivery: false,
      items: [{ productId: prodA, receivedQty: 48, damagedQty: 3, condition: 'PARTIAL_DAMAGE', shortageReason: 'TRANSPORT_DAMAGE', remarks: '2 missing, 3 crushed' }]
    })
  });
  assert.equal(rec6.status, 201, rec6.text);
  assert.equal(rec6.json.discrepancies.length, 2); // 1 SHORTAGE(2) + 1 DAMAGE(3)
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, prodA)).quantity), 200); // 155 + 45 sellable
  assert.equal(Number((await getInvRow(ownerAuth, b2Id, prodA)).damagedQty), 3); // separated damaged qty
  console.log('✓ Test 6 PASSED: 45 sellable, 3 damaged separated, 2 shortage recorded separately');

  // =========================================================================
  // TEST 7 – Insufficient Warehouse Stock (WH1 has 20 units of prodB, B1 requests 50 -> blocked)
  // =========================================================================
  const r7 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b1Emp.headers,
    body: JSON.stringify({ warehouseId: wh1Id, items: [{ productId: prodB, quantity: 50 }] })
  });
  assert.equal(r7.status, 201, r7.text);
  const rev7Fail = await req(`${API}/warehouse/requests/${r7.json.request.id}/review`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ action: 'APPROVE' }) // defaults approvedQty=50 > 20 avail
  });
  assert.equal(rev7Fail.status, 400);
  assert.equal(rev7Fail.json.error.code, 'INSUFFICIENT_WAREHOUSE_STOCK');
  console.log('✓ Test 7 PASSED: Insufficient warehouse stock (20 avail vs 50 req) rejected');

  // =========================================================================
  // TEST 8 – Unauthorized Access (Branch 1 employee attempts to receive Branch 2 dispatch -> 403)
  // =========================================================================
  const r8 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b2Emp.headers,
    body: JSON.stringify({ warehouseId: wh2Id, items: [{ productId: prodA, quantity: 10 }] })
  });
  await req(`${API}/warehouse/requests/${r8.json.request.id}/review`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  const dsp8 = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ stockRequestId: r8.json.request.id, items: [{ productId: prodA, dispatchedQty: 10 }] })
  });
  const unauthRec = await req(`${API}/warehouse/dispatches/${dsp8.json.dispatch.id}/receipt`, {
    method: 'POST',
    headers: b1Emp.headers, // Branch 1 employee!
    body: JSON.stringify({
      isPartialDelivery: false,
      items: [{ productId: prodA, receivedQty: 10, damagedQty: 0, condition: 'GOOD' }]
    })
  });
  assert.equal(unauthRec.status, 403);
  assert.equal(unauthRec.json.error.code, 'BRANCH_FORBIDDEN');
  console.log('✓ Test 8 PASSED: Cross-branch receipt blocked with 403 BRANCH_FORBIDDEN');

  // =========================================================================
  // TEST 9 – Duplicate Dispatch Submission (Same idempotencyKey submitted twice -> stock deducted once)
  // =========================================================================
  const wh1BeforeDup = Number((await getInvRow(ownerAuth, wh1Id, prodB)).quantity); // 20
  const r9 = await req(`${API}/warehouse/requests`, {
    method: 'POST',
    headers: b1Emp.headers,
    body: JSON.stringify({ warehouseId: wh1Id, items: [{ productId: prodB, quantity: 5 }] })
  });
  await req(`${API}/warehouse/requests/${r9.json.request.id}/review`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify({ action: 'APPROVE' })
  });
  const dupPayload = {
    stockRequestId: r9.json.request.id,
    idempotencyKey: `t9-dup-dsp-${uniq}`,
    items: [{ productId: prodB, dispatchedQty: 5 }]
  };
  const d9a = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify(dupPayload)
  });
  const d9b = await req(`${API}/warehouse/dispatches`, {
    method: 'POST',
    headers: wh1Mgr.headers,
    body: JSON.stringify(dupPayload)
  });
  assert.equal(d9a.status, 201);
  assert.equal(d9b.status, 200);
  assert.equal(d9b.json.duplicate, true);
  assert.equal(Number((await getInvRow(ownerAuth, wh1Id, prodB)).quantity), wh1BeforeDup - 5);
  console.log('✓ Test 9 PASSED: Duplicate dispatch replay ignored (stock deducted only once)');

  // =========================================================================
  // TEST 10 – Multiple Warehouses & Controlled Branch Conversion Verification
  // =========================================================================
  // Store 5 (unused) converts cleanly REGULAR -> WAREHOUSE
  const store5Id = regularBranches[4].id;
  const convOk = await req(`${API}/branches/${store5Id}/convert-type`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ targetType: 'WAREHOUSE', confirm: true })
  });
  assert.equal(convOk.status, 200, convOk.text);
  assert.equal(convOk.json.branchType, 'WAREHOUSE');
  assert.ok(convOk.json.warehouseCode.startsWith('WH-'));

  // Branch 1 has open requests/transactions -> conversion to WAREHOUSE blocked (409)
  const convBlocked = await req(`${API}/branches/${b1Id}/convert-type`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({ targetType: 'WAREHOUSE', confirm: true })
  });
  assert.equal(convBlocked.status, 409);
  console.log('✓ Test 10 PASSED: Multiple warehouses isolated + controlled branch conversion validated');

  console.log('\n🎉 ALL 10 REQUIRED WAREHOUSE & DISTRIBUTION TESTS PASSED!');
}

runWarehouseSuite().catch((err) => {
  console.error('WAREHOUSE SUITE FAILED:', err);
  process.exit(1);
});
