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

async function runSuite() {
  console.log('=== EasyBooks External Dispatch, Bulk Inward, Unit Conversion & Manufacturing E2E Suite ===');
  const uniq = Date.now();

  // 1. Register Factory & Distribution Company Owner + Create Warehouse + Regular Branch
  const ownerReg = await req(`${API}/auth/owner-register`, {
    method: 'POST',
    body: JSON.stringify({
      ownerFullName: 'Factory Owner',
      companyName: `Apex Manufacturing & Dist ${uniq}`,
      email: `mfg_owner_${uniq}@example.com`,
      mobile: '9829055511',
      username: `mfg_owner_${uniq}`,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessType: 'Factory & Wholesale Distribution',
      gstin: '08ABCDE1234F1Z5',
      pan: 'ABCDE1234F',
      address: 'RIICO Industrial Area Phase 2',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302022',
      branchCode: 'MAIN',
      branchName: 'Jaipur Retail Outlet'
    })
  });
  assert.equal(ownerReg.status, 201, `Owner register failed: ${JSON.stringify(ownerReg.json)}`);
  const ownerToken = ownerReg.json.accessToken;
  const ownerHeaders = { Authorization: `Bearer ${ownerToken}` };
  const retBrRes = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchCode: 'MAIN',
      name: 'Jaipur Retail Outlet',
      branchType: 'REGULAR',
      address: 'MI Road',
      contactNumber: '9829055599',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302001'
    })
  });
  assert.equal(retBrRes.status, 201, `Create retail branch failed: ${JSON.stringify(retBrRes.json)}`);
  const retailBranchId = retBrRes.json.id;

  // Enable Business Categories + Manufacturing Module
  const patchCo = await req(`${API}/company`, {
    method: 'PATCH',
    headers: ownerHeaders,
    body: JSON.stringify({
      businessCategories: ['FACTORY_MANUFACTURING', 'WAREHOUSE', 'WHOLESALE', 'RETAIL_SHOP'],
      manufacturingEnabled: true,
      allowWarehouseDirectSales: true,
      allowFractionalPieceSales: false,
      allowSelfDispatchReceive: false
    })
  });
  assert.equal(patchCo.status, 200);
  assert.equal(patchCo.json.manufacturingEnabled, true);
  assert.equal(patchCo.json.allowSelfDispatchReceive, false);

  // Create Factory Warehouse
  const whRes = await req(`${API}/branches`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchCode: 'MFG-WH1',
      warehouseCode: 'WH-MFG-01',
      name: 'Central Factory Warehouse',
      branchType: 'WAREHOUSE',
      address: 'Sitapura Industrial Area',
      contactNumber: '9829055500',
      state: 'Rajasthan',
      stateCode: '08',
      city: 'Jaipur',
      pinCode: '302022'
    })
  });
  assert.equal(whRes.status, 201, `Create warehouse failed: ${JSON.stringify(whRes.json)}`);
  const whId = whRes.json.id;

  // Verify RBAC permissions seeded (133 total including 33 new)
  const rolesMeta = await req(`${API}/staff/permissions/catalogue`, { headers: ownerHeaders });
  assert.equal(rolesMeta.status, 200);
  assert.ok(rolesMeta.json.some((p) => p.key === 'dispatch.receive_manual'), 'Missing dispatch.receive_manual permission');
  assert.ok(rolesMeta.json.some((p) => p.key === 'manufacturing.complete_production'), 'Missing manufacturing.complete_production permission');

  // Create Warehouse Staff (without dispatch.receive_manual) & Retail Staff
  const whStaffRes = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      fullName: 'Warehouse Dispatcher',
      mobile: '9829055522',
      email: `wh_disp_${uniq}@example.com`,
      username: `wh_disp_${uniq}`,
      password: 'Password@123',
      branchIds: [whId],
      permissionKeys: ['warehouse.view', 'warehouse.dispatch', 'dispatch.external_create', 'inventory.view', 'stock.inward']
    })
  });
  assert.equal(whStaffRes.status, 201, `WH staff failed: ${JSON.stringify(whStaffRes.json)}`);
  const whUid = whStaffRes.json.employee?.uid || whStaffRes.json.user?.uid || whStaffRes.json.uid;
  const whLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: whUid, password: 'Password@123' })
  });
  assert.equal(whLogin.status, 200);
  const whToken = whLogin.json.accessToken;
  const whHeaders = { Authorization: `Bearer ${whToken}` };

  const branchStaffRes = await req(`${API}/staff`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      fullName: 'Retail Cashier',
      mobile: '9829055533',
      email: `ret_cash_${uniq}@example.com`,
      username: `ret_cash_${uniq}`,
      password: 'Password@123',
      branchIds: [retailBranchId],
      permissionKeys: ['billing.create', 'inventory.view']
    })
  });
  assert.equal(branchStaffRes.status, 201);
  const brUid = branchStaffRes.json.employee?.uid || branchStaffRes.json.user?.uid || branchStaffRes.json.uid;
  const brLogin = await req(`${API}/auth/employee-login`, {
    method: 'POST',
    body: JSON.stringify({ uid: brUid, password: 'Password@123' })
  });
  assert.equal(brLogin.status, 200);
  const brHeaders = { Authorization: `Bearer ${brLogin.json.accessToken}` };

  console.log('✓ 1. Factory company, warehouse, and role-scoped employees configured');

  // 2. Product Creation & Multi-Unit Conversion (1 BOX = 10 PCS)
  const createProd = async (body) => {
    const r = await req(`${API}/products`, { method: 'POST', headers: ownerHeaders, body: JSON.stringify(body) });
    assert.equal(r.status, 201, `Create product failed: ${JSON.stringify(r.json)}`);
    return r.json;
  };

  // Reject <= 0 conversion factor
  const badConv = await req(`${API}/products`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      name: 'Invalid Unit Product',
      hsnCode: '1905',
      unitSymbol: 'PCS',
      purchasePrice: 10,
      sellingPrice: 15,
      gstRate: 5,
      unitConversions: [{ unitName: 'Box', unitSymbol: 'BOX', conversionFactor: 0 }]
    })
  });
  assert.ok([400, 422].includes(badConv.status), 'Must reject <= 0 unit conversion factor');

  const penProd = await createProd({
    name: 'Ballpoint Pen Pack',
    sku: `PEN-${uniq}`,
    hsnCode: '9608',
    productClass: 'TRADING_GOOD',
    unitSymbol: 'PCS',
    purchasePrice: 8,
    sellingPrice: 12,
    gstRate: 12,
    minStockLevel: 50,
    availableBranchIds: [whId, retailBranchId],
    unitConversions: [
      { unitName: 'Box', unitSymbol: 'BOX', conversionFactor: 10, isDefaultPurchase: true, isDefaultSales: true, isDefaultDispatch: true }
    ]
  });

  // Inward 100 BOX (= 1000 PCS) into warehouse
  const inwPen = await req(`${API}/inventory/inward`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      productId: penProd.id,
      branchId: whId,
      quantity: 100,
      unitSymbol: 'BOX',
      purchaseRate: 80,
      sourceType: 'OPENING_STOCK',
      idempotencyKey: `inw-pen-${uniq}`
    })
  });
  assert.equal(inwPen.status, 201, `Pen inward failed: ${JSON.stringify(inwPen.json)}`);
  assert.equal(Number(inwPen.json.inventory.quantity), 1000, 'Expected 100 BOX = 1000 PCS base stock');

  // Reject fractional piece sales (0.5 PCS when allowFractionalPieceSales=false)
  const fracSale = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: whId,
      customerName: 'Test Buyer',
      placeOfSupplyCode: '08',
      paymentMethod: 'CASH',
      action: 'CONFIRM',
      items: [{ productId: penProd.id, quantity: 0.5, unitSymbol: 'PCS', rate: 12, gstRate: 12 }]
    })
  });
  assert.equal(fracSale.status, 400, 'Fractional quantity on PCS product must be blocked');

  // Sell 5 BOX (50 PCS) -> stock must drop from 1000 to 950 PCS
  const boxSale = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: whId,
      customerName: 'Wholesale Buyer',
      placeOfSupplyCode: '08',
      paymentMethod: 'CASH',
      action: 'CONFIRM',
      idempotencyKey: `sale-box-${uniq}`,
      items: [{ productId: penProd.id, quantity: 5, unitSymbol: 'BOX', rate: 120, gstRate: 12 }]
    })
  });
  assert.equal(boxSale.status, 201, `Box sale failed: ${JSON.stringify(boxSale.json)}`);
  assert.equal(Number(boxSale.json.items[0].unitConversionFactor), 10);
  assert.equal(Number(boxSale.json.items[0].baseQuantity), 50);

  const whInvCheck1 = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  const penInv1 = whInvCheck1.json.find((i) => i.productId === penProd.id);
  assert.equal(Number(penInv1.quantity), 950, 'Stock after selling 5 BOX (50 PCS) must be 950 PCS');

  // Change future conversion rule: 1 BOX = 12 PCS -> Historical invoice return MUST still use factor 10 (restoring 50 PCS -> 1000 PCS!)
  const updConv = await req(`${API}/products/${penProd.id}/units`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      unitConversions: [
        { unitName: 'Box', unitSymbol: 'BOX', conversionFactor: 12, isDefaultPurchase: true, isDefaultSales: true }
      ]
    })
  });
  assert.equal(updConv.status, 200);

  const salesRet = await req(`${API}/billing/invoices/${boxSale.json.id}/return`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      reason: 'Customer returned unopened boxes',
      items: [{ productId: penProd.id, quantity: 5 }]
    })
  });
  assert.equal(salesRet.status, 201, `Sales return failed: ${JSON.stringify(salesRet.json)}`);

  const whInvCheck2 = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  const penInv2 = whInvCheck2.json.find((i) => i.productId === penProd.id);
  assert.equal(Number(penInv2.quantity), 1000, 'Historical sales return must restore original 50 PCS (not 60 PCS)');
  console.log('✓ 2. Unit conversion math, fractional guard & historical factor retention verified (1000 -> 950 -> 1000)');

  // 3. Bulk Multi-Product Stock Inward (5 products, Draft vs Confirm, Rollback, Exports)
  const bulkProducts = [];
  for (let i = 1; i <= 5; i += 1) {
    bulkProducts.push(
      await createProd({
        name: `Bulk Item ${i}`,
        sku: `BLK-${i}-${uniq}`,
        hsnCode: '1905',
        productClass: i <= 3 ? 'RAW_MATERIAL' : 'PACKAGING_MATERIAL',
        unitSymbol: i <= 2 ? 'KG' : 'PCS',
        allowFractionalBase: i <= 2,
        purchasePrice: 50 * i,
        sellingPrice: 80 * i,
        gstRate: 5,
        availableBranchIds: [whId],
        unitConversions: i <= 2 ? [{ unitName: 'Bag', unitSymbol: 'BAG', conversionFactor: 25 }] : []
      })
    );
  }

  // Save as Draft -> warehouse stock must stay 0
  const bulkDraft = await req(`${API}/inventory/bulk-inward`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      warehouseId: whId,
      action: 'DRAFT',
      supplierName: 'Draft Raw Supplier',
      supplierInvNo: `DRF-SUP-${uniq}`,
      idempotencyKey: `blk-drf-${uniq}`,
      items: bulkProducts.map((p, idx) => ({
        productId: p.id,
        quantity: 2,
        unitSymbol: idx < 2 ? 'BAG' : 'PCS',
        purchaseRate: 100,
        gstRate: 5
      }))
    })
  });
  assert.equal(bulkDraft.status, 201);
  assert.equal(bulkDraft.json.inward.status, 'DRAFT');

  // Test atomic rollback: 1 invalid product UUID inside batch -> reject cleanly without partial stock increase
  const badBulk = await req(`${API}/inventory/bulk-inward`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      warehouseId: whId,
      action: 'CONFIRM',
      supplierName: 'Global Raw Supplier',
      supplierInvNo: `BAD-SUP-${uniq}`,
      items: [
        { productId: bulkProducts[0].id, quantity: 10, purchaseRate: 50, gstRate: 5 },
        { productId: '00000000-0000-4000-8000-000000000000', quantity: 5, purchaseRate: 50, gstRate: 5 }
      ]
    })
  });
  assert.equal(badBulk.status, 404, 'Bulk inward with missing product must roll back cleanly');

  const invAfterBad = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  assert.equal(Number(invAfterBad.json.find((r) => r.productId === bulkProducts[0].id)?.quantity || 0), 0, 'Rolled back batch must add 0 stock');

  // Confirm 5-product Bulk Inward
  const bulkConfirm = await req(`${API}/inventory/bulk-inward`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      warehouseId: whId,
      action: 'CONFIRM',
      supplierName: 'Rajasthan Agro Traders',
      supplierInvNo: `RAT-INV-${uniq}`,
      paymentMethod: 'CREDIT',
      otherCharges: 250,
      idempotencyKey: `blk-cfm-${uniq}`,
      items: bulkProducts.map((p, idx) => ({
        productId: p.id,
        quantity: idx < 2 ? 4 : 100, // 4 BAG * 25 = 100 KG for first 2, 100 PCS for next 3
        unitSymbol: idx < 2 ? 'BAG' : 'PCS',
        purchaseRate: idx < 2 ? 1250 : 10,
        discount: 0,
        gstRate: 5,
        batchNumber: `LOT-${idx + 1}`
      }))
    })
  });
  assert.equal(bulkConfirm.status, 201, `Bulk confirm failed: ${JSON.stringify(bulkConfirm.json)}`);
  assert.equal(bulkConfirm.json.inward.status, 'CONFIRMED');
  assert.equal(bulkConfirm.json.inward.items.length, 5);
  assert.ok(bulkConfirm.json.inward.purchaseId, 'Bulk confirm must create Purchase accounting entry');

  const invAfterBulk = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  for (const p of bulkProducts) {
    assert.equal(Number(invAfterBulk.json.find((r) => r.productId === p.id)?.quantity), 100, `Expected 100 base qty for ${p.name}`);
  }

  // Export Bulk Inward & Units
  const bulkXlsx = await fetchBinary(`${API}/inventory/bulk-inward/export/excel`, ownerHeaders);
  assert.equal(bulkXlsx.status, 200);
  assert.ok(bulkXlsx.buf.length > 500, 'Bulk Excel export should be non-empty');
  const bulkPdf = await fetchBinary(`${API}/inventory/bulk-inward/export/pdf`, ownerHeaders);
  assert.equal(bulkPdf.status, 200);
  assert.equal(bulkPdf.buf.slice(0, 4).toString(), '%PDF');
  console.log('✓ 3. Bulk 5-product Stock Inward (Draft, Rollback, Atomic Confirm, Exports) passed');

  // 4. External Dispatch, Reusable Destinations & Owner-Controlled Manual Receiving
  const extDispRes = await req(`${API}/warehouse/external-dispatches`, {
    method: 'POST',
    headers: whHeaders,
    body: JSON.stringify({
      warehouseId: whId,
      action: 'CONFIRM',
      dispatchPurpose: 'CUSTOMER_SALE',
      saveToDirectory: true,
      externalDestination: {
        destinationName: 'Sharma Builders Site A',
        contactPerson: 'Rajesh Sharma',
        mobile: '9829099988',
        address: 'Plot 42, Tonk Road',
        city: 'Jaipur',
        state: 'Rajasthan',
        pinCode: '302018',
        destinationType: 'PROJECT_SITE'
      },
      vehicleType: 'Mini Truck',
      vehicleNumber: 'RJ-14-GC-4455',
      driverName: 'Mahesh',
      driverMobile: '9829011223',
      lrNumber: `LR-${uniq}`,
      idempotencyKey: `ext-dsp-${uniq}`,
      items: [{ productId: penProd.id, dispatchedQty: 50, unitSymbol: 'PCS' }]
    })
  });
  assert.equal(extDispRes.status, 201, `External dispatch failed: ${JSON.stringify(extDispRes.json)}`);
  const extDisp = extDispRes.json.dispatch;
  assert.equal(extDisp.dispatchType, 'EXTERNAL_DISPATCH');
  assert.equal(extDisp.status, 'IN_TRANSIT');

  // Stock deducted: 1000 - 50 = 950
  const whInvAfterExt = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  assert.equal(Number(whInvAfterExt.json.find((r) => r.productId === penProd.id).quantity), 950);

  // Verify Destination Saved in Address Book
  const destList = await req(`${API}/warehouse/destinations`, { headers: ownerHeaders });
  assert.ok(destList.json.some((d) => d.destinationName === 'Sharma Builders Site A'));

  // Retail staff & Dispatcher self-receive must be blocked
  const unauthReceive = await req(`${API}/warehouse/external-dispatches/${extDisp.id}/receive`, {
    method: 'POST',
    headers: brHeaders,
    body: JSON.stringify({ items: [{ productId: penProd.id, receivedQty: 50 }] })
  });
  assert.equal(unauthReceive.status, 403, 'Unauthorized branch employee cannot receive external dispatch');

  const selfReceive = await req(`${API}/warehouse/external-dispatches/${extDisp.id}/receive`, {
    method: 'POST',
    headers: whHeaders,
    body: JSON.stringify({ items: [{ productId: penProd.id, receivedQty: 50 }] })
  });
  assert.equal(selfReceive.status, 403, 'Dispatcher without dispatch.receive_manual / self-receive blocked');

  // Owner performs Partial Receive (30 received), then remaining (15 received + 3 shortage + 2 damaged)
  const partRec = await req(`${API}/warehouse/external-dispatches/${extDisp.id}/receive`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      isPartial: true,
      remarks: 'First truck lot delivered',
      idempotencyKey: `rcp-1-${uniq}`,
      items: [{ productId: penProd.id, receivedQty: 30, shortageQty: 0, damagedQty: 0 }]
    })
  });
  assert.equal(partRec.status, 201);
  assert.equal(partRec.json.dispatch.status, 'PARTIALLY_RECEIVED');

  const finalRec = await req(`${API}/warehouse/external-dispatches/${extDisp.id}/receive`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      isPartial: false,
      remarks: 'Final delivery settled with 3 short & 2 damaged',
      idempotencyKey: `rcp-2-${uniq}`,
      items: [{ productId: penProd.id, receivedQty: 15, shortageQty: 3, damagedQty: 2 }]
    })
  });
  assert.equal(finalRec.status, 201);
  assert.equal(finalRec.json.dispatch.status, 'RECEIVED');

  // Verify External customer delivery did NOT auto-add back to warehouse inventory (still 950!)
  const whInvAfterDelivery = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  assert.equal(Number(whInvAfterDelivery.json.find((r) => r.productId === penProd.id).quantity), 950, 'External delivery must NOT restore warehouse stock');

  // Test Returnable Dispatch -> RETURNED restores stock explicitly (950 - 20 -> 930 -> return -> 950)
  const retDsp = await req(`${API}/warehouse/external-dispatches`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      warehouseId: whId,
      action: 'CONFIRM',
      dispatchPurpose: 'RETURNABLE_GOODS',
      externalDestinationId: extDisp.externalDestinationId,
      items: [{ productId: penProd.id, dispatchedQty: 20 }]
    })
  });
  assert.equal(retDsp.status, 201);
  const updRet = await req(`${API}/warehouse/external-dispatches/${retDsp.json.dispatch.id}/status`, {
    method: 'PATCH',
    headers: ownerHeaders,
    body: JSON.stringify({ status: 'RETURNED', remarks: 'Demo goods returned back' })
  });
  assert.equal(updRet.status, 200);
  const whInvAfterReturn = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  assert.equal(Number(whInvAfterReturn.json.find((r) => r.productId === penProd.id).quantity), 950, 'Returned external dispatch restores unreceived stock');

  const dspPdf = await fetchBinary(`${API}/warehouse/dispatches/export/pdf`, ownerHeaders);
  assert.equal(dspPdf.status, 200);
  assert.equal(dspPdf.buf.slice(0, 4).toString(), '%PDF');
  console.log('✓ 4. External Dispatch, Reusable Destinations, Unauthorized Block, Partial Receipt & Return passed');

  // 5. Complete Factory Manufacturing Lifecycle
  const flourRm = bulkProducts[0]; // 100 KG already in whId
  const sugarRm = bulkProducts[1]; // 100 KG already in whId
  const cartonRm = bulkProducts[3]; // 100 PCS already in whId

  const biscuitFg = await createProd({
    name: 'Butter Biscuit Pack 500g',
    sku: `FG-BSC-${uniq}`,
    hsnCode: '1905',
    productClass: 'FINISHED_PRODUCT',
    unitSymbol: 'PCS',
    purchasePrice: 0,
    sellingPrice: 120,
    gstRate: 12,
    availableBranchIds: [whId, retailBranchId]
  });

  // Create BOM: 10 Finished Biscuits require 5 KG Flour + 2 KG Sugar + 10 Cartons
  const bomRes = await req(`${API}/manufacturing/boms`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      finishedProductId: biscuitFg.id,
      name: 'Standard Butter Biscuit Recipe',
      outputQty: 10,
      isDefault: true,
      items: [
        { rawMaterialId: flourRm.id, requiredQty: 5, unitSymbol: 'KG', wastagePercent: 0, itemRole: 'RAW_MATERIAL' },
        { rawMaterialId: sugarRm.id, requiredQty: 2, unitSymbol: 'KG', wastagePercent: 0, itemRole: 'RAW_MATERIAL' },
        { rawMaterialId: cartonRm.id, requiredQty: 10, unitSymbol: 'PCS', wastagePercent: 0, itemRole: 'PACKAGING' }
      ]
    })
  });
  assert.equal(bomRes.status, 201, `Create BOM failed: ${JSON.stringify(bomRes.json)}`);

  // Test shortage guard: request 500 Biscuits (needs 250 KG Flour, we have 100 KG) -> create & try START -> blocked!
  const shortOrd = await req(`${API}/manufacturing/orders`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      finishedProductId: biscuitFg.id,
      bomId: bomRes.json.id,
      warehouseId: whId,
      plannedQty: 500,
      action: 'APPROVE'
    })
  });
  assert.equal(shortOrd.status, 201);
  const startShort = await req(`${API}/manufacturing/orders/${shortOrd.json.order.id}/transition`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ action: 'START' })
  });
  assert.equal(startShort.status, 400, 'Must block starting production when raw materials are short');
  assert.equal(startShort.json.error.code, 'RAW_MATERIAL_SHORTAGE');

  // Create feasible Production Order for 100 Biscuits (needs 50 KG Flour, 20 KG Sugar, 100 Cartons)
  const ordRes = await req(`${API}/manufacturing/orders`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      finishedProductId: biscuitFg.id,
      bomId: bomRes.json.id,
      warehouseId: whId,
      plannedQty: 100,
      action: 'APPROVE',
      idempotencyKey: `prd-100-${uniq}`
    })
  });
  assert.equal(ordRes.status, 201);
  const orderId = ordRes.json.order.id;

  const startRes = await req(`${API}/manufacturing/orders/${orderId}/transition`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ action: 'START' })
  });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.json.status, 'IN_PRODUCTION');

  // Issue materials (55 KG Flour issued, then return 5 KG unused back to stock -> net 50 KG consumed)
  const consumeRes = await req(`${API}/manufacturing/orders/${orderId}/consume`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      idempotencyKey: `con-1-${uniq}`,
      items: [
        { rawMaterialId: flourRm.id, movementType: 'CONSUME', quantity: 55 },
        { rawMaterialId: sugarRm.id, movementType: 'CONSUME', quantity: 20 },
        { rawMaterialId: cartonRm.id, movementType: 'CONSUME', quantity: 100 }
      ]
    })
  });
  assert.equal(consumeRes.status, 201);

  const returnRes = await req(`${API}/manufacturing/orders/${orderId}/consume`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      idempotencyKey: `ret-1-${uniq}`,
      items: [{ rawMaterialId: flourRm.id, movementType: 'RETURN', quantity: 5, remarks: 'Unused flour returned' }]
    })
  });
  assert.equal(returnRes.status, 201);

  // Check Flour stock = 100 - 55 + 5 = 50 KG
  const whInvMid = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  assert.equal(Number(whInvMid.json.find((r) => r.productId === flourRm.id).quantity), 50);

  // Add Production Expenses (Labour + Electricity)
  const exp1 = await req(`${API}/manufacturing/expenses`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      productionOrderId: orderId,
      costCategory: 'LABOUR',
      description: 'Baking Shift Wages',
      allocationMethod: 'PER_BATCH',
      amount: 1200,
      alreadyInExpenses: true
    })
  });
  assert.equal(exp1.status, 201);

  const exp2 = await req(`${API}/manufacturing/expenses`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      productionOrderId: orderId,
      costCategory: 'ELECTRICITY',
      description: 'Oven Power Usage (10 hrs)',
      allocationMethod: 'PER_HOUR',
      allocationRate: 80,
      hoursOrUnits: 10
    })
  });
  assert.equal(exp2.status, 201);
  assert.equal(Number(exp2.json.expense.amount), 800);

  // Complete Production with QC Inspection: 85 Accepted, 10 Rejected, 5 Wastage -> ONLY 85 must enter Finished Goods!
  const compRes = await req(`${API}/manufacturing/orders/${orderId}/complete`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      actualProducedQty: 95,
      acceptedQty: 85,
      rejectedQty: 10,
      reworkQty: 0,
      wastageQty: 5,
      inspectionStatus: 'PARTIAL_PASS',
      inspectionNotes: '10 burnt units rejected',
      markCompleted: true,
      idempotencyKey: `cmp-1-${uniq}`
    })
  });
  assert.equal(compRes.status, 201, `Complete batch failed: ${JSON.stringify(compRes.json)}`);
  assert.equal(compRes.json.order.status, 'COMPLETED');
  assert.equal(Number(compRes.json.order.acceptedQty), 85);
  assert.equal(Number(compRes.json.order.rejectedQty), 10);

  const whInvFg = await req(`${API}/inventory?branchId=${whId}`, { headers: ownerHeaders });
  const fgInvRow = whInvFg.json.find((r) => r.productId === biscuitFg.id);
  assert.equal(Number(fgInvRow.quantity), 85, 'Only QC-accepted 85 units may enter Finished Goods stock');
  const unitProdCost = Number(compRes.json.order.unitProductionCost);
  assert.ok(unitProdCost > 0, 'Unit production cost must be > 0');

  // Sell 40 Finished Biscuit Packs directly from Warehouse -> Check Profitability Report!
  const fgSale = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: whId,
      customerName: 'Supermarket Buyer',
      placeOfSupplyCode: '08',
      paymentMethod: 'BANK_TRANSFER',
      action: 'CONFIRM',
      idempotencyKey: `fg-sale-${uniq}`,
      items: [{ productId: biscuitFg.id, quantity: 40, unitSymbol: 'PCS', rate: 120, gstRate: 12 }]
    })
  });
  assert.equal(fgSale.status, 201);

  const mfgDash = await req(`${API}/manufacturing/dashboard`, { headers: ownerHeaders });
  assert.equal(mfgDash.status, 200);
  assert.equal(mfgDash.json.kpis.totalProducedUnits, 85);
  assert.equal(mfgDash.json.kpis.finishedGoodsSalesRevenue, 4800);

  const profitRep = await req(`${API}/manufacturing/reports?reportType=PROFITABILITY`, { headers: ownerHeaders });
  assert.equal(profitRep.status, 200);
  const fgProfitRow = profitRep.json.rows.find((r) => r.productId === biscuitFg.id);
  assert.equal(fgProfitRow.producedQty, 85);
  assert.equal(fgProfitRow.soldQty, 40);
  assert.equal(fgProfitRow.salesRevenue, 4800);
  const expectedCogs = Number(((40 * Number(compRes.json.order.totalProductionCost)) / 85).toFixed(2));
  assert.equal(fgProfitRow.cogs, expectedCogs);
  assert.equal(fgProfitRow.grossProfit, Number((4800 - expectedCogs).toFixed(2)));

  const mfgXlsx = await fetchBinary(`${API}/manufacturing/reports/export/excel?reportType=PROFITABILITY`, ownerHeaders);
  assert.equal(mfgXlsx.status, 200);
  assert.ok(mfgXlsx.buf.length > 500);
  console.log(`✓ 5. Full Manufacturing Workflow passed (85 accepted FG @ ₹${unitProdCost.toFixed(2)}/unit, 40 sold -> Gross Profit ₹${fgProfitRow.grossProfit})`);
  console.log('=== ALL EXTERNAL DISPATCH, BULK INWARD, UNIT CONVERSION & MANUFACTURING TESTS PASSED ===');
}

runSuite().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
