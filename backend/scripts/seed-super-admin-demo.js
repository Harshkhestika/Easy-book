import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/prisma.js';
import { ensurePlatformSeeded } from '../src/modules/super-admin/superAdmin.seed.js';

const DEMO_PASSWORD = process.env.DEMO_PORTAL_PASSWORD || 'Demo@12345';

async function cleanupDemoRecords() {
  console.log('Cleaning strictly isDemo=true Super Admin V2 records...');
  await prisma.platformOfferAllocation.deleteMany({ where: { isDemo: true } });
  await prisma.platformOffer.deleteMany({ where: { isDemo: true } });
  await prisma.platformReferral.deleteMany({ where: { isDemo: true } });
  await prisma.platformPaymentTransaction.deleteMany({ where: { isDemo: true } });
  await prisma.platformAdSenseEarning.deleteMany({ where: { isDemo: true } });
  await prisma.platformOtherIncome.deleteMany({ where: { isDemo: true } });
  await prisma.platformSubscription.deleteMany({ where: { isDemo: true } });
  await prisma.platformStorageAllocation.deleteMany({ where: { isDemo: true } });
  await prisma.platformAdvertisement.deleteMany({ where: { isDemo: true } });
  await prisma.platformSupportTicket.deleteMany({ where: { isDemo: true } });
  await prisma.platformNotification.deleteMany({ where: { isDemo: true } });
  await prisma.softwareRelease.deleteMany({ where: { isDemo: true } });
  await prisma.publicWebsiteVisit.deleteMany({ where: { isDemo: true } });
  await prisma.publicWebsiteLead.deleteMany({ where: { isDemo: true } });
  await prisma.platformEmployee.deleteMany({ where: { isDemo: true } });
  console.log('✓ Demo records cleaned cleanly (non-demo records untouched).');
}

