function round2(n) {
  return Number((Number(n || 0)).toFixed(2));
}

function makeAccountCode(head = '', entryType = '') {
  const prefixMap = {
    SALES_REVENUE: '4100',
    PURCHASE: '5100',
    DIRECT_EXPENSE: '5200',
    PAYROLL: '5300',
    INDIRECT_EXPENSE: '5400',
    TAX_PAYMENT: '5500',
    FIXED_ASSET: '1100',
    BANK_TXN: '1210',
    CASH_TXN: '1220',
    RECEIVABLE: '1230',
    INVENTORY: '1240',
    PAYABLE: '2110',
    LIABILITY: '2120',
    LOAN: '2200',
    CAPITAL: '3100',
    JOURNAL_ENTRY: '6100',
    ADJUSTMENT: '6200',
    DEBIT_NOTE: '5150',
    CREDIT_NOTE: '4150',
    OPENING_BALANCE: '3000'
  };
  let hash = 0;
  for (let i = 0; i < head.length; i += 1) {
    hash = (hash * 31 + head.charCodeAt(i)) % 90 + 10;
  }
  return `${prefixMap[entryType] || '9000'}-${String(hash).padStart(2, '0')}`;
}

function classifyExpenseBucket(entryType, accountHead = '') {
  const h = accountHead.toLowerCase();
  if (entryType === 'PURCHASE') return 'cogs';
  if (entryType === 'DEBIT_NOTE') return 'cogs';
  if (entryType === 'DIRECT_EXPENSE') return 'directExpenses';
  if (entryType === 'PAYROLL' || h.includes('salary') || h.includes('wage') || h.includes('payroll')) return 'employeeExpenses';
  if (h.includes('rent') || h.includes('lease')) return 'rent';
  if (h.includes('electric') || h.includes('power') || h.includes('utilit')) return 'electricity';
  if (h.includes('interest') || h.includes('bank charge') || h.includes('finance')) return 'financeCosts';
  if (h.includes('depreciation') || h.includes('amortization')) return 'depreciation';
  if (entryType === 'TAX_PAYMENT' || h.includes('income tax') || h.includes('tax expense')) return 'taxExpense';
  if (h.includes('admin') || h.includes('office') || h.includes('audit') || h.includes('consult') || h.includes('legal')) return 'adminExpenses';
  return 'otherExpenses';
}

function quarterOf(date) {
  const d = new Date(date);
  const m = d.getUTCMonth(); // 0..11
  const y = d.getUTCFullYear();
  const q = Math.floor(m / 3) + 1;
  return `${y}-Q${q}`;
}

