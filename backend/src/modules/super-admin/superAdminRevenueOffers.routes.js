import express from 'express';
import { z } from 'zod';
import PDFDocument from 'pdfkit';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { buildCsvBuffer, buildExcelBuffer, buildPdfBuffer } from '../../utils/exportBuffers.js';
import {
  authenticateSuperAdmin,
  getFinancialYearLabel,
  recordPlatformAudit,
  requireSaPermission,
  resolveDateRangeFilter
} from './superAdmin.middleware.js';

const router = express.Router();
router.use(authenticateSuperAdmin);

function computeExpiryDate(startDate, durationType, customDays) {
  if (durationType === 'LIFETIME') return null;
  const daysMap = { '7D': 7, '15D': 15, '30D': 30, '3M': 90, '6M': 180, '1Y': 365 };
  const days = daysMap[durationType] || Number(customDays || 30);
  return new Date(startDate.getTime() + days * 86400000);
}

const PORTALS_LIST = ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'];

function mapSourceGroup(txn) {
  const rs = (txn.revenueSource || '').toUpperCase();
  if (rs === 'ADSENSE') return 'ADSENSE';
  if (rs === 'STORAGE_FEES' || txn.serviceCategory === 'ADDITIONAL_STORAGE' || txn.serviceCategory === 'EXTRA_STORAGE_PLAN') return 'STORAGE_FEES';
  if (rs === 'OTHER_SERVICES' || txn.txType === 'ADDON' || txn.txType === 'ONE_TIME') return 'OTHER_SERVICES';
  if (rs === 'OTHER_INCOME') return 'OTHER_INCOME';
  return 'SUBSCRIPTION';
}

