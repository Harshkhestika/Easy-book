import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Layers,
  TrendingUp
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { proApi } from '../../../services/proApi.js';
import { ExportMenu } from '../../../components/pro/ProToolbar.jsx';

const PIE_COLORS = ['#12B8A6', '#101827', '#D6B46A', '#0EA5E9', '#6366F1', '#F59E0B', '#EC4899', '#64748B'];
const inr = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ClientStatementsView({ clientId, financialYears = [], activeFyId, onDrillDown }) {
  const [stmtTab, setStmtTab] = useState('TRIAL_BALANCE'); // TRIAL_BALANCE | PNL | BALANCE_SHEET | CASH_FLOW | RATIOS | MULTI_FY
  const [selectedFyId, setSelectedFyId] = useState(activeFyId || 'ALL');
  const [compareFyId, setCompareFyId] = useState('NONE');
  const [selectedMultiFys, setSelectedMultiFys] = useState([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [granularity, setGranularity] = useState('monthly'); // monthly | quarterly | annual
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // Trial Balance Local Controls
  const [tbSearch, setTbSearch] = useState('');
  const [tbCategory, setTbCategory] = useState('ALL');
  const [tbDc, setTbDc] = useState('ALL'); // ALL | DEBIT | CREDIT
  const [tbSort, setTbSort] = useState('accountCode');
  const [tbPage, setTbPage] = useState(1);
  const [expandedGroups, setExpandedGroups] = useState({ revenue: true, expense: true, assets: true, liabilities: true });

  useEffect(() => {
    setSelectedFyId(activeFyId || 'ALL');
    setSelectedMultiFys(financialYears.map((f) => f.id));
  }, [activeFyId, financialYears]);

  const loadAnalytics = async () => {
    setLoading(true);
    setErr('');
    try {
      const { data: res } = await proApi.get(`/clients/${clientId}/analytics`, {
        params: {
          financialYearId: selectedFyId || 'ALL',
          ...(compareFyId && compareFyId !== 'NONE' ? { compareFyId } : {}),
          ...(selectedMultiFys.length ? { compareFyIds: selectedMultiFys.join(',') } : {}),
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {})
        }
      });
      setData(res);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to calculate financial statements');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, [clientId, selectedFyId, compareFyId, selectedMultiFys.join(','), startDate, endDate]);

  const a = data?.analytics;
  const comp = data?.comparison;
  const multiYear = data?.multiYearComparison || [];

  const filteredTb = useMemo(() => {
    const rows = a?.trialBalance || [];
    return rows
      .filter((r) => {
        if (tbCategory !== 'ALL' && r.entryType !== tbCategory) return false;
        if (tbDc === 'DEBIT' && r.closingDebit <= 0) return false;
        if (tbDc === 'CREDIT' && r.closingCredit <= 0) return false;
        if (tbSearch.trim()) {
          const q = tbSearch.toLowerCase();
          if (!r.accountName.toLowerCase().includes(q) && !r.accountCode.toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((x, y) => {
        if (tbSort === 'closingDebit') return y.closingDebit - x.closingDebit;
        if (tbSort === 'closingCredit') return y.closingCredit - x.closingCredit;
        if (tbSort === 'accountName') return x.accountName.localeCompare(y.accountName);
        return x.accountCode.localeCompare(y.accountCode);
      });
  }, [a, tbCategory, tbDc, tbSearch, tbSort]);

  const tbPerPage = 15;
  const tbPaged = filteredTb.slice((tbPage - 1) * tbPerPage, tbPage * tbPerPage);
  const tbPages = Math.max(1, Math.ceil(filteredTb.length / tbPerPage));

  const trendSeries = granularity === 'quarterly' ? (a?.quarterlyTrend || []) : granularity === 'annual' ? (a?.annualTrend || []) : (a?.monthlyTrend || []);

  const toggleFyMulti = (fyId) => {
    setSelectedMultiFys((prev) => (prev.includes(fyId) ? prev.filter((x) => x !== fyId) : [...prev, fyId]));
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Period Selector & Global Export Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedFyId}
            onChange={(e) => setSelectedFyId(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-300 bg-white font-bold"
          >
            <option value="ALL">All Financial Years</option>
            {financialYears.map((f) => (
              <option key={f.id} value={f.id}>FY {f.label} {f.isCurrent ? '(Current)' : ''}</option>
            ))}
          </select>
          <select
            value={compareFyId}
            onChange={(e) => setCompareFyId(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-300 bg-white"
          >
            <option value="NONE">Compare Previous FY (None)</option>
            {financialYears.filter((f) => f.id !== selectedFyId).map((f) => (
              <option key={f.id} value={f.id}>Compare vs FY {f.label}</option>
            ))}
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 px-2.5 rounded-xl border border-slate-300" title="Start Date" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 px-2.5 rounded-xl border border-slate-300" title="End Date" />
          {(startDate || endDate) && (
            <button type="button" onClick={() => { setStartDate(''); setEndDate(''); }} className="text-[#12B8A6] font-bold hover:underline">
              Reset Dates
            </button>
          )}
        </div>

        <ExportMenu
          basePath={`/clients/${clientId}/analytics/export`}
          params={{
            statementType: stmtTab === 'MULTI_FY' ? 'RATIOS' : stmtTab,
            financialYearId: selectedFyId,
            startDate,
            endDate
          }}
          filenamePrefix={`statement-${stmtTab.toLowerCase()}`}
          label={`Export ${stmtTab.replace('_', ' ')}`}
        />
      </div>

      {/* Sub-navigation across all 6 Financial Statement Modules */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'TRIAL_BALANCE', label: 'A. Trial Balance' },
          { id: 'PNL', label: 'B. Profit & Loss' },
          { id: 'BALANCE_SHEET', label: 'C. Balance Sheet' },
          { id: 'CASH_FLOW', label: 'D. Cash Flow' },
          { id: 'RATIOS', label: 'E. Financial Ratios' },
          { id: 'MULTI_FY', label: 'F. Multi-FY Comparison' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStmtTab(tab.id)}
            className={`px-3.5 py-2 rounded-xl font-bold transition ${
              stmtTab === tab.id ? 'bg-[#12B8A6] text-[#101827] shadow-sm' : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#101827]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {data?.disclaimer && (
        <div className="p-2.5 rounded-xl bg-slate-100 text-[11px] text-[#64748B] flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" />
          <span>{data.disclaimer} Click any underlined statement account or value to drill down into supporting ledger entries.</span>
        </div>
      )}

      {err && <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{err}</div>}
      {loading && <div className="py-12 text-center text-[#64748B]">Calculating accounting statements from ledger entries...</div>}

      {/* ================================================================= */}
      {/* A. TRIAL BALANCE                                                  */}
      {/* ================================================================= */}
      {!loading && a && stmtTab === 'TRIAL_BALANCE' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[#64748B]">Total Closing Debit</div>
              <div className="text-lg font-extrabold text-[#101827] mt-1">{inr(a.trialBalanceTotals.closingDebit)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[#64748B]">Total Closing Credit</div>
              <div className="text-lg font-extrabold text-[#101827] mt-1">{inr(a.trialBalanceTotals.closingCredit)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[#64748B]">Period Difference</div>
              <div className="text-lg font-extrabold mt-1">{inr(a.trialBalanceTotals.difference)}</div>
            </div>
            <div className={`rounded-2xl border p-4 flex items-center justify-between ${a.trialBalanceTotals.isBalanced ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
              <div>
                <div className="font-bold text-xs">Reconciliation Status</div>
                <div className="text-base font-extrabold mt-0.5">{a.trialBalanceTotals.isBalanced ? 'BALANCED' : 'UNBALANCED'}</div>
              </div>
              {a.trialBalanceTotals.isBalanced ? <CheckCircle2 className="w-6 h-6 text-emerald-600" /> : <AlertTriangle className="w-6 h-6 text-rose-600" />}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2.5">
            <input value={tbSearch} onChange={(e) => { setTbSearch(e.target.value); setTbPage(1); }} placeholder="Search account code or name..." className="flex-1 min-w-[180px] h-8 px-2.5 rounded-lg border border-slate-300" />
            <select value={tbCategory} onChange={(e) => { setTbCategory(e.target.value); setTbPage(1); }} className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Categories</option>
              {Array.from(new Set((a.trialBalance || []).map((t) => t.entryType))).map((et) => <option key={et} value={et}>{et}</option>)}
            </select>
            <select value={tbDc} onChange={(e) => { setTbDc(e.target.value); setTbPage(1); }} className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Balances</option>
              <option value="DEBIT">Closing Debit Only</option>
              <option value="CREDIT">Closing Credit Only</option>
            </select>
            <select value={tbSort} onChange={(e) => setTbSort(e.target.value)} className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="accountCode">Sort: Account Code</option>
              <option value="accountName">Sort: Account Name</option>
              <option value="closingDebit">Sort: Highest Debit</option>
              <option value="closingCredit">Sort: Highest Credit</option>
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                  <th className="p-3">Code</th>
                  <th className="p-3">Account Name</th>
                  <th className="p-3">Category</th>
                  <th className="p-3 text-right">Opening Dr</th>
                  <th className="p-3 text-right">Opening Cr</th>
                  <th className="p-3 text-right">Period Dr</th>
                  <th className="p-3 text-right">Period Cr</th>
                  <th className="p-3 text-right">Closing Dr</th>
                  <th className="p-3 text-right">Closing Cr</th>
                </tr>
              </thead>
              <tbody>
                {tbPaged.map((row) => (
                  <tr
                    key={`${row.entryType}-${row.accountName}`}
                    onClick={() => onDrillDown?.({ accountHead: row.accountName, entryType: row.entryType, financialYearId: selectedFyId })}
                    className="border-b border-slate-100 hover:bg-[#12B8A6]/5 cursor-pointer"
                  >
                    <td className="p-3 font-mono text-[#64748B]">{row.accountCode}</td>
                    <td className="p-3 font-bold text-[#101827] underline decoration-dotted">{row.accountName}</td>
                    <td className="p-3 text-[11px]">{row.entryType}</td>
                    <td className="p-3 text-right font-mono">{row.openingDebit.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{row.openingCredit.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{row.periodDebit.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{row.periodCredit.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold text-[#101827]">{row.closingDebit.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-700">{row.closingCredit.toFixed(2)}</td>
                  </tr>
                ))}
                <tr className="bg-[#101827] text-white font-bold">
                  <td colSpan={3} className="p-3">GRAND TOTAL ({filteredTb.length} accounts shown)</td>
                  <td className="p-3 text-right font-mono">{a.trialBalanceTotals.openingDebit.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono">{a.trialBalanceTotals.openingCredit.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono">{a.trialBalanceTotals.periodDebit.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono">{a.trialBalanceTotals.periodCredit.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono text-[#12B8A6]">{a.trialBalanceTotals.closingDebit.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono text-[#D6B46A]">{a.trialBalanceTotals.closingCredit.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {tbPages > 1 && (
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Page {tbPage} of {tbPages}</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={tbPage <= 1} onClick={() => setTbPage((p) => p - 1)} className="px-3 py-1 rounded-lg border bg-white disabled:opacity-40">Prev</button>
                <button type="button" disabled={tbPage >= tbPages} onClick={() => setTbPage((p) => p + 1)} className="px-3 py-1 rounded-lg border bg-white disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* B. PROFIT & LOSS STATEMENT                                        */}
      {/* ================================================================= */}
      {!loading && a && stmtTab === 'PNL' && (
        <div className="space-y-5">
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
              <h3 className="text-sm font-extrabold text-[#101827] border-b pb-2">Profit &amp; Loss Statement</h3>
              {[
                { label: 'Revenue from Operations', val: a.incomeStatement.revenueFromOperations, prev: comp?.incomeStatement.revenueFromOperations, filter: { entryType: 'SALES_REVENUE' } },
                { label: 'Other Income', val: a.incomeStatement.otherIncome, prev: comp?.incomeStatement.otherIncome },
                { label: 'Total Income', val: a.incomeStatement.totalIncome, prev: comp?.incomeStatement.totalIncome, bold: true },
                { label: 'Cost of Goods Sold (Purchases)', val: a.incomeStatement.cogs, prev: comp?.incomeStatement.cogs, filter: { entryType: 'PURCHASE' } },
                { label: 'Direct Expenses', val: a.incomeStatement.rawDirectExpenses, prev: comp?.incomeStatement.rawDirectExpenses, filter: { entryType: 'DIRECT_EXPENSE' } },
                { label: 'Gross Profit', val: a.incomeStatement.grossProfit, prev: comp?.incomeStatement.grossProfit, bold: true, accent: true },
                { label: 'Employee Expenses', val: a.incomeStatement.employeeExpenses, prev: comp?.incomeStatement.employeeExpenses, filter: { entryType: 'PAYROLL' } },
                { label: 'Rent', val: a.incomeStatement.rent, prev: comp?.incomeStatement.rent, filter: { accountHead: 'Rent' } },
                { label: 'Electricity & Utilities', val: a.incomeStatement.electricity, prev: comp?.incomeStatement.electricity, filter: { accountHead: 'Electricity' } },
                { label: 'Administrative Expenses', val: a.incomeStatement.adminExpenses, prev: comp?.incomeStatement.adminExpenses },
                { label: 'Depreciation', val: a.incomeStatement.depreciation, prev: comp?.incomeStatement.depreciation },
                { label: 'Other Operating Expenses', val: a.incomeStatement.otherExpenses, prev: comp?.incomeStatement.otherExpenses },
                { label: 'Operating Profit (EBIT)', val: a.incomeStatement.operatingProfit, prev: comp?.incomeStatement.operatingProfit, bold: true },
                { label: 'Finance Costs', val: a.incomeStatement.financeCosts, prev: comp?.incomeStatement.financeCosts, filter: { accountHead: 'Interest' } },
                { label: 'Profit Before Tax', val: a.incomeStatement.profitBeforeTax, prev: comp?.incomeStatement.profitBeforeTax, bold: true },
                { label: 'Tax Expense', val: a.incomeStatement.taxExpense, prev: comp?.incomeStatement.taxExpense, filter: { entryType: 'TAX_PAYMENT' } },
                { label: 'Profit After Tax (Net Profit)', val: a.incomeStatement.profitAfterTax, prev: comp?.incomeStatement.profitAfterTax, bold: true, accent: true }
              ].map((line) => {
                const diffPct = line.prev ? (((line.val - line.prev) / Math.abs(line.prev)) * 100).toFixed(1) : null;
                return (
                  <div
                    key={line.label}
                    onClick={() => line.filter && onDrillDown?.({ ...line.filter, financialYearId: selectedFyId })}
                    className={`flex items-center justify-between py-1.5 border-b border-slate-100 ${line.bold ? 'font-extrabold bg-[#F7F8FA] px-2 rounded-lg' : ''} ${line.filter ? 'cursor-pointer hover:bg-[#12B8A6]/10' : ''}`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {line.label}
                      {line.filter && <ArrowUpRight className="w-3 h-3 text-[#12B8A6]" />}
                    </span>
                    <div className="flex items-center gap-3 font-mono">
                      <span className={line.accent ? 'text-[#12B8A6]' : 'text-[#101827]'}>{inr(line.val)}</span>
                      {comp && (
                        <span className={`text-[10px] ${Number(diffPct) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {diffPct !== null ? `${Number(diffPct) >= 0 ? '+' : ''}${diffPct}%` : '—'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Expandable Account Breakdown */}
              <button type="button" onClick={() => setExpandedGroups((p) => ({ ...p, pnlBreak: !p.pnlBreak }))} className="pt-2 font-bold text-[#12B8A6] inline-flex items-center gap-1">
                {expandedGroups.pnlBreak ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />} Expandable Account Breakdown ({a.accountBreakdown.length})
              </button>
              {expandedGroups.pnlBreak && (
                <div className="max-h-48 overflow-y-auto space-y-1 pt-1">
                  {a.accountBreakdown.map((ab) => (
                    <button
                      key={`${ab.entryType}-${ab.accountHead}`}
                      type="button"
                      onClick={() => onDrillDown?.({ accountHead: ab.accountHead, entryType: ab.entryType, financialYearId: selectedFyId })}
                      className="w-full flex justify-between px-2 py-1 rounded hover:bg-slate-50 text-left"
                    >
                      <span>{ab.accountCode} • {ab.accountHead} ({ab.count})</span>
                      <span className="font-mono font-bold">{inr(ab.amount)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-[#101827]">Income, Expenses &amp; Profit Trends</h3>
                  <div className="flex gap-1">
                    {['monthly', 'quarterly', 'annual'].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGranularity(g)}
                        className={`px-2.5 py-1 rounded-lg capitalize font-semibold ${granularity === g ? 'bg-[#101827] text-white' : 'bg-slate-100 text-slate-600'}`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendSeries}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="revenue" name="Income" fill="#12B8A6" />
                      <Bar dataKey="expense" name="Expenses" fill="#17243A" />
                      <Bar dataKey="profit" name="Net Profit" fill="#D6B46A" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-[#101827]">Expense Composition</h3>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={a.expenseComposition} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} label={({ name }) => name}>
                        {a.expenseComposition.map((_, idx) => <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />)}
                      </Pie>
                      <Tooltip formatter={(val) => inr(val)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* C. BALANCE SHEET                                                  */}
      {/* ================================================================= */}
      {!loading && a && stmtTab === 'BALANCE_SHEET' && (
        <div className="space-y-4">
          <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${a.balanceSheet.isBalanced ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
            <span className="font-bold">Balance Sheet Verification: Total Assets = Total Liabilities + Equity</span>
            <span className="font-mono font-extrabold">{a.balanceSheet.isBalanced ? 'BALANCED (Diff ₹0.00)' : `Variance: ${inr(a.balanceSheet.difference)}`}</span>
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
              <h3 className="text-sm font-extrabold text-[#101827] border-b pb-2">Assets</h3>
              {[
                { label: 'Cash & Bank Balances', val: a.balanceSheet.cashAndBank, filter: { entryType: 'BANK_TXN' } },
                { label: 'Trade Receivables', val: a.balanceSheet.receivables, filter: { entryType: 'RECEIVABLE' } },
                { label: 'Closing Inventory', val: a.balanceSheet.inventory, filter: { entryType: 'INVENTORY' } },
                { label: 'Total Current Assets', val: a.balanceSheet.currentAssets, bold: true },
                { label: 'Fixed Assets', val: a.balanceSheet.fixedAssets, filter: { entryType: 'FIXED_ASSET' } },
                { label: 'Other Assets', val: a.balanceSheet.otherAssets },
                { label: 'TOTAL ASSETS', val: a.balanceSheet.totalAssets, bold: true, accent: true }
              ].map((row) => (
                <div
                  key={row.label}
                  onClick={() => row.filter && onDrillDown?.({ ...row.filter, financialYearId: selectedFyId })}
                  className={`flex justify-between py-2 border-b border-slate-100 ${row.bold ? 'font-extrabold bg-[#F7F8FA] px-2 rounded-lg' : ''} ${row.filter ? 'cursor-pointer hover:bg-[#12B8A6]/10' : ''}`}
                >
                  <span className="inline-flex items-center gap-1">{row.label}{row.filter && <ArrowUpRight className="w-3 h-3 text-[#12B8A6]" />}</span>
                  <span className={`font-mono ${row.accent ? 'text-[#12B8A6]' : 'text-[#101827]'}`}>{inr(row.val)}</span>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
              <h3 className="text-sm font-extrabold text-[#101827] border-b pb-2">Liabilities &amp; Equity</h3>
              {[
                { label: 'Trade Payables', val: a.balanceSheet.payables, filter: { entryType: 'PAYABLE' } },
                { label: 'Short-Term Current Liabilities', val: a.balanceSheet.shortTermLiabilities, filter: { entryType: 'LIABILITY' } },
                { label: 'Total Current Liabilities', val: a.balanceSheet.currentLiabilities, bold: true },
                { label: 'Term Loans & Borrowings', val: a.balanceSheet.loansLiabilities, filter: { entryType: 'LOAN' } },
                { label: 'Other Liabilities', val: a.balanceSheet.otherLiabilities },
                { label: 'Total Liabilities', val: a.balanceSheet.totalLiabilities, bold: true },
                { label: 'Share Capital', val: a.balanceSheet.capital, filter: { entryType: 'CAPITAL' } },
                { label: 'Reserves', val: a.balanceSheet.reserves },
                { label: 'Retained Earnings (Net Profit)', val: a.balanceSheet.retainedEarnings },
                { label: 'TOTAL LIABILITIES & EQUITY', val: a.balanceSheet.liabilitiesAndEquity, bold: true, accent: true }
              ].map((row) => (
                <div
                  key={row.label}
                  onClick={() => row.filter && onDrillDown?.({ ...row.filter, financialYearId: selectedFyId })}
                  className={`flex justify-between py-2 border-b border-slate-100 ${row.bold ? 'font-extrabold bg-[#F7F8FA] px-2 rounded-lg' : ''} ${row.filter ? 'cursor-pointer hover:bg-[#12B8A6]/10' : ''}`}
                >
                  <span className="inline-flex items-center gap-1">{row.label}{row.filter && <ArrowUpRight className="w-3 h-3 text-[#12B8A6]" />}</span>
                  <span className={`font-mono ${row.accent ? 'text-[#12B8A6]' : 'text-[#101827]'}`}>{inr(row.val)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* D. CASH FLOW STATEMENT                                            */}
      {/* ================================================================= */}
      {!loading && a && stmtTab === 'CASH_FLOW' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 max-w-3xl space-y-3">
          <h3 className="text-sm font-extrabold text-[#101827]">Cash Flow Statement (Bank &amp; Cash Ledger Basis)</h3>
          <p className="text-[11px] text-[#64748B]">Computed strictly from reconciled/recorded Cash &amp; Bank movements — non-cash accrual receivables, payables, and depreciation journals are excluded from cash movement.</p>
          {[
            { label: 'Opening Cash & Bank Balance', val: a.cashFlow.openingCashBalance },
            { label: 'Cash Flows from Operating Activities', val: a.cashFlow.operatingActivities, bold: true },
            { label: 'Cash Flows from Investing Activities (Fixed Assets)', val: a.cashFlow.investingActivities },
            { label: 'Cash Flows from Financing Activities (Capital & Loans)', val: a.cashFlow.financingActivities },
            { label: 'Net Change in Cash & Equivalents', val: a.cashFlow.netCashFlow, bold: true },
            { label: 'Closing Cash & Bank Balance', val: a.cashFlow.closingCashBalance, bold: true, accent: true }
          ].map((row) => (
            <div key={row.label} className={`flex justify-between py-2.5 border-b border-slate-100 ${row.bold ? 'font-extrabold bg-[#F7F8FA] px-3 rounded-xl' : ''}`}>
              <span>{row.label}</span>
              <span className={`font-mono ${row.accent ? 'text-[#12B8A6]' : 'text-[#101827]'}`}>{inr(row.val)}</span>
            </div>
          ))}
        </div>
      )}

      {/* ================================================================= */}
      {/* E. FINANCIAL RATIOS                                               */}
      {/* ================================================================= */}
      {!loading && a && stmtTab === 'RATIOS' && (
        <div className="space-y-5">
          {['Liquidity', 'Profitability', 'Solvency', 'Efficiency'].map((grp) => {
            const grpItems = (a.ratios.items || []).filter((r) => r.group === grp);
            return (
              <div key={grp} className="space-y-2.5">
                <h3 className="text-sm font-extrabold text-[#101827]">{grp} Ratios</h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {grpItems.map((r) => {
                    const prev = comp?.ratios?.items?.find((pr) => pr.key === r.key);
                    const chg = r.dataAvailable && prev?.dataAvailable ? (r.value - prev.value).toFixed(2) : null;
                    return (
                      <div key={r.key} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-[#101827]">{r.name}</span>
                          <span className={`text-base font-extrabold font-mono ${r.dataAvailable ? 'text-[#12B8A6]' : 'text-amber-600'}`}>
                            {r.displayValue}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#64748B]">Formula: {r.formula}</div>
                        <p className="text-[11px] text-slate-600">{r.explanation}</p>
                        {prev && (
                          <div className="text-[11px] text-[#17243A] font-semibold">
                            Prev FY: {prev.displayValue} {chg !== null ? `(Change: ${Number(chg) >= 0 ? '+' : ''}${chg})` : ''}
                          </div>
                        )}
                        <div className={`text-[11px] p-2 rounded-lg ${r.dataAvailable ? 'bg-[#F7F8FA] text-[#101827]' : 'bg-amber-50 text-amber-800'}`}>
                          {r.warning || r.interpretation}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* F. MULTI-FINANCIAL-YEAR COMPARISON                                */}
      {/* ================================================================= */}
      {!loading && stmtTab === 'MULTI_FY' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
            <span className="font-bold text-[#101827] flex items-center gap-1.5"><TrendingUp className="w-4 h-4 text-[#12B8A6]" /> Select Financial Years to Compare:</span>
            {financialYears.map((fy) => (
              <label key={fy.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F7F8FA] border border-slate-200 cursor-pointer font-semibold">
                <input type="checkbox" checked={selectedMultiFys.includes(fy.id)} onChange={() => toggleFyMulti(fy.id)} />
                FY {fy.label}
              </label>
            ))}
          </div>

          {multiYear.length > 0 && (
            <>
              <div className="grid lg:grid-cols-2 gap-5">
                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="text-sm font-extrabold mb-3">Revenue, Expenses &amp; Net Profit Across FYs</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={multiYear}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="label" />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(val) => inr(val)} />
                        <Legend />
                        <Bar dataKey="revenue" name="Revenue" fill="#12B8A6" />
                        <Bar dataKey="expenses" name="Expenses" fill="#17243A" />
                        <Bar dataKey="netProfit" name="Net Profit" fill="#D6B46A" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="text-sm font-extrabold mb-3">Balance Sheet Scale &amp; Liquidity Trajectory</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={multiYear}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="label" />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(val) => inr(val)} />
                        <Legend />
                        <Line type="monotone" dataKey="assets" name="Total Assets" stroke="#12B8A6" strokeWidth={2.5} />
                        <Line type="monotone" dataKey="liabilities" name="Liabilities" stroke="#F43F5E" strokeWidth={2} />
                        <Line type="monotone" dataKey="receivables" name="Receivables" stroke="#D6B46A" strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                      <th className="p-3">Metric</th>
                      {multiYear.map((fy) => <th key={fy.financialYearId} className="p-3 text-right">FY {fy.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['Revenue', 'revenue', true],
                      ['Total Expenses', 'expenses', true],
                      ['Gross Profit', 'grossProfit', true],
                      ['Net Profit', 'netProfit', true],
                      ['Total Assets', 'assets', true],
                      ['Total Liabilities', 'liabilities', true],
                      ['Share Capital', 'capital', true],
                      ['Receivables', 'receivables', true],
                      ['Payables', 'payables', true],
                      ['Net Cash Flow', 'cashFlow', true],
                      ['Gross Margin (%)', 'grossMarginPct', false],
                      ['Net Margin (%)', 'netMarginPct', false],
                      ['Current Ratio (x)', 'currentRatio', false],
                      ['Debt / Equity (x)', 'debtToEquity', false]
                    ].map(([label, key, isMoney]) => (
                      <tr key={key} className="border-b border-slate-100">
                        <td className="p-3 font-bold text-[#101827]">{label}</td>
                        {multiYear.map((fy) => (
                          <td key={fy.financialYearId} className="p-3 text-right font-mono">
                            {isMoney ? inr(fy[key]) : fy[key]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
