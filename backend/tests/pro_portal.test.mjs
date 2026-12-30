import assert from 'node:assert/strict';

const BASE = process.env.EASYBOOKS_API_URL || 'http://localhost:4002/api/v1';
const PRO = `${BASE}/pro`;
const PORTAL = `${BASE}/client-portal`;

async function req(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options.isFormData ? {} : { 'Content-Type': 'application/json' }),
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

async function fetchBin(url, headers = {}) {
  const res = await fetch(url, { headers });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buf };
}

async function runSuite() {
  console.log('=== EasyBooks Professional & Read-Only Client Portal Verification Suite ===');
  const uniq = Date.now();

  // --------------------------------------------------------------------------
  // SCENARIO 1: CA FIRM REGISTRATION, MULTI-CLIENT WORKSPACE & EMPLOYEE ISOLATION
  // --------------------------------------------------------------------------
  const caReg = await req(`${PRO}/auth/register`, {
    method: 'POST',
    body: JSON.stringify({
      accountType: 'CA_FIRM',
      fullName: 'CAVikram Mehta',
      email: `ca_vikram_${uniq}@example.com`,
      mobile: '9820011223',
      password: 'ProSecure@123',
      confirmPassword: 'ProSecure@123',
      firmName: `Mehta & Associates LLP ${uniq}`,
      address: '402 Nariman Chambers',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
      pinCode: '400021',
      caMembershipNo: '142857',
      firmRegistrationNo: '118920W',
      designation: 'Managing Partner',
      practiceType: 'Statutory & Tax Audit'
    })
  });
  assert.equal(caReg.status, 201, `CA register failed: ${caReg.text}`);
  assert.ok(caReg.json.accessToken, 'CA registration must return Pro accessToken');
  assert.match(caReg.json.user.employeeId, /^\d{7}$/, 'CA Owner ID must be exactly 7 digits');
  assert.ok(['UNVERIFIED', 'PENDING_REVIEW'].includes(caReg.json.workspace.credentialStatus), 'Credential must never be auto-verified on registration');
  const caToken = caReg.json.accessToken;
  const caHeaders = { Authorization: `Bearer ${caToken}` };

  // Verify CA Owner can log in with BOTH email and 7-digit ID
  const caEmailLogin = await req(`${PRO}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: `ca_vikram_${uniq}@example.com`, password: 'ProSecure@123' })
  });
  assert.equal(caEmailLogin.status, 200, 'CA Owner must log in via Email');
  const caIdLogin = await req(`${PRO}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: caReg.json.user.employeeId, password: 'ProSecure@123' })
  });
  assert.equal(caIdLogin.status, 200, 'CA Owner must log in via 7-digit Owner ID');

  // Create Client A1 & Client A2
  const c1Res = await req(`${PRO}/clients`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({
      companyName: `Orion Precision Pvt Ltd ${uniq}`,
      businessType: 'PVT_LTD',
      industry: 'Manufacturing',
      city: 'Pune',
      state: 'Maharashtra',
      contactPerson: 'Rohan Deshmukh',
      email: `orion_${uniq}@client.com`,
      mobile: '9811122233',
      pan: 'AABCO1234F',
      gstin: '27AABCO1234F1Z2',
      cin: 'U29100MH2019PTC123456',
      financialYearLabel: '2025-26',
      fyStartDate: '2025-04-01',
      fyEndDate: '2026-03-31',
      gstRegistered: true
    })
  });
  assert.equal(c1Res.status, 201, `Create Client A1 failed: ${c1Res.text}`);
  const clientA1 = c1Res.json;
  assert.ok(clientA1.financialYears.length >= 1, 'FY must be seeded on client creation');
  const fyA1Id = clientA1.financialYears[0].id;

  const c2Res = await req(`${PRO}/clients`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({
      companyName: `Zenith Traders LLP ${uniq}`,
      businessType: 'LLP',
      industry: 'Wholesale',
      city: 'Ahmedabad',
      state: 'Gujarat',
      contactPerson: 'Neha Patel',
      email: `zenith_${uniq}@client.com`,
      mobile: '9822233344',
      pan: 'AABCZ9999K',
      financialYearLabel: '2025-26',
      fyStartDate: '2025-04-01',
      fyEndDate: '2026-03-31'
    })
  });
  assert.equal(c2Res.status, 201, `Create Client A2 failed: ${c2Res.text}`);
  const clientA2 = c2Res.json;

  // Verify CA Owner gets unmasked confidential IDs & folders exist via GET /folders
  const c1DetailOwner = await req(`${PRO}/clients/${clientA1.id}`, { headers: caHeaders });
  assert.equal(c1DetailOwner.status, 200);
  assert.equal(c1DetailOwner.json.client.pan, 'AABCO1234F');
  const foldersRes = await req(`${PRO}/clients/${clientA1.id}/folders`, { headers: caHeaders });
  assert.equal(foldersRes.status, 200);
  assert.ok(foldersRes.json.length >= 6, 'Client folders should be auto-provisioned');

  // Create Audit Employee via Invite + Acceptance
  const empInvite = await req(`${PRO}/employees`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({
      mode: 'INVITE',
      fullName: 'Ananya Audit Junior',
      email: `ananya_jr_${uniq}@example.com`,
      mobile: '9833344455',
      designation: 'Audit Executive',
      department: 'Statutory Audit',
      roleKey: 'AUDIT_EMPLOYEE'
    })
  });
  assert.equal(empInvite.status, 201, `Invite employee failed: ${empInvite.text}`);
  const invToken = empInvite.json.inviteToken;
  assert.ok(invToken, 'Invite token must be generated');

  const empAccept = await req(`${PRO}/auth/accept-invitation`, {
    method: 'POST',
    body: JSON.stringify({
      token: invToken,
      password: 'JrPassword@123'
    })
  });
  assert.equal(empAccept.status, 201, `Employee accept invite failed: ${empAccept.text}`);
  assert.match(empAccept.json.user.employeeId, /^\d{6}$/, 'Employee ID must be exactly 6 digits');
  const jrToken = empAccept.json.accessToken;
  const jrHeaders = { Authorization: `Bearer ${jrToken}` };
  const jrUserId = empAccept.json.user.id;

  // Verify Employee logs in with 6-digit ID ONLY (email blocked with 403)
  const jrIdLogin = await req(`${PRO}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: empAccept.json.user.employeeId, password: 'JrPassword@123' })
  });
  assert.equal(jrIdLogin.status, 200, 'Employee must log in via 6-digit Employee ID');
  const jrEmailLogin = await req(`${PRO}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: `ananya_jr_${uniq}@example.com`, password: 'JrPassword@123' })
  });
  assert.equal(jrEmailLogin.status, 403, 'Employee email login must be rejected');

  // Before assignment, Junior cannot see either client
  const jrClientsEmpty = await req(`${PRO}/clients`, { headers: jrHeaders });
  assert.equal(jrClientsEmpty.status, 200);
  assert.equal(jrClientsEmpty.json.length, 0, 'Unassigned employee must see 0 clients');

  // Assign Junior ONLY to Client A1
  const assignRes = await req(`${PRO}/clients/${clientA1.id}/assignments`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({
      userId: jrUserId,
      responsibility: 'Audit Prep & Vouching',
      canViewFinancials: true,
      canEditFinancials: true,
      canManageDocs: true,
      canManageAudit: true
    })
  });
  assert.equal(assignRes.status, 201, `Assign employee failed: ${assignRes.text}`);

  const jrClientsNow = await req(`${PRO}/clients`, { headers: jrHeaders });
  assert.equal(jrClientsNow.json.length, 1);
  assert.equal(jrClientsNow.json[0].id, clientA1.id);

  // Junior blocked from Client A2 (IDOR check)
  const jrBlockedA2 = await req(`${PRO}/clients/${clientA2.id}`, { headers: jrHeaders });
  assert.equal(jrBlockedA2.status, 403, 'Junior must get 403 accessing unassigned Client A2');

  // Junior cannot see unmasked PAN (lacks pro.client.sensitive)
  const jrClientA1Detail = await req(`${PRO}/clients/${clientA1.id}`, { headers: jrHeaders });
  assert.equal(jrClientA1Detail.status, 200);
  assert.notEqual(jrClientA1Detail.json.client.pan, 'AABCO1234F', 'Sensitive tax IDs must be masked for Junior');
  assert.ok(jrClientA1Detail.json.client.pan.includes('*'), 'Masked PAN should show stars');

  // Upload a Shared Document & Restricted Working Doc to Client A1
  const formShared = new FormData();
  formShared.append('title', 'Signed Bank Statement March');
  formShared.append('category', 'BANK_STATEMENT');
  formShared.append('sharedWithClient', 'true');
  formShared.append('financialYearId', fyA1Id);
  formShared.append('files', new Blob(['Bank Statement Dummy PDF Body'], { type: 'application/pdf' }), 'bank-march.pdf');
  const docUploadRes = await req(`${PRO}/clients/${clientA1.id}/documents`, {
    method: 'POST',
    isFormData: true,
    headers: caHeaders,
    body: formShared
  });
  assert.equal(docUploadRes.status, 201, `Doc upload failed: ${docUploadRes.text}`);
  const sharedDocId = docUploadRes.json[0].id;

  // Bulk Import Financial Records + Bank Reconciliation + Risk Scan
  const bulkFin = await req(`${PRO}/clients/${clientA1.id}/financial-records/bulk`, {
    method: 'POST',
    headers: jrHeaders,
    body: JSON.stringify({
      financialYearId: fyA1Id,
      entries: [
        { entryDate: '2026-01-10', entryType: 'SALES_REVENUE', accountHead: 'Domestic Manufacturing Sales', counterparty: 'Bharat Infra', invoiceRef: 'INV-101', creditAmount: 250000, taxAmount: 45000 },
        { entryDate: '2026-01-10', entryType: 'SALES_REVENUE', accountHead: 'Domestic Manufacturing Sales', counterparty: 'Bharat Infra', invoiceRef: 'INV-101', creditAmount: 250000, taxAmount: 45000 },
        { entryDate: '2026-01-12', entryType: 'DIRECT_EXPENSE', accountHead: 'Raw Steel Purchase', counterparty: 'SteelCorp', invoiceRef: 'PUR-44', debitAmount: 180000 },
        { entryDate: '2026-01-15', entryType: 'INDIRECT_EXPENSE', accountHead: 'Office Rent', counterparty: 'Metro Realtors', debitAmount: 40000 }
      ]
    })
  });
  assert.equal(bulkFin.status, 201, `Bulk finance failed: ${bulkFin.text}`);
  assert.equal(bulkFin.json.importedCount, 4);

  const scanRes = await req(`${PRO}/clients/${clientA1.id}/risk-alerts/scan`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({ financialYearId: fyA1Id })
  });
  assert.equal(scanRes.status, 200, `Risk scan failed: ${scanRes.text}`);
  assert.ok(scanRes.json.alerts.some((a) => a.alertType === 'DUPLICATE_PAYMENT'), 'Risk scanner should detect duplicate INV-101');

  // Create Audit Engagement, Working Paper, Query (sharedWithClient)
  const auditRes = await req(`${PRO}/clients/${clientA1.id}/audits`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({
      name: 'FY 2025-26 Statutory Financial Audit',
      auditType: 'STATUTORY_AUDIT',
      financialYearId: fyA1Id
    })
  });
  assert.equal(auditRes.status, 201, `Create audit failed: ${auditRes.text}`);

  const wpRes = await req(`${PRO}/clients/${clientA1.id}/working-papers`, {
    method: 'POST',
    headers: jrHeaders,
    body: JSON.stringify({
      engagementId: auditRes.json.id,
      financialYearId: fyA1Id,
      title: 'Bank & Revenue Vouching Schedule',
      linkedLedger: 'Domestic Manufacturing Sales',
      calculationsText: 'Matched 2 sales invoices totaling 5,00,000.'
    })
  });
  assert.equal(wpRes.status, 201);
  assert.equal(wpRes.json.refNo, 'WP-001');

  const queryRes = await req(`${PRO}/clients/${clientA1.id}/queries`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({
      engagementId: auditRes.json.id,
      subject: 'Clarify duplicate INV-101 billing',
      description: 'Please confirm if INV-101 was posted twice by mistake.',
      sharedWithClient: true,
      priority: 'HIGH'
    })
  });
  assert.equal(queryRes.status, 201);
  const sharedQueryId = queryRes.json.id;

  // Generate Financial Report -> Attempt unauthorized publish as Junior (403) -> Owner Finalizes & Publishes -> Export PDF & ZIP
  const repRes = await req(`${PRO}/clients/${clientA1.id}/reports`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({
      reportType: 'AUDIT_SUMMARY',
      title: 'Statutory Financial Review Report FY 2025-26',
      financialYearId: fyA1Id,
      engagementId: auditRes.json.id
    })
  });
  assert.equal(repRes.status, 201, `Report gen failed: ${repRes.text}`);
  const reportA1Id = repRes.json.id;

  const jrPublishAttempt = await req(`${PRO}/reports/${reportA1Id}/status`, {
    method: 'PATCH',
    headers: jrHeaders,
    body: JSON.stringify({ status: 'PUBLISHED', sharedWithClient: true })
  });
  assert.equal(jrPublishAttempt.status, 403, 'Junior without pro.report.publish must be blocked from publishing');

  const pubRes = await req(`${PRO}/reports/${reportA1Id}/status`, {
    method: 'PATCH',
    headers: caHeaders,
    body: JSON.stringify({ status: 'PUBLISHED', sharedWithClient: true, changeNote: 'Partner sign-off for client delivery' })
  });
  assert.equal(pubRes.status, 200);
  assert.equal(pubRes.json.status, 'PUBLISHED');

  // Create unpublished report for Client A2 (to verify IDOR in Scenario 2)
  const repA2Res = await req(`${PRO}/clients/${clientA2.id}/reports`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({ reportType: 'PROFIT_LOSS', title: 'Zenith Confidential P&L' })
  });
  assert.equal(repA2Res.status, 201);
  const reportA2Id = repA2Res.json.id;

  const pdfExport = await fetchBin(`${PRO}/reports/${reportA1Id}/export/pdf`, caHeaders);
  assert.equal(pdfExport.status, 200);
  assert.equal(pdfExport.buf.subarray(0, 4).toString(), '%PDF', 'Report export must produce valid PDF');

  const jrPdfExport = await fetchBin(`${PRO}/reports/${reportA1Id}/export/pdf`, jrHeaders);
  assert.equal(jrPdfExport.status, 200, 'Assigned employee must be able to download assigned client report PDF');
  assert.equal(jrPdfExport.buf.subarray(0, 4).toString(), '%PDF');

  const zipExport = await fetchBin(`${PRO}/clients/${clientA1.id}/export-zip`, caHeaders);
  assert.equal(zipExport.status, 200);
  assert.equal(zipExport.buf.subarray(0, 2).toString(), 'PK', 'Bulk export must produce valid ZIP archive');

  // --------------------------------------------------------------------------
  // SCENARIO 2: READ-ONLY CLIENT PORTAL, IDOR PROTECTION & ACCESS REVOCATION
  // --------------------------------------------------------------------------
  const portalCreate = await req(`${PRO}/clients/${clientA1.id}/portal-access`, {
    method: 'POST',
    headers: caHeaders,
    body: JSON.stringify({
      email: `rohan_${uniq}@client.com`,
      contactName: 'Rohan Deshmukh',
      allowClientUpload: false
    })
  });
  assert.equal(portalCreate.status, 201, `Create portal access failed: ${portalCreate.text}`);
  const portalInviteToken = portalCreate.json.inviteToken;
  const portalAccessId = portalCreate.json.id;

  const portalActivate = await req(`${PORTAL}/activate`, {
    method: 'POST',
    body: JSON.stringify({
      token: portalInviteToken,
      password: 'ClientPass@123'
    })
  });
  assert.equal(portalActivate.status, 200, `Portal activate failed: ${portalActivate.text}`);
  const clientToken = portalActivate.json.accessToken;
  const clientHeaders = { Authorization: `Bearer ${clientToken}` };

  const portalDash = await req(`${PORTAL}/dashboard`, { headers: clientHeaders });
  assert.equal(portalDash.status, 200);
  assert.equal(portalDash.json.readOnly, true);
  assert.equal(portalDash.json.publishedReports.length, 1);
  assert.equal(portalDash.json.publishedReports[0].id, reportA1Id);
  assert.equal(portalDash.json.sharedDocuments.length, 1);

  const clientPdf = await fetchBin(`${PORTAL}/reports/${reportA1Id}/pdf`, clientHeaders);
  assert.equal(clientPdf.status, 200);
  assert.equal(clientPdf.buf.subarray(0, 4).toString(), '%PDF');

  const clientQueryReply = await req(`${PORTAL}/queries/${sharedQueryId}/respond`, {
    method: 'POST',
    headers: clientHeaders,
    body: JSON.stringify({ response: 'Confirmed, INV-101 duplicate will be credited via credit note.' })
  });
  assert.equal(clientQueryReply.status, 200);

  // Security Checks for Client Portal
  const clientUploadBlocked = await req(`${PORTAL}/documents/upload`, {
    method: 'POST',
    headers: clientHeaders,
    body: JSON.stringify({})
  });
  assert.equal(clientUploadBlocked.status, 403, 'Upload must be blocked when allowClientUpload is false');

  const clientIdorReport = await req(`${PORTAL}/reports/${reportA2Id}/pdf`, { headers: clientHeaders });
  assert.equal(clientIdorReport.status, 403, 'Client A1 must NOT download Client A2 report (IDOR check)');

  const clientBlockedOnPro = await req(`${PRO}/clients/${clientA1.id}`, { headers: clientHeaders });
  assert.equal(clientBlockedOnPro.status, 403, 'Client Portal JWT must NOT access Pro Workspace endpoints');

  // Revoke Client Portal Access -> immediate rejection
  const disablePortal = await req(`${PRO}/portal-access/${portalAccessId}`, {
    method: 'PATCH',
    headers: caHeaders,
    body: JSON.stringify({ isEnabled: false })
  });
  assert.equal(disablePortal.status, 200);

  const clientAfterRevoke = await req(`${PORTAL}/dashboard`, { headers: clientHeaders });
  assert.ok([401, 403].includes(clientAfterRevoke.status), 'Disabled Client Portal access must block immediately');

  // --------------------------------------------------------------------------
  // SCENARIO 3: CROSS-WORKSPACE TENANT ISOLATION
  // --------------------------------------------------------------------------
  const firmBReg = await req(`${PRO}/auth/register`, {
    method: 'POST',
    body: JSON.stringify({
      accountType: 'DIRECTOR_OWNER',
      fullName: 'Director Arjun Rao',
      email: `dir_arjun_${uniq}@example.com`,
      mobile: '9844455566',
      password: 'FirmB@Password123',
      confirmPassword: 'FirmB@Password123',
      firmName: `Apex Group Holdings ${uniq}`,
      address: 'Bandra Kurla Complex',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
      pinCode: '400051',
      cinNo: 'U74999MH2020PTC222111',
      designation: 'Managing Director'
    })
  });
  assert.equal(firmBReg.status, 201);
  const firmBHeaders = { Authorization: `Bearer ${firmBReg.json.accessToken}` };

  const crossWsClient = await req(`${PRO}/clients/${clientA1.id}`, { headers: firmBHeaders });
  assert.ok([403, 404].includes(crossWsClient.status), 'Workspace B must never access Workspace A client');

  const crossWsDoc = await req(`${PRO}/documents/${sharedDocId}/download`, { headers: firmBHeaders });
  assert.equal(crossWsDoc.status, 404, 'Workspace B must not download Workspace A document');

  // --------------------------------------------------------------------------
  // SCENARIO 4: CROSS-PORTAL ISOLATION WITH EXISTING BUSINESS ERP
  // --------------------------------------------------------------------------
  const erpReg = await req(`${BASE}/auth/owner-register`, {
    method: 'POST',
    body: JSON.stringify({
      ownerFullName: 'ERP Store Owner',
      companyName: `Retail Mart ${uniq}`,
      email: `erp_store_${uniq}@example.com`,
      mobile: '9855566677',
      username: `erp_store_${uniq}`,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessType: 'Retail Shop',
      gstin: '27ABCDE9999F1Z5',
      address: 'MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      stateCode: '27',
      pinCode: '411001'
    })
  });
  assert.equal(erpReg.status, 201, `ERP owner register failed: ${erpReg.text}`);
  const erpToken = erpReg.json.accessToken;

  const erpBlockedFromPro = await req(`${PRO}/dashboard`, {
    headers: { Authorization: `Bearer ${erpToken}` }
  });
  assert.equal(erpBlockedFromPro.status, 403, 'ERP JWT must be rejected from Pro Workspace');

  const proBlockedFromErp = await req(`${BASE}/branches`, { headers: caHeaders });
  assert.ok([401, 403].includes(proBlockedFromErp.status), 'Pro JWT must be rejected from Business ERP routes');

  console.log('ALL EASYBOOKS PROFESSIONAL & CLIENT PORTAL TESTS PASSED!');
}

runSuite().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
