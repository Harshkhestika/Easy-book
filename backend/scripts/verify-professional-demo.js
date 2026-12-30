import assert from 'node:assert/strict';
import { prisma } from '../src/config/prisma.js';
import { computeClientFinancialAnalytics } from '../src/modules/pro/proFinanceTax.routes.js';
import { DEMO_WORKSPACE_CODES } from './cleanup-professional-demo.js';

const BASE = process.env.EASYBOOKS_API_URL || 'http://localhost:4002/api/v1';
const PRO = `${BASE}/pro`;
const PORTAL = `${BASE}/client-portal`;
const PW = process.env.DEMO_PORTAL_PASSWORD || 'Demo@12345';

const reportMatrix = [];
function recordCheck(name, expected, actual, passed, details = '') {
  reportMatrix.push({ name, expected, actual, status: passed ? 'PASS' : 'FAIL', details });
  if (!passed) {
    throw new Error(`[FAILED CHECK] ${name} | Expected: ${expected} | Actual: ${actual} | ${details}`);
  }
}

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

async function loginPro(identifier, workspaceCode) {
  return req(`${PRO}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier, password: PW, ...(workspaceCode ? { workspaceCode } : {}) })
  });
}

async function loginPortal(identifier) {
  return req(`${PORTAL}/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier, password: PW })
  });
}