async function computeAggregatedRevenueData(query = {}) {
  const {
    portal = 'ALL',
    source = 'ALL',
    status = 'ALL',
    fy = 'ALL',
    range = 'all',
    fromDate,
    toDate,
    includeDemo = 'true'
  } = query;

  const portalFilter = String(portal).toUpperCase();
  const sourceFilter = String(source).toUpperCase();
  const statusFilter = String(status).toUpperCase();
  const fyFilter = String(fy);
  const dateFilter = resolveDateRangeFilter(String(range), fromDate, toDate);
  const demoFilter = includeDemo === 'false' ? { isDemo: false } : {};

  // Strictly aggregated queries — never select customer PII fields (payerName, payerEmail, businessName)
  const [txnsAll, adsenseAll, otherIncomesAll, adSenseConfigs] = await Promise.all([
    prisma.platformPaymentTransaction.findMany({
      where: {
        ...demoFilter,
        ...(portalFilter !== 'ALL' ? { portalKey: portalFilter } : {}),
        ...(fyFilter !== 'ALL' ? { financialYear: fyFilter } : {})
      },
      select: {
        id: true,
        portalKey: true,
        planName: true,
        txType: true,
        revenueSource: true,
        billingCycle: true,
        subscriptionEvent: true,
        serviceCategory: true,
        financialYear: true,
        grossAmount: true,
        discountAmount: true,
        taxAmount: true,
        gatewayFee: true,
        netAmount: true,
        refundAmount: true,
        paymentStatus: true,
        paidAt: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.platformAdSenseEarning.findMany({
      where: {
        ...demoFilter,
        ...(portalFilter !== 'ALL' ? { portalKey: portalFilter } : {}),
        ...(fyFilter !== 'ALL' ? { financialYear: fyFilter } : {})
      },
      orderBy: { periodDate: 'desc' }
    }),
    prisma.platformOtherIncome.findMany({
      where: {
        ...demoFilter,
        ...(portalFilter !== 'ALL' && portalFilter !== 'PLATFORM' ? { portalKey: portalFilter } : {}),
        ...(fyFilter !== 'ALL' ? { financialYear: fyFilter } : {})
      },
      orderBy: { incomeDate: 'desc' }
    }),
    prisma.platformAdSenseConfig.findMany({
      select: { portalKey: true, isEnabled: true, verificationStatus: true }
    })
  ]);

  const inRange = (dt) => {
    if (!dateFilter) return true;
    const d = new Date(dt);
    if (dateFilter.gte && d < dateFilter.gte) return false;
    if (dateFilter.lte && d > dateFilter.lte) return false;
    return true;
  };

  // Filtered sets for selected period, source, and status
  const txnsFiltered = txnsAll.filter((t) => {
    if (!inRange(t.paidAt || t.createdAt)) return false;
    if (statusFilter !== 'ALL' && t.paymentStatus !== statusFilter) return false;
    if (sourceFilter !== 'ALL' && mapSourceGroup(t) !== sourceFilter) return false;
    return true;
  });

  const adsFiltered = (sourceFilter === 'ALL' || sourceFilter === 'ADSENSE')
    ? adsenseAll.filter((a) => inRange(a.periodDate))
    : [];

  const otherFiltered = (sourceFilter === 'ALL' || sourceFilter === 'OTHER_INCOME')
    ? otherIncomesAll.filter((o) => {
        if (!inRange(o.incomeDate)) return false;
        if (statusFilter !== 'ALL') {
          if (statusFilter === 'SUCCESS' && o.paymentStatus !== 'RECEIVED') return false;
          if (statusFilter !== 'SUCCESS' && o.paymentStatus !== statusFilter) return false;
        }
        return true;
      })
    : [];

  // Only verified paid transactions (> 0) count as received revenue; zero/free trials excluded
  const paidTxns = txnsFiltered.filter((t) => t.paymentStatus === 'SUCCESS' && Number(t.netAmount) > 0);
  const refundedTxns = txnsFiltered.filter((t) => t.paymentStatus === 'REFUNDED' || Number(t.refundAmount) > 0);
  const pendingTxns = txnsFiltered.filter((t) => t.paymentStatus === 'PENDING');
  const paidOther = otherFiltered.filter((o) => o.paymentStatus === 'RECEIVED' && Number(o.amount) > 0);
  const pendingOther = otherFiltered.filter((o) => o.paymentStatus === 'PENDING');

  // Time boundaries for Today / This Month / Last Month / Current FY
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  const curFyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const curFyStart = new Date(curFyStartYear, 3, 1, 0, 0, 0, 0);

  const sumPeriodAllSources = (startDt, endDt = null) => {
    const matchDt = (dt) => {
      const d = new Date(dt);
      return d >= startDt && (!endDt || d <= endDt);
    };
    const tSum = txnsAll
      .filter((t) => t.paymentStatus === 'SUCCESS' && Number(t.netAmount) > 0 && matchDt(t.paidAt || t.createdAt))
      .reduce((s, t) => s + Number(t.netAmount), 0);
    const aSum = adsenseAll
      .filter((a) => Number(a.payoutReceived) > 0 && matchDt(a.periodDate))
      .reduce((s, a) => s + Number(a.payoutReceived), 0);
    const oSum = otherIncomesAll
      .filter((o) => o.paymentStatus === 'RECEIVED' && Number(o.amount) > 0 && matchDt(o.incomeDate))
      .reduce((s, o) => s + Number(o.amount), 0);
    return Number((tSum + aSum + oSum).toFixed(2));
  };

  // Source totals (within selected filters)
  const subTxns = paidTxns.filter((t) => mapSourceGroup(t) === 'SUBSCRIPTION');
  const storageTxns = paidTxns.filter((t) => mapSourceGroup(t) === 'STORAGE_FEES');
  const otherSvcTxns = paidTxns.filter((t) => mapSourceGroup(t) === 'OTHER_SERVICES');

  const subscriptionRevenue = Number(subTxns.reduce((s, t) => s + Number(t.netAmount), 0).toFixed(2));
  const storageRevenue = Number(storageTxns.reduce((s, t) => s + Number(t.netAmount), 0).toFixed(2));
  const otherServicesOnly = Number(otherSvcTxns.reduce((s, t) => s + Number(t.netAmount), 0).toFixed(2));
  const serviceFeesRevenue = Number((storageRevenue + otherServicesOnly).toFixed(2));

  const adsenseEstimated = Number(adsFiltered.reduce((s, a) => s + Number(a.estimatedEarnings || 0), 0).toFixed(2));
  const adsenseFinalised = Number(adsFiltered.reduce((s, a) => s + Number(a.finalisedEarnings || 0), 0).toFixed(2));
  const adsenseReceived = Number(adsFiltered.reduce((s, a) => s + Number(a.payoutReceived || 0), 0).toFixed(2));
  const adsensePending = Number(adsFiltered.reduce((s, a) => s + Number(a.pendingPayout || 0), 0).toFixed(2));

  const otherIncomeReceived = Number(paidOther.reduce((s, o) => s + Number(o.amount || 0), 0).toFixed(2));
  const otherIncomePending = Number(pendingOther.reduce((s, o) => s + Number(o.amount || 0), 0).toFixed(2));

  const txnGross = paidTxns.reduce((s, t) => s + Number(t.grossAmount || 0), 0);
  const txnDiscount = paidTxns.reduce((s, t) => s + Number(t.discountAmount || 0), 0);
  const txnTax = paidTxns.reduce((s, t) => s + Number(t.taxAmount || 0), 0);
  const txnGatewayFee = paidTxns.reduce((s, t) => s + Number(t.gatewayFee || 0), 0);
  const txnNet = paidTxns.reduce((s, t) => s + Number(t.netAmount || 0), 0);
  const refundsTotal = Number(refundedTxns.reduce((s, t) => s + Number(t.refundAmount || t.netAmount || 0), 0).toFixed(2));
  const pendingTxnAmount = pendingTxns.reduce((s, t) => s + Number(t.netAmount || 0), 0);

  const grossRevenue = Number((txnGross + adsenseReceived + otherIncomeReceived).toFixed(2));
  const totalRevenue = Number((txnNet + adsenseReceived + otherIncomeReceived).toFixed(2));
  const actualReceivedAmount = Math.max(0, Number((totalRevenue - txnGatewayFee - refundsTotal).toFixed(2)));
  const netRevenue = actualReceivedAmount;

  // AdSense time buckets
  const adsTodays = adsenseAll.filter((a) => new Date(a.periodDate) >= todayStart).reduce((s, a) => s + Number(a.estimatedEarnings || 0), 0);
  const adsMonthly = adsenseAll.filter((a) => new Date(a.periodDate) >= monthStart).reduce((s, a) => s + Number(a.finalisedEarnings || a.estimatedEarnings || 0), 0);
  const adsAnnual = adsenseAll.filter((a) => new Date(a.periodDate) >= curFyStart).reduce((s, a) => s + Number(a.payoutReceived || a.finalisedEarnings || 0), 0);

  // Subscriptions deep breakdown (Monthly / Annual / Lifetime + New / Renewal / Upgrade)
  const sumCycle = (cycle) => subTxns.filter((t) => (t.billingCycle || '').toUpperCase() === cycle).reduce((s, t) => s + Number(t.netAmount), 0);
  const sumEvent = (ev) => subTxns.filter((t) => (t.subscriptionEvent || '').toUpperCase() === ev).reduce((s, t) => s + Number(t.netAmount), 0);

  // Portal x Revenue Source Aggregated Matrix
  const cellVal = (sourceKey, pk) => {
    if (sourceKey === 'ADSENSE') {
      return adsFiltered.filter((a) => a.portalKey === pk).reduce((s, a) => s + Number(a.payoutReceived || 0), 0);
    }
    if (sourceKey === 'OTHER_INCOME') {
      return paidOther.filter((o) => o.portalKey === pk).reduce((s, o) => s + Number(o.amount || 0), 0);
    }
    return paidTxns.filter((t) => t.portalKey === pk && mapSourceGroup(t) === sourceKey).reduce((s, t) => s + Number(t.netAmount || 0), 0);
  };

  const matrixRow = (label, key) => {
    const vals = Object.fromEntries(PORTALS_LIST.map((pk) => [pk, Number(cellVal(key, pk).toFixed(2))]));
    const total = Number(Object.values(vals).reduce((a, b) => a + b, 0).toFixed(2));
    return { source: label, ...vals, total };
  };

  const matrixTable = [
    matrixRow('AdSense Revenue', 'ADSENSE'),
    matrixRow('Subscriptions Revenue', 'SUBSCRIPTION'),
    matrixRow('Storage Fees Revenue', 'STORAGE_FEES'),
    matrixRow('Other Services Revenue', 'OTHER_SERVICES'),
    matrixRow('Other Business Income', 'OTHER_INCOME')
  ];

  // Top earning portal
  const portalTotals = PORTALS_LIST.map((pk) => ({
    portalKey: pk,
    amount: Number((
      paidTxns.filter((t) => t.portalKey === pk).reduce((s, t) => s + t.netAmount, 0) +
      adsFiltered.filter((a) => a.portalKey === pk).reduce((s, a) => s + a.payoutReceived, 0) +
      paidOther.filter((o) => o.portalKey === pk).reduce((s, o) => s + o.amount, 0)
    ).toFixed(2))
  })).sort((a, b) => b.amount - a.amount);

  // Charts (last 12 months + FY yearly + comparisons)
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    months.push({
      key,
      month: d.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
      AdSense: 0,
      Subscriptions: 0,
      StorageFees: 0,
      OtherServices: 0,
      OtherIncome: 0,
      Gross: 0,
      Deductions: 0,
      NetRevenue: 0
    });
  }
  const mMap = Object.fromEntries(months.map((m) => [m.key, m]));
  for (const t of paidTxns) {
    const k = new Date(t.paidAt || t.createdAt).toISOString().slice(0, 7);
    const m = mMap[k];
    if (!m) continue;
    const grp = mapSourceGroup(t);
    if (grp === 'STORAGE_FEES') m.StorageFees += t.netAmount;
    else if (grp === 'OTHER_SERVICES') m.OtherServices += t.netAmount;
    else m.Subscriptions += t.netAmount;
    m.Gross += t.grossAmount;
    m.Deductions += t.discountAmount + t.gatewayFee;
    m.NetRevenue += Math.max(0, t.netAmount - t.gatewayFee);
  }
  for (const t of refundedTxns) {
    const k = new Date(t.paidAt || t.createdAt).toISOString().slice(0, 7);
    if (mMap[k]) {
      mMap[k].Deductions += Number(t.refundAmount || t.netAmount || 0);
      mMap[k].NetRevenue = Math.max(0, mMap[k].NetRevenue - Number(t.refundAmount || t.netAmount || 0));
    }
  }
  for (const a of adsFiltered) {
    const k = new Date(a.periodDate).toISOString().slice(0, 7);
    if (mMap[k]) {
      mMap[k].AdSense += a.payoutReceived;
      mMap[k].Gross += a.payoutReceived;
      mMap[k].NetRevenue += a.payoutReceived;
    }
  }
  for (const o of paidOther) {
    const k = new Date(o.incomeDate).toISOString().slice(0, 7);
    if (mMap[k]) {
      mMap[k].OtherIncome += o.amount;
      mMap[k].Gross += o.amount;
      mMap[k].NetRevenue += o.amount;
    }
  }

  // Yearly / FY Aggregation
  const fySet = new Set(['2024-25', '2025-26', '2026-27']);
  for (const t of paidTxns) fySet.add(t.financialYear || getFinancialYearLabel(t.paidAt || t.createdAt));
  for (const a of adsFiltered) fySet.add(a.financialYear || getFinancialYearLabel(a.periodDate));
  for (const o of paidOther) fySet.add(o.financialYear || getFinancialYearLabel(o.incomeDate));

  const yearlyTrend = Array.from(fySet).sort().map((fyName) => {
    const sub = paidTxns.filter((t) => (t.financialYear || getFinancialYearLabel(t.paidAt || t.createdAt)) === fyName).reduce((s, t) => s + t.netAmount, 0);
    const ads = adsFiltered.filter((a) => (a.financialYear || getFinancialYearLabel(a.periodDate)) === fyName).reduce((s, a) => s + a.payoutReceived, 0);
    const oth = paidOther.filter((o) => (o.financialYear || getFinancialYearLabel(o.incomeDate)) === fyName).reduce((s, o) => s + o.amount, 0);
    return { fy: fyName, SubscriptionsAndServices: Number(sub.toFixed(2)), AdSense: Number(ads.toFixed(2)), OtherIncome: Number(oth.toFixed(2)), Total: Number((sub + ads + oth).toFixed(2)) };
  });

  // Service category breakdown
  const svcCategories = {};
  for (const t of [...storageTxns, ...otherSvcTxns]) {
    const cat = t.serviceCategory || (mapSourceGroup(t) === 'STORAGE_FEES' ? 'ADDITIONAL_STORAGE' : 'OTHER_SERVICE');
    svcCategories[cat] = (svcCategories[cat] || 0) + Number(t.netAmount || 0);
  }
  const otherServicesRevenueChart = Object.entries(svcCategories).map(([category, amount]) => ({
    category: category.replace(/_/g, ' '),
    amount: Number(amount.toFixed(2))
  }));

  return {
    filters: { range, portal: portalFilter, source: sourceFilter, status: statusFilter, fy: fyFilter },
    summary: {
      totalRevenue,
      netCollected: Number(txnNet.toFixed(2)), // retained for backward API compatibility
      todaysRevenue: sumPeriodAllSources(todayStart),
      thisMonthRevenue: sumPeriodAllSources(monthStart),
      lastMonthRevenue: sumPeriodAllSources(lastMonthStart, lastMonthEnd),
      fyRevenue: sumPeriodAllSources(curFyStart),
      adsenseRevenue: adsenseReceived,
      subscriptionRevenue,
      serviceFeesRevenue,
      storageRevenue,
      otherServicesOnly,
      otherRevenue: otherIncomeReceived,
      refundsTotal,
      grossRevenue,
      discountTotal: Number(txnDiscount.toFixed(2)),
      taxTotal: Number(txnTax.toFixed(2)),
      gatewayFeesTotal: Number(txnGatewayFee.toFixed(2)),
      netRevenue,
      actualReceivedAmount,
      pendingAmount: Number((pendingTxnAmount + adsensePending + otherIncomePending).toFixed(2)),
      topPortalKey: portalTotals[0]?.portalKey || 'CA_AUDIT',
      topPortalAmount: portalTotals[0]?.amount || 0
    },
    adsense: {
      connected: adSenseConfigs.some((c) => c.isEnabled),
      totalEarnings: Number((adsenseFinalised || adsenseEstimated).toFixed(2)),
      todaysEarnings: Number(adsTodays.toFixed(2)),
      monthlyEarnings: Number(adsMonthly.toFixed(2)),
      annualEarnings: Number(adsAnnual.toFixed(2)),
      estimatedEarnings: adsenseEstimated,
      finalisedEarnings: adsenseFinalised,
      payoutReceived: adsenseReceived,
      pendingPayout: adsensePending,
      byPortal: PORTALS_LIST.map((pk) => {
        const list = adsFiltered.filter((a) => a.portalKey === pk);
        return {
          portalKey: pk,
          estimated: Number(list.reduce((s, a) => s + a.estimatedEarnings, 0).toFixed(2)),
          finalised: Number(list.reduce((s, a) => s + a.finalisedEarnings, 0).toFixed(2)),
          received: Number(list.reduce((s, a) => s + a.payoutReceived, 0).toFixed(2)),
          pending: Number(list.reduce((s, a) => s + a.pendingPayout, 0).toFixed(2))
        };
      }),
      entries: adsFiltered
    },
    subscriptionsBreakdown: {
      total: subscriptionRevenue,
      monthlyIncome: Number(sumCycle('MONTHLY').toFixed(2)),
      annualIncome: Number(sumCycle('ANNUAL').toFixed(2)),
      lifetimeIncome: Number(sumCycle('LIFETIME').toFixed(2)),
      newIncome: Number(sumEvent('NEW').toFixed(2)),
      renewalIncome: Number(sumEvent('RENEWAL').toFixed(2)),
      upgradeIncome: Number(sumEvent('UPGRADE').toFixed(2)),
      byPortal: PORTALS_LIST.map((pk) => ({
        portalKey: pk,
        amount: Number(subTxns.filter((t) => t.portalKey === pk).reduce((s, t) => s + t.netAmount, 0).toFixed(2))
      }))
    },
    servicesBreakdown: {
      total: serviceFeesRevenue,
      storageTotal: storageRevenue,
      otherServicesTotal: otherServicesOnly,
      categories: otherServicesRevenueChart
    },
    otherIncome: {
      totalReceived: otherIncomeReceived,
      totalPending: otherIncomePending,
      entries: otherFiltered
    },
    matrixTable,
    charts: {
      monthlyTrend: months,
      yearlyTrend,
      sourceComparison: [
        { source: 'AdSense', amount: adsenseReceived },
        { source: 'Subscriptions', amount: subscriptionRevenue },
        { source: 'Storage Fees', amount: storageRevenue },
        { source: 'Other Services', amount: otherServicesOnly },
        { source: 'Other Income', amount: otherIncomeReceived }
      ],
      adsenseVsSubscription: months.map((m) => ({
        month: m.month,
        AdSense: Number(m.AdSense.toFixed(2)),
        Subscriptions: Number(m.Subscriptions.toFixed(2))
      })),
      portalWiseRevenue: portalTotals,
      otherServicesRevenue: otherServicesRevenueChart,
      netRevenueTrend: months.map((m) => ({
        month: m.month,
        Gross: Number(m.Gross.toFixed(2)),
        Deductions: Number(m.Deductions.toFixed(2)),
        NetRevenue: Number(m.NetRevenue.toFixed(2))
      }))
    }
  };
}

// ============================================================================
// 1. REVENUE MANAGEMENT — STRICTLY INCOME-ONLY & AGGREGATED (NO CUSTOMER PII)
// ============================================================================

router.get('/revenue', requireSaPermission('Revenue', 'view'), async (req, res, next) => {
  try {
    const data = await computeAggregatedRevenueData(req.query);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// Record Google AdSense Statement / Payout Entry (No PII)
router.post('/revenue/adsense', requireSaPermission('Revenue', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.enum(['PUBLIC_WEBSITE', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI']).default('PUBLIC_WEBSITE'),
      periodDate: z.string().optional(),
      estimatedEarnings: z.coerce.number().min(0).default(0),
      finalisedEarnings: z.coerce.number().min(0).default(0),
      payoutReceived: z.coerce.number().min(0).default(0),
      pendingPayout: z.coerce.number().min(0).default(0),
      status: z.enum(['ESTIMATED', 'FINALISED', 'PAID', 'PENDING']).default('ESTIMATED'),
      payoutRef: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const periodDate = body.periodDate ? new Date(body.periodDate) : new Date();
    const created = await prisma.platformAdSenseEarning.create({
      data: {
        ...body,
        periodDate,
        financialYear: getFinancialYearLabel(periodDate)
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: 'REVENUE',
      action: 'ADSENSE_EARNING_RECORDED',
      targetType: 'PlatformAdSenseEarning',
      targetId: created.id,
      detailsJson: { status: body.status, payoutReceived: body.payoutReceived },
      ipAddress: req.ip
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Record Manual Legitimate Business Other Income (Zero Customer Personal Details)
router.post('/revenue/other-income', requireSaPermission('Revenue', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.enum(['PLATFORM', 'PUBLIC_WEBSITE', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI']).default('PLATFORM'),
      incomeCategory: z.string().min(2),
      description: z.string().min(3),
      amount: z.coerce.number().positive(),
      incomeDate: z.string().optional(),
      paymentStatus: z.enum(['RECEIVED', 'PENDING', 'PARTIAL']).default('RECEIVED'),
      referenceNumber: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const incomeDate = body.incomeDate ? new Date(body.incomeDate) : new Date();
    const created = await prisma.platformOtherIncome.create({
      data: {
        ...body,
        incomeDate,
        financialYear: getFinancialYearLabel(incomeDate),
        recordedByName: req.superAdmin.fullName
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: 'REVENUE',
      action: 'OTHER_INCOME_RECORDED',
      targetType: 'PlatformOtherIncome',
      targetId: created.id,
      detailsJson: { category: body.incomeCategory, amount: body.amount, paymentStatus: body.paymentStatus },
      ipAddress: req.ip
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Create verified revenue ledger entry (supports subscription / storage / service fees)
router.post('/revenue/transactions', requireSaPermission('Revenue', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.enum(['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
      subscriptionId: z.string().optional().nullable(),
      payerName: z.string().optional().default('Aggregated Entry'),
      payerEmail: z.string().email().optional().default('revenue@billmaster.internal'),
      businessName: z.string().optional().nullable(),
      planName: z.string().min(2),
      txType: z.enum(['SUBSCRIPTION', 'ONE_TIME', 'ADDON']).default('SUBSCRIPTION'),
      revenueSource: z.enum(['ADSENSE', 'SUBSCRIPTION', 'STORAGE_FEES', 'OTHER_SERVICES', 'OTHER_INCOME']).default('SUBSCRIPTION'),
      billingCycle: z.enum(['MONTHLY', 'ANNUAL', 'LIFETIME', 'ONE_TIME']).optional().nullable(),
      subscriptionEvent: z.enum(['NEW', 'RENEWAL', 'UPGRADE']).optional().nullable(),
      serviceCategory: z.string().optional().nullable(),
      grossAmount: z.coerce.number().min(0),
      discountAmount: z.coerce.number().min(0).default(0),
      taxAmount: z.coerce.number().min(0).default(0),
      gatewayFee: z.coerce.number().min(0).default(0),
      paymentMethod: z.enum(['UPI', 'CARD', 'NETBANKING', 'BANK_TRANSFER', 'MANUAL']).default('UPI'),
      paymentStatus: z.enum(['SUCCESS', 'PENDING', 'FAILED']).default('SUCCESS'),
      gatewayRef: z.string().optional().nullable(),
      offerCode: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const netAmount = Math.max(0, Number((body.grossAmount - body.discountAmount + body.taxAmount).toFixed(2)));
    const transactionId = `TXN-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
    const now = new Date();

    const created = await prisma.platformPaymentTransaction.create({
      data: {
        ...body,
        transactionId,
        payerEmail: body.payerEmail.toLowerCase(),
        financialYear: getFinancialYearLabel(now),
        netAmount,
        paidAt: body.paymentStatus === 'SUCCESS' ? now : null
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: 'REVENUE',
      action: 'REVENUE_TRANSACTION_RECORDED',
      targetType: 'PlatformPaymentTransaction',
      targetId: created.id,
      detailsJson: { transactionId, revenueSource: body.revenueSource, netAmount, status: body.paymentStatus },
      ipAddress: req.ip
    });

    res.status(201).json({
      id: created.id,
      transactionId: created.transactionId,
      portalKey: created.portalKey,
      revenueSource: created.revenueSource,
      netAmount: created.netAmount,
      paymentStatus: created.paymentStatus,
      financialYear: created.financialYear
    });
  } catch (err) {
    next(err);
  }
});

// Export Strictly Aggregated PII-Free Revenue Reports (7 scopes × PDF / Excel / CSV)
router.get('/revenue/export', requireSaPermission('Revenue', 'export'), async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const reportType = String(req.query.reportType || 'summary').toLowerCase();
    const data = await computeAggregatedRevenueData(req.query);

    let title = 'BillMaster Complete Revenue Summary (Income Only)';
    let columns = [];
    let rows = [];

    if (reportType === 'daily') {
      title = 'BillMaster Daily Revenue Snapshot (Income Only)';
      columns = [
        { header: 'Metric', key: 'metric', width: 32 },
        { header: 'Amount (INR)', key: 'amount', width: 18 }
      ];
      rows = [
        { metric: "Today's Total Revenue Received", amount: data.summary.todaysRevenue },
        { metric: "Today's Estimated AdSense Earnings", amount: data.adsense.todaysEarnings },
        { metric: 'Gross Revenue (Filtered)', amount: data.summary.grossRevenue },
        { metric: 'Net Revenue After Deductions', amount: data.summary.netRevenue }
      ];
    } else if (reportType === 'monthly') {
      title = 'BillMaster Monthly Revenue Trend Report';
      columns = [
        { header: 'Month', key: 'month', width: 14 },
        { header: 'AdSense', key: 'AdSense', width: 14 },
        { header: 'Subscriptions', key: 'Subscriptions', width: 16 },
        { header: 'Storage Fees', key: 'StorageFees', width: 15 },
        { header: 'Other Services', key: 'OtherServices', width: 15 },
        { header: 'Other Income', key: 'OtherIncome', width: 15 },
        { header: 'Gross', key: 'Gross', width: 14 },
        { header: 'Net Received', key: 'NetRevenue', width: 15 }
      ];
      rows = data.charts.monthlyTrend;
    } else if (reportType === 'annual') {
      title = 'BillMaster Annual / Financial Year Revenue Report';
      columns = [
        { header: 'Financial Year', key: 'fy', width: 18 },
        { header: 'Subscriptions & Services', key: 'SubscriptionsAndServices', width: 24 },
        { header: 'AdSense', key: 'AdSense', width: 16 },
        { header: 'Other Income', key: 'OtherIncome', width: 16 },
        { header: 'Total Revenue (INR)', key: 'Total', width: 20 }
      ];
      rows = data.charts.yearlyTrend;
    } else if (reportType === 'adsense') {
      title = 'BillMaster Google AdSense Earnings Report';
      columns = [
        { header: 'Portal / Website', key: 'portalKey', width: 20 },
        { header: 'Period', value: (r) => new Date(r.periodDate).toISOString().slice(0, 10), width: 14 },
        { header: 'FY', key: 'financialYear', width: 12 },
        { header: 'Estimated', key: 'estimatedEarnings', width: 14 },
        { header: 'Finalised', key: 'finalisedEarnings', width: 14 },
        { header: 'Payout Received', key: 'payoutReceived', width: 16 },
        { header: 'Pending Payout', key: 'pendingPayout', width: 16 },
        { header: 'Status', key: 'status', width: 14 }
      ];
      rows = data.adsense.entries;
    } else if (reportType === 'subscriptions') {
      title = 'BillMaster Paid Subscriptions Revenue Report';
      columns = [
        { header: 'Category / Dimension', key: 'label', width: 32 },
        { header: 'Revenue (INR)', key: 'amount', width: 20 }
      ];
      rows = [
        { label: 'Monthly Subscription Income', amount: data.subscriptionsBreakdown.monthlyIncome },
        { label: 'Annual Subscription Income', amount: data.subscriptionsBreakdown.annualIncome },
        { label: 'Lifetime Plan Income', amount: data.subscriptionsBreakdown.lifetimeIncome },
        { label: 'New Subscription Income', amount: data.subscriptionsBreakdown.newIncome },
        { label: 'Renewal Income', amount: data.subscriptionsBreakdown.renewalIncome },
        { label: 'Upgrade Income', amount: data.subscriptionsBreakdown.upgradeIncome },
        ...data.subscriptionsBreakdown.byPortal.map((p) => ({ label: `Portal: ${p.portalKey}`, amount: p.amount }))
      ];
    } else if (reportType === 'services') {
      title = 'BillMaster Storage & Other Services Revenue Report';
      columns = [
        { header: 'Service / Storage Category', key: 'category', width: 34 },
        { header: 'Revenue (INR)', key: 'amount', width: 20 }
      ];
      rows = data.servicesBreakdown.categories.length
        ? data.servicesBreakdown.categories
        : [{ category: 'Total Storage & Service Fees', amount: data.servicesBreakdown.total }];
    } else {
      title = 'BillMaster Complete Revenue Breakdown Matrix (No Customer PII)';
      columns = [
        { header: 'Revenue Source', key: 'source', width: 24 },
        { header: 'CA Audit', key: 'CA_AUDIT', width: 14 },
        { header: 'Warehouse ERP', key: 'WAREHOUSE_ERP', width: 15 },
        { header: 'BillNiti', key: 'BILLNITI', width: 14 },
        { header: 'Website', key: 'PUBLIC_WEBSITE', width: 14 },
        { header: 'Total (INR)', key: 'total', width: 16 }
      ];
      rows = data.matrixTable;
    }

    const summaryLines = [
      { label: 'Gross Revenue (INR)', value: data.summary.grossRevenue.toFixed(2) },
      { label: 'Discounts (INR)', value: data.summary.discountTotal.toFixed(2) },
      { label: 'Taxes Collected (INR)', value: data.summary.taxTotal.toFixed(2) },
      { label: 'Gateway Fees (INR)', value: data.summary.gatewayFeesTotal.toFixed(2) },
      { label: 'Refunds (INR)', value: data.summary.refundsTotal.toFixed(2) },
      { label: 'Net Revenue Received (INR)', value: data.summary.netRevenue.toFixed(2) }
    ];

    if (format === 'xlsx' || format === 'excel') {
      const buf = await buildExcelBuffer({
        sheetName: 'Revenue Summary',
        title,
        subtitle: `Generated ${new Date().toISOString().slice(0, 10)} • Strictly Aggregated Financial Income (Zero Customer PII)`,
        columns,
        rows,
        summaryLines
      });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="billmaster-revenue-${reportType}.xlsx"`);
      return res.send(buf);
    }

    if (format === 'pdf') {
      const buf = await buildPdfBuffer({
        title,
        subtitle: `Generated ${new Date().toISOString().slice(0, 10)} • Verified Net Received: INR ${data.summary.netRevenue.toFixed(2)}`,
        columns,
        rows,
        summaryLines
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="billmaster-revenue-${reportType}.pdf"`);
      return res.send(buf);
    }

    const buf = buildCsvBuffer({ columns, rows });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="billmaster-revenue-${reportType}.csv"`);
    return res.send(buf);
  } catch (err) {
    next(err);
  }
});

// Download Official Transaction Receipt PDF
router.get('/revenue/transactions/:id/receipt', requireSaPermission('Revenue', 'export'), async (req, res, next) => {
  try {
    const txn = await prisma.platformPaymentTransaction.findUnique({ where: { id: req.params.id } });
    if (!txn) throw new AppError('Transaction not found', 404, 'SA_TXN_NOT_FOUND');

    const pdfBuf = await new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A5', margin: 36 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.font('Helvetica-Bold').fontSize(16).fillColor('#101827').text('BILLMASTER PLATFORM RECEIPT');
      doc.font('Helvetica').fontSize(9).fillColor('#64748B').text(`Receipt No: ${txn.transactionId} • Status: ${txn.paymentStatus}`);
      doc.moveDown(1);
      doc.fillColor('#0F172A').fontSize(10);
      doc.text(`Payer: ${txn.payerName} (${txn.payerEmail})`);
      if (txn.businessName) doc.text(`Business: ${txn.businessName}`);
      doc.text(`Portal: ${txn.portalKey}`);
      doc.text(`Plan / Item: ${txn.planName} (${txn.txType})`);
      doc.text(`Method: ${txn.paymentMethod}${txn.gatewayRef ? ` • Ref: ${txn.gatewayRef}` : ''}`);
      doc.text(`Date: ${(txn.paidAt || txn.createdAt).toISOString().slice(0, 19).replace('T', ' ')}`);
      doc.moveDown(1);
      doc.font('Helvetica-Bold').text('Amount Breakdown');
      doc.font('Helvetica');
      doc.text(`Gross Amount: INR ${txn.grossAmount.toFixed(2)}`);
      doc.text(`Discount: INR ${txn.discountAmount.toFixed(2)}`);
      doc.text(`Tax (GST): INR ${txn.taxAmount.toFixed(2)}`);
      doc.moveDown(0.4);
      doc.font('Helvetica-Bold').fontSize(12).text(`Net Paid: INR ${txn.netAmount.toFixed(2)}`);
      doc.end();
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="receipt-${txn.transactionId}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 2. SUBSCRIPTIONS, OFFERS, REFERRALS & EXPIRY ENGINE
// ============================================================================

router.get('/subscriptions', requireSaPermission('Offers', 'view'), async (req, res, next) => {
  try {
    const { portal = 'ALL', planType = 'ALL', status = 'ALL', search = '' } = req.query;
    const where = {
      ...(portal !== 'ALL' ? { portalKey: String(portal).toUpperCase() } : {}),
      ...(planType !== 'ALL' ? { planType: String(planType).toUpperCase() } : {}),
      ...(status !== 'ALL' ? { status: String(status).toUpperCase() } : {}),
      ...(search ? {
        OR: [
          { ownerName: { contains: String(search), mode: 'insensitive' } },
          { ownerEmail: { contains: String(search), mode: 'insensitive' } },
          { businessName: { contains: String(search), mode: 'insensitive' } },
          { planName: { contains: String(search), mode: 'insensitive' } }
        ]
      } : {})
    };
    const subscriptions = await prisma.platformSubscription.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300 });
    res.json({ subscriptions });
  } catch (err) {
    next(err);
  }
});

router.post('/subscriptions', requireSaPermission('Offers', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.enum(['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
      userId: z.string().optional().nullable(),
      businessId: z.string().optional().nullable(),
      ownerName: z.string().min(2),
      ownerEmail: z.string().email(),
      businessName: z.string().optional().nullable(),
      planType: z.enum(['FREE', 'TRIAL', 'PREMIUM', 'LIFETIME', 'CUSTOM']).default('TRIAL'),
      planName: z.string().default('Premium Access'),
      durationType: z.enum(['7D', '15D', '30D', '3M', '6M', '1Y', 'CUSTOM', 'LIFETIME']).default('30D'),
      customDays: z.coerce.number().int().min(1).optional(),
      amountPaid: z.coerce.number().min(0).default(0),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const startDate = new Date();
    const isLifetime = body.planType === 'LIFETIME' || body.durationType === 'LIFETIME';
    const expiryDate = isLifetime ? null : computeExpiryDate(startDate, body.durationType, body.customDays);
    const status = body.planType === 'TRIAL' ? 'TRIAL' : 'ACTIVE';

    const created = await prisma.platformSubscription.create({
      data: {
        portalKey: body.portalKey,
        userId: body.userId || null,
        businessId: body.businessId || null,
        ownerName: body.ownerName.trim(),
        ownerEmail: body.ownerEmail.toLowerCase(),
        businessName: body.businessName || null,
        planType: body.planType,
        planName: body.planName,
        status,
        startDate,
        expiryDate,
        isLifetime,
        amountPaid: body.amountPaid,
        assignedByName: req.superAdmin.fullName,
        notes: body.notes || null,
        historyJson: [{ action: 'CREATED', by: req.superAdmin.fullName, at: startDate.toISOString(), planType: body.planType }]
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: 'SUBSCRIPTIONS',
      action: 'SUBSCRIPTION_GRANTED',
      targetType: 'PlatformSubscription',
      targetId: created.id,
      ipAddress: req.ip
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/subscriptions/:id', requireSaPermission('Offers', 'edit'), async (req, res, next) => {
  try {
    const existing = await prisma.platformSubscription.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError('Subscription not found', 404, 'SA_SUB_NOT_FOUND');

    const body = z.object({
      planType: z.enum(['FREE', 'TRIAL', 'PREMIUM', 'LIFETIME', 'EXPIRED', 'CUSTOM']).optional(),
      planName: z.string().optional(),
      status: z.enum(['ACTIVE', 'TRIAL', 'EXPIRED', 'CANCELLED', 'SUSPENDED']).optional(),
      extendDays: z.coerce.number().int().min(1).optional(),
      grantLifetime: z.boolean().optional(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const history = Array.isArray(existing.historyJson) ? existing.historyJson : [];
    const data = {};
    if (body.planType) data.planType = body.planType;
    if (body.planName) data.planName = body.planName;
    if (body.status) data.status = body.status;
    if (body.notes !== undefined) data.notes = body.notes;

    if (body.grantLifetime) {
      data.isLifetime = true;
      data.planType = 'LIFETIME';
      data.status = 'ACTIVE';
      data.expiryDate = null;
    } else if (body.extendDays) {
      const base = existing.expiryDate && existing.expiryDate > new Date() ? existing.expiryDate : new Date();
      data.expiryDate = new Date(base.getTime() + body.extendDays * 86400000);
      data.status = 'ACTIVE';
    }

    data.historyJson = [
      ...history,
      { action: 'UPDATED', by: req.superAdmin.fullName, at: new Date().toISOString(), changes: body }
    ];

    const updated = await prisma.platformSubscription.update({ where: { id: req.params.id }, data });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Offers CRUD & Allocation
router.get('/offers', requireSaPermission('Offers', 'view'), async (req, res, next) => {
  try {
    const portal = req.query.portal ? String(req.query.portal).toUpperCase() : 'ALL';
    const [offers, allocations, referrals] = await Promise.all([
      prisma.platformOffer.findMany({
        where: portal !== 'ALL' ? { OR: [{ portalKey: portal }, { portalKey: 'ALL' }] } : undefined,
        include: { _count: { select: { allocations: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.platformOfferAllocation.findMany({
        where: portal !== 'ALL' ? { portalKey: portal } : undefined,
        include: { offer: { select: { offerCode: true, name: true, offerType: true } } },
        orderBy: { createdAt: 'desc' },
        take: 150
      }),
      prisma.platformReferral.findMany({
        where: portal !== 'ALL' ? { portalKey: portal } : undefined,
        orderBy: { createdAt: 'desc' },
        take: 150
      })
    ]);

    res.json({ offers, allocations, referrals });
  } catch (err) {
    next(err);
  }
});

router.post('/offers', requireSaPermission('Offers', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      offerCode: z.string().min(3).max(32),
      name: z.string().min(2),
      portalKey: z.enum(['ALL', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']).default('ALL'),
      offerType: z.enum(['PERCENT_DISCOUNT', 'FIXED_DISCOUNT', 'FREE_TRIAL', 'EXTRA_STORAGE', 'PREMIUM_ACCESS']),
      description: z.string().optional().nullable(),
      discountPct: z.coerce.number().min(0).max(100).optional().nullable(),
      fixedDiscount: z.coerce.number().min(0).optional().nullable(),
      freeTrialDays: z.coerce.number().int().min(1).optional().nullable(),
      extraStorageMb: z.coerce.number().int().min(1).optional().nullable(),
      durationType: z.enum(['7D', '15D', '30D', '3M', '6M', '1Y', 'CUSTOM', 'LIFETIME']).default('30D'),
      durationDays: z.coerce.number().int().min(1).optional().nullable(),
      usageLimit: z.coerce.number().int().min(1).optional().nullable(),
      eligibleType: z.enum(['ALL', 'NEW_USERS', 'EXISTING_USERS', 'REFERRAL']).default('ALL')
    }).parse(req.body);

    const validFrom = new Date();
    const validUntil = computeExpiryDate(validFrom, body.durationType, body.durationDays);

    const created = await prisma.platformOffer.create({
      data: {
        ...body,
        offerCode: body.offerCode.trim().toUpperCase(),
        validFrom,
        validUntil,
        createdByName: req.superAdmin.fullName
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: 'OFFERS',
      action: 'OFFER_CREATED',
      targetType: 'PlatformOffer',
      targetId: created.id,
      ipAddress: req.ip
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/offers/:id', requireSaPermission('Offers', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2).optional(),
      isActive: z.boolean().optional(),
      description: z.string().optional().nullable(),
      usageLimit: z.coerce.number().int().min(1).optional().nullable()
    }).parse(req.body);
    const updated = await prisma.platformOffer.update({ where: { id: req.params.id }, data: body });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/offers/:id/allocate', requireSaPermission('Offers', 'approve'), async (req, res, next) => {
  try {
    const offer = await prisma.platformOffer.findUnique({ where: { id: req.params.id } });
    if (!offer || !offer.isActive) throw new AppError('Offer not active or missing', 404, 'SA_OFFER_INVALID');

    if (offer.usageLimit && offer.usedCount >= offer.usageLimit) {
      throw new AppError('Offer usage limit reached', 400, 'SA_OFFER_LIMIT_REACHED');
    }

    const body = z.object({
      portalKey: z.enum(['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
      userId: z.string().optional().nullable(),
      businessId: z.string().optional().nullable(),
      targetName: z.string().min(2),
      targetEmail: z.string().email(),
      targetBusinessName: z.string().optional().nullable(),
      customDurationDays: z.coerce.number().int().min(1).optional()
    }).parse(req.body);

    const startsAt = new Date();
    const expiresAt = offer.durationType === 'LIFETIME'
      ? null
      : computeExpiryDate(startsAt, offer.durationType, body.customDurationDays || offer.durationDays || 30);

    const valueLabel =
      offer.offerType === 'PERCENT_DISCOUNT' ? `${offer.discountPct || 0}% Off` :
      offer.offerType === 'FIXED_DISCOUNT' ? `INR ${offer.fixedDiscount || 0} Off` :
      offer.offerType === 'EXTRA_STORAGE' ? `+${offer.extraStorageMb || 0} MB Storage` :
      offer.offerType === 'FREE_TRIAL' ? `${offer.freeTrialDays || 15} Days Trial` :
      'Premium Access';

    const allocation = await prisma.$transaction(async (tx) => {
      const alloc = await tx.platformOfferAllocation.create({
        data: {
          offerId: offer.id,
          portalKey: body.portalKey,
          userId: body.userId || null,
          businessId: body.businessId || null,
          targetName: body.targetName.trim(),
          targetEmail: body.targetEmail.toLowerCase(),
          targetBusinessName: body.targetBusinessName || null,
          startsAt,
          expiresAt,
          valueLabel,
          allocatedByName: req.superAdmin.fullName
        }
      });
      await tx.platformOffer.update({
        where: { id: offer.id },
        data: { usedCount: { increment: 1 } }
      });
      if (offer.offerType === 'EXTRA_STORAGE' && offer.extraStorageMb) {
        await tx.platformStorageAllocation.create({
          data: {
            portalKey: body.portalKey,
            ownerId: body.userId || null,
            ownerEmail: body.targetEmail.toLowerCase(),
            ownerName: body.targetName.trim(),
            businessId: body.businessId || null,
            businessName: body.targetBusinessName || body.targetName.trim(),
            baseAllocatedMb: 500,
            extraOfferMb: offer.extraStorageMb,
            totalAllocatedMb: 500 + offer.extraStorageMb,
            offerId: offer.id,
            allocationType: expiresAt ? 'TEMPORARY' : 'PERMANENT',
            expiresAt,
            reason: `Allocated via Offer ${offer.offerCode}`,
            approvedByName: req.superAdmin.fullName
          }
        });
      }
      return alloc;
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: 'OFFERS',
      action: 'OFFER_ALLOCATED',
      targetType: 'PlatformOfferAllocation',
      targetId: allocation.id,
      ipAddress: req.ip
    });
    res.status(201).json(allocation);
  } catch (err) {
    next(err);
  }
});

// Referrals (with self-referral & duplicate prevention)
router.post('/referrals', requireSaPermission('Offers', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      referralCode: z.string().min(3),
      referrerEmail: z.string().email(),
      referrerName: z.string().min(2),
      referredEmail: z.string().email(),
      referredName: z.string().optional().nullable(),
      portalKey: z.enum(['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
      rewardType: z.enum(['CREDIT', 'EXTRA_STORAGE', 'TRIAL_EXTENSION']).default('CREDIT'),
      rewardAmount: z.coerce.number().min(0).default(0),
      rewardStorageMb: z.coerce.number().int().min(0).default(0)
    }).parse(req.body);

    const refEmail = body.referrerEmail.toLowerCase();
    const tgtEmail = body.referredEmail.toLowerCase();
    if (refEmail === tgtEmail) {
      throw new AppError('Self-referral blocked for fraud prevention', 400, 'SA_SELF_REFERRAL_BLOCKED');
    }
    const dup = await prisma.platformReferral.findFirst({
      where: { referredEmail: tgtEmail, portalKey: body.portalKey }
    });
    if (dup) {
      throw new AppError('This email was already referred for this portal (duplicate blocked)', 409, 'SA_DUPLICATE_REFERRAL');
    }

    const created = await prisma.platformReferral.create({
      data: {
        ...body,
        referralCode: body.referralCode.trim().toUpperCase(),
        referrerEmail: refEmail,
        referredEmail: tgtEmail,
        status: 'QUALIFIED',
        rewardStatus: 'PENDING'
      }
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/referrals/:id/reward', requireSaPermission('Offers', 'approve'), async (req, res, next) => {
  try {
    const ref = await prisma.platformReferral.findUnique({ where: { id: req.params.id } });
    if (!ref) throw new AppError('Referral not found', 404, 'SA_REFERRAL_NOT_FOUND');
    const updated = await prisma.platformReferral.update({
      where: { id: ref.id },
      data: { status: 'REWARDED', rewardStatus: 'GRANTED' }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Scan Upcoming Expiries (7d, 3d, 1d, Expired) and raise real notifications + revoke expired access cleanly
router.post('/offers/process-expiries', requireSaPermission('Offers', 'approve'), async (req, res, next) => {
  try {
    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 86400000);

    const [allocs, storageAllocs, subs] = await Promise.all([
      prisma.platformOfferAllocation.findMany({ where: { status: 'ACTIVE', expiresAt: { not: null, lte: in7Days } } }),
      prisma.platformStorageAllocation.findMany({ where: { status: 'ACTIVE', expiresAt: { not: null, lte: in7Days } } }),
      prisma.platformSubscription.findMany({ where: { status: { in: ['ACTIVE', 'TRIAL'] }, isLifetime: false, expiryDate: { not: null, lte: in7Days } } })
    ]);

    let notificationsCreated = 0;
    let expiredProcessed = 0;

    for (const a of allocs) {
      const msLeft = a.expiresAt.getTime() - now.getTime();
      const daysLeft = Math.ceil(msLeft / 86400000);
      if (daysLeft <= 0 && !a.notifiedExpired) {
        await prisma.platformOfferAllocation.update({ where: { id: a.id }, data: { status: 'EXPIRED', notifiedExpired: true } });
        await prisma.platformNotification.create({
          data: {
            portalKey: a.portalKey,
            title: `Offer Expired: ${a.targetEmail}`,
            message: `${a.valueLabel || 'Offer'} for ${a.targetBusinessName || a.targetName} has expired.`,
            category: 'EXPIRY',
            severity: 'WARNING',
            actionUrl: `/super-admin/offers/${a.portalKey}`
          }
        });
        expiredProcessed += 1;
        notificationsCreated += 1;
      } else if (daysLeft <= 1 && daysLeft > 0 && !a.notified1d) {
        await prisma.platformOfferAllocation.update({ where: { id: a.id }, data: { notified1d: true } });
        await prisma.platformNotification.create({
          data: {
            portalKey: a.portalKey,
            title: `1 Day Left: Offer Expiring for ${a.targetName}`,
            message: `${a.valueLabel || 'Offer'} expires tomorrow (${a.expiresAt.toISOString().slice(0, 10)}).`,
            category: 'EXPIRY',
            severity: 'CRITICAL'
          }
        });
        notificationsCreated += 1;
      } else if (daysLeft <= 3 && daysLeft > 1 && !a.notified3d) {
        await prisma.platformOfferAllocation.update({ where: { id: a.id }, data: { notified3d: true } });
        notificationsCreated += 1;
      } else if (daysLeft <= 7 && daysLeft > 3 && !a.notified7d) {
        await prisma.platformOfferAllocation.update({ where: { id: a.id }, data: { notified7d: true } });
        notificationsCreated += 1;
      }
    }

    for (const st of storageAllocs) {
      if (st.expiresAt && st.expiresAt <= now) {
        await prisma.platformStorageAllocation.update({
          where: { id: st.id },
          data: { status: 'EXPIRED', totalAllocatedMb: st.baseAllocatedMb }
        });
        expiredProcessed += 1;
      }
    }

    for (const s of subs) {
      if (s.expiryDate && s.expiryDate <= now) {
        await prisma.platformSubscription.update({
          where: { id: s.id },
          data: { status: 'EXPIRED' }
        });
        expiredProcessed += 1;
      }
    }

    res.json({ scannedOffers: allocs.length, scannedStorage: storageAllocs.length, scannedSubscriptions: subs.length, notificationsCreated, expiredProcessed });
  } catch (err) {
    next(err);
  }
});

export default router;
