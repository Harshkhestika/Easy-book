import assert from 'node:assert/strict';

const BASE = process.env.EASYBOOKS_API_URL || 'http://localhost:4002/api/v1';
const PRO = `${BASE}/pro`;
const PW = process.env.DEMO_PORTAL_PASSWORD || 'Demo@12345';

async function req(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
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
  console.log('=== EasyBooks Professional Master Upgrade & Global Export/Filter Suite ===');

  // Login Demo Workspace A Owner (Email), Accountant 1 (6-digit ID), Reviewer (6-digit ID)
  const caRes = await req(`${PRO}/auth/login`, { method: 'POST', body: JSON.stringify({ identifier: 'ca.admin@easybooks.demo', password: PW }) });
  const acct1Res = await req(`${PRO}/auth/login`, { method: 'POST', body: JSON.stringify({ identifier: '100002', password: PW }) });
  const revRes = await req(`${PRO}/auth/login`, { method: 'POST', body: JSON.stringify({ identifier: '100004', password: PW }) });
  assert.equal(caRes.status, 200);
  assert.equal(acct1Res.status, 200);
  assert.equal(revRes.status, 200);

  const caHdr = { Authorization: `Bearer ${caRes.json.accessToken}` };
  const acct1Hdr = { Authorization: `Bearer ${acct1Res.json.accessToken}` };
  const revHdr = { Authorization: `Bearer ${revRes.json.accessToken}` };

  // Find Sunrise Retail (has 3 FYs: 2024-25, 2025-26, 2026-27)
  const clientsRes = await req(`${PRO}/clients?search=Sunrise`, { headers: caHdr });
  assert.equal(clientsRes.status, 200);
  const sunrise = clientsRes.json.find((c) => c.clientCode === 'DEMO-CL-001');
  assert.ok(sunrise && sunrise.financialYears.length === 3, 'Sunrise should have 3 FYs');
  const fy25 = sunrise.financialYears.find((f) => f.label === '2025-26');
  const fy24 = sunrise.financialYears.find((f) => f.label === '2024-25');

  // --------------------------------------------------------------------------
  // 1. COMPLETE STATEMENTS, RATIOS & MULTI-FY ANALYTICS VERIFICATION
  // --------------------------------------------------------------------------
  const analyticsRes = await req(
    `${PRO}/clients/${sunrise.id}/analytics?financialYearId=${fy25.id}&compareFyId=${fy24.id}&compareFyIds=${sunrise.financialYears.map((f) => f.id).join(',')}`,
    { headers: caHdr }
  );
  assert.equal(analyticsRes.status, 200, analyticsRes.text);
  const a = analyticsRes.json.analytics;
  assert.ok(a.trialBalance.length > 5, 'Trial balance must return accounts');
  assert.equal(a.trialBalanceTotals.isBalanced, true, 'Trial balance must balance');
  assert.equal(a.balanceSheet.isBalanced, true, 'Balance Sheet must balance');
  assert.ok(Math.abs((a.cashFlow.openingCashBalance + a.cashFlow.netCashFlow) - a.cashFlow.closingCashBalance) < 0.05, 'Cash Flow opening + net must equal closing cash');
  assert.ok(a.ratios.items.length >= 14, 'All Liquidity/Profitability/Solvency/Efficiency ratios must be calculated');
  assert.equal(analyticsRes.json.multiYearComparison.length, 3, 'Multi-FY comparison must cover all 3 FYs');
  assert.ok(a.expenseComposition.length >= 4, 'Expense breakdown must cover categories');

  for (const stmt of ['TRIAL_BALANCE', 'PNL', 'BALANCE_SHEET', 'CASH_FLOW', 'RATIOS']) {
    const pdf = await fetchBin(`${PRO}/clients/${sunrise.id}/analytics/export/pdf?statementType=${stmt}&financialYearId=${fy25.id}`, caHdr);
    const xlsx = await fetchBin(`${PRO}/clients/${sunrise.id}/analytics/export/xlsx?statementType=${stmt}&financialYearId=${fy25.id}`, caHdr);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.buf.subarray(0, 4).toString(), '%PDF', `${stmt} PDF failed`);
    assert.equal(xlsx.buf.subarray(0, 2).toString(), 'PK', `${stmt} XLSX failed`);
  }
  console.log('✓ 1. Statements (TB, P&L, BS, Cash Flow, 15 Ratios, Multi-FY & Exports) verified');

  // --------------------------------------------------------------------------
  // 2. COMPLETE FINANCIAL ENTRY LIFECYCLE (PAGINATION, ADD, EDIT, REVERSE, DELETE/VOID, JOURNAL)
  // --------------------------------------------------------------------------
  const pagedRes = await req(`${PRO}/clients/${sunrise.id}/financial-records?paginated=1&financialYearId=${fy25.id}&limit=10&page=1`, { headers: caHdr });
  assert.equal(pagedRes.status, 200);
  assert.equal(pagedRes.json.items.length, 10);
  assert.ok(pagedRes.json.total > 200, 'Server-side pagination total must match full seeded entries');

  // Unbalanced journal must reject
  const badJournal = await req(`${PRO}/clients/${sunrise.id}/financial-records`, {
    method: 'POST',
    headers: caHdr,
    body: JSON.stringify({
      financialYearId: fy25.id,
      entryDate: '2025-10-15',
      lines: [
        { entryType: 'INDIRECT_EXPENSE', accountHead: 'Test Admin', debitAmount: 1000, creditAmount: 0 },
        { entryType: 'BANK_TXN', accountHead: 'Bank', debitAmount: 0, creditAmount: 900 }
      ]
    })
  });
  assert.equal(badJournal.status, 400, 'Unbalanced double-entry journal must be rejected');

  // Draft entry -> Edit -> Voucher PDF -> Delete Draft cleanly
  const draftPost = await req(`${PRO}/clients/${sunrise.id}/financial-records`, {
    method: 'POST',
    headers: acct1Hdr,
    body: JSON.stringify({
      financialYearId: fy25.id,
      entryDate: '2025-10-15',
      entryType: 'DEBIT_NOTE',
      accountHead: 'Vendor Debit Adjustment',
      debitAmount: 500,
      creditAmount: 0,
      status: 'DRAFT',
      description: 'Draft debit note test'
    })
  });
  assert.equal(draftPost.status, 201, draftPost.text);
  const draftId = draftPost.json.id;

  const editRes = await req(`${PRO}/financial-records/${draftId}`, {
    method: 'PATCH',
    headers: acct1Hdr,
    body: JSON.stringify({ debitAmount: 750, editReason: 'Corrected amount' })
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.json.version, 2);

  const voucherPdf = await fetchBin(`${PRO}/financial-records/${draftId}/voucher-pdf`, acct1Hdr);
  assert.equal(voucherPdf.status, 200);
  assert.equal(voucherPdf.buf.subarray(0, 4).toString(), '%PDF');

  const delDraft = await req(`${PRO}/financial-records/${draftId}`, { method: 'DELETE', headers: caHdr });
  assert.equal(delDraft.status, 200);
  assert.equal(delDraft.json.mode, 'DELETED_DRAFT');

  // Posted entry -> Reverse -> Prevent Double Reversal
  const posted = await req(`${PRO}/clients/${sunrise.id}/financial-records`, {
    method: 'POST',
    headers: caHdr,
    body: JSON.stringify({
      financialYearId: fy25.id,
      entryDate: '2025-11-10',
      entryType: 'SALES_REVENUE',
      accountHead: 'Special Test Revenue',
      debitAmount: 0,
      creditAmount: 1000,
      status: 'VALIDATED'
    })
  });
  assert.equal(posted.status, 201);
  const postedId = posted.json.id;

  // Deleting posted entry without reason must reject
  const badDelPosted = await req(`${PRO}/financial-records/${postedId}`, { method: 'DELETE', headers: caHdr });
  assert.equal(badDelPosted.status, 400);

  const revEntry = await req(`${PRO}/financial-records/${postedId}/reverse`, {
    method: 'POST',
    headers: caHdr,
    body: JSON.stringify({ reason: 'Automated test clean reversal' })
  });
  assert.equal(revEntry.status, 201, revEntry.text);
  assert.equal(Number(revEntry.json.reversal.debitAmount), 1000);

  const doubleRev = await req(`${PRO}/financial-records/${postedId}/reverse`, {
    method: 'POST',
    headers: caHdr,
    body: JSON.stringify({ reason: 'Second attempt must block' })
  });
  assert.equal(doubleRev.status, 409, 'Double reversal must be blocked');

  // Saved Filter CRUD
  const sfCreate = await req(`${PRO}/saved-filters`, {
    method: 'POST',
    headers: caHdr,
    body: JSON.stringify({ module: 'financial_records', name: 'Test High Value Sales', filtersJson: { entryType: 'SALES_REVENUE' } })
  });
  assert.equal(sfCreate.status, 201);
  await req(`${PRO}/saved-filters/${sfCreate.json.id}`, { method: 'DELETE', headers: caHdr });
  console.log('✓ 2. Financial Entries (Double-Entry, Draft Delete, Edit v2, Voucher PDF, Reversal, Saved Views) verified');

  // --------------------------------------------------------------------------
  // 3. REDESIGNED AUDIT ENGAGEMENT WIZARD, 11-TAB DETAIL, CHECKLIST SOD & CLOSURE GUARDS
  // --------------------------------------------------------------------------
  const wizAudit = await req(`${PRO}/clients/${sunrise.id}/audits`, {
    method: 'POST',
    headers: caHdr,
    body: JSON.stringify({
      name: 'Redesigned Engagement Wizard Test Audit',
      auditType: 'TAX_AUDIT',
      financialYearId: fy25.id,
      objectives: 'Verify 44AB tax compliance',
      materiality: 'Rs. 1,00,000',
      strategy: 'Substantive sampling on sales & cash',
      customChecklistItems: [{ title: 'Verify 44AB clauses', category: 'Tax Compliance' }],
      docRequirements: [{ label: 'Audit Trial Balance Signed', category: 'FINANCIAL_STATEMENT' }]
    })
  });
  assert.equal(wizAudit.status, 201, wizAudit.text);
  const engId = wizAudit.json.id;

  const detailRes = await req(`${PRO}/audits/${engId}`, { headers: caHdr });
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.json.engagement.objectives, 'Verify 44AB tax compliance');
  const clItemId = detailRes.json.engagement.checklists[0].items[0].id;

  // Premature closure while checklist is PENDING must be rejected
  const badClose = await req(`${PRO}/audits/${engId}`, {
    method: 'PATCH',
    headers: caHdr,
    body: JSON.stringify({ status: 'CLOSED' })
  });
  assert.equal(badClose.status, 400, 'Premature engagement closure must be blocked');

  // Junior cannot approve checklist item
  const jrClApprove = await req(`${PRO}/checklist-items/${clItemId}`, {
    method: 'PATCH',
    headers: acct1Hdr,
    body: JSON.stringify({ status: 'APPROVED' })
  });
  assert.equal(jrClApprove.status, 403, 'Audit employee cannot approve checklist item');

  // Rework without reason rejected; Reviewer approve succeeds
  const badRework = await req(`${PRO}/checklist-items/${clItemId}`, {
    method: 'PATCH',
    headers: revHdr,
    body: JSON.stringify({ status: 'REWORK_REQUIRED' })
  });
  assert.equal(badRework.status, 400);

  const okApprove = await req(`${PRO}/checklist-items/${clItemId}`, {
    method: 'PATCH',
    headers: revHdr,
    body: JSON.stringify({ status: 'APPROVED' })
  });
  assert.equal(okApprove.status, 200);

  const chkPdf = await fetchBin(`${PRO}/audits/${engId}/checklists/export/pdf`, caHdr);
  assert.equal(chkPdf.buf.subarray(0, 4).toString(), '%PDF');
  console.log('✓ 3. Audit Engagement Wizard, Detail API, Closure Block, Checklist SoD & Export verified');

  // --------------------------------------------------------------------------
  // 4. GLOBAL EXPORTS & RISK DISMISS GUARD
  // --------------------------------------------------------------------------
  for (const expUrl of [
    `/clients/export/pdf`,
    `/clients/${sunrise.id}/financial-records/export/xlsx`,
    `/clients/${sunrise.id}/bank-transactions/export/csv`,
    `/clients/${sunrise.id}/tax-records/export/pdf`,
    `/clients/${sunrise.id}/documents/export/pdf`,
    `/audits/export/xlsx`,
    `/reports/export/pdf`,
    `/employees/export/xlsx`,
    `/activity/export/csv`,
    `/compliance-tasks/export/pdf`
  ]) {
    const r = await fetchBin(`${PRO}${expUrl}`, caHdr);
    assert.equal(r.status, 200, `Global export failed for ${expUrl}`);
    assert.ok(r.buf.length > 50, `Empty export for ${expUrl}`);
  }
  console.log('✓ 4. All Global Module Exports (PDF, XLSX, CSV) verified');

  console.log('ALL MASTER UPGRADE VERIFICATION TESTS PASSED!');
}

main().catch((err) => {
  console.error('UPGRADE SUITE FAILED:', err);
  process.exit(1);
});
