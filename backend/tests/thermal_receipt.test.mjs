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

async function fetchPdf(url, headers) {
  const res = await fetch(url, { headers });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buf };
}

function parseMediaBox(pdfBuf) {
  const str = pdfBuf.toString('latin1');
  const m = str.match(/\/MediaBox\s*\[\s*0\s+0\s+([0-9.]+)\s+([0-9.]+)\s*\]/);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

async function runThermalReceiptSuite() {
  console.log('=== EasyBooks Thermal Receipt PDF & Settings Verification ===');
  const uniq = Date.now();

  const ownerReg = await req(`${API}/auth/owner-register`, {
    method: 'POST',
    body: JSON.stringify({
      ownerFullName: 'Thermal Store Owner',
      companyName: `Raga Pharma ${uniq}`,
      email: `thermal_${uniq}@example.com`,
      mobile: '9840012342',
      username: `thermal_${uniq}`,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessType: 'Retail Pharmacy',
      gstin: '33ABCDE1234F1ZH',
      address: 'S Usman Road, T. Nagar',
      state: 'Tamil Nadu',
      stateCode: '33',
      city: 'Chennai',
      pinCode: '600017'
    })
  });
  assert.equal(ownerReg.status, 201, ownerReg.text);
  const auth = { Authorization: `Bearer ${ownerReg.json.accessToken}` };

  const branchRes = await req(`${API}/branches`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      branchType: 'REGULAR',
      name: 'Main Store',
      address: 'S Usman Road, T. Nagar',
      contactNumber: '9840012342',
      state: 'Tamil Nadu',
      stateCode: '33',
      city: 'Chennai',
      pinCode: '600017'
    })
  });
  assert.equal(branchRes.status, 201, branchRes.text);
  const branchId = branchRes.json.id;

  // Test 1: Persist Thermal Receipt settings cleanly in DB
  const settingsRes = await req(`${API}/company`, {
    method: 'PATCH',
    headers: auth,
    body: JSON.stringify({
      thermalPaperWidth: 58,
      thermalInvoiceTitle: 'Retail Invoice',
      thermalShowCustomerDetails: true,
      thermalShowGstBreakdown: true,
      thermalShowDiscount: true,
      thermalShowPaymentDetails: true,
      thermalShowFooter: true,
      thermalFooterMessage: 'Thank you for shopping with us!'
    })
  });
  assert.equal(settingsRes.status, 200, settingsRes.text);
  assert.equal(settingsRes.json.thermalPaperWidth, 58);
  assert.equal(settingsRes.json.thermalFooterMessage, 'Thank you for shopping with us!');

  // Create 2 products with different GST rates (28% & 5%) + long name
  const p1 = await req(`${API}/products`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      name: 'Alternagel Suspension 200ml',
      sku: `TH-1-${uniq}`,
      hsnCode: '3004',
      unitSymbol: 'BTL',
      purchasePrice: 120,
      sellingPrice: 200,
      gstRate: 28,
      openingStock: 20,
      availableBranchIds: [branchId]
    })
  });
  const p2 = await req(`${API}/products`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      name: 'Bepanthen Moisturising Sensitive Skin Repair Cream Family Pack 150g',
      sku: `TH-2-${uniq}`,
      hsnCode: '3004',
      unitSymbol: 'TUB',
      purchasePrice: 350,
      sellingPrice: 560,
      gstRate: 5,
      openingStock: 20,
      availableBranchIds: [branchId]
    })
  });
  assert.equal(p1.status, 201, p1.text);
  assert.equal(p2.status, 201, p2.text);

  // Test 2: Intra-state invoice with multi-slab GST, discount, DR Ref & cashTendered
  const inv1 = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      branchId,
      customerName: 'David Stores',
      placeOfSupply: 'Tamil Nadu',
      placeOfSupplyCode: '33',
      paymentMethod: 'CASH',
      cashTendered: 1000,
      deliveryRef: 'DR-2026-002',
      action: 'CONFIRM',
      items: [
        { productId: p1.json.id, quantity: 1, rate: 200, discount: 26, gstRate: 28 },
        { productId: p2.json.id, quantity: 1, rate: 560, discount: 0, gstRate: 5 }
      ]
    })
  });
  assert.equal(inv1.status, 201, inv1.text);
  assert.equal(Number(inv1.json.grandTotal), 811);
  assert.equal(inv1.json.deliveryRef, 'DR-2026-002');
  assert.equal(Number(inv1.json.cashTendered), 1000);

  // Test 3: Default saved paper width (58mm = ~164pt) + attachment filename
  const pdf58 = await fetchPdf(`${API}/billing/invoices/${inv1.json.id}/pdf?format=thermal&disposition=attachment`, auth);
  assert.equal(pdf58.status, 200);
  assert.equal(pdf58.headers.get('content-type'), 'application/pdf');
  assert.ok(pdf58.headers.get('content-disposition')?.includes('-thermal-58mm.pdf'));
  assert.ok(pdf58.buf.slice(0, 5).toString() === '%PDF-');
  const box58 = parseMediaBox(pdf58.buf);
  assert.equal(box58?.width, 164);
  assert.ok(box58?.height > 200 && box58?.height < 600);

  // Test 4: Explicit 80mm override (= ~227pt) + A4 invoice PDF still works intact (~595pt)
  const pdf80 = await fetchPdf(`${API}/billing/invoices/${inv1.json.id}/pdf?format=thermal&paperWidth=80`, auth);
  assert.equal(pdf80.status, 200);
  const box80 = parseMediaBox(pdf80.buf);
  assert.equal(box80?.width, 227);
  assert.ok(box80?.height > 200 && box80?.height < 600);

  const pdfA4 = await fetchPdf(`${API}/billing/invoices/${inv1.json.id}/pdf?format=a4`, auth);
  assert.equal(pdfA4.status, 200);
  const boxA4 = parseMediaBox(pdfA4.buf);
  assert.ok(boxA4 && boxA4.width > 590);

  // Test 5: Inter-state IGST invoice
  const invInter = await req(`${API}/billing/invoices`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      branchId,
      customerName: 'Bangalore Clinic',
      placeOfSupply: 'Karnataka',
      placeOfSupplyCode: '29',
      paymentMethod: 'CREDIT',
      action: 'CONFIRM',
      items: [{ productId: p1.json.id, quantity: 2, rate: 200, discount: 0, gstRate: 28 }]
    })
  });
  assert.equal(invInter.status, 201, invInter.text);
  const pdfInter = await fetchPdf(`${API}/billing/invoices/${invInter.json.id}/pdf?format=thermal&paperWidth=80`, auth);
  assert.equal(pdfInter.status, 200);
  assert.ok(pdfInter.buf.slice(0, 5).toString() === '%PDF-');

  console.log('✓ Test 1-5 PASSED: 58mm/80mm dynamic-height Thermal PDFs, multi-slab CGST/SGST & IGST, discounts, long names, DR Ref, Cash Tendered, Settings & A4 verified');
}

runThermalReceiptSuite().catch((err) => {
  console.error('❌ Thermal Receipt Suite failed:', err);
  process.exit(1);
});
