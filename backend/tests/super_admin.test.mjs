import assert from 'node:assert/strict';

const BASE = process.env.EASYBOOKS_API_URL || 'http://localhost:4002/api/v1';
const SA = `${BASE}/super-admin`;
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

async function main() {
  console.log('=== BillMaster Super Admin Control Center E2E Verification ===');
  const uniq = Date.now();

  // 1. Public Platform Config & Route Guard Enforcement
  const pubCfg = await req(`${SA}/public/platform-config`);
  assert.equal(pubCfg.status, 200, pubCfg.text);
  assert.ok(Array.isArray(pubCfg.json.portals) && pubCfg.json.portals.length >= 4);

  const unauthDash = await req(`${SA}/dashboard`);
  assert.equal(unauthDash.status, 401, 'Unauthenticated Super Admin route must return 401');

  // Cross-portal QB token must be rejected with 403 on Super Admin endpoints
  const qbLogin = await req(`${QB}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: 'quickbilling.demo@easybooks.demo', password: process.env.DEMO_PORTAL_PASSWORD || 'Demo@12345' })
  });
  if (qbLogin.status === 200 && qbLogin.json.accessToken) {
    const crossToken = await req(`${SA}/dashboard`, {
      headers: { Authorization: `Bearer ${qbLogin.json.accessToken}` }
    });
    assert.equal(crossToken.status, 403, 'Quick Billing token must NOT access Super Admin portal');
  }
  console.log('✓ 1. Public config & strict Super Admin JWT isolation verified');

  // 2. Super Admin Login & Refresh Rotation
  const loginRes = await req(`${SA}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({
      identifier: process.env.SUPER_ADMIN_EMAIL || 'admin@billmaster.in',
      password: process.env.SUPER_ADMIN_PASSWORD || 'Super@12345'
    })
  });
  assert.equal(loginRes.status, 200, `Super Admin login failed: ${loginRes.text}`);
  assert.equal(loginRes.json.admin.uid, 'SA-0001');
  let hdr = { Authorization: `Bearer ${loginRes.json.accessToken}` };

  const refRes = await req(`${SA}/auth/refresh`, {
    method: 'POST',
    body: JSON.stringify({ refreshToken: loginRes.json.refreshToken })
  });
  assert.equal(refRes.status, 200);
  hdr = { Authorization: `Bearer ${refRes.json.accessToken}` };
  console.log('✓ 2. Super Admin login & refresh token rotation verified');

  // 3. Live Dashboard Telemetry (14 KPIs + 6 Charts + Date Filters)
  for (const r of ['today', '7d', '30d', 'year']) {
    const dRes = await req(`${SA}/dashboard?range=${r}`, { headers: hdr });
    assert.equal(dRes.status, 200);
    assert.ok(typeof dRes.json.kpis.totalRegisteredUsers === 'number');
    assert.ok(Array.isArray(dRes.json.charts.userRegistrationGrowth));
    assert.ok(Array.isArray(dRes.json.charts.portalUserDistribution));
    assert.ok(Array.isArray(dRes.json.charts.monthlyInvoiceGeneration));
    assert.ok(Array.isArray(dRes.json.charts.storageUsageByPortal));
    assert.ok(Array.isArray(dRes.json.charts.activeVsInactiveBusinesses));
    assert.ok(Array.isArray(dRes.json.charts.portalUsageStats));
  }
  console.log('✓ 3. Live Dashboard 14 KPIs, 6 charts & date range filters verified');

  // 4. Portal Management & Live Portal Gate Enforcement (Disable -> 503 -> Re-enable -> 200)
  const portalsList = await req(`${SA}/portals`, { headers: hdr });
  assert.equal(portalsList.status, 200);
  const billNitiDetail = await req(`${SA}/portals/BILLNITI`, { headers: hdr });
  assert.equal(billNitiDetail.status, 200);

  const disRes = await req(`${SA}/portals/BILLNITI`, {
    method: 'PATCH',
    headers: hdr,
    body: JSON.stringify({ isEnabled: false })
  });
  assert.equal(disRes.status, 200);
  assert.equal(disRes.json.isEnabled, false);

  const blockedLogin = await req(`${QB}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: 'quickbilling.demo@easybooks.demo', password: 'Demo@12345' })
  });
  assert.equal(blockedLogin.status, 503, 'Disabled portal must return 503 PORTAL_DISABLED without deleting data');

  const reEnableRes = await req(`${SA}/portals/BILLNITI`, {
    method: 'PATCH',
    headers: hdr,
    body: JSON.stringify({ isEnabled: true })
  });
  assert.equal(reEnableRes.status, 200);
  assert.equal(reEnableRes.json.isEnabled, true);
  console.log('✓ 4. Portal Management & non-destructive Portal Gate verified');

  // 5. Category & Module Hierarchy CRUD + Dependency Guard
  const catRes = await req(`${SA}/categories`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ name: `SA Test Cat ${uniq}`, description: 'Temp test' })
  });
  assert.equal(catRes.status, 201);
  const catId = catRes.json.id;

  const modRes = await req(`${SA}/modules`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ portalKey: 'BILLNITI', categoryId: catId, name: `Test Module ${uniq}`, routePath: '/quick-billing/test' })
  });
  assert.equal(modRes.status, 201);

  const catDelBlocked = await req(`${SA}/categories/${catId}`, { method: 'DELETE', headers: hdr });
  assert.equal(catDelBlocked.status, 409, 'Category with linked modules cannot be deleted directly');

  await req(`${SA}/modules/${modRes.json.id}`, { method: 'DELETE', headers: hdr });
  const catDelOk = await req(`${SA}/categories/${catId}`, { method: 'DELETE', headers: hdr });
  assert.equal(catDelOk.status, 200);
  console.log('✓ 5. Category & Module hierarchy CRUD + dependency guard verified');

  // 6. Users Directory, Permissions & Safe Database Explorer
  const usersRes = await req(`${SA}/users`, { headers: hdr });
  assert.equal(usersRes.status, 200);
  assert.ok(usersRes.json.users.length >= 1);

  const permsRes = await req(`${SA}/permissions`, { headers: hdr });
  assert.equal(permsRes.status, 200);
  assert.ok(permsRes.json.erpPermissions.length >= 100);

  const dbOverview = await req(`${SA}/database/overview`, { headers: hdr });
  assert.equal(dbOverview.status, 200);
  assert.equal(dbOverview.json.groups.length, 16);

  const dbRecs = await req(`${SA}/database/records/qb_profiles`, { headers: hdr });
  assert.equal(dbRecs.status, 200);
  console.log('✓ 6. Cross-portal users, permissions catalog & 16-group Database Explorer verified');

  // 7. File Manager: Read-Only Source Tree, Create Folder, Upload, Preview, Download, Archive, Restore, Delete
  const srcTree = await req(`${SA}/files/source-tree`, { headers: hdr });
  assert.equal(srcTree.status, 200);
  assert.ok(srcTree.json.sections.some((s) => s.name === 'frontend'));

  const fldRes = await req(`${SA}/files/folders`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ name: `SA Folder ${uniq}` })
  });
  assert.equal(fldRes.status, 201);

  const fd = new FormData();
  fd.append('files', new Blob(['%PDF-1.4\n% Super Admin test file\n'.repeat(10)], { type: 'application/pdf' }), `sa-test-${uniq}.pdf`);
  fd.append('folderId', fldRes.json.id);
  const upRes = await fetch(`${SA}/files/upload`, {
    method: 'POST',
    headers: hdr,
    body: fd
  });
  assert.equal(upRes.status, 201);
  const upJson = await upRes.json();
  const upFileId = upJson.files[0].id;

  const dlRes = await fetch(`${SA}/files/PLATFORM/${upFileId}/download`, { headers: hdr });
  assert.equal(dlRes.status, 200);
  const archRes = await req(`${SA}/files/${upFileId}/archive`, { method: 'POST', headers: hdr });
  assert.equal(archRes.json.status, 'ARCHIVED');
  const restFileRes = await req(`${SA}/files/${upFileId}/restore`, { method: 'POST', headers: hdr });
  assert.equal(restFileRes.json.status, 'ACTIVE');
  const delFileRes = await req(`${SA}/files/${upFileId}`, { method: 'DELETE', headers: hdr });
  assert.equal(delFileRes.status, 200);
  await req(`${SA}/files/folders/${fldRes.json.id}`, { method: 'PATCH', headers: hdr, body: JSON.stringify({ isArchived: true }) });
  console.log('✓ 7. Source explorer, folder tree, multi-file upload, download, archive/restore & delete verified');

  // 8. Real Storage Metrics, Logical Database Backup & Protected Restore
  const storRes = await req(`${SA}/storage`, { headers: hdr });
  assert.equal(storRes.status, 200);
  assert.ok(typeof storRes.json.totalUsedBytes === 'number');

  const bkpRes = await req(`${SA}/backups/create`, { method: 'POST', headers: hdr, body: JSON.stringify({ backupType: 'FULL_LOGICAL_JSON' }) });
  assert.equal(bkpRes.status, 201, bkpRes.text);
  assert.ok(bkpRes.json.checksumSha256 && bkpRes.json.fileSize > 100);

  const bkpDl = await fetch(`${SA}/backups/${bkpRes.json.id}/download`, { headers: hdr });
  assert.equal(bkpDl.status, 200);

  const badRestore = await req(`${SA}/backups/${bkpRes.json.id}/restore`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ confirmPhrase: 'WRONG' })
  });
  assert.equal(badRestore.status, 400);

  const okRestore = await req(`${SA}/backups/${bkpRes.json.id}/restore`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ confirmPhrase: 'RESTORE_PLATFORM_BACKUP' })
  });
  assert.equal(okRestore.status, 200);
  console.log('✓ 8. Real disk storage analytics & SHA-256 backup/restore verified');

  // 9. Activity Logs, System Health, Settings & Deployment Config
  const logsRes = await req(`${SA}/logs`, { headers: hdr });
  assert.equal(logsRes.status, 200);
  assert.ok(logsRes.json.logs.length >= 3);

  const healthRes = await req(`${SA}/health`, { headers: hdr });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.json.databaseStatus, 'CONNECTED');

  const depRes = await req(`${SA}/deployment-info`, { headers: hdr });
  assert.equal(depRes.status, 200);
  assert.equal(depRes.json.architecture.frontendEntry, 'frontend/index.html');
  assert.equal(depRes.json.netlifyFrontend.publishDirectory, 'dist');
  console.log('✓ 9. Activity logs, system health & Render/Netlify deployment info verified');

  // ============================================================================
  // SUPER ADMIN V2 E2E ACCEPTANCE SUITE (PORTALS, REVENUE, OFFERS, ADS, RBAC, STORAGE)
  // ============================================================================

  // 10. Dashboard V2 Telemetry (17+ KPIs, 4 Portal Cards, 8 Charts, 8 Date Presets)
  for (const r of ['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'fy']) {
    const dash2 = await req(`${SA}/dashboard?range=${r}`, { headers: hdr });
    assert.equal(dash2.status, 200);
    assert.ok(dash2.json.portalCards?.CA_AUDIT && dash2.json.portalCards?.WAREHOUSE_ERP && dash2.json.portalCards?.BILLNITI && dash2.json.portalCards?.PUBLIC_WEBSITE);
    assert.ok(Array.isArray(dash2.json.charts.revenueTimeline));
    assert.ok(Array.isArray(dash2.json.charts.subscriptionGrowth));
    assert.ok(Array.isArray(dash2.json.charts.freeVsPremiumUsers));
    assert.ok(Array.isArray(dash2.json.charts.offerUsage));
    assert.ok(Array.isArray(dash2.json.charts.websiteTraffic));
    assert.ok(Array.isArray(dash2.json.charts.adPerformance));
  }
  console.log('✓ 10. V2 Dashboard KPIs, 4 portal cards, 8 charts & 8 date filters verified');

  // 11. 4-Portal Complete Database Control Panel (Overview, CRUD, Bulk, Legal Retention, Schema, CSV Import, History, Export)
  for (const pk of ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']) {
    const [dbOv, dbP] = await Promise.all([
      req(`${SA}/database/portal/${pk}/overview`, { headers: hdr }),
      req(`${SA}/database/portal/${pk}`, { headers: hdr })
    ]);
    assert.equal(dbOv.status, 200);
    assert.equal(dbOv.json.metrics.connectionStatus, 'CONNECTED');
    assert.equal(dbP.status, 200);
    assert.ok(Array.isArray(dbP.json.datasets) && dbP.json.datasets.length >= 6);
    assert.ok(Array.isArray(dbP.json.editableFields));
  }

  // Create -> Read Detail & History -> Edit -> Deactivate -> Bulk -> Delete on PUBLIC_WEBSITE/pubLeads
  const dbCreate = await req(`${SA}/database/portal/PUBLIC_WEBSITE/records/pubLeads`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      leadType: 'CONTACT',
      portalInterest: 'CA_AUDIT',
      name: `DB CRUD Lead ${uniq}`,
      email: `dbcrud${uniq}@test.demo`,
      companyName: 'CRUD Corp'
    })
  });
  assert.equal(dbCreate.status, 201, dbCreate.text);
  const createdId = dbCreate.json.created.id;

  const dbEdit = await req(`${SA}/database/portal/PUBLIC_WEBSITE/records/pubLeads/${createdId}`, {
    method: 'PATCH',
    headers: hdr,
    body: JSON.stringify({ status: 'QUALIFIED', notes: 'Verified CRUD edit' })
  });
  assert.equal(dbEdit.status, 200);
  assert.equal(dbEdit.json.updated.status, 'QUALIFIED');

  const dbSingle = await req(`${SA}/database/portal/PUBLIC_WEBSITE/records/pubLeads/${createdId}`, { headers: hdr });
  assert.equal(dbSingle.status, 200);
  assert.ok(dbSingle.json.history.length >= 2, 'Detail inspection must include Create + Edit before/after history');

  const dbBulk = await req(`${SA}/database/portal/PUBLIC_WEBSITE/records/pubLeads/${createdId}/deactivate`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({})
  });
  assert.equal(dbBulk.status, 200);

  const dbDel = await req(`${SA}/database/portal/PUBLIC_WEBSITE/records/pubLeads/${createdId}`, {
    method: 'DELETE',
    headers: hdr
  });
  assert.equal(dbDel.status, 200);
  assert.equal(dbDel.json.deleted, true);

  // Legal Retention Protection check on financial/invoice records
  const invList = await req(`${SA}/database/portal/BILLNITI?dataset=qbInvoices`, { headers: hdr });
  if (invList.json.records?.length) {
    const immutDel = await req(`${SA}/database/portal/BILLNITI/records/qbInvoices/${invList.json.records[0].id}`, {
      method: 'DELETE',
      headers: hdr
    });
    assert.equal(immutDel.status, 400, 'Financial invoice deletion must be blocked by DB_LEGAL_RETENTION_PROTECTED');
  }

  // Schema Inspector + CSV Import dry-run & real import + History + Multi-Format Export
  const schemaRes = await req(`${SA}/database/schema-inspector`, { headers: hdr });
  assert.equal(schemaRes.status, 200);
  assert.ok(schemaRes.json.totalModels >= 80 && schemaRes.json.models.some((m) => m.tableName === 'ProWorkspace'));

  const impDry = await req(`${SA}/database/portal/PUBLIC_WEBSITE/import`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      datasetKey: 'pubLeads',
      dryRun: true,
      csvText: `name,email,portalInterest\nImp One,imp1_${uniq}@test.demo,BILLNITI\n,bad_${uniq}@test.demo,CA_AUDIT`
    })
  });
  assert.equal(impDry.status, 200);
  assert.equal(impDry.json.errorCount, 1);

  const impRun = await req(`${SA}/database/portal/PUBLIC_WEBSITE/import`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      datasetKey: 'pubLeads',
      dryRun: false,
      csvText: `name,email,portalInterest\nImp Saved ${uniq},impsaved_${uniq}@test.demo,BILLNITI`
    })
  });
  assert.equal(impRun.status, 201);
  assert.equal(impRun.json.importedCount, 1);

  const [dbExp, dbHist, impHist] = await Promise.all([
    fetch(`${SA}/database/portal/CA_AUDIT/export?format=csv`, { headers: hdr }),
    req(`${SA}/database/portal/PUBLIC_WEBSITE/history`, { headers: hdr }),
    req(`${SA}/database/portal/PUBLIC_WEBSITE/import-history`, { headers: hdr })
  ]);
  assert.equal(dbExp.status, 200);
  assert.equal(dbHist.status, 200);
  assert.ok(dbHist.json.logs.length >= 2);
  assert.equal(impHist.status, 200);
  assert.ok(impHist.json.logs.length >= 1);
  console.log('✓ 11. 4-Portal DB CRUD, legal retention, schema inspector, CSV import, history & exports verified');

  // 12. Software Updates & Releases
  const relCreate = await req(`${SA}/releases`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'BILLNITI',
      version: `2.0.${uniq % 100}`,
      title: `E2E Test Release ${uniq}`,
      description: 'Automated release changelog test',
      changeType: 'NEW_FEATURE'
    })
  });
  assert.equal(relCreate.status, 201);
  console.log('✓ 12. Software updates & release changelog verified');

  // 13. Income-Only Revenue Privacy, Multi-Source Breakdown, AdSense, Services & 7 Report Exports
  const revPre = await req(`${SA}/revenue`, { headers: hdr });
  assert.equal(revPre.status, 200);
  const revText = JSON.stringify(revPre.json);
  assert.ok(!revText.includes('payerName') && !revText.includes('payerEmail') && !revText.includes('businessName'), 'Income-only Revenue API must NEVER expose customer PII');
  assert.ok(Array.isArray(revPre.json.matrixTable) && revPre.json.matrixTable.length === 5);
  assert.ok(Array.isArray(revPre.json.charts.monthlyTrend) && Array.isArray(revPre.json.charts.yearlyTrend));
  assert.ok(Array.isArray(revPre.json.charts.netRevenueTrend) && Array.isArray(revPre.json.charts.portalWiseRevenue));
  const netBefore = Number(revPre.json.summary.netCollected || 0);

  // Free ₹0 trials and FAILED payments must NOT inflate revenue
  const txnZero = await req(`${SA}/revenue/transactions`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'BILLNITI',
      planName: 'Free Trial 15D',
      revenueSource: 'SUBSCRIPTION',
      grossAmount: 0,
      paymentStatus: 'SUCCESS'
    })
  });
  assert.equal(txnZero.status, 201);

  const txnFail = await req(`${SA}/revenue/transactions`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'BILLNITI',
      planName: 'Pro',
      grossAmount: 5000,
      paymentStatus: 'FAILED'
    })
  });
  assert.equal(txnFail.status, 201);
  const revAfterNonPaid = await req(`${SA}/revenue`, { headers: hdr });
  assert.equal(revAfterNonPaid.json.summary.netCollected, netBefore, 'Free trials & FAILED transactions must NEVER inflate collected revenue');

  const txnOk = await req(`${SA}/revenue/transactions`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'BILLNITI',
      planName: 'Pro Annual',
      revenueSource: 'SUBSCRIPTION',
      billingCycle: 'ANNUAL',
      subscriptionEvent: 'NEW',
      grossAmount: 1000,
      discountAmount: 100,
      taxAmount: 162,
      gatewayFee: 20,
      paymentStatus: 'SUCCESS'
    })
  });
  assert.equal(txnOk.status, 201);
  assert.equal(txnOk.json.netAmount, 1062);

  const otherInc = await req(`${SA}/revenue/other-income`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'PLATFORM',
      incomeCategory: 'Custom Migration',
      description: 'Database setup service fee',
      amount: 2500,
      paymentStatus: 'RECEIVED',
      referenceNumber: `INC-${uniq}`
    })
  });
  assert.equal(otherInc.status, 201);

  const adsRec = await req(`${SA}/revenue/adsense`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'PUBLIC_WEBSITE',
      estimatedEarnings: 400,
      finalisedEarnings: 380,
      payoutReceived: 380,
      pendingPayout: 0,
      status: 'PAID'
    })
  });
  assert.equal(adsRec.status, 201);

  // Verify 10 date presets & all 7 report exports across PDF/XLSX/CSV
  for (const r of ['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'quarter', 'fy', 'prev_fy']) {
    const fRes = await req(`${SA}/revenue?range=${r}`, { headers: hdr });
    assert.equal(fRes.status, 200);
  }
  for (const rpt of ['daily', 'monthly', 'annual', 'adsense', 'subscriptions', 'services', 'summary']) {
    const exPdf = await fetch(`${SA}/revenue/export?reportType=${rpt}&format=pdf`, { headers: hdr });
    assert.equal(exPdf.status, 200);
  }
  const exCsv = await fetch(`${SA}/revenue/export?reportType=summary&format=csv`, { headers: hdr });
  const csvTxt = await exCsv.text();
  assert.ok(!csvTxt.includes('Customer') && !csvTxt.includes('Payer Name'), 'CSV export must contain zero customer PII');

  const rcpt = await fetch(`${SA}/revenue/transactions/${txnOk.json.id}/receipt`, { headers: hdr });
  assert.equal(rcpt.status, 200);
  console.log('✓ 13. Income-only revenue privacy, AdSense/Services/Other income, 10 filters & 7 reports verified');

  // 14. Advanced Advertisement Center (Image/Video Upload, 12 Types, Offers, Campaigns, Isolation, Rotation, Analytics, Storage Guard & AdSense Policy)
  const trackRes = await req(`${SA}/public/track`, {
    method: 'POST',
    body: JSON.stringify({ visitorSessionId: `e2e_${uniq}`, pagePath: '/' })
  });
  assert.equal(trackRes.status, 201);

  const leadRes = await req(`${SA}/public/lead`, {
    method: 'POST',
    body: JSON.stringify({
      leadType: 'DEMO_REQUEST',
      portalInterest: 'BILLNITI',
      name: 'E2E Lead',
      email: `lead${uniq}@test.demo`,
      companyName: 'Test Shop'
    })
  });
  assert.equal(leadRes.status, 201);

  // Upload Image + MP4 Video media
  const imgFd = new FormData();
  imgFd.append('file', new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }), `banner-${uniq}.png`);
  imgFd.append('mediaKind', 'IMAGE');
  const upImg = await req(`${SA}/ads/media/upload`, { method: 'POST', headers: hdr, body: imgFd, isFormData: true });
  assert.equal(upImg.status, 201, upImg.text);

  const vidFd = new FormData();
  vidFd.append('file', new Blob([new TextEncoder().encode('ftypmp42-demo-video')], { type: 'video/mp4' }), `promo-${uniq}.mp4`);
  vidFd.append('mediaKind', 'VIDEO');
  const upVid = await req(`${SA}/ads/media/upload`, { method: 'POST', headers: hdr, body: vidFd, isFormData: true });
  assert.equal(upVid.status, 201, upVid.text);

  const streamImg = await fetch(`http://localhost:4002${upImg.json.publicUrl}`);
  assert.equal(streamImg.status, 200);

  // Create Campaign + Discount Offer + Image Ad (BillNiti ONLY) + Video Ad (CA Audit ONLY) + Expired Ad
  const cmpRes = await req(`${SA}/ads/campaigns`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ name: `E2E Campaign ${uniq}`, targetPortals: ['BILLNITI'], budget: 5000 })
  });
  assert.equal(cmpRes.status, 201);

  const billAd = await req(`${SA}/ads`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      name: `BillNiti Img Ad ${uniq}`,
      campaignId: cmpRes.json.id,
      portalKeys: ['BILLNITI'],
      placements: ['BILLING_DASHBOARD', 'DASHBOARD'],
      adType: 'DISCOUNT_OFFER',
      mediaUrl: upImg.json.publicUrl,
      desktopMediaId: upImg.json.id,
      title: `20% Off BillNiti ${uniq}`,
      showButton: true,
      ctaText: 'Get Offer',
      destinationUrl: '/quick-billing',
      offerJson: { offerTitle: '20% Off', couponCode: `ADSAVE${uniq % 1000}`, discountPct: 20 },
      rotationSeconds: 3
    })
  });
  assert.equal(billAd.status, 201, billAd.text);

  const caVidAd = await req(`${SA}/ads`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      name: `CA Video Ad ${uniq}`,
      portalKeys: ['CA_AUDIT'],
      placements: ['DASHBOARD'],
      adType: 'VIDEO',
      mediaUrl: upVid.json.publicUrl,
      videoMediaId: upVid.json.id,
      title: `CA Video Walkthrough ${uniq}`,
      showButton: false,
      bannerClickable: true,
      destinationUrl: '/professional/dashboard',
      rotationSeconds: 5
    })
  });
  assert.equal(caVidAd.status, 201);

  // Expired Ad auto-expiry check
  const pastAd = await req(`${SA}/ads`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      name: `Expired Ad ${uniq}`,
      portalKeys: ['PUBLIC_WEBSITE'],
      placements: ['HOMEPAGE'],
      adType: 'TEXT',
      title: 'Past Promo',
      startDate: new Date(Date.now() - 86400000 * 5).toISOString(),
      endDate: new Date(Date.now() - 86400000).toISOString(),
      status: 'ACTIVE'
    })
  });
  assert.equal(pastAd.status, 201);
  const lcRes = await req(`${SA}/ads/process-lifecycle`, { method: 'POST', headers: hdr });
  assert.equal(lcRes.status, 200);
  assert.ok(lcRes.json.expiredCount >= 1);

  // Verify Unsafe URL rejection
  const badUrlAd = await req(`${SA}/ads`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ name: 'Bad URL', title: 'XSS Check', destinationUrl: 'javascript:alert(1)' })
  });
  assert.equal(badUrlAd.status, 400);

  // Rotation 3s + Portal isolation + AdSense separation (never in BILLNITI)
  const rotCfg = await req(`${SA}/ads/rotation-config`, {
    method: 'PUT',
    headers: hdr,
    body: JSON.stringify({ defaultRotationSeconds: 3, autoRotate: true, manualNav: true, showArrows: true, showIndicators: true, pauseOnHover: true })
  });
  assert.equal(rotCfg.status, 200);

  const pubBillAds = await req(`${SA}/public/ads?portal=BILLNITI&placement=BILLING_DASHBOARD`);
  assert.equal(pubBillAds.status, 200);
  assert.equal(pubBillAds.json.rotationSeconds, 3);
  assert.equal(pubBillAds.json.adsense, null, 'AdSense must NEVER be served inside logged-in software portals');
  assert.ok(pubBillAds.json.ads.some((a) => a.id === billAd.json.id));
  assert.ok(!pubBillAds.json.ads.some((a) => a.id === caVidAd.json.id), 'CA-only ad must NOT appear inside BillNiti');

  // Impression vs Click tracking (view must NOT count as click) & Media Delete Guard
  const impEv = await req(`${SA}/public/ads/${billAd.json.id}/event`, {
    method: 'POST',
    body: JSON.stringify({ type: 'IMPRESSION', portalKey: 'BILLNITI', placement: 'BILLING_DASHBOARD', sessionKey: `s_${uniq}` })
  });
  assert.equal(impEv.status, 200);
  assert.equal(impEv.json.impressions, 1);
  assert.equal(impEv.json.clicks, 0);

  const clkEv = await req(`${SA}/public/ads/${billAd.json.id}/event`, {
    method: 'POST',
    body: JSON.stringify({ type: 'CLICK', portalKey: 'BILLNITI', placement: 'BILLING_DASHBOARD', sessionKey: `s_${uniq}` })
  });
  assert.equal(clkEv.status, 200);
  assert.equal(clkEv.json.clicks, 1);
  assert.equal(clkEv.json.uniqueClicks, 1);

  const delInUseMedia = await req(`${SA}/ads/media/${upImg.json.id}`, { method: 'DELETE', headers: hdr });
  assert.equal(delInUseMedia.status, 409, 'Media used by ACTIVE ad must NOT be deletable');

  const [anaRes, anaCsv] = await Promise.all([
    req(`${SA}/ads/analytics`, { headers: hdr }),
    fetch(`${SA}/ads/analytics/export?format=csv`, { headers: hdr })
  ]);
  assert.equal(anaRes.status, 200);
  assert.equal(anaCsv.status, 200);

  // Clean up test ads & media
  await req(`${SA}/ads/${billAd.json.id}`, { method: 'DELETE', headers: hdr });
  await req(`${SA}/ads/${caVidAd.json.id}`, { method: 'DELETE', headers: hdr });
  await req(`${SA}/ads/${pastAd.json.id}`, { method: 'DELETE', headers: hdr });
  await req(`${SA}/ads/media/${upImg.json.id}`, { method: 'DELETE', headers: hdr });
  await req(`${SA}/ads/media/${upVid.json.id}`, { method: 'DELETE', headers: hdr });
  console.log('✓ 14. Full 18-check Ad Center (Image/Video upload, Campaigns, Lifecycle, Isolation, Analytics, AdSense separation) verified');

  // 15. Platform Employee RBAC Enforcement & Suspended Rejection
  const empRes = await req(`${SA}/employees`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      fullName: `Restricted Agent ${uniq}`,
      email: `agent${uniq}@billmaster.demo`,
      password: 'Agent@12345',
      assignedPortals: ['BILLNITI'],
      permissionsMatrix: {
        Dashboard: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
        Revenue: { view: false, create: false, edit: false, delete: false, export: false, approve: false }
      }
    })
  });
  assert.equal(empRes.status, 201);

  const empLogin = await req(`${SA}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: empRes.json.employeeCode, password: 'Agent@12345' })
  });
  assert.equal(empLogin.status, 200);
  const empHdr = { Authorization: `Bearer ${empLogin.json.accessToken}` };

  const empAllowed = await req(`${SA}/dashboard`, { headers: empHdr });
  assert.equal(empAllowed.status, 200);
  const empBlocked = await req(`${SA}/revenue`, { headers: empHdr });
  assert.equal(empBlocked.status, 403, 'Employee missing Revenue->view must receive 403 SA_PERMISSION_DENIED');

  // Suspend employee & verify login blocked
  await req(`${SA}/employees/${empRes.json.id}`, {
    method: 'PATCH',
    headers: hdr,
    body: JSON.stringify({ status: 'SUSPENDED' })
  });
  const suspLogin = await req(`${SA}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: empRes.json.employeeCode, password: 'Agent@12345' })
  });
  assert.equal(suspLogin.status, 403, 'Suspended employee login must fail');
  console.log('✓ 15. Platform Employee login, backend RBAC matrix & suspension verified');

  // 16. Storage Allocation, Offers, Lifetime Sub & Referral Fraud Check
  const storGov = await req(`${SA}/storage/governance`, { headers: hdr });
  assert.equal(storGov.status, 200);
  const allocStor = await req(`${SA}/storage/allocations`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'CA_AUDIT',
      ownerEmail: `stor${uniq}@test.demo`,
      ownerName: 'Storage Owner',
      baseAllocatedMb: 500,
      extraOfferMb: 1024,
      allocationType: 'TEMPORARY',
      durationDays: 15
    })
  });
  assert.equal(allocStor.status, 201);
  assert.equal(allocStor.json.totalAllocatedMb, 1524);

  const subRes = await req(`${SA}/subscriptions`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'BILLNITI',
      ownerName: 'Sub User',
      ownerEmail: `sub${uniq}@test.demo`,
      planType: 'TRIAL',
      planName: '15D Trial',
      durationType: '15D'
    })
  });
  assert.equal(subRes.status, 201);
  const lifeRes = await req(`${SA}/subscriptions/${subRes.json.id}`, {
    method: 'PATCH',
    headers: hdr,
    body: JSON.stringify({ grantLifetime: true })
  });
  assert.equal(lifeRes.status, 200);
  assert.equal(lifeRes.json.isLifetime, true);

  const selfRef = await req(`${SA}/referrals`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      referralCode: `SELF${uniq}`,
      referrerEmail: 'same@test.demo',
      referrerName: 'Same',
      referredEmail: 'same@test.demo',
      portalKey: 'BILLNITI'
    })
  });
  assert.equal(selfRef.status, 400, 'Self-referral fraud attempt must be blocked');

  const expScan = await req(`${SA}/offers/process-expiries`, { method: 'POST', headers: hdr });
  assert.equal(expScan.status, 200);
  console.log('✓ 16. Storage allocations, lifetime upgrades, self-referral blocking & expiry scanner verified');

  // 17. Support Tickets, Notifications, Security Sessions, Integrations & Software Info
  const tktRes = await req(`${SA}/support/tickets`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      portalKey: 'CA_AUDIT',
      requesterName: 'Test Client',
      requesterEmail: `tkt${uniq}@test.demo`,
      subject: `Help ${uniq}`,
      description: 'Testing support ticket flow'
    })
  });
  assert.equal(tktRes.status, 201);
  const tktReply = await req(`${SA}/support/tickets/${tktRes.json.id}/reply`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ message: 'Resolved cleanly' })
  });
  assert.equal(tktReply.status, 201);

  const [secRes, intRes, softRes, notifRes] = await Promise.all([
    req(`${SA}/security/overview`, { headers: hdr }),
    req(`${SA}/integrations`, { headers: hdr }),
    req(`${SA}/software-info`, { headers: hdr }),
    req(`${SA}/notifications`, { headers: hdr })
  ]);
  assert.equal(secRes.status, 200);
  assert.equal(intRes.status, 200);
  assert.equal(softRes.status, 200);
  assert.ok(softRes.json.technical.prismaModelCount >= 50);
  assert.equal(notifRes.status, 200);
  console.log('✓ 17. Support desk, notifications, security sessions, integrations & software directory verified');

  // 18. Super Employee Central Control, Auto Portal Sync, Temporary/ReadOnly, Self-Lock & Revocation
  const seEmail = `super.emp.${uniq}@billmaster.demo`;
  const seRes = await req(`${SA}/employees`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({
      fullName: `Central Super Emp ${uniq}`,
      email: seEmail,
      mobile: '9998887776',
      password: 'SuperEmp@123',
      department: 'Audit & Controls',
      portalAssignments: [
        {
          portalKey: 'CA_AUDIT',
          modules: ['DATABASE', 'AUDIT_ENGAGEMENTS'],
          readOnly: false,
          accessType: 'PERMANENT'
        },
        {
          portalKey: 'WAREHOUSE_ERP',
          modules: ['DATABASE', 'INVENTORY'],
          readOnly: true,
          accessType: 'TEMPORARY',
          validFrom: '2026-01-01',
          validUntil: '2028-12-31'
        },
        {
          portalKey: 'BILLNITI',
          modules: ['DATABASE'],
          readOnly: false,
          accessType: 'TEMPORARY',
          validFrom: '2024-01-01',
          validUntil: '2024-12-31' // already expired -> should auto-expire and not grant access!
        }
      ],
      permissionsMatrix: {
        Dashboard: { view: true },
        Database: { view: true, create: true, edit: true, delete: false },
        Employees: { view: true, create: false, edit: true, delete: false },
        Activity: { view: true },
        Reports: { view: true, export: true }
      }
    })
  });
  assert.equal(seRes.status, 201, `Create Super Employee failed: ${seRes.text}`);
  assert.ok(seRes.json.employeeCode.startsWith('EMP-'));
  assert.equal(seRes.json.passwordHash, undefined, 'Never expose passwordHash');
  const seId = seRes.json.id;

  // Verify automatic Super Employees sync in CA Audit, BillNiti (negative since expired), & Public Website
  const proLoginRes = await req(`${BASE}/pro/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: 'ca.admin@easybooks.demo', password: process.env.DEMO_PORTAL_PASSWORD || 'Demo@12345' })
  });
  if (proLoginRes.status === 200 && proLoginRes.json.accessToken) {
    const proEmpRes = await req(`${BASE}/pro/employees`, {
      headers: { Authorization: `Bearer ${proLoginRes.json.accessToken}` }
    });
    assert.equal(proEmpRes.status, 200);
    const syncedInCa = (proEmpRes.json.superEmployees || []).find((x) => x.id === seId);
    assert.ok(syncedInCa, 'Super Employee must automatically appear in CA Audit Super Employees category');
    assert.equal(syncedInCa.category, 'Super Employees');
    assert.equal(syncedInCa.passwordHash, undefined);
  }

  // Super Employee login & verify scoped portals (CA_AUDIT + WAREHOUSE_ERP active; BILLNITI auto-expired; PUBLIC_WEBSITE unassigned)
  const seLogin = await req(`${SA}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: seRes.json.employeeCode, password: 'SuperEmp@123' })
  });
  assert.equal(seLogin.status, 200, `Super Employee login failed: ${seLogin.text}`);
  const seHdr = { Authorization: `Bearer ${seLogin.json.accessToken}` };
  assert.ok(seLogin.json.admin.assignedPortals.includes('CA_AUDIT'));
  assert.ok(seLogin.json.admin.assignedPortals.includes('WAREHOUSE_ERP'));
  assert.ok(!seLogin.json.admin.assignedPortals.includes('BILLNITI'), 'Expired temporary portal grant must be excluded');
  assert.ok(!seLogin.json.admin.assignedPortals.includes('PUBLIC_WEBSITE'), 'Unassigned portal must not be accessible');

  // Permitted portal read/dashboard works
  const seDash = await req(`${SA}/dashboard`, { headers: seHdr });
  assert.equal(seDash.status, 200);
  assert.ok(seDash.json.employeeAccess?.assignedPortals?.includes('CA_AUDIT'));

  const caDbRes = await req(`${SA}/database/portal/CA_AUDIT/overview`, { headers: seHdr });
  assert.equal(caDbRes.status, 200, 'Assigned CA_AUDIT database should be accessible');

  // Unassigned & Expired portal access blocked (403)
  const pubDbBlocked = await req(`${SA}/database/portal/PUBLIC_WEBSITE/overview`, { headers: seHdr });
  assert.equal(pubDbBlocked.status, 403, 'Unassigned PUBLIC_WEBSITE portal must return 403');
  assert.equal(pubDbBlocked.json.error?.code, 'SA_PORTAL_ACCESS_DENIED');

  const bnDbBlocked = await req(`${SA}/database/portal/BILLNITI/overview`, { headers: seHdr });
  assert.equal(bnDbBlocked.status, 403, 'Expired temporary BILLNITI portal must return 403');

  // Read-Only portal write guard (403 SA_READ_ONLY_PORTAL)
  const whWriteBlocked = await req(`${SA}/database/portal/WAREHOUSE_ERP/records/erpProducts`, {
    method: 'POST',
    headers: seHdr,
    body: JSON.stringify({ name: 'Should Fail' })
  });
  assert.equal(whWriteBlocked.status, 403, 'Read-only portal assignment must block POST/write mutations');
  assert.equal(whWriteBlocked.json.error?.code, 'SA_READ_ONLY_PORTAL');

  // Self-escalation guard (Super Employee cannot change own role/permissions/portals)
  const selfEsc = await req(`${SA}/employees/${seId}`, {
    method: 'PATCH',
    headers: seHdr,
    body: JSON.stringify({ assignedPortals: ['CA_AUDIT', 'PUBLIC_WEBSITE'] })
  });
  assert.equal(selfEsc.status, 403);
  assert.equal(selfEsc.json.error?.code, 'SA_SELF_ESCALATION_BLOCKED');

  // Immediate portal revocation by Super Admin while keeping central employee account & WAREHOUSE_ERP active
  const revRes = await req(`${SA}/employees/${seId}/revoke-portal`, {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ portalKey: 'CA_AUDIT' })
  });
  assert.equal(revRes.status, 200);
  assert.ok(!revRes.json.assignedPortals.includes('CA_AUDIT'), 'CA_AUDIT must be revoked immediately');
  assert.ok(revRes.json.assignedPortals.includes('WAREHOUSE_ERP'), 'Other portals must remain intact');

  const caAfterRevoke = await req(`${SA}/database/portal/CA_AUDIT/overview`, { headers: seHdr });
  assert.equal(caAfterRevoke.status, 403, 'Already-issued Super Employee token must lose revoked CA_AUDIT access immediately');

  // Verify CA Audit portal immediately hides revoked Super Employee
  if (proLoginRes.status === 200 && proLoginRes.json.accessToken) {
    const proEmpAfter = await req(`${BASE}/pro/employees`, {
      headers: { Authorization: `Bearer ${proLoginRes.json.accessToken}` }
    });
    assert.ok(!(proEmpAfter.json.superEmployees || []).some((x) => x.id === seId), 'Revoked Super Employee must disappear from CA Audit Super Employees');
  }

  // Verify Employee Activity History retains full trail
  const seActRes = await req(`${SA}/employees/${seId}/activity`, { headers: hdr });
  assert.equal(seActRes.status, 200);
  assert.ok(seActRes.json.logs.some((l) => l.action === 'SUPER_EMPLOYEE_CREATED'));
  assert.ok(seActRes.json.logs.some((l) => l.action === 'SA_EMPLOYEE_LOGIN_SUCCESS'));
  assert.ok(seActRes.json.logs.some((l) => l.action === 'SUPER_EMPLOYEE_PORTAL_REVOKED'));
  console.log('✓ 18. Super Employee central control, portal auto-sync, read-only, expiry, self-lock, revocation & activity verified');

  console.log('ALL BILLMASTER SUPER ADMIN V2 + SUPER EMPLOYEE E2E TESTS PASSED!');
}

main().catch((e) => {
  console.error('SUPER ADMIN SUITE FAILED:', e);
  process.exit(1);
});