async function seedDemo() {
  await ensurePlatformSeeded();

  const existingDemoTxn = await prisma.platformPaymentTransaction.findFirst({ where: { isDemo: true } });
  if (existingDemoTxn) {
    console.log('✓ Super Admin V2 Demo dataset already present (skipping duplicates).');
    return;
  }

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const desigs = await prisma.platformDesignation.findMany();
  const desigByCode = Object.fromEntries(desigs.map((d) => [d.code, d]));

  // 1. Demo Platform Employees (Active Restricted + Suspended)
  const supportEmp = await prisma.platformEmployee.upsert({
    where: { email: 'support.lead@billmaster.demo' },
    update: {},
    create: {
      employeeCode: 'EMP-0001',
      fullName: 'Riya Sharma [DEMO]',
      email: 'support.lead@billmaster.demo',
      mobile: '9829000011',
      passwordHash: hash,
      designationId: desigByCode['DESIG-SUP']?.id || null,
      department: 'Customer Support',
      assignedPortalsJson: ['CA_AUDIT', 'BILLNITI'],
      assignedModulesJson: ['SUPPORT', 'USERS'],
      permissionsMatrixJson: desigByCode['DESIG-SUP']?.defaultPermissionsJson || {},
      reportingManagerName: 'BillMaster Platform Owner',
      status: 'ACTIVE',
      isDemo: true
    }
  });

  await prisma.platformEmployee.upsert({
    where: { email: 'suspended.staff@billmaster.demo' },
    update: {},
    create: {
      employeeCode: 'EMP-0002',
      fullName: 'Former Staff [DEMO]',
      email: 'suspended.staff@billmaster.demo',
      passwordHash: hash,
      designationId: desigByCode['DESIG-SUP']?.id || null,
      department: 'Operations',
      assignedPortalsJson: ['WAREHOUSE_ERP'],
      permissionsMatrixJson: {},
      status: 'SUSPENDED',
      isDemo: true
    }
  });

  // 2. Demo Subscriptions across all 4 portals (Free, Trial, Premium, Lifetime, Expired)
  const now = new Date();
  const subs = [
    { portalKey: 'CA_AUDIT', ownerName: 'Amit Sharma [DEMO]', ownerEmail: 'ca.admin@easybooks.demo', businessName: 'Sharma & Associates CA', planType: 'PREMIUM', planName: 'CA Practice Pro', status: 'ACTIVE', expiryDate: new Date(now.getTime() + 240 * 86400000), amountPaid: 14999, isDemo: true },
    { portalKey: 'CA_AUDIT', ownerName: 'Neha Gupta [DEMO]', ownerEmail: 'consultant@easybooks.demo', businessName: 'Gupta Financial Consultancy', planType: 'TRIAL', planName: '15-Day CA Trial', status: 'TRIAL', expiryDate: new Date(now.getTime() + 3 * 86400000), amountPaid: 0, isDemo: true },
    { portalKey: 'BILLNITI', ownerName: 'ORACLE Store [DEMO]', ownerEmail: 'quickbilling.demo@easybooks.demo', businessName: 'Oracle Retail Mart', planType: 'LIFETIME', planName: 'BillNiti Lifetime Founders', status: 'ACTIVE', isLifetime: true, amountPaid: 9999, isDemo: true },
    { portalKey: 'BILLNITI', ownerName: 'Suresh Traders [DEMO]', ownerEmail: 'suresh.traders@billmaster.demo', businessName: 'Suresh Kirana & Mart', planType: 'FREE', planName: 'Starter Free', status: 'ACTIVE', amountPaid: 0, isDemo: true },
    { portalKey: 'WAREHOUSE_ERP', ownerName: 'Metro Logistics [DEMO]', ownerEmail: 'metro.erp@billmaster.demo', businessName: 'Metro Supply Chain Pvt Ltd', planType: 'EXPIRED', planName: 'ERP Enterprise Annual', status: 'EXPIRED', expiryDate: new Date(now.getTime() - 2 * 86400000), amountPaid: 24999, isDemo: true }
  ];
  for (const s of subs) {
    await prisma.platformSubscription.create({ data: s });
  }

  // 3. Verified Payment Transactions (Aggregated by source, cycle, service category — strictly verified)
  const txns = [
    { transactionId: 'TXN-DEMO-1001', portalKey: 'CA_AUDIT', payerName: 'Aggregated CA Sub', payerEmail: 'ca.admin@easybooks.demo', businessName: 'Sharma & Associates CA', planName: 'CA Practice Pro Annual', txType: 'SUBSCRIPTION', revenueSource: 'SUBSCRIPTION', billingCycle: 'ANNUAL', subscriptionEvent: 'NEW', financialYear: '2026-27', grossAmount: 15000, discountAmount: 2289, taxAmount: 2288, gatewayFee: 299, netAmount: 14999, paymentMethod: 'UPI', paymentStatus: 'SUCCESS', isDemo: true, paidAt: now },
    { transactionId: 'TXN-DEMO-1002', portalKey: 'BILLNITI', payerName: 'Aggregated BillNiti Lifetime', payerEmail: 'quickbilling.demo@easybooks.demo', businessName: 'Oracle Retail Mart', planName: 'BillNiti Lifetime Founders', txType: 'SUBSCRIPTION', revenueSource: 'SUBSCRIPTION', billingCycle: 'LIFETIME', subscriptionEvent: 'UPGRADE', financialYear: '2026-27', grossAmount: 9999, discountAmount: 1525, taxAmount: 1525, gatewayFee: 199, netAmount: 9999, paymentMethod: 'CARD', paymentStatus: 'SUCCESS', isDemo: true, paidAt: now },
    { transactionId: 'TXN-DEMO-1003', portalKey: 'WAREHOUSE_ERP', payerName: 'Aggregated ERP Storage', payerEmail: 'metro.erp@billmaster.demo', businessName: 'Metro Supply Chain Pvt Ltd', planName: 'Warehouse Extra Storage 25GB', txType: 'ADDON', revenueSource: 'STORAGE_FEES', billingCycle: 'MONTHLY', serviceCategory: 'ADDITIONAL_STORAGE', financialYear: '2026-27', grossAmount: 5000, discountAmount: 0, taxAmount: 900, gatewayFee: 95, netAmount: 5900, paymentMethod: 'NETBANKING', paymentStatus: 'SUCCESS', isDemo: true, paidAt: new Date(now.getTime() - 12 * 86400000) },
    { transactionId: 'TXN-DEMO-1006', portalKey: 'WAREHOUSE_ERP', payerName: 'Aggregated ERP Setup', payerEmail: 'setup.erp@billmaster.demo', planName: 'Multi-Branch Implementation', txType: 'ONE_TIME', revenueSource: 'OTHER_SERVICES', billingCycle: 'ONE_TIME', serviceCategory: 'IMPLEMENTATION_FEE', financialYear: '2026-27', grossAmount: 8000, discountAmount: 500, taxAmount: 1350, gatewayFee: 150, netAmount: 8850, paymentMethod: 'BANK_TRANSFER', paymentStatus: 'SUCCESS', isDemo: true, paidAt: new Date(now.getTime() - 35 * 86400000) },
    { transactionId: 'TXN-DEMO-1004', portalKey: 'BILLNITI', payerName: 'Pending Sub', payerEmail: 'pending@billmaster.demo', businessName: 'Pending Shop', planName: 'BillNiti Monthly', txType: 'SUBSCRIPTION', revenueSource: 'SUBSCRIPTION', billingCycle: 'MONTHLY', subscriptionEvent: 'RENEWAL', financialYear: '2026-27', grossAmount: 2999, discountAmount: 0, taxAmount: 540, gatewayFee: 0, netAmount: 3539, paymentMethod: 'UPI', paymentStatus: 'PENDING', isDemo: true },
    { transactionId: 'TXN-DEMO-1005', portalKey: 'CA_AUDIT', payerName: 'Failed Try', payerEmail: 'failed@billmaster.demo', businessName: 'Failed Org', planName: 'CA Practice Pro', txType: 'SUBSCRIPTION', revenueSource: 'SUBSCRIPTION', billingCycle: 'MONTHLY', subscriptionEvent: 'NEW', financialYear: '2026-27', grossAmount: 4999, discountAmount: 0, taxAmount: 900, gatewayFee: 0, netAmount: 5899, paymentMethod: 'CARD', paymentStatus: 'FAILED', isDemo: true }
  ];
  for (const t of txns) {
    await prisma.platformPaymentTransaction.create({ data: t });
  }

  // 3b. Demo AdSense Statement Records & Manual Other Business Income
  await prisma.platformAdSenseEarning.createMany({
    data: [
      { portalKey: 'PUBLIC_WEBSITE', periodDate: now, financialYear: '2026-27', estimatedEarnings: 1850, finalisedEarnings: 1820, payoutReceived: 1820, pendingPayout: 0, status: 'PAID', payoutRef: 'ADS-PAY-DEMO-01', notes: 'Public landing page & blog banner slot payout', isDemo: true },
      { portalKey: 'BILLNITI', periodDate: new Date(now.getTime() - 10 * 86400000), financialYear: '2026-27', estimatedEarnings: 940, finalisedEarnings: 910, payoutReceived: 0, pendingPayout: 910, status: 'FINALISED', notes: 'Pending threshold settlement', isDemo: true }
    ]
  });

  await prisma.platformOtherIncome.createMany({
    data: [
      { portalKey: 'PLATFORM', incomeCategory: 'Enterprise Onboarding Fee', description: 'Initial GST data migration and ERP onboarding service package', amount: 12500, incomeDate: now, financialYear: '2026-27', paymentStatus: 'RECEIVED', referenceNumber: 'INC-2026-001', recordedByName: 'BillMaster Platform Owner', isDemo: true },
      { portalKey: 'CA_AUDIT', incomeCategory: 'Custom Audit Template Pack', description: 'Specialized NBFC statutory audit checklist pack license', amount: 4500, incomeDate: new Date(now.getTime() - 8 * 86400000), financialYear: '2026-27', paymentStatus: 'RECEIVED', referenceNumber: 'INC-2026-002', recordedByName: 'BillMaster Platform Owner', isDemo: true }
    ]
  });

  // 4. Offers & Allocations (including 1 expiring soon!)
  const launchOffer = await prisma.platformOffer.create({
    data: {
      offerCode: 'DEMO-LAUNCH20',
      name: '20% Launch Offer [DEMO]',
      portalKey: 'ALL',
      offerType: 'PERCENT_DISCOUNT',
      discountPct: 20,
      durationType: '30D',
      usageLimit: 100,
      usedCount: 2,
      description: 'Demo launch discount across all BillMaster portals.',
      isDemo: true,
      createdByName: 'BillMaster Platform Owner'
    }
  });

  const storageOffer = await prisma.platformOffer.create({
    data: {
      offerCode: 'DEMO-VAULT5GB',
      name: '5 GB Extra CA Vault Storage [DEMO]',
      portalKey: 'CA_AUDIT',
      offerType: 'EXTRA_STORAGE',
      extraStorageMb: 5120,
      durationType: '15D',
      usageLimit: 50,
      usedCount: 1,
      description: 'Demo temporary storage expansion offer for CA firms.',
      isDemo: true,
      createdByName: 'BillMaster Platform Owner'
    }
  });

  await prisma.platformOfferAllocation.create({
    data: {
      offerId: storageOffer.id,
      portalKey: 'CA_AUDIT',
      targetName: 'Amit Sharma [DEMO]',
      targetEmail: 'ca.admin@easybooks.demo',
      targetBusinessName: 'Sharma & Associates CA',
      expiresAt: new Date(now.getTime() + 2 * 86400000),
      valueLabel: '+5120 MB Storage',
      allocatedByName: 'BillMaster Platform Owner',
      isDemo: true
    }
  });

  // 5. Referrals
  await prisma.platformReferral.create({
    data: {
      referralCode: 'REF-SHARMA26',
      referrerEmail: 'ca.admin@easybooks.demo',
      referrerName: 'Amit Sharma [DEMO]',
      referredEmail: 'newclient@billmaster.demo',
      referredName: 'New Referred Client [DEMO]',
      portalKey: 'BILLNITI',
      offerId: launchOffer.id,
      status: 'QUALIFIED',
      rewardStatus: 'PENDING',
      rewardType: 'CREDIT',
      rewardAmount: 500,
      isDemo: true
    }
  });

  // 6. Storage Allocations
  await prisma.platformStorageAllocation.create({
    data: {
      portalKey: 'CA_AUDIT',
      ownerEmail: 'ca.admin@easybooks.demo',
      ownerName: 'Amit Sharma [DEMO]',
      businessName: 'Sharma & Associates CA',
      baseAllocatedMb: 2048,
      extraOfferMb: 5120,
      totalAllocatedMb: 7168,
      offerId: storageOffer.id,
      allocationType: 'TEMPORARY',
      expiresAt: new Date(now.getTime() + 15 * 86400000),
      reason: 'DEMO Audit Season Storage Boost',
      approvedByName: 'BillMaster Platform Owner',
      isDemo: true
    }
  });

  // 7. Scheduled Live Advertisements across portals
  await prisma.platformAdvertisement.createMany({
    data: [
      {
        adCode: 'AD-DEMO-01',
        name: 'BillNiti GST Tax Invoice Promo [DEMO]',
        portalKeysJson: ['PUBLIC_WEBSITE', 'BILLNITI'],
        placement: 'DASHBOARD',
        mediaType: 'PROMO_CARD',
        title: 'Switch to 16-Column Indian GST Tax Invoices [DEMO]',
        description: 'Generate Original, Duplicate & Triplicate A4 invoices plus 58mm/80mm thermal receipts.',
        ctaText: 'Open Quick Billing',
        destinationUrl: '/quick-billing',
        priority: 1,
        rotationSeconds: 5,
        status: 'ACTIVE',
        impressions: 145,
        clicks: 18,
        isDemo: true,
        createdByName: 'BillMaster Platform Owner'
      },
      {
        adCode: 'AD-DEMO-02',
        name: 'Homepage Banner [DEMO]',
        portalKeysJson: ['PUBLIC_WEBSITE'],
        placement: 'HOMEPAGE',
        mediaType: 'BANNER',
        title: 'Connected CA Audit, Warehouse ERP & BillNiti Suite [DEMO]',
        description: 'Unified multi-portal business management for Indian CA firms, warehouses & retailers.',
        ctaText: 'Explore CA Portal',
        destinationUrl: '/professional',
        priority: 2,
        rotationSeconds: 5,
        status: 'ACTIVE',
        impressions: 320,
        clicks: 42,
        isDemo: true,
        createdByName: 'BillMaster Platform Owner'
      }
    ]
  });

  // 8. Public Website Visits & Leads
  await prisma.publicWebsiteVisit.createMany({
    data: [
      { visitorSessionId: 'demo_vis_1', pagePath: '/', deviceType: 'DESKTOP', isUnique: true, isDemo: true, visitedAt: now },
      { visitorSessionId: 'demo_vis_2', pagePath: '/professional', deviceType: 'MOBILE', isUnique: true, isDemo: true, visitedAt: now },
      { visitorSessionId: 'demo_vis_1', pagePath: '/quick-billing', deviceType: 'DESKTOP', isUnique: false, isDemo: true, visitedAt: now }
    ]
  });

  await prisma.publicWebsiteLead.createMany({
    data: [
      { leadType: 'DEMO_REQUEST', portalInterest: 'CA_AUDIT', name: 'Vikram Patel [DEMO]', email: 'vikram@patelca.demo', mobile: '9876543210', companyName: 'Patel & Co CA', message: 'Interested in 25 client workspaces', status: 'NEW', isDemo: true },
      { leadType: 'CONTACT', portalInterest: 'WAREHOUSE_ERP', name: 'Karan Mehta [DEMO]', email: 'karan@apexdist.demo', mobile: '9811223344', companyName: 'Apex Distributors', message: 'Need multi-warehouse dispatch demo', status: 'CONTACTED', isDemo: true }
    ]
  });

  // 9. Support Ticket + Notification
  await prisma.platformSupportTicket.create({
    data: {
      ticketNo: 'TKT-DEMO-001',
      portalKey: 'CA_AUDIT',
      requesterName: 'Amit Sharma [DEMO]',
      requesterEmail: 'ca.admin@easybooks.demo',
      businessName: 'Sharma & Associates CA',
      category: 'STORAGE',
      subject: 'Requesting extra 5GB temporary vault storage for Q4 audits [DEMO]',
      description: 'Need temporary storage expansion for client PDF working papers.',
      priority: 'HIGH',
      status: 'OPEN',
      assignedEmployeeId: supportEmp.id,
      assignedToName: supportEmp.fullName,
      isDemo: true,
      replies: {
        create: [
          { senderType: 'EMPLOYEE', senderName: supportEmp.fullName, message: 'Temporary +5GB offer DEMO-VAULT5GB allocated cleanly.' }
        ]
      }
    }
  });

  await prisma.platformNotification.create({
    data: {
      portalKey: 'CA_AUDIT',
      title: 'Offer Expiring in 2 Days: Sharma & Associates CA [DEMO]',
      message: 'Extra storage allocation (+5120 MB) is scheduled to expire soon.',
      category: 'EXPIRY',
      severity: 'WARNING',
      isDemo: true
    }
  });

  console.log('✓ Super Admin V2 Demo dataset seeded cleanly.');
}

if (process.argv.includes('--cleanup')) {
  cleanupDemoRecords().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
} else {
  seedDemo().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
}
