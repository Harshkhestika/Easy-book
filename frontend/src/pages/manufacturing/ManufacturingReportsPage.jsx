import React, { useEffect, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function ManufacturingReportsPage() {
  const { user } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;

  const [reportType, setReportType] = useState('PRODUCTION_SUMMARY');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/manufacturing/reports', { params: { reportType } });
      setRows(data.rows || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load manufacturing report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [reportType]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportFile = async (format) => {
    const res = await api.get(`/manufacturing/reports/export/${format}`, {
      params: { reportType },
      responseType: 'blob'
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manufacturing-${reportType.toLowerCase()}.${format === 'excel' ? 'xlsx' : format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-5">
        <PageHeader
          badge="Cost & Margin Analysis"
          title="Manufacturing & Profitability Reports"
          subtitle="Batch costing, raw material consumption, wastage tracking, and finished goods gross profit analysis."
          actions={
            <>
              <button type="button" onClick={() => exportFile('excel')} className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>
              <button type="button" onClick={() => exportFile('pdf')} className="erp-btn-navy">
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button type="button" onClick={() => exportFile('csv')} className="erp-btn-secondary">
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
            </>
          }
        />

        <div className="flex flex-wrap gap-2 text-xs">
          {[
            { id: 'PRODUCTION_SUMMARY', label: 'Production Orders & Batch Costing' },
            { id: 'RAW_MATERIAL_CONSUMPTION', label: 'Raw Material Stock & Consumption' },
            { id: 'PROFITABILITY', label: 'Finished Goods Sales & Gross Profit' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setReportType(t.id)}
              className={`px-3.5 py-2 rounded-xl font-semibold transition ${reportType === t.id ? 'bg-[#101827] text-white' : 'bg-white dark:bg-slate-900 border text-[#64748B]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border animate-pulse" />
        ) : (
          <div className="erp-card overflow-x-auto text-xs">
            {reportType === 'PRODUCTION_SUMMARY' && (
              <table className="w-full">
                <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                  <tr>
                    <th className="erp-th">Order / Batch</th>
                    <th className="erp-th">Finished Product</th>
                    <th className="erp-th">Status</th>
                    <th className="erp-th text-right">Planned</th>
                    <th className="erp-th text-right">Accepted</th>
                    <th className="erp-th text-right">Rejected / Wastage</th>
                    <th className="erp-th text-right">Mat + Overhead</th>
                    <th className="erp-th text-right">Total Cost</th>
                    <th className="erp-th text-right">Unit Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.orderId} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                      <td className="p-3 font-mono font-bold text-[#12B8A6]">{r.orderNo} <div className="text-[10px] text-[#64748B]">{r.batchCode}</div></td>
                      <td className="p-3 font-semibold">{r.productName}</td>
                      <td className="p-3"><StatusBadge status={r.status} /></td>
                      <td className="p-3 text-right font-mono">{r.plannedQty}</td>
                      <td className="p-3 text-right font-mono text-emerald-700">{r.acceptedQty}</td>
                      <td className="p-3 text-right font-mono text-rose-600">{r.rejectedQty} / {r.wastageQty}</td>
                      <td className="p-3 text-right font-mono">₹{r.actualMaterialCost.toFixed(2)} + ₹{r.totalOverheadCost.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-bold">₹{r.totalProductionCost.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-bold text-[#12B8A6]">₹{r.unitProductionCost.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {reportType === 'RAW_MATERIAL_CONSUMPTION' && (
              <table className="w-full">
                <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                  <tr>
                    <th className="p-3 text-left">Material</th>
                    <th className="p-3 text-left">Class</th>
                    <th className="p-3 text-right">Current Stock</th>
                    <th className="p-3 text-right">Stock Value</th>
                    <th className="p-3 text-right">Consumed</th>
                    <th className="p-3 text-right">Returned</th>
                    <th className="p-3 text-right">Wastage</th>
                    <th className="p-3 text-right">Net Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.productId}>
                      <td className="p-3 font-semibold">{r.name} <span className="font-mono text-slate-400">({r.sku})</span></td>
                      <td className="p-3">{r.productClass}</td>
                      <td className="p-3 text-right font-mono">{r.currentStock} {r.unitSymbol}</td>
                      <td className="p-3 text-right font-mono">₹{r.stockValue.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono">{r.consumedQty}</td>
                      <td className="p-3 text-right font-mono">{r.returnedQty}</td>
                      <td className="p-3 text-right font-mono text-rose-600">{r.wastageQty}</td>
                      <td className="p-3 text-right font-mono font-bold">₹{r.netConsumptionCost.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {reportType === 'PROFITABILITY' && (
              <table className="w-full">
                <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                  <tr>
                    <th className="p-3 text-left">Finished Product</th>
                    <th className="p-3 text-right">Produced</th>
                    <th className="p-3 text-right">Sold Qty</th>
                    <th className="p-3 text-right">Avg Unit Cost</th>
                    <th className="p-3 text-right">Sales Revenue</th>
                    <th className="p-3 text-right">COGS</th>
                    <th className="p-3 text-right">Gross Profit</th>
                    <th className="p-3 text-right">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.productId}>
                      <td className="p-3 font-semibold">{r.productName} <span className="font-mono text-slate-400">({r.sku})</span></td>
                      <td className="p-3 text-right font-mono">{r.producedQty} {r.unitSymbol}</td>
                      <td className="p-3 text-right font-mono">{r.soldQty}</td>
                      <td className="p-3 text-right font-mono">₹{r.avgUnitCost.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono">₹{r.salesRevenue.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono">₹{r.cogs.toFixed(2)}</td>
                      <td className={`p-3 text-right font-mono font-bold ${r.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>₹{r.grossProfit.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-bold">{r.marginPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