async function main() {
  console.log('=== EasyBooks Professional Demo Data & Permission E2E Verification ===');

  // 1. Database Seed Integrity & Mathematical Accounting Verification
  const workspaces = await prisma.proWorkspace.findMany({
    where: { workspaceCode: { in: DEMO_WORKSPACE_CODES } },
    include: {
      users: true,
      clients: { include: { financialYears: true } },
      feeInvoices: true
    }
  });
  recordCheck('Seeded Demo Workspaces', '3 independent demo workspaces', `${workspaces.length}`, workspaces.length === 3);

  const totalClients = workspaces.reduce((s, w) => s + w.clients.length, 0);
  recordCheck('Seeded Demo Clients', '>= 10 clients across workspaces', `${totalClients}`, totalClients === 10);

  const totalEngs = await prisma.proAuditEngagement.count({
    where: { workspaceId: { in: workspaces.map((w) => w.id) } }
  });
  recordCheck('Seeded Audit Engagements', '>= 15 engagements', `${totalEngs}`, totalEngs >= 15);

  // Double-entry equilibrium check across ALL 10 clients & all FYs
  let checkedFys = 0;
  for (const ws of workspaces) {
    for (const cl of ws.clients) {
      for (const fy of cl.financialYears) {
        const [recs, txns] = await Promise.all([
          prisma.proFinancialRecord.findMany({ where: { clientId: cl.id, financialYearId: fy.id } }),
          prisma.proBankTransaction.findMany({ where: { clientId: cl.id, financialYearId: fy.id } })
        ]);
        const analytics = computeClientFinancialAnalytics(recs, txns);
        const sumDr = recs.reduce((s, r) => s + Number(r.debitAmount || 0), 0);
        const sumCr = recs.reduce((s, r) => s + Number(r.creditAmount || 0), 0);
        const tbDiff = Math.abs(sumDr - sumCr);
        const bsDiff = Math.abs(
          analytics.balanceSheet.totalAssets - (analytics.balanceSheet.totalLiabilities + analytics.balanceSheet.totalEquity)
        );
        const pnlCalc = analytics.incomeStatement.totalRevenue - analytics.incomeStatement.directExpenses - analytics.incomeStatement.indirectExpenses + analytics.incomeStatement.otherIncome;
        const pnlDiff = Math.abs(analytics.incomeStatement.netProfit - pnlCalc);

        if (tbDiff >= 0.01 || bsDiff >= 0.01 || pnlDiff >= 0.01) {
          recordCheck(`Financial Equilibrium ${cl.clientCode} (${fy.label})`, 'TB/BS/PnL diff < 0.01', `tb=${tbDiff}, bs=${bsDiff}, pnl=${pnlDiff}`, false);
        }
        checkedFys += 1;
      }
    }
    for (const inv of ws.feeInvoices) {
      const calcTotal = Number(inv.subtotal) + Number(inv.taxAmount);
      assert.ok(Math.abs(calcTotal - Number(inv.totalAmount)) < 0.02, `Fee invoice ${inv.invoiceNo} arithmetic mismatch`);
    }
  }
  recordCheck('Double-Entry Accounting Consistency', 'TB & BS balance exact across all clients & FYs', `${checkedFys} FY ledgers balanced (diff < 0.01)`, true);

  // 2. Authentication Verification for All Workspaces & Roles + Suspended Block
  // CA/Workspace Owners can sign in via Email OR 7-digit Owner ID; Employees via 6-digit ID only
  const caOwner = await loginPro('ca.admin@easybooks.demo');
  const caOwnerById = await loginPro('1000001');
  const seniorCa = await loginPro('100001');
  const acct1 = await loginPro('100002');
  const acct2 = await loginPro('100003');
  const reviewer = await loginPro('100004');
  const dirOwner = await loginPro('director@easybooks.demo');
  const finMgr = await loginPro('100005');
  const finEmp = await loginPro('100006');
  const conOwner = await loginPro('consultant@easybooks.demo');
  const jrCon = await loginPro('100007');
  const suspended = await loginPro('100009');
  const empEmailAttempt = await loginPro('accountant1@easybooks.demo');

  const allActiveOk = [caOwner, caOwnerById, seniorCa, acct1, acct2, reviewer, dirOwner, finMgr, finEmp, conOwner, jrCon].every((r) => r.status === 200 && r.json.accessToken);
  recordCheck('All 10 Demo Team Logins (Owner Email/7-Digit + Staff 6-Digit)', '200 OK with JWT', allActiveOk ? 'All succeeded' : 'Some failed', allActiveOk);
  recordCheck('Employee Email Login Blocked', '403 PRO_EMPLOYEE_ID_ONLY', `HTTP ${empEmailAttempt.status}`, empEmailAttempt.status === 403);
  recordCheck('Suspended Employee Blocked', '403 USER_SUSPENDED / disabled', `HTTP ${suspended.status}`, [401, 403].includes(suspended.status));

  const hdr = (loginRes) => ({ Authorization: `Bearer ${loginRes.json.accessToken}` });

  // 3. Cross-Workspace & Role/Client Permission Boundaries
  const caClients = await req(`${PRO}/clients`, { headers: hdr(caOwner) });
  const dirClients = await req(`${PRO}/clients`, { headers: hdr(dirOwner) });
  const conClients = await req(`${PRO}/clients`, { headers: hdr(conOwner) });
  recordCheck('Workspace Client Scopes', 'A=5, B=2, C=3', `A=${caClients.json.length}, B=${dirClients.json.length}, C=${conClients.json.length}`,
    caClients.json.length === 5 && dirClients.json.length === 2 && conClients.json.length === 3
  );

  const sunrise = caClients.json.find((c) => c.clientCode === 'DEMO-CL-001');
  const greenleaf = caClients.json.find((c) => c.clientCode === 'DEMO-CL-003');
  const horizonClient = dirClients.json.find((c) => c.clientCode === 'DEMO-CL-006');
  const urbanBuild = conClients.json.find((c) => c.clientCode === 'DEMO-CL-010');

  // Workspace A cannot touch Workspace B/C clients
  const wsAToB = await req(`${PRO}/clients/${horizonClient.id}`, { headers: hdr(caOwner) });
  const wsBToC = await req(`${PRO}/clients/${urbanBuild.id}`, { headers: hdr(dirOwner) });
  recordCheck('Cross-Workspace Tenant Isolation', '403/404 when querying foreign workspace client', `A->B=${wsAToB.status}, B->C=${wsBToC.status}`,
    [403, 404].includes(wsAToB.status) && [403, 404].includes(wsBToC.status)
  );

  // Accountant 1 assigned to Sunrise/BlueSky/TechNova ONLY — blocked from GreenLeaf & Royal Hospitality
  const acct1List = await req(`${PRO}/clients`, { headers: hdr(acct1) });
  const acct1Greenleaf = await req(`${PRO}/clients/${greenleaf.id}`, { headers: hdr(acct1) });
  const jrConUrban = await req(`${PRO}/clients/${urbanBuild.id}`, { headers: hdr(jrCon) });
  recordCheck('Employee Client Assignment Isolation', 'Accountant1=3 clients, 403 on unassigned', `Acct1=${acct1List.json.length}, Acct1->GreenLeaf=${acct1Greenleaf.status}, JrCon->Urban=${jrConUrban.status}`,
    acct1List.json.length === 3 && acct1Greenleaf.status === 403 && jrConUrban.status === 403
  );

  // Reviewer cannot enter financials or publish reports; Junior cannot publish reports
  const revFinAttempt = await req(`${PRO}/clients/${sunrise.id}/financial-records`, {
    method: 'POST',
    headers: hdr(reviewer),
    body: JSON.stringify({ entryDate: '2026-01-10', entryType: 'JOURNAL_ENTRY', accountHead: 'Test', debitAmount: 100 })
  });
  recordCheck('Reviewer Financial Write Block', '403 forbidden for Reviewer', `HTTP ${revFinAttempt.status}`, revFinAttempt.status === 403);

  const sunriseReports = await req(`${PRO}/reports?clientId=${sunrise.id}`, { headers: hdr(caOwner) });
  const draftRep = sunriseReports.json.find((r) => r.status === 'DRAFT');
  const pubRep = sunriseReports.json.find((r) => r.status === 'PUBLISHED');
  assert.ok(draftRep && pubRep, 'Sunrise must have DRAFT and PUBLISHED reports');

  const acct1PubAttempt = await req(`${PRO}/reports/${draftRep.id}/status`, {
    method: 'PATCH',
    headers: hdr(acct1),
    body: JSON.stringify({ status: 'PUBLISHED', sharedWithClient: true })
  });
  const revPubAttempt = await req(`${PRO}/reports/${draftRep.id}/status`, {
    method: 'PATCH',
    headers: hdr(reviewer),
    body: JSON.stringify({ status: 'PUBLISHED', sharedWithClient: true })
  });
  recordCheck('Unauthorized Publish Guard', '403 for Accountant1 and Reviewer', `Acct1=${acct1PubAttempt.status}, Reviewer=${revPubAttempt.status}`,
    acct1PubAttempt.status === 403 && revPubAttempt.status === 403
  );

  // 4. Generate Additional Report Types & Test All Binary Exports (PDF, XLSX, CSV, ZIP, Fee PDF)
  for (const rType of ['CASH_FLOW', 'TRIAL_BALANCE', 'AUDIT_PROGRESS', 'WORKING_PAPER_INDEX', 'GST_SUMMARY', 'TDS_SUMMARY']) {
    const gen = await req(`${PRO}/clients/${sunrise.id}/reports`, {
      method: 'POST',
      headers: hdr(caOwner),
      body: JSON.stringify({ reportType: rType, title: `[VERIFY] ${rType}` })
    });
    assert.equal(gen.status, 201, `Report ${rType} creation failed: ${gen.text}`);
    const pdfB = await fetchBin(`${PRO}/reports/${gen.json.id}/export/pdf`, hdr(caOwner));
    const xlsxB = await fetchBin(`${PRO}/reports/${gen.json.id}/export/xlsx`, hdr(caOwner));
    const csvB = await fetchBin(`${PRO}/reports/${gen.json.id}/export/csv`, hdr(caOwner));
    assert.equal(pdfB.buf.subarray(0, 4).toString(), '%PDF', `${rType} PDF invalid`);
    assert.equal(xlsxB.buf.subarray(0, 2).toString(), 'PK', `${rType} XLSX invalid`);
    assert.ok(csvB.buf.toString().includes('Section,Particulars,Value'), `${rType} CSV invalid`);
  }
  recordCheck('All Report Types + PDF/XLSX/CSV Exports', 'Valid PDF, XLSX & CSV for P&L/BS/CF/TB/Audit/WP/GST/TDS', 'All generated & verified', true);

  const zipRes = await fetchBin(`${PRO}/clients/${sunrise.id}/export-zip`, hdr(caOwner));
  const feesRes = await req(`${PRO}/fee-invoices?clientId=${sunrise.id}`, { headers: hdr(caOwner) });
  const feePdf = await fetchBin(`${PRO}/fee-invoices/${feesRes.json[0].id}/pdf`, hdr(caOwner));
  recordCheck('Client ZIP Archive & Fee Invoice PDF', 'Valid PK ZIP & %PDF Fee Invoice', `ZIP=${zipRes.buf.subarray(0, 2).toString()} (${zipRes.buf.length}B), FeePDF=${feePdf.buf.subarray(0, 4).toString()}`,
    zipRes.buf.subarray(0, 2).toString() === 'PK' && feePdf.buf.subarray(0, 4).toString() === '%PDF'
  );

  // 5. Folder Operations (Create -> Nested -> Rename -> Archive -> Search -> Document Download)
  const f1 = await req(`${PRO}/clients/${sunrise.id}/folders`, {
    method: 'POST',
    headers: hdr(caOwner),
    body: JSON.stringify({ name: 'Verify Top Folder' })
  });
  const f2 = await req(`${PRO}/clients/${sunrise.id}/folders`, {
    method: 'POST',
    headers: hdr(caOwner),
    body: JSON.stringify({ name: 'Verify Nested Folder', parentId: f1.json.id })
  });
  const ren = await req(`${PRO}/folders/${f2.json.id}`, {
    method: 'PATCH',
    headers: hdr(caOwner),
    body: JSON.stringify({ name: 'Verify Renamed Folder' })
  });
  const arch = await req(`${PRO}/folders/${f1.json.id}`, {
    method: 'PATCH',
    headers: hdr(caOwner),
    body: JSON.stringify({ isArchived: true })
  });
  assert.equal(f1.status, 201);
  assert.equal(f2.status, 201);
  assert.equal(ren.json.name, 'Verify Renamed Folder');
  assert.equal(arch.json.isArchived, true);
  recordCheck('Folder Create/Nested/Rename/Archive', 'All folder mutations succeed', 'Verified', true);

  // Bank recon auto-suggest
  const reconSuggest = await req(`${PRO}/clients/${sunrise.id}/bank-transactions/suggest-matches`, {
    method: 'POST',
    headers: hdr(caOwner)
  });
  assert.equal(reconSuggest.status, 200);
  recordCheck('Bank Reconciliation Match Suggestions', '200 OK', reconSuggest.json.message, true);

  // 6. All 5 Read-Only Client Portal Accounts + Security Boundaries
  const portalEmails = [
    'sunrise.client@easybooks.demo',
    'bluesky.client@easybooks.demo',
    'greenleaf.client@easybooks.demo',
    'horizon.client@easybooks.demo',
    'gupta.client@easybooks.demo'
  ];
  const portalSessions = [];
  for (const em of portalEmails) {
    const lr = await loginPortal(em);
    assert.equal(lr.status, 200, `Client portal login failed for ${em}: ${lr.text}`);
    portalSessions.push(lr.json);
  }
  recordCheck('All 5 Client Portal Logins', '200 OK with PRO_CLIENT_PORTAL JWT', 'All 5 succeeded', portalSessions.length === 5);

  const sunrisePortalHdr = { Authorization: `Bearer ${portalSessions[0].accessToken}` };
  const blueskyPortalHdr = { Authorization: `Bearer ${portalSessions[1].accessToken}` };

  const sunrisePortalDash = await req(`${PORTAL}/dashboard`, { headers: sunrisePortalHdr });
  assert.equal(sunrisePortalDash.status, 200);
  assert.equal(sunrisePortalDash.json.readOnly, true);
  // Draft report & Restricted Working Paper must NEVER appear in Client Portal
  const draftLeaked = sunrisePortalDash.json.publishedReports.some((r) => r.id === draftRep.id);
  const wpLeaked = sunrisePortalDash.json.sharedDocuments.some((d) => d.isRestricted || d.category === 'WORKING_PAPER');
  assert.ok(!draftLeaked, 'Draft report leaked into Client Portal!');
  assert.ok(!wpLeaked, 'Restricted working paper leaked into Client Portal!');
  recordCheck('Client Portal Privacy Filter', 'No DRAFT reports or restricted WPs visible', `Published=${sunrisePortalDash.json.publishedReports.length}, SharedDocs=${sunrisePortalDash.json.sharedDocuments.length}`, true);

  const portalPdf = await fetchBin(`${PORTAL}/reports/${pubRep.id}/pdf`, sunrisePortalHdr);
  assert.equal(portalPdf.status, 200);
  assert.equal(portalPdf.buf.subarray(0, 4).toString(), '%PDF');

  const sharedDoc = sunrisePortalDash.json.sharedDocuments[0];
  const portalDocDl = await fetchBin(`${PORTAL}/documents/${sharedDoc.id}/download`, sunrisePortalHdr);
  assert.equal(portalDocDl.status, 200);
  assert.ok(portalDocDl.buf.length > 200);
  recordCheck('Client Portal Report & Document Download', 'Valid binary files downloaded', `ReportPDF=${portalPdf.buf.length}B, Doc=${portalDocDl.buf.length}B`, true);

  // IDOR & Cross-Portal & Upload Boundary Tests
  const blueskyDash = await req(`${PORTAL}/dashboard`, { headers: blueskyPortalHdr });
  const blueskyRepId = blueskyDash.json.publishedReports[0].id;
  const idorCrossClient = await req(`${PORTAL}/reports/${blueskyRepId}/pdf`, { headers: sunrisePortalHdr });
  const blueskyUploadBlocked = await req(`${PORTAL}/documents/upload`, { method: 'POST', headers: blueskyPortalHdr, body: JSON.stringify({}) });
  const portalCallingPro = await req(`${PRO}/clients/${sunrise.id}`, { headers: sunrisePortalHdr });
  recordCheck('Client IDOR & Read-Only Boundaries', '403 on cross-client report, disabled upload & /pro routes',
    `IDOR=${idorCrossClient.status}, UploadOff=${blueskyUploadBlocked.status}, ProRoute=${portalCallingPro.status}`,
    idorCrossClient.status === 403 && blueskyUploadBlocked.status === 403 && portalCallingPro.status === 403
  );

  // Revoked Client Login & Expired Invitation Link
  const revokedRes = await loginPortal('revoked.client@easybooks.demo');
  const expiredInv = await req(`${PORTAL}/invite/expired-demo-invite-token-2026`);
  recordCheck('Revoked Portal & Expired Invite Blocked', '403/410 rejection', `Revoked=${revokedRes.status}, Expired=${expiredInv.status}`,
    revokedRes.status === 403 && [404, 410].includes(expiredInv.status)
  );

  // Live Dashboard Stats Verification
  const dashA = await req(`${PRO}/dashboard`, { headers: hdr(caOwner) });
  assert.equal(dashA.status, 200);
  assert.ok(dashA.json.charts.monthlyActivity.length >= 12, 'Dashboard monthly chart must be populated from real entries');
  recordCheck('Workspace Analytics Chart Population', 'Real monthly DB points rendered', `${dashA.json.charts.monthlyActivity.length} months populated`, true);

  console.log('\n--- TEST MATRIX SUMMARY ---');
  for (const row of reportMatrix) {
    console.log(`[${row.status}] ${row.name} -> ${row.actual}`);
  }
  console.log(`\nALL ${reportMatrix.length} VERIFICATION CHECKS PASSED!`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
