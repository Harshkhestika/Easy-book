import React, { useEffect, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import { BarChart3, Download, FileSpreadsheet, Package, Scale, ShoppingBag, Truck, Users } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const DATE_OPTIONS = [
  { value: 'TODAY', label: 'Today' },
  { value: 'YESTERDAY', label: 'Yesterday' },
  { value: 'LAST_7_DAYS', label: 'Last 7 Days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 Days' },
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'PREVIOUS_MONTH', label: 'Previous Month' },
  { value: 'THIS_YEAR', label: 'This Year' },
  { value: 'PREVIOUS_YEAR', label: 'Previous Year' },
  { value: 'CUSTOM', label: 'Custom Range' }
];

const COLORS = ['#12B8A6', '#0EA5E9', '#10B981', '#F59E0B', '#6366F1', '#EC4899'];
const fmt = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function AnalyticsReportsPage() {
  const { user, branches } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;

  const [tab, setTab] = useState('PNL');
  const [branchId, setBranchId] = useState('ALL');
  const [dateRange, setDateRange] = useState('THIS_MONTH');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);

  const loadReport = async () => {
    if (dateRange === 'CUSTOM' && (!startDate || !endDate)) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/reports/financials', {
        params: {
          dateRange,
          ...(dateRange === 'CUSTOM' ? { startDate, endDate } : {}),
          ...(isOwner ? { branchId } : {})
        }
      });
      setReport(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load financial analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [branchId, dateRange, startDate, endDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeExportType =
    tab === 'SALES' ? 'sales' : tab === 'PRODUCTS' ? 'products' : tab === 'STOCK' ? 'stock' : 'pnl';

  const handleExport = async (format) => {
    setExporting(true);
    try {
      const endpoint = format === 'excel' ? '/reports/export/excel' : '/reports/export/pdf';
      const res = await api.get(endpoint, {
        params: {
          type: activeExportType,
          dateRange,
          ...(dateRange === 'CUSTOM' ? { startDate, endDate } : {}),
          ...(isOwner ? { branchId } : {})
        },
        responseType: 'blob'
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billmaster-${activeExportType}-report.${format === 'excel' ? 'xlsx' : 'pdf'}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error?.message || `Failed to export ${format.toUpperCase()}`);
    } finally {
      setExporting(false);
    }
  };

  const tabs = [
    { id: 'PNL', label: 'Profit & Loss & Balance Sheet', icon: Scale },
    { id: 'SALES', label: 'Sales & Trends', icon: BarChart3 },
    { id: 'TRANSFERS', label: 'Internal Stock Transfers', icon: Truck },
    { id: 'PRODUCTS', label: 'Product Analysis', icon: ShoppingBag },
    { id: 'STOCK', label: 'Stock Valuation', icon: Package },
    ...(isOwner ? [{ id: 'STAFF', label: 'Staff Performance', icon: Users }] : [])
  ];

  return (
    <Layout dateRange={dateRange} onDateRangeChange={setDateRange}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Executive Analytics"
          title={isOwner ? 'Analytics, P&L & Financial Reports' : 'Branch Financial Reports'}
          subtitle="Accounting-accurate P&L (Opening + Purchases - Closing = COGS), product profitability, stock valuation, and Excel/PDF exports."
          actions={
            <>
              {isOwner && (
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="erp-input w-auto">
                  <option value="ALL">All Branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>
                  ))}
                </select>
              )}
              <select value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="erp-input w-auto">
                {DATE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              {dateRange === 'CUSTOM' && (
                <div className="flex items-center gap-1.5">
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="erp-input w-auto" />
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="erp-input w-auto" />
                </div>
              )}
              <button
                onClick={() => handleExport('excel')}
                disabled={exporting || !report}
                className="px-3.5 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4" /> Excel (.xlsx)
              </button>
              <button
                onClick={() => handleExport('pdf')}
                disabled={exporting || !report}
                className="erp-btn-navy disabled:opacity-50"
              >
                <Download className="w-4 h-4" /> PDF Report
              </button>
            </>
          }
        />

        <div className="erp-card flex flex-wrap gap-2 p-1.5">
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition ${
                  tab === item.id ? 'bg-[#101827] text-white' : 'text-[#64748B] dark:text-slate-300 hover:bg-[#F7F8FA]'
                }`}
              >
                <Icon className={`w-4 h-4 ${tab === item.id ? 'text-[#12B8A6]' : ''}`} /> {item.label}
              </button>
            );
          })}
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {loading || !report ? (
          <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : (
          <>
            {tab === 'PNL' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatCard accent="navy" label="Net Sales Revenue" value={fmt(report.profitAndLoss.netSales)} />
                  <StatCard accent="gold" label="Cost of Goods Sold (COGS)" value={fmt(report.profitAndLoss.cogs)} />
                  <StatCard accent="teal" label="Gross Profit" value={fmt(report.profitAndLoss.grossProfit)} />
                  <div className="erp-card p-4">
                    <p className="text-[11px] font-semibold text-[#64748B]">Net Profit / (Loss)</p>
                    <p className={`text-xl font-bold mt-1 ${report.profitAndLoss.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {fmt(report.profitAndLoss.netProfit)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Trading & P&L Table */}
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-5 space-y-3">
                    <h2 className="text-sm font-bold">Trading &amp; Profit &amp; Loss Statement</h2>
                    <div className="divide-y text-xs">
                      {[
                        ['Gross Sales (Taxable)', report.profitAndLoss.grossSalesTaxable],
                        ['Less: Sales Returns', report.profitAndLoss.salesReturns],
                        ['Net Sales', report.profitAndLoss.netSales, true],
                        ['Opening Stock Valuation', report.profitAndLoss.openingStock],
                        ['Add: Purchases (Taxable)', report.profitAndLoss.purchasesTaxable],
                        ['Less: Closing Stock Valuation', report.profitAndLoss.closingStock],
                        ['Cost of Goods Sold (COGS)', report.profitAndLoss.cogs, true],
                        ['Gross Profit', report.profitAndLoss.grossProfit, true],
                        ['Add: Other Income', report.profitAndLoss.otherIncome],
                        ['Less: Operating Expenses', report.profitAndLoss.operatingExpenses],
                        ['Net Profit', report.profitAndLoss.netProfit, true]
                      ].map(([label, val, bold]) => (
                        <div key={label} className={`py-2 flex justify-between ${bold ? 'font-bold bg-slate-50/70 px-2 rounded-lg' : ''}`}>
                          <span>{label}</span>
                          <span>{fmt(val)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Balance Sheet Snapshot */}
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-5 space-y-4">
                    <h2 className="text-sm font-bold">Balance Sheet Snapshot</h2>
                    <div className="space-y-2 text-xs">
                      <p className="font-semibold text-emerald-700">Assets</p>
                      <div className="flex justify-between py-1 border-b"><span>Cash &amp; Bank Balances</span><span>{fmt(report.balanceSheet.assets.cashAndBank)}</span></div>
                      <div className="flex justify-between py-1 border-b"><span>Closing Stock Inventory</span><span>{fmt(report.balanceSheet.assets.closingInventory)}</span></div>
                      <div className="flex justify-between py-1 border-b"><span>Sundry Debtors (Receivables)</span><span>{fmt(report.balanceSheet.assets.receivables)}</span></div>
                      <div className="flex justify-between py-1 border-b"><span>Input GST Tax Credit</span><span>{fmt(report.balanceSheet.assets.inputGstCredit)}</span></div>
                      <div className="flex justify-between py-1.5 font-bold"><span>Total Current Assets</span><span>{fmt(report.balanceSheet.assets.totalAssets)}</span></div>
                    </div>
                    <div className="space-y-2 text-xs pt-2">
                      <p className="font-semibold text-rose-700">Liabilities</p>
                      <div className="flex justify-between py-1 border-b"><span>Sundry Creditors (Payables)</span><span>{fmt(report.balanceSheet.liabilities.payables)}</span></div>
                      <div className="flex justify-between py-1 border-b"><span>Output GST Liability</span><span>{fmt(report.balanceSheet.liabilities.outputGstLiability)}</span></div>
                      <div className="flex justify-between py-1.5 font-bold"><span>Total Current Liabilities</span><span>{fmt(report.balanceSheet.liabilities.totalLiabilities)}</span></div>
                    </div>
                  </div>
                </div>

                {/* Branch Comparison Chart */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border p-5">
                  <h2 className="text-sm font-bold mb-4">Branch-wise Net Sales, COGS &amp; Net Profit</h2>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={report.branchPnl}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val) => fmt(val)} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="netSales" name="Net Sales" fill="#12B8A6" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="cogs" name="COGS" fill="#94A3B8" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="netProfit" name="Net Profit" fill="#10B981" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}

            {tab === 'SALES' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-4">
                    <p className="text-[11px] text-slate-500">Customer Sales Total (Excl. Transfers)</p>
                    <p className="text-xl font-bold mt-1">{fmt(report.salesSummary?.totalSales || 0)}</p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-4">
                    <p className="text-[11px] text-slate-500">Branch Customer Sales</p>
                    <p className="text-xl font-bold text-[#12B8A6] mt-1">{fmt(report.salesSummary?.branchSales || 0)}</p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-4">
                    <p className="text-[11px] text-slate-500">Warehouse Direct Customer Sales</p>
                    <p className="text-xl font-bold text-indigo-600 mt-1">{fmt(report.salesSummary?.warehouseDirectSales || 0)}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border p-5">
                    <h2 className="text-sm font-bold mb-4">Sales, Purchases &amp; Expenses Trend</h2>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={report.salesSummary.trend}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(v) => fmt(v)} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Area type="monotone" dataKey="sales" name="Sales" stroke="#12B8A6" fill="#DBEAFE" />
                          <Area type="monotone" dataKey="purchases" name="Purchases" stroke="#0EA5E9" fill="#E0F2FE" />
                          <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#F43F5E" fill="#FFE4E6" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-5">
                    <h2 className="text-sm font-bold mb-4">Payment Mode Mix</h2>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={report.salesSummary.paymentMix} dataKey="value" nameKey="name" outerRadius={80} label>
                            {report.salesSummary.paymentMix.map((entry, idx) => (
                              <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(v) => fmt(v)} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3 text-left">Invoice</th>
                        <th className="p-3 text-left">Branch</th>
                        <th className="p-3 text-left">Channel</th>
                        <th className="p-3 text-left">Customer</th>
                        <th className="p-3 text-left">Method</th>
                        <th className="p-3 text-right">Taxable</th>
                        <th className="p-3 text-right">GST</th>
                        <th className="p-3 text-right">Grand Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.salesRegister.map((r) => (
                        <tr key={r.invoiceNo}>
                          <td className="p-3 font-mono font-semibold text-[#12B8A6]">{r.invoiceNo}</td>
                          <td className="p-3">{r.branchName}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${r.saleChannel === 'WAREHOUSE_DIRECT_SALE' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-600'}`}>
                              {r.saleChannel === 'WAREHOUSE_DIRECT_SALE' ? 'WH DIRECT' : 'BRANCH'}
                            </span>
                          </td>
                          <td className="p-3">{r.customerName}</td>
                          <td className="p-3">{r.paymentMethod}</td>
                          <td className="p-3 text-right">{fmt(r.taxable)}</td>
                          <td className="p-3 text-right">{fmt(r.gst)}</td>
                          <td className="p-3 text-right font-bold">{fmt(r.grandTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'TRANSFERS' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-4">
                    <p className="text-[11px] text-slate-500">Internal Transfers Count</p>
                    <p className="text-xl font-bold mt-1">{report.internalTransfersSummary?.count ?? (report.internalTransfersReport || []).length}</p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-4">
                    <p className="text-[11px] text-slate-500">Total Qty Transferred</p>
                    <p className="text-xl font-bold text-[#12B8A6] mt-1">{report.internalTransfersSummary?.totalQuantity || 0}</p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border p-4">
                    <p className="text-[11px] text-slate-500">Carrying Cost Moved (Non-Revenue)</p>
                    <p className="text-xl font-bold text-slate-700 mt-1">{fmt(report.internalTransfersSummary?.totalCarryingCost || 0)}</p>
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3 text-left">Dispatch #</th>
                        <th className="p-3 text-left">Source Warehouse</th>
                        <th className="p-3 text-left">Destination Branch</th>
                        <th className="p-3 text-left">Product</th>
                        <th className="p-3 text-right">Dispatched</th>
                        <th className="p-3 text-right">Received</th>
                        <th className="p-3 text-right">Damaged / Short</th>
                        <th className="p-3 text-right">Carrying Cost</th>
                        <th className="p-3 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(report.internalTransfersReport || []).map((t, idx) => (
                        <tr key={`${t.transferId}-${idx}`}>
                          <td className="p-3 font-mono font-semibold text-[#12B8A6]">{t.transferId}</td>
                          <td className="p-3">{t.sourceWarehouse}</td>
                          <td className="p-3">{t.destinationBranch}</td>
                          <td className="p-3">{t.productName} <span className="font-mono text-slate-400">({t.sku})</span></td>
                          <td className="p-3 text-right">{t.dispatchedQty}</td>
                          <td className="p-3 text-right font-semibold text-emerald-700">{t.receivedQty}</td>
                          <td className="p-3 text-right text-amber-700">{t.damagedQty} / {t.shortageQty}</td>
                          <td className="p-3 text-right font-semibold">{fmt(t.transferCost)}</td>
                          <td className="p-3">{t.status}</td>
                        </tr>
                      ))}
                      {(report.internalTransfersReport || []).length === 0 && (
                        <tr>
                          <td colSpan={9} className="p-6 text-center text-slate-400">No internal stock transfers recorded in this period.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'PRODUCTS' && (
              <div className="space-y-6">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border p-5">
                  <h2 className="text-sm font-bold mb-4">Top Products by Revenue &amp; Profit</h2>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={report.productPerformance.slice(0, 10)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v) => fmt(v)} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="revenue" name="Gross Revenue" fill="#12B8A6" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="profit" name="Estimated Profit" fill="#10B981" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3 text-left">SKU</th>
                        <th className="p-3 text-left">Product</th>
                        <th className="p-3 text-right">Qty Sold</th>
                        <th className="p-3 text-right">Taxable Rev</th>
                        <th className="p-3 text-right">Est. COGS</th>
                        <th className="p-3 text-right">Profit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.productPerformance.map((p) => (
                        <tr key={p.productId}>
                          <td className="p-3 font-mono">{p.sku}</td>
                          <td className="p-3 font-semibold">{p.name}</td>
                          <td className="p-3 text-right">{p.qtySold}</td>
                          <td className="p-3 text-right">{fmt(p.taxableRevenue)}</td>
                          <td className="p-3 text-right">{fmt(p.estimatedCogs)}</td>
                          <td className={`p-3 text-right font-bold ${p.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{fmt(p.profit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'STOCK' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-3 text-left">Branch</th>
                      <th className="p-3 text-left">SKU</th>
                      <th className="p-3 text-left">Product</th>
                      <th className="p-3 text-right">Qty</th>
                      <th className="p-3 text-right">Avg Cost</th>
                      <th className="p-3 text-right">Valuation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.stockItems.map((s, i) => (
                      <tr key={`${s.branchCode}-${s.sku}-${i}`}>
                        <td className="p-3">{s.branchName}</td>
                        <td className="p-3 font-mono">{s.sku}</td>
                        <td className="p-3 font-semibold">{s.productName}</td>
                        <td className={`p-3 text-right font-semibold ${s.quantity <= s.minStockLevel ? 'text-rose-600' : ''}`}>
                          {s.quantity} {s.unit}
                        </td>
                        <td className="p-3 text-right">{fmt(s.avgCost)}</td>
                        <td className="p-3 text-right font-bold">{fmt(s.valuation)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'STAFF' && isOwner && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-3 text-left">UID</th>
                      <th className="p-3 text-left">Staff Name</th>
                      <th className="p-3 text-left">Role</th>
                      <th className="p-3 text-left">Branch</th>
                      <th className="p-3 text-right">Invoices</th>
                      <th className="p-3 text-right">Sales Volume</th>
                      <th className="p-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.staffPerformance.map((st) => (
                      <tr key={st.uid}>
                        <td className="p-3 font-mono font-semibold text-[#12B8A6]">{st.uid}</td>
                        <td className="p-3 font-semibold">{st.fullName}</td>
                        <td className="p-3">{st.role}</td>
                        <td className="p-3">{st.branchName}</td>
                        <td className="p-3 text-right">{st.invoiceCount}</td>
                        <td className="p-3 text-right font-bold">{fmt(st.totalSales)}</td>
                        <td className="p-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${st.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                            {st.isActive ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