export function computeClientFinancialAnalytics(allRecords = [], bankTxns = [], options = {}) {
  const startDate = options.startDate ? new Date(options.startDate) : null;
  const endDate = options.endDate ? new Date(options.endDate) : null;
  if (endDate) endDate.setUTCHours(23, 59, 59, 999);

  // Exclude VOID entries; keep REVERSED & reversing entries so ledger history stays mathematically intact
  const activeRecords = allRecords.filter((r) => r.status !== 'VOID');

  // Split opening vs period for Trial Balance, while using closing cumulatives for Balance Sheet
  const openingRecords = [];
  const periodRecords = [];
  for (const r of activeRecords) {
    const dt = new Date(r.entryDate);
    if (startDate && (dt < startDate || r.entryType === 'OPENING_BALANCE')) {
      openingRecords.push(r);
    } else if ((!startDate || dt >= startDate) && (!endDate || dt <= endDate)) {
      periodRecords.push(r);
    }
  }

  // Ledger map for full Trial Balance
  const tbMap = new Map();
  const ensureTb = (entryType, accountHead) => {
    const key = `${entryType}::${accountHead}`;
    if (!tbMap.has(key)) {
      tbMap.set(key, {
        accountCode: makeAccountCode(accountHead, entryType),
        accountName: accountHead,
        accountHead,
        entryType,
        openingDebit: 0,
        openingCredit: 0,
        periodDebit: 0,
        periodCredit: 0,
        closingDebit: 0,
        closingCredit: 0,
        debit: 0,
        credit: 0,
        count: 0
      });
    }
    return tbMap.get(key);
  };

  for (const r of openingRecords) {
    const row = ensureTb(r.entryType, r.accountHead);
    row.openingDebit += Number(r.debitAmount || 0);
    row.openingCredit += Number(r.creditAmount || 0);
  }
  for (const r of periodRecords) {
    const row = ensureTb(r.entryType, r.accountHead);
    row.periodDebit += Number(r.debitAmount || 0);
    row.periodCredit += Number(r.creditAmount || 0);
    row.count += 1;
  }

  const trialBalance = [];
  let totalOpeningDr = 0;
  let totalOpeningCr = 0;
  let totalPeriodDr = 0;
  let totalPeriodCr = 0;
  let totalClosingDr = 0;
  let totalClosingCr = 0;

  for (const row of tbMap.values()) {
    const totalDr = row.openingDebit + row.periodDebit;
    const totalCr = row.openingCredit + row.periodCredit;
    const net = totalDr - totalCr;
    row.openingDebit = round2(row.openingDebit);
    row.openingCredit = round2(row.openingCredit);
    row.periodDebit = round2(row.periodDebit);
    row.periodCredit = round2(row.periodCredit);
    row.closingDebit = net > 0 ? round2(net) : 0;
    row.closingCredit = net < 0 ? round2(Math.abs(net)) : 0;
    row.debit = round2(totalDr);
    row.credit = round2(totalCr);
    totalOpeningDr += row.openingDebit;
    totalOpeningCr += row.openingCredit;
    totalPeriodDr += row.periodDebit;
    totalPeriodCr += row.periodCredit;
    totalClosingDr += row.closingDebit;
    totalClosingCr += row.closingCredit;
    trialBalance.push(row);
  }
  trialBalance.sort((a, b) => a.accountCode.localeCompare(b.accountCode) || a.accountName.localeCompare(b.accountName));

  // Income Statement (uses period records)
  let revenueFromOperations = 0;
  let creditNoteContra = 0;
  let otherIncome = 0;
  const expBuckets = {
    cogs: 0,
    directExpenses: 0,
    employeeExpenses: 0,
    rent: 0,
    electricity: 0,
    adminExpenses: 0,
    financeCosts: 0,
    depreciation: 0,
    otherExpenses: 0,
    taxExpense: 0
  };
  const accountBreakdownMap = new Map();
  const monthlyMap = new Map();
  const quarterlyMap = new Map();
  const annualMap = new Map();

  const pushTimeBucket = (map, key, labelObj) => {
    if (!map.has(key)) map.set(key, { period: key, revenue: 0, expense: 0, profit: 0, ...labelObj });
    return map.get(key);
  };

  for (const r of periodRecords) {
    const dr = Number(r.debitAmount || 0);
    const cr = Number(r.creditAmount || 0);
    const dt = new Date(r.entryDate);
    const mKey = dt.toISOString().slice(0, 7);
    const qKey = quarterOf(dt);
    const yKey = String(dt.getUTCFullYear());
    const mRow = pushTimeBucket(monthlyMap, mKey, { month: mKey });
    const qRow = pushTimeBucket(quarterlyMap, qKey, { quarter: qKey });
    const yRow = pushTimeBucket(annualMap, yKey, { year: yKey });

    const abKey = `${r.entryType}::${r.accountHead}`;
    if (!accountBreakdownMap.has(abKey)) {
      accountBreakdownMap.set(abKey, {
        accountCode: makeAccountCode(r.accountHead, r.entryType),
        accountHead: r.accountHead,
        entryType: r.entryType,
        amount: 0,
        debit: 0,
        credit: 0,
        count: 0
      });
    }
    const ab = accountBreakdownMap.get(abKey);
    ab.debit += dr;
    ab.credit += cr;
    ab.count += 1;

    if (r.entryType === 'SALES_REVENUE') {
      const net = cr - dr;
      revenueFromOperations += net;
      ab.amount += net;
      mRow.revenue += net;
      qRow.revenue += net;
      yRow.revenue += net;
    } else if (r.entryType === 'CREDIT_NOTE') {
      const net = dr - cr;
      creditNoteContra += net;
      revenueFromOperations -= net;
      ab.amount -= net;
      mRow.revenue -= net;
      qRow.revenue -= net;
      yRow.revenue -= net;
    } else if (['PURCHASE', 'DEBIT_NOTE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'PAYROLL', 'TAX_PAYMENT'].includes(r.entryType)) {
      const net = dr - cr;
      const bucket = classifyExpenseBucket(r.entryType, r.accountHead);
      expBuckets[bucket] += net;
      ab.amount += net;
      if (bucket !== 'taxExpense') {
        mRow.expense += net;
        qRow.expense += net;
        yRow.expense += net;
      }
    } else if (r.entryType === 'JOURNAL_ENTRY' || r.entryType === 'ADJUSTMENT') {
      const h = r.accountHead.toLowerCase();
      if (h.includes('income') && cr > dr) {
        otherIncome += cr - dr;
        ab.amount += cr - dr;
        mRow.revenue += cr - dr;
      } else if (h.includes('depreciation') && dr > cr) {
        expBuckets.depreciation += dr - cr;
        ab.amount += dr - cr;
        mRow.expense += dr - cr;
      }
    }
  }

  for (const map of [monthlyMap, quarterlyMap, annualMap]) {
    for (const row of map.values()) {
      row.revenue = round2(row.revenue);
      row.expense = round2(row.expense);
      row.profit = round2(row.revenue - row.expense);
    }
  }

  const totalIncome = round2(revenueFromOperations + otherIncome);
  const totalDirectCost = round2(expBuckets.cogs + expBuckets.directExpenses);
  const grossProfit = round2(revenueFromOperations - totalDirectCost);
  const operatingExpenses = round2(
    expBuckets.employeeExpenses +
    expBuckets.rent +
    expBuckets.electricity +
    expBuckets.adminExpenses +
    expBuckets.otherExpenses +
    expBuckets.depreciation
  );
  const operatingProfit = round2(grossProfit - operatingExpenses + otherIncome);
  const profitBeforeTax = round2(operatingProfit - expBuckets.financeCosts);
  const netProfit = round2(profitBeforeTax - expBuckets.taxExpense);
  const totalExpenses = round2(totalDirectCost + operatingExpenses + expBuckets.financeCosts + expBuckets.taxExpense);

  // Balance Sheet (cumulative up to endDate)
  const cumulative = endDate
    ? activeRecords.filter((r) => new Date(r.entryDate) <= endDate)
    : activeRecords;

  let fixedAssets = 0;
  let cashAndBank = 0;
  let receivables = 0;
  let inventory = 0;
  let otherAssets = 0;
  let payables = 0;
  let shortTermLiabilities = 0;
  let loansLiabilities = 0;
  let otherLiabilities = 0;
  let capitalEquity = 0;
  let reserves = 0;

  let openingCash = 0;
  let closingCash = 0;
  let investingCash = 0;
  let financingCash = 0;

  // Group records by voucher/date-ref for cash flow classification without treating credit accruals as cash
  for (const r of cumulative) {
    const dr = Number(r.debitAmount || 0);
    const cr = Number(r.creditAmount || 0);
    const dt = new Date(r.entryDate);
    switch (r.entryType) {
      case 'FIXED_ASSET':
        fixedAssets += dr - cr;
        break;
      case 'BANK_TXN':
      case 'CASH_TXN': {
        const net = dr - cr;
        cashAndBank += net;
        closingCash += net;
        if (startDate && (dt < startDate || r.entryType === 'OPENING_BALANCE')) {
          openingCash += net;
        } else {
          const ref = (r.invoiceRef || '').toUpperCase();
          const desc = (r.description || '').toLowerCase();
          if (ref.startsWith('FA-') || desc.includes('capex') || desc.includes('asset')) {
            investingCash += net;
          } else if (ref.startsWith('OPEN-') || ref.startsWith('LOAN-') || desc.includes('capital') || desc.includes('loan')) {
            financingCash += net;
          }
        }
        break;
      }
      case 'RECEIVABLE':
        receivables += dr - cr;
        break;
      case 'INVENTORY':
        inventory += dr - cr;
        break;
      case 'PAYABLE':
        payables += cr - dr;
        break;
      case 'LIABILITY':
        shortTermLiabilities += cr - dr;
        break;
      case 'LOAN':
        loansLiabilities += cr - dr;
        break;
      case 'CAPITAL':
        if (r.accountHead.toLowerCase().includes('reserve')) {
          reserves += cr - dr;
        } else {
          capitalEquity += cr - dr;
        }
        break;
      case 'OPENING_BALANCE':
        capitalEquity += cr - dr;
        break;
      case 'ADJUSTMENT':
        otherAssets += dr > cr ? dr - cr : 0;
        otherLiabilities += cr > dr ? cr - dr : 0;
        break;
      default:
        break;
    }
  }

  // Recompute exact period retained earnings + prior cumulative profit if filtered by date window
  let cumulativeProfitAll = 0;
  for (const r of cumulative) {
    const dr = Number(r.debitAmount || 0);
    const cr = Number(r.creditAmount || 0);
    if (r.entryType === 'SALES_REVENUE' || r.entryType === 'CREDIT_NOTE') cumulativeProfitAll += cr - dr;
    else if (['PURCHASE', 'DEBIT_NOTE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'PAYROLL', 'TAX_PAYMENT'].includes(r.entryType)) cumulativeProfitAll -= (dr - cr);
    else if ((r.entryType === 'JOURNAL_ENTRY' || r.entryType === 'ADJUSTMENT')) {
      const h = r.accountHead.toLowerCase();
      if (h.includes('income') && cr > dr) cumulativeProfitAll += cr - dr;
      if (h.includes('depreciation') && dr > cr) cumulativeProfitAll -= dr - cr;
    }
  }

  fixedAssets = round2(fixedAssets);
  cashAndBank = round2(cashAndBank);
  receivables = round2(receivables);
  inventory = round2(inventory);
  otherAssets = round2(otherAssets);
  const currentAssets = round2(cashAndBank + receivables + inventory);
  const totalAssets = round2(fixedAssets + currentAssets + otherAssets);

  payables = round2(payables);
  shortTermLiabilities = round2(shortTermLiabilities);
  const currentLiabilities = round2(payables + shortTermLiabilities);
  loansLiabilities = round2(loansLiabilities);
  otherLiabilities = round2(otherLiabilities);
  const totalLiabilities = round2(currentLiabilities + loansLiabilities + otherLiabilities);

  capitalEquity = round2(capitalEquity);
  reserves = round2(reserves);
  const retainedEarnings = round2(cumulativeProfitAll);
  const totalEquity = round2(capitalEquity + reserves + retainedEarnings);
  const balanceSheetDiff = round2(totalAssets - (totalLiabilities + totalEquity));

  // Cash Flow Reconciliation (strict cash-basis from actual BANK_TXN / CASH_TXN entries)
  openingCash = round2(openingCash);
  closingCash = round2(closingCash);
  const netCashFlow = round2(closingCash - openingCash);
  investingCash = round2(investingCash);
  financingCash = round2(financingCash);
  const operatingCashFlow = round2(netCashFlow - investingCash - financingCash);

  // Quick assets (cash + receivables, excluding inventory)
  const quickAssets = round2(cashAndBank + receivables);
  const workingCapital = round2(currentAssets - currentLiabilities);

  // Ratios Helper (safe denominator guards — NEVER fabricates misleading ratios)
  const buildRatio = (key, group, name, num, den, suffix, formula, explanation, interpretationFn) => {
    if (den === null || den === undefined || Math.abs(den) < 0.01) {
      return {
        key, group, name, value: null, displayValue: 'N/A',
        formula, explanation, interpretation: 'Insufficient or zero denominator balance in selected scope.',
        dataAvailable: false, warning: 'Denominator is zero or required balance is not present.'
      };
    }
    const rawVal = num / den;
    const val = round2(rawVal);
    return {
      key, group, name, value: val, displayValue: `${val}${suffix}`,
      formula, explanation, interpretation: interpretationFn(val),
      dataAvailable: true, warning: null
    };
  };

  const ratioList = [
    // Liquidity
    buildRatio('currentRatio', 'Liquidity', 'Current Ratio', currentAssets, currentLiabilities, 'x', 'Current Assets / Current Liabilities', 'Measures ability to cover short-term liabilities.', (v) => v >= 1.5 ? 'Healthy short-term liquidity coverage.' : v >= 1 ? 'Adequate coverage; monitor working capital.' : 'Current liabilities exceed current assets.'),
    buildRatio('quickRatio', 'Liquidity', 'Quick Ratio', quickAssets, currentLiabilities, 'x', '(Cash & Bank + Receivables) / Current Liabilities', 'Liquid solvency excluding inventory.', (v) => v >= 1 ? 'Strong immediate liquidity.' : 'Tight immediate liquid coverage without selling stock.'),
    {
      key: 'workingCapital', group: 'Liquidity', name: 'Working Capital', value: workingCapital,
      displayValue: `₹${workingCapital.toLocaleString('en-IN')}`, formula: 'Current Assets - Current Liabilities',
      explanation: 'Net operating liquidity available.', interpretation: workingCapital >= 0 ? 'Positive operating buffer.' : 'Negative working capital; short-term funding squeeze.',
      dataAvailable: true, warning: null
    },
    // Profitability
    buildRatio('grossMarginPct', 'Profitability', 'Gross Profit Margin', grossProfit * 100, revenueFromOperations, '%', '(Gross Profit / Revenue) × 100', 'Core margin after COGS & direct costs.', (v) => v >= 25 ? 'Healthy gross margin profile.' : 'Compressed direct margin.'),
    buildRatio('operatingMarginPct', 'Profitability', 'Operating Profit Margin', operatingProfit * 100, revenueFromOperations, '%', '(Operating Profit / Revenue) × 100', 'Operational profitability before interest & tax.', (v) => v >= 12 ? 'Strong core operating profitability.' : 'Monitor operating overheads.'),
    buildRatio('netMarginPct', 'Profitability', 'Net Profit Margin', netProfit * 100, revenueFromOperations, '%', '(Net Profit / Revenue) × 100', 'Bottom-line profitability retained per rupee of revenue.', (v) => v >= 8 ? 'Healthy net retention.' : v > 0 ? 'Modest net margin.' : 'Net operating loss recorded.'),
    buildRatio('roaPct', 'Profitability', 'Return on Assets (ROA)', netProfit * 100, totalAssets, '%', '(Net Profit / Total Assets) × 100', 'Efficiency in generating profit from assets.', (v) => v >= 5 ? 'Productive asset utilization.' : 'Low profit yield relative to asset base.'),
    buildRatio('roePct', 'Profitability', 'Return on Equity (ROE)', netProfit * 100, totalEquity, '%', '(Net Profit / Total Equity) × 100', 'Return generated on owner equity.', (v) => v >= 10 ? 'Solid equity return.' : 'Low return on capital employed.'),
    // Solvency
    buildRatio('debtToEquity', 'Solvency', 'Debt-to-Equity Ratio', totalLiabilities, totalEquity, 'x', 'Total Liabilities / Total Equity', 'Financial leverage relative to equity.', (v) => v <= 1.5 ? 'Conservative leverage.' : 'Elevated financial leverage.'),
    buildRatio('debtRatio', 'Solvency', 'Debt Ratio', totalLiabilities, totalAssets, 'x', 'Total Liabilities / Total Assets', 'Proportion of assets financed via liabilities.', (v) => v <= 0.6 ? 'Moderate asset financing via debt.' : 'High debt proportion relative to assets.'),
    buildRatio('interestCoverage', 'Solvency', 'Interest Coverage Ratio', operatingProfit, expBuckets.financeCosts, 'x', 'Operating Profit (EBIT) / Finance Costs', 'Ability to service interest obligations.', (v) => v >= 3 ? 'Comfortable debt servicing cushion.' : 'Tight interest coverage.'),
    // Efficiency
    buildRatio('inventoryTurnover', 'Efficiency', 'Inventory Turnover', totalDirectCost, inventory, 'x', 'COGS & Direct Costs / Inventory', 'How fast inventory turns over.', (v) => `${v}x inventory cycle turnover.`),
    buildRatio('receivablesTurnover', 'Efficiency', 'Receivables Turnover', revenueFromOperations, receivables, 'x', 'Net Sales / Trade Receivables', 'Collection efficiency on credit sales.', (v) => `${v}x annual receivables collection pace.`),
    buildRatio('payablesTurnover', 'Efficiency', 'Payables Turnover', expBuckets.cogs || totalDirectCost, payables, 'x', 'Purchases / Trade Payables', 'Pace of vendor credit settlements.', (v) => `${v}x supplier payable cycle.`),
    buildRatio('assetTurnover', 'Efficiency', 'Asset Turnover', revenueFromOperations, totalAssets, 'x', 'Net Revenue / Total Assets', 'Revenue efficiency per rupee of total assets.', (v) => `${v}x revenue per rupee of assets.`)
  ];

  const expenseComposition = [
    { name: 'COGS / Purchases', value: round2(expBuckets.cogs) },
    { name: 'Direct Expenses', value: round2(expBuckets.directExpenses) },
    { name: 'Employee Costs', value: round2(expBuckets.employeeExpenses) },
    { name: 'Rent', value: round2(expBuckets.rent) },
    { name: 'Electricity', value: round2(expBuckets.electricity) },
    { name: 'Admin Expenses', value: round2(expBuckets.adminExpenses) },
    { name: 'Finance Costs', value: round2(expBuckets.financeCosts) },
    { name: 'Depreciation', value: round2(expBuckets.depreciation) },
    { name: 'Other Expenses', value: round2(expBuckets.otherExpenses) }
  ].filter((x) => x.value > 0);

  return {
    trialBalance,
    trialBalanceTotals: {
      openingDebit: round2(totalOpeningDr),
      openingCredit: round2(totalOpeningCr),
      periodDebit: round2(totalPeriodDr),
      periodCredit: round2(totalPeriodCr),
      closingDebit: round2(totalClosingDr),
      closingCredit: round2(totalClosingCr),
      difference: round2(Math.abs(totalClosingDr - totalClosingCr)),
      isBalanced: Math.abs(totalClosingDr - totalClosingCr) < 0.05
    },
    incomeStatement: {
      revenueFromOperations: round2(revenueFromOperations),
      totalRevenue: round2(revenueFromOperations),
      creditNoteContra: round2(creditNoteContra),
      otherIncome: round2(otherIncome),
      totalIncome,
      cogs: round2(expBuckets.cogs),
      directExpenses: totalDirectCost,
      rawDirectExpenses: round2(expBuckets.directExpenses),
      employeeExpenses: round2(expBuckets.employeeExpenses),
      rent: round2(expBuckets.rent),
      electricity: round2(expBuckets.electricity),
      adminExpenses: round2(expBuckets.adminExpenses),
      financeCosts: round2(expBuckets.financeCosts),
      depreciation: round2(expBuckets.depreciation),
      otherExpenses: round2(expBuckets.otherExpenses),
      indirectExpenses: round2(operatingExpenses + expBuckets.financeCosts),
      operatingExpenses,
      totalExpenses,
      grossProfit,
      operatingProfit,
      profitBeforeTax,
      taxExpense: round2(expBuckets.taxExpense),
      profitAfterTax: netProfit,
      netProfit
    },
    balanceSheet: {
      fixedAssets,
      cashAndBank,
      receivables,
      inventory,
      currentAssets,
      otherAssets,
      totalAssets,
      payables,
      shortTermLiabilities,
      currentLiabilities,
      loansLiabilities,
      otherLiabilities,
      totalLiabilities,
      capital: capitalEquity,
      reserves,
      retainedEarnings,
      totalEquity,
      liabilitiesAndEquity: round2(totalLiabilities + totalEquity),
      difference: balanceSheetDiff,
      isBalanced: Math.abs(balanceSheetDiff) < 0.05
    },
    cashFlow: {
      openingCashBalance: openingCash,
      operatingActivities: operatingCashFlow,
      operatingInflows: round2(Math.max(0, operatingCashFlow)),
      operatingOutflows: round2(Math.max(0, -operatingCashFlow)),
      netOperatingCashFlow: operatingCashFlow,
      investingActivities: investingCash,
      financingActivities: financingCash,
      netCashFlow,
      closingCashBalance: closingCash
    },
    ratios: {
      grossMarginPct: ratioList.find((r) => r.key === 'grossMarginPct')?.value ?? 0,
      netMarginPct: ratioList.find((r) => r.key === 'netMarginPct')?.value ?? 0,
      currentRatio: ratioList.find((r) => r.key === 'currentRatio')?.value ?? 0,
      debtToEquity: ratioList.find((r) => r.key === 'debtToEquity')?.value ?? 0,
      reconciledBankCount: bankTxns.filter((b) => b.matchStatus === 'RECONCILED').length,
      totalBankCount: bankTxns.length,
      items: ratioList
    },
    accountBreakdown: Array.from(accountBreakdownMap.values()).map((a) => ({
      ...a,
      amount: round2(a.amount),
      debit: round2(a.debit),
      credit: round2(a.credit)
    })),
    expenseComposition,
    monthlyTrend: Array.from(monthlyMap.values()).sort((a, b) => a.period.localeCompare(b.period)),
    quarterlyTrend: Array.from(quarterlyMap.values()).sort((a, b) => a.period.localeCompare(b.period)),
    annualTrend: Array.from(annualMap.values()).sort((a, b) => a.period.localeCompare(b.period))
  };
}
