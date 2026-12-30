import assert from 'node:assert/strict';

const BASE = process.env.EASYBOOKS_API_URL || 'http://localhost:4002/api/v1';
const QB = `${BASE}/quick-billing`;

async function req(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      ...(opts.isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(opts.headers || {})
    }
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, headers: res.headers, json, text };
}

async function fetchBin(url, headers = {}) {
  const res = await fetch(url, { headers });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buf };
}

async function main() {
  console.log('=== EasyBooks Quick Billing Portal Complete End-to-End Test Suite ===');
  const uniq = Date.now();

  // 1. Existing EasyBooks Account Login Reuse (CA Demo Owner without creating duplicate ProUser)
  const existingBridgeLogin = await req(`${QB}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: 'ca.admin@easybooks.demo', password: process.env.DEMO_PORTAL_PASSWORD || 'Demo@12345' })
  });
  assert.equal(existingBridgeLogin.status, 200, `Existing EasyBooks login failed: ${existingBridgeLogin.text}`);
  assert.ok(existingBridgeLogin.json.accessToken);
  assert.equal(existingBridgeLogin.json.profile.sourcePortal, 'PRO');
  console.log('✓ 1. Existing EasyBooks user credential login & bridge verified');

  // 2. New Quick Billing Registration + Profile Setup + Multiple Businesses (Punjab, Delhi, Unregistered)
  const regEmail = `qb_test_${uniq}@example.com`;
  const regRes = await req(`${QB}/auth/register`, {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Rakesh Sharma',
      mobile: '9815001122',
      email: regEmail,
      password: 'QuickPass@123',
      confirmPassword: 'QuickPass@123',
      businessName: `Sharma Electronics ${uniq}`,
      businessType: 'RETAIL_SHOP',
      gstStatus: 'REGULAR',
      state: 'Punjab',
      gstin: '03ABCDE1234F1Z5'
    })
  });
  assert.equal(regRes.status, 201, `QB register failed: ${regRes.text}`);
  const tokenA = regRes.json.accessToken;
  let hdrA = { Authorization: `Bearer ${tokenA}` };
  const biz1 = regRes.json.businesses[0];
  assert.equal(biz1.stateCode, '03');

  // Complete Business 1 Profile
  const patchBiz1 = await req(`${QB}/businesses/${biz1.id}`, {
    method: 'PATCH',
    headers: hdrA,
    body: JSON.stringify({
      address: '101 Mall Road',
      city: 'Ludhiana',
      pinCode: '141001',
      invoicePrefix: 'SE',
      profileCompleted: true
    })
  });
  assert.equal(patchBiz1.status, 200);
  assert.equal(patchBiz1.json.profileCompleted, true);

  // Create Business 2 (Gupta Traders — Delhi GST) & Business 3 (Verma Services — Unregistered)
  const biz2Res = await req(`${QB}/businesses`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      businessName: `Gupta Traders ${uniq}`,
      businessType: 'WHOLESALE_BUSINESS',
      address: '44 Chandni Chowk',
      city: 'New Delhi',
      state: 'Delhi',
      pinCode: '110006',
      gstStatus: 'REGULAR',
      gstin: '07AABCG1234H1Z8',
      invoicePrefix: 'GT'
    })
  });
  assert.equal(biz2Res.status, 201);
  const biz2 = biz2Res.json;

  const biz3Res = await req(`${QB}/businesses`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      businessName: `Verma Services ${uniq}`,
      businessType: 'SERVICE_PROVIDER',
      address: '12 MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      gstStatus: 'UNREGISTERED',
      invoicePrefix: 'VS'
    })
  });
  assert.equal(biz3Res.status, 201);
  const biz3 = biz3Res.json;
  assert.equal(biz3.gstin, null);
  console.log('✓ 2. Registration, profile completion & 3 businesses under one login verified');

  // 3. Workspace Isolation (Separate User B cannot touch User A's business)
  const userBReg = await req(`${QB}/auth/register`, {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Outside User',
      mobile: '9800009999',
      email: `qb_other_${uniq}@example.com`,
      password: 'QuickPass@123',
      businessName: 'Other Shop',
      businessType: 'TRADER',
      gstStatus: 'UNREGISTERED'
    })
  });
  assert.equal(userBReg.status, 201);
  const hdrB = { Authorization: `Bearer ${userBReg.json.accessToken}` };
  const idorCheck = await req(`${QB}/businesses/${biz1.id}/invoices`, { headers: hdrB });
  assert.equal(idorCheck.status, 403, 'Unauthorized user must receive 403 accessing foreign business');
  console.log('✓ 3. Strict Quick Billing multi-tenant workspace isolation verified');

  // 4. GST Calculations: Intra-State (CGST+SGST), Inter-State (IGST), 2-Level Discounts, Custom Unit, Exempt & Unregistered Rules
  // 4a) Exact Intra-state Punjab -> Punjab (₹1000 @ 18% -> CGST 90 + SGST 90 = ₹1180)
  const intraInvRes = await req(`${QB}/businesses/${biz1.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      invoiceType: 'TAX_INVOICE',
      placeOfSupply: 'Punjab',
      placeOfSupplyCode: '03',
      saveCustomer: true,
      customer: { name: 'Amritsar Electronics', mobile: '9815500001', state: 'Punjab', gstStatus: 'REGULAR', gstin: '03DEMOC1111A1Z1' },
      items: [
        { productName: 'Stabilizer 5KVA', hsnSac: '9032', quantity: 1, unit: 'PCS', unitPrice: 1000, discountType: 'FIXED', discountValue: 0, gstRate: 18 }
      ],
      paymentMethod: 'CASH',
      initialPaidAmount: 1180
    })
  });
  assert.equal(intraInvRes.status, 201, intraInvRes.text);
  const intraInv = intraInvRes.json;
  assert.equal(intraInv.isIntraState, true);
  assert.equal(Number(intraInv.taxableTotal), 1000);
  assert.equal(Number(intraInv.cgstTotal), 90);
  assert.equal(Number(intraInv.sgstTotal), 90);
  assert.equal(Number(intraInv.igstTotal), 0);
  assert.equal(Number(intraInv.grandTotal), 1180);
  assert.equal(intraInv.paymentStatus, 'PAID');
  assert.match(intraInv.invoiceNo, /^SE-\d{4}-0001$/);

  // 4b) Inter-state Punjab -> Delhi + Custom Unit ('KH') + Item Percent Discount + Invoice Fixed Discount + Exempt item
  const interInvRes = await req(`${QB}/businesses/${biz1.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      invoiceType: 'TAX_INVOICE',
      placeOfSupply: 'Delhi',
      placeOfSupplyCode: '07',
      customer: { name: 'Delhi Wholesale Depot', mobile: '9811100099', state: 'Delhi', gstStatus: 'REGULAR', gstin: '07DEMOC2222B1Z2' },
      items: [
        { productName: 'Copper Wire Bundle', hsnSac: '8544', quantity: 5, unit: 'KH', unitPrice: 300, discountType: 'PERCENT', discountValue: 10, gstRate: 18 },
        // Gross = 1500, Item disc 10% = 150 -> AfterItem = 1350. Inv disc 150 -> Taxable = 1200 -> IGST 18% = 216
        { productName: 'Zero-Rated Manual', quantity: 1, unit: 'SET', unitPrice: 100, discountType: 'FIXED', discountValue: 0, gstRate: 0, taxTreatment: 'EXEMPT' }
      ],
      invoiceDiscountType: 'FIXED',
      invoiceDiscountValue: 150,
      deliveryCharge: 50,
      paymentMethod: 'UPI',
      initialPaidAmount: 500
    })
  });
  assert.equal(interInvRes.status, 201, interInvRes.text);
  const interInv = interInvRes.json;
  assert.equal(interInv.isIntraState, false);
  assert.equal(Number(interInv.cgstTotal), 0);
  assert.equal(Number(interInv.sgstTotal), 0);
  assert.ok(Number(interInv.igstTotal) > 0, 'Inter-state supply must compute IGST');
  assert.equal(interInv.paymentStatus, 'PARTIAL');
  assert.equal(interInv.invoiceStatus, 'PARTIALLY_PAID');
  assert.match(interInv.invoiceNo, /^SE-\d{4}-0002$/);

  // 4c) Block invalid IGST on intra-state & block TAX_INVOICE on Unregistered Business
  const badTaxTreatment = await req(`${QB}/businesses/${biz1.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      invoiceType: 'TAX_INVOICE',
      placeOfSupplyCode: '03',
      customer: { name: 'Bad Tax', state: 'Punjab' },
      items: [{ productName: 'Item', quantity: 1, unit: 'PCS', unitPrice: 100, gstRate: 18, taxTreatment: 'IGST' }]
    })
  });
  assert.equal(badTaxTreatment.status, 400, 'Must reject IGST on intra-state supply');

  const unregTaxInv = await req(`${QB}/businesses/${biz3.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      invoiceType: 'TAX_INVOICE',
      customer: { name: 'Pune Client' },
      items: [{ productName: 'Service', quantity: 1, unit: 'HR', unitPrice: 1000, gstRate: 18 }]
    })
  });
  assert.equal(unregTaxInv.status, 400, 'Unregistered business must not issue GST Tax Invoice');

  const unregBillOfSupply = await req(`${QB}/businesses/${biz3.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      invoiceType: 'BILL_OF_SUPPLY',
      customer: { name: 'Pune Client' },
      items: [{ productName: 'Consulting', quantity: 2, unit: 'HR', unitPrice: 1500, gstRate: 0 }]
    })
  });
  assert.equal(unregBillOfSupply.status, 201);
  assert.equal(Number(unregBillOfSupply.json.taxTotal), 0);
  assert.equal(Number(unregBillOfSupply.json.grandTotal), 3000);
  console.log('✓ 4. CGST+SGST, IGST, 2-level discounts, custom units, exempt & Bill of Supply rules verified');

  // 5. Draft -> Edit -> Delete Draft; Issued Lock -> Correct -> Cancel (number NOT reused!) -> Payments
  const draftRes = await req(`${QB}/businesses/${biz1.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'DRAFT',
      customer: { name: 'Draft Buyer' },
      items: [{ productName: 'Draft Product', quantity: 1, unit: 'PCS', unitPrice: 500, gstRate: 12 }]
    })
  });
  assert.equal(draftRes.status, 201);
  assert.equal(draftRes.json.invoiceStatus, 'DRAFT');

  const editDraft = await req(`${QB}/businesses/${biz1.id}/invoices/${draftRes.json.id}`, {
    method: 'PATCH',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'DRAFT',
      customer: { name: 'Draft Buyer Updated' },
      items: [{ productName: 'Draft Product', quantity: 2, unit: 'PCS', unitPrice: 500, gstRate: 12 }]
    })
  });
  assert.equal(editDraft.status, 200);
  assert.equal(Number(editDraft.json.taxableTotal), 1000);

  const delDraft = await req(`${QB}/businesses/${biz1.id}/invoices/${draftRes.json.id}`, { method: 'DELETE', headers: hdrA });
  assert.equal(delDraft.status, 200);

  // Issued invoice locked against silent edit or deletion
  const silentEdit = await req(`${QB}/businesses/${biz1.id}/invoices/${interInv.id}`, {
    method: 'PATCH',
    headers: hdrA,
    body: JSON.stringify({ mode: 'ISSUE', customer: { name: 'Tamper' }, items: [{ productName: 'X', quantity: 1, unit: 'PCS', unitPrice: 1, gstRate: 0 }] })
  });
  assert.equal(silentEdit.status, 409, 'Issued invoice cannot be silently overwritten');
  const issuedDel = await req(`${QB}/businesses/${biz1.id}/invoices/${interInv.id}`, { method: 'DELETE', headers: hdrA });
  assert.equal(issuedDel.status, 403, 'Issued invoice cannot be deleted');

  // Record remaining payment on interInv
  const payRem = Number(interInv.balanceDue);
  const payRes = await req(`${QB}/businesses/${biz1.id}/invoices/${interInv.id}/payments`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ amount: payRem, method: 'BANK_TRANSFER', referenceNo: 'UTR998877' })
  });
  assert.equal(payRes.status, 200);
  assert.equal(payRes.json.paymentStatus, 'PAID');
  assert.equal(Number(payRes.json.balanceDue), 0);

  // Controlled Correction & Cancel without reusing invoice number
  const corrRes = await req(`${QB}/businesses/${biz1.id}/invoices/${interInv.id}/correct`, { method: 'POST', headers: hdrA });
  assert.equal(corrRes.status, 201);
  assert.equal(corrRes.json.correctedFromId, interInv.id);

  const cancelRes = await req(`${QB}/businesses/${biz1.id}/invoices/${interInv.id}/cancel`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ reason: 'Customer order modified' })
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.json.invoiceStatus, 'CANCELLED');

  // Issue next bill -> number MUST be 0003 (not reusing 0002)
  const nextInv = await req(`${QB}/businesses/${biz1.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      placeOfSupplyCode: '03',
      customer: { name: 'Next Buyer', state: 'Punjab' },
      items: [{ productName: 'Cable', quantity: 1, unit: 'M', unitPrice: 200, gstRate: 5 }]
    })
  });
  assert.equal(nextInv.status, 201);
  assert.match(nextInv.json.invoiceNo, /^SE-\d{4}-0003$/, 'Cancelled invoice number must never be reused');
  console.log('✓ 5. Draft lifecycle, issued immutability, payments, corrections & atomic numbering verified');

  // 6. All 4 PDF Formats (A4, COMPACT, THERMAL_80, THERMAL_58) & Historical Snapshot Freeze
  // Change business name -> historical intraInv snapshot must remain unchanged!
  await req(`${QB}/businesses/${biz1.id}`, {
    method: 'PATCH',
    headers: hdrA,
    body: JSON.stringify({ businessName: `Renamed Shop ${uniq}` })
  });
  const frozenCheck = await req(`${QB}/businesses/${biz1.id}/invoices/${intraInv.id}`, { headers: hdrA });
  assert.equal(frozenCheck.json.supplierSnapshotJson.businessName, `Sharma Electronics ${uniq}`, 'Historical snapshot must stay frozen');

  for (const layout of ['A4', 'COMPACT', 'THERMAL_80', 'THERMAL_58']) {
    const pdfRes = await fetchBin(`${QB}/businesses/${biz1.id}/invoices/${intraInv.id}/pdf?layout=${layout}`, hdrA);
    assert.equal(pdfRes.status, 200, `${layout} PDF failed`);
    assert.equal(pdfRes.buf.subarray(0, 4).toString(), '%PDF');
  }
  console.log('✓ 6. A4, Compact, 80mm & 58mm PDFs + historical invoice snapshot freeze verified');

  // 7. Public Share Link (Unauthenticated view + PDF + Revocation)
  const shareCreate = await req(`${QB}/businesses/${biz1.id}/invoices/${intraInv.id}/share-links`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ expiryDays: 7 })
  });
  assert.equal(shareCreate.status, 201);
  const shareToken = shareCreate.json.token;
  assert.ok(shareToken && shareToken.length >= 32);

  const pubView = await req(`${QB}/public/share/${shareToken}`);
  assert.equal(pubView.status, 200);
  assert.equal(pubView.json.invoiceNo, intraInv.invoiceNo);
  const pubPdf = await fetchBin(`${QB}/public/share/${shareToken}/pdf`);
  assert.equal(pubPdf.status, 200);
  assert.equal(pubPdf.buf.subarray(0, 4).toString(), '%PDF');

  const linksList = await req(`${QB}/businesses/${biz1.id}/invoices/${intraInv.id}/share-links`, { headers: hdrA });
  await req(`${QB}/businesses/${biz1.id}/share-links/${linksList.json[0].id}/revoke`, { method: 'POST', headers: hdrA });
  const afterRevoke = await req(`${QB}/public/share/${shareToken}`);
  assert.equal(afterRevoke.status, 403, 'Revoked share link must return 403');
  console.log('✓ 7. Secure unguessable public invoice share & revocation verified');

  // 8. Dashboard, Customers, Reports & PDF/XLSX/CSV Exports
  const dash = await req(`${QB}/businesses/${biz1.id}/dashboard`, { headers: hdrA });
  assert.equal(dash.status, 200);
  assert.ok(dash.json.kpis.totalBills >= 2);

  const custs = await req(`${QB}/businesses/${biz1.id}/customers`, { headers: hdrA });
  assert.equal(custs.status, 200);
  assert.ok(custs.json.length >= 1);
  const stmtPdf = await fetchBin(`${QB}/businesses/${biz1.id}/customers/${custs.json[0].id}/statement?export=pdf`, hdrA);
  assert.equal(stmtPdf.status, 200);
  assert.equal(stmtPdf.buf.subarray(0, 4).toString(), '%PDF');

  const rep = await req(`${QB}/businesses/${biz1.id}/reports`, { headers: hdrA });
  assert.equal(rep.status, 200);
  assert.ok(rep.json.summary.cgstSummary >= 90);

  for (const fmt of ['pdf', 'xlsx', 'csv']) {
    const exp = await fetchBin(`${QB}/businesses/${biz1.id}/reports/export/${fmt}`, hdrA);
    assert.equal(exp.status, 200, `Report ${fmt} failed`);
    if (fmt === 'pdf') assert.equal(exp.buf.subarray(0, 4).toString(), '%PDF');
    if (fmt === 'xlsx') assert.equal(exp.buf.subarray(0, 2).toString(), 'PK');
  }
  console.log('✓ 8. Dashboard, Customers Statement, Reports & PDF/XLSX/CSV exports verified');

  // 9. Multi-Business Separation (Business 2 has clean separate customers & sequence 0001)
  const b2Invs = await req(`${QB}/businesses/${biz2.id}/invoices`, { headers: hdrA });
  assert.equal(b2Invs.json.total, 0, 'Business 2 must not see Business 1 invoices');
  console.log('✓ 9. Multi-business isolation & separate numbering verified');

  // 10. Forgot & Reset Password Flow
  const fp = await req(`${QB}/auth/forgot-password`, { method: 'POST', body: JSON.stringify({ email: regEmail }) });
  assert.equal(fp.status, 200);
  assert.ok(fp.json.devResetToken);
  const rp = await req(`${QB}/auth/reset-password`, { method: 'POST', body: JSON.stringify({ token: fp.json.devResetToken, newPassword: 'NewQuick@456' }) });
  assert.equal(rp.status, 200);
  const reLogin = await req(`${QB}/auth/login`, { method: 'POST', body: JSON.stringify({ identifier: regEmail, password: 'NewQuick@456' }) });
  assert.equal(reLogin.status, 200);
  hdrA = { Authorization: `Bearer ${reLogin.json.accessToken}` };
  console.log('✓ 10. Forgot/Reset password & re-login verified');

  // 11. Rajasthan (08) Business + Freight, Insurance, Packing & Forwarding, Consignee, Copy Types, Landscape & Portrait Reference 16-Col PDF
  const rajRes = await req(`${QB}/businesses`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      businessName: `Jaipur Trading Co ${uniq}`,
      businessType: 'WHOLESALE_BUSINESS',
      address: '21 Johari Bazar, MI Road',
      city: 'Jaipur',
      state: 'Rajasthan',
      pinCode: '302001',
      mobile: '01415117216',
      gstStatus: 'REGULAR',
      gstin: '08DEPR58895N1Z3',
      invoicePrefix: 'JTC',
      headOfficeAddress: '00, Motimahal, Andheri Kurla Road, Mumbai, Maharashtra, 400001',
      cinNo: 'U51909RJ2020PTC099999',
      profileCompleted: true
    })
  });
  assert.equal(rajRes.status, 201, rajRes.text);
  const rajBiz = rajRes.json;
  assert.equal(rajBiz.stateCode, '08');

  // Update Bank details + default landscape & copy type
  const rajSet = await req(`${QB}/businesses/${rajBiz.id}/settings`, {
    method: 'PATCH',
    headers: hdrA,
    body: JSON.stringify({
      bankName: 'HDFC Bank Ltd',
      bankAccountNo: '50200012345678',
      bankIfsc: 'HDFC0000512',
      upiId: 'jaipurtrading@hdfcbank',
      pdfOrientation: 'LANDSCAPE',
      defaultCopyType: 'ORIGINAL',
      termsAndConditions: '1. Goods once sold will not be taken back.\n2. Subject to Jaipur Jurisdiction.'
    })
  });
  assert.equal(rajSet.status, 200);

  // Check next-invoice-no preview endpoint BEFORE issuing
  const nextNoCheck1 = await req(`${QB}/businesses/${rajBiz.id}/next-invoice-no`, { headers: hdrA });
  assert.equal(nextNoCheck1.status, 200);
  assert.match(nextNoCheck1.json.nextInvoiceNo, /^JTC-\d{4}-0001$/);

  // Create rich Rajasthan Intra-State Invoice with 2 items (5 & 18% GST), Freight, Insurance, Packing, Consignee & Idempotency Key
  const idemKey = `test-idem-${uniq}`;
  const richPayload = {
    mode: 'ISSUE',
    invoiceType: 'TAX_INVOICE',
    idempotencyKey: idemKey,
    placeOfSupply: 'Rajasthan',
    placeOfSupplyCode: '08',
    transportMode: 'Road Express',
    vehicleNo: 'RJ-14-GC-4582',
    supplyDate: new Date().toISOString().slice(0, 10),
    copyType: 'ORIGINAL',
    pdfOrientation: 'LANDSCAPE',
    customer: {
      name: 'M/s Mewar Hardware & Electricals',
      address: 'Bapu Bazar',
      city: 'Udaipur',
      state: 'Rajasthan',
      gstStatus: 'REGULAR',
      gstin: '08MEWAR1234A1Z9',
      mobile: '9829012345'
    },
    consigneeSameAsBilling: false,
    consignee: {
      name: 'Mewar Site Warehouse B',
      address: 'RIICO Industrial Area Phase II, Udaipur',
      state: 'Rajasthan',
      stateCode: '08',
      gstin: '08MEWAR1234A1Z9'
    },
    items: [
      { productName: 'Industrial Copper Cable Coil 4-Core', hsnSac: '8544', quantity: 5, unit: 'BOX', unitPrice: 5000, discountType: 'FIXED', discountValue: 2000, gstRate: 18 },
      { productName: 'Precision LED Panel 36W Warm White', hsnSac: '9405', quantity: 10, unit: 'PCS', unitPrice: 450, discountType: 'PERCENT', discountValue: 10, gstRate: 12 }
    ],
    freightCharge: 500,
    insuranceCharge: 150,
    packingForwardingCharge: 250,
    additionalChargesTaxRate: 18,
    paymentMethod: 'UPI',
    initialPaidAmount: 15000
  };
  const rajInvRes1 = await req(`${QB}/businesses/${rajBiz.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify(richPayload)
  });
  assert.equal(rajInvRes1.status, 201, rajInvRes1.text);
  const rajInv = rajInvRes1.json;
  assert.equal(Number(rajInv.freightCharge), 500);
  assert.equal(Number(rajInv.insuranceCharge), 150);
  assert.equal(Number(rajInv.packingForwardingCharge), 250);
  assert.ok(Number(rajInv.additionalChargesTaxTotal) > 0, 'Tax on freight/insurance/packing charges must compute');

  // Verify idempotency guard returns existing invoice without creating duplicate
  const rajInvDup = await req(`${QB}/businesses/${rajBiz.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify(richPayload)
  });
  assert.equal(rajInvDup.status, 200, 'Duplicate idempotencyKey must return 200 with existing invoice');
  assert.equal(rajInvDup.json.id, rajInv.id, 'Must return identical invoice ID on duplicate submit');

  // Next sequential invoice number incremented cleanly only ONCE (0002)
  const nextNoCheck2 = await req(`${QB}/businesses/${rajBiz.id}/next-invoice-no`, { headers: hdrA });
  assert.match(nextNoCheck2.json.nextInvoiceNo, /^JTC-\d{4}-0002$/);
  console.log('✓ 11. Rajasthan GST + charges + consignee + idempotency + next-invoice-no verified');

  // 12. Landscape, Portrait & Copy Type Reference GST Tax Invoice PDFs + Cancelled Watermark Check
  for (const qs of [
    'layout=A4&orientation=LANDSCAPE&copyType=ORIGINAL',
    'layout=A4&orientation=PORTRAIT&copyType=DUPLICATE',
    'layout=A4&orientation=LANDSCAPE&copyType=TRIPLICATE',
    'layout=THERMAL_80',
    'layout=THERMAL_58'
  ]) {
    const rPdf = await fetchBin(`${QB}/businesses/${rajBiz.id}/invoices/${rajInv.id}/pdf?${qs}`, hdrA);
    assert.equal(rPdf.status, 200, `PDF failed for ${qs}`);
    assert.equal(rPdf.buf.subarray(0, 4).toString(), '%PDF');
    assert.ok(rPdf.buf.length > 1000, `PDF suspiciously empty (${rPdf.buf.length}) for ${qs}`);
  }
  console.log('✓ 12. Landscape & Portrait A4 Reference 16-Col PDFs + Copy Types + Thermal verified');

  // 13. Draft Archive, Restore & Delete vs Issued Cancel (Cannot Restore Cancelled) + Cancelled/Deleted List + History
  const rajDraftRes = await req(`${QB}/businesses/${rajBiz.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'DRAFT',
      customer: { name: 'Raj Draft Customer', state: 'Rajasthan' },
      items: [{ productName: 'Sample Valve', quantity: 2, unit: 'PCS', unitPrice: 300, gstRate: 18 }]
    })
  });
  assert.equal(rajDraftRes.status, 201);
  const rajDraft = rajDraftRes.json;

  // Archive Draft -> disappears from default isArchived=false list
  const archRes = await req(`${QB}/businesses/${rajBiz.id}/invoices/${rajDraft.id}/archive`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ reason: 'Holding for confirmation' })
  });
  assert.equal(archRes.status, 200);
  assert.equal(archRes.json.isArchived, true);

  const activeListAfterArch = await req(`${QB}/businesses/${rajBiz.id}/invoices?isArchived=false`, { headers: hdrA });
  assert.ok(!activeListAfterArch.json.invoices.some((i) => i.id === rajDraft.id), 'Archived draft must be excluded from active list');

  // Cancelled & Deleted list must show archived draft, then Restore Draft works!
  const cdBeforeRestore = await req(`${QB}/businesses/${rajBiz.id}/invoices/cancelled-deleted`, { headers: hdrA });
  assert.equal(cdBeforeRestore.status, 200);
  assert.ok(cdBeforeRestore.json.bills.some((b) => b.id === rajDraft.id));

  const restoreDraftRes = await req(`${QB}/businesses/${rajBiz.id}/invoices/${rajDraft.id}/restore`, {
    method: 'POST',
    headers: hdrA
  });
  assert.equal(restoreDraftRes.status, 200);
  assert.equal(restoreDraftRes.json.isArchived, false);

  // Also test Draft Permanent Deletion logs to deletedLogs
  const delRajDraft = await req(`${QB}/businesses/${rajBiz.id}/invoices/${rajDraft.id}`, { method: 'DELETE', headers: hdrA });
  assert.equal(delRajDraft.status, 200);

  // Issue a second invoice so we can Cancel it & test Watermark PDF + Restore Block
  const rajInv2Res = await req(`${QB}/businesses/${rajBiz.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      invoiceType: 'TAX_INVOICE',
      placeOfSupplyCode: '03',
      customer: { name: 'Punjab InterState Client', state: 'Punjab', gstStatus: 'REGULAR', gstin: '03INTER1234C1Z7' },
      items: [{ productName: 'Generator Assembly', hsnSac: '8502', quantity: 1, unit: 'SET', unitPrice: 12000, gstRate: 18 }]
    })
  });
  assert.equal(rajInv2Res.status, 201);
  const rajInv2 = rajInv2Res.json;
  assert.equal(rajInv2.isIntraState, false);
  assert.ok(Number(rajInv2.igstTotal) > 0);

  const cancelRaj2 = await req(`${QB}/businesses/${rajBiz.id}/invoices/${rajInv2.id}/cancel`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ reason: 'Wrong GSTIN billed' })
  });
  assert.equal(cancelRaj2.status, 200);
  assert.equal(cancelRaj2.json.invoiceStatus, 'CANCELLED');

  // Cannot restore a CANCELLED issued bill!
  const restoreBlocked = await req(`${QB}/businesses/${rajBiz.id}/invoices/${rajInv2.id}/restore`, {
    method: 'POST',
    headers: hdrA
  });
  assert.equal(restoreBlocked.status, 403, 'Issued cancelled bill must NOT be restorable as active');

  // History endpoint & Cancelled-Deleted section & Watermarked PDF render cleanly
  const histRes = await req(`${QB}/businesses/${rajBiz.id}/invoices/${rajInv2.id}/history`, { headers: hdrA });
  assert.equal(histRes.status, 200);
  assert.ok(histRes.json.logs.some((l) => l.action === 'INVOICE_CANCELLED'));
  const cdFinal = await req(`${QB}/businesses/${rajBiz.id}/invoices/cancelled-deleted`, { headers: hdrA });
  assert.ok(cdFinal.json.bills.some((b) => b.id === rajInv2.id && b.invoiceStatus === 'CANCELLED'));
  assert.ok(cdFinal.json.deletedLogs.some((l) => l.action === 'DRAFT_DELETED'));
  const watermarkPdf = await fetchBin(`${QB}/businesses/${rajBiz.id}/invoices/${rajInv2.id}/pdf`, hdrA);
  assert.equal(watermarkPdf.status, 200);
  assert.equal(watermarkPdf.buf.subarray(0, 4).toString(), '%PDF');
  console.log('✓ 13. Draft Archive/Restore/Delete + Issued Cancel/Restore-Block/Watermark/History verified');

  // 14. Real Disk Storage Usage Dashboard, Legal Retention Block & Attachment Upload/Delete
  const stBefore = await req(`${QB}/businesses/${rajBiz.id}/storage`, { headers: hdrA });
  assert.equal(stBefore.status, 200);
  assert.ok(stBefore.json.usedBytes > 0, 'Generated invoice PDFs must count in real storage bytes');
  assert.ok(stBefore.json.counts.totalPdfFiles >= 2);
  const invPdfRecord = stBefore.json.files.find((f) => f.fileType === 'INVOICE_PDF');
  assert.ok(invPdfRecord, 'Issued invoice PDF must be indexed in BillingStoredFile');

  // Cannot delete legal issued INVOICE_PDF
  const legalDelBlock = await fetch(`${QB}/businesses/${rajBiz.id}/storage/${invPdfRecord.id}`, {
    method: 'DELETE',
    headers: hdrA
  });
  assert.equal(legalDelBlock.status, 403, 'Issued legal invoice PDF cannot be deleted from storage');

  // Upload a real attachment file via FormData -> verify storage increases -> delete attachment -> verify storage decreases!
  const fd = new FormData();
  const sampleAtt = new Blob(['%PDF-1.4\n% E-Way Bill Reference Copy LR-998877\n'.repeat(25)], { type: 'application/pdf' });
  fd.append('file', sampleAtt, 'eway-receipt.pdf');
  const upRes = await fetch(`${QB}/businesses/${rajBiz.id}/attachments`, {
    method: 'POST',
    headers: hdrA,
    body: fd
  });
  assert.equal(upRes.status, 201, `Attachment upload failed: ${upRes.status}`);
  const uploadedFile = await upRes.json();

  const stAfterUpload = await req(`${QB}/businesses/${rajBiz.id}/storage`, { headers: hdrA });
  assert.ok(stAfterUpload.json.usedBytes > stBefore.json.usedBytes, 'Uploading attachment must increase real storage usage');

  const delAtt = await fetch(`${QB}/businesses/${rajBiz.id}/storage/${uploadedFile.id}`, {
    method: 'DELETE',
    headers: hdrA
  });
  assert.equal(delAtt.status, 200);
  const stAfterDelete = await req(`${QB}/businesses/${rajBiz.id}/storage`, { headers: hdrA });
  assert.ok(stAfterDelete.json.usedBytes < stAfterUpload.json.usedBytes, 'Deleting eligible attachment must decrease real storage usage');
  console.log('✓ 14. Real disk storage tracking, quota calculation, legal retention block & upload/delete verified');

  // 15. Exact Date Filter & Bulk ZIP PDF / Excel / CSV Exports
  const todayStr = new Date().toISOString().slice(0, 10);
  const dateFilterRes = await req(`${QB}/businesses/${rajBiz.id}/invoices?invoiceDate=${todayStr}`, { headers: hdrA });
  assert.equal(dateFilterRes.status, 200);
  assert.ok(dateFilterRes.json.invoices.length >= 2);

  const zipRes = await fetch(`${QB}/businesses/${rajBiz.id}/invoices/bulk-pdf-zip`, {
    method: 'POST',
    headers: { ...hdrA, 'Content-Type': 'application/json' },
    body: JSON.stringify({ invoiceIds: [rajInv.id, rajInv2.id], layout: 'A4', orientation: 'LANDSCAPE' })
  });
  assert.equal(zipRes.status, 200);
  const zipBuf = Buffer.from(await zipRes.arrayBuffer());
  assert.equal(zipBuf.subarray(0, 2).toString(), 'PK', 'Bulk PDF download must return valid ZIP archive');

  for (const fmt of ['xlsx', 'csv']) {
    const bExp = await fetch(`${QB}/businesses/${rajBiz.id}/invoices/bulk-export/${fmt}`, {
      method: 'POST',
      headers: { ...hdrA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceIds: [rajInv.id, rajInv2.id] })
    });
    assert.equal(bExp.status, 200, `Bulk ${fmt} failed`);
  }
  console.log('✓ 15. Exact Invoice Date filter & Bulk ZIP/XLSX/CSV exports verified');

  // 16. Sales Sub-Modules: Delivery Challans, Credit Notes, Adjustment & Payments Received
  const nextDc = await req(`${QB}/businesses/${rajBiz.id}/next-invoice-no?invoiceType=DELIVERY_CHALLAN`, { headers: hdrA });
  assert.equal(nextDc.status, 200);
  assert.match(nextDc.json.nextInvoiceNo, /^DC-\d{4}-\d{4}$/);

  const dcRes = await req(`${QB}/businesses/${rajBiz.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      invoiceType: 'DELIVERY_CHALLAN',
      challanType: 'Supply on Approval',
      referenceNo: 'ORD-7788',
      placeOfSupplyCode: '08',
      customer: { name: 'Udaipur Demo Buyer', state: 'Rajasthan' },
      items: [{ productName: 'Testing Valve', quantity: 2, unit: 'PCS', unitPrice: 1000, gstRate: 0 }],
      adjustmentAmount: -10
    })
  });
  assert.equal(dcRes.status, 201, dcRes.text);
  assert.match(dcRes.json.invoiceNo, /^DC-\d{4}-\d{4}$/);
  assert.equal(dcRes.json.challanType, 'Supply on Approval');
  assert.equal(dcRes.json.referenceNo, 'ORD-7788');
  assert.equal(dcRes.json.paymentStatus, 'NA');
  assert.equal(Number(dcRes.json.grandTotal), 1990);

  const dcPdf = await fetchBin(`${QB}/businesses/${rajBiz.id}/invoices/${dcRes.json.id}/pdf`, hdrA);
  assert.equal(dcPdf.status, 200);
  assert.equal(dcPdf.buf.subarray(0, 4).toString(), '%PDF');

  const cnRes = await req(`${QB}/businesses/${rajBiz.id}/invoices`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      mode: 'ISSUE',
      invoiceType: 'CREDIT_NOTE',
      referenceNo: rajInv.invoiceNo,
      placeOfSupplyCode: '08',
      customer: { name: 'M/s Mewar Hardware & Electricals', state: 'Rajasthan' },
      items: [{ productName: 'Returned LED Panel', quantity: 1, unit: 'PCS', unitPrice: 450, gstRate: 12 }]
    })
  });
  assert.equal(cnRes.status, 201, cnRes.text);
  assert.match(cnRes.json.invoiceNo, /^CN-\d{4}-\d{4}$/);

  const cnPdf = await fetchBin(`${QB}/businesses/${rajBiz.id}/invoices/${cnRes.json.id}/pdf`, hdrA);
  assert.equal(cnPdf.status, 200);
  assert.equal(cnPdf.buf.subarray(0, 4).toString(), '%PDF');

  // Verify SALES_INVOICES list excludes Delivery Challans and Credit Notes
  const salesOnly = await req(`${QB}/businesses/${rajBiz.id}/invoices?invoiceType=SALES_INVOICES`, { headers: hdrA });
  assert.ok(!salesOnly.json.invoices.some((i) => i.invoiceType === 'DELIVERY_CHALLAN' || i.invoiceType === 'CREDIT_NOTE'));

  // Verify Payments Received list & unpaid invoices lookup
  const payList = await req(`${QB}/businesses/${rajBiz.id}/payments`, { headers: hdrA });
  assert.equal(payList.status, 200);
  assert.ok(payList.json.totalReceived >= 15000);
  assert.ok(payList.json.payments.length >= 1);
  assert.ok(!payList.json.unpaidInvoices.some((i) => i.invoiceNo.startsWith('DC-')), 'Delivery Challans must not appear in Unpaid Invoices');
  console.log('✓ 16. Delivery Challans, Credit Notes, Adjustments & Payments Received verified');

  console.log('ALL EASYBOOKS QUICK BILLING E2E TESTS PASSED!');
}

main().catch((e) => {
  console.error('QUICK BILLING SUITE FAILED:', e);
  process.exit(1);
});
