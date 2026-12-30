import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Boxes, ClipboardList, Factory, Layers, PackageCheck, Settings, TrendingUp, Wrench
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function ManufacturingDashboardPage() {
  const { user, company, hydrateMe } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [enabling, setEnabling] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/manufacturing/dashboard');
      setData(res.data);
    } catch (err) {
      if (err.response?.data?.error?.code === 'MANUFACTURING_DISABLED') {
        setData({ manufacturingEnabled: false });
      } else {
        setError(err.response?.data?.error?.message || 'Failed to load manufacturing dashboard');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const enableManufacturing = async () => {
    setEnabling(true);
    try {
      await api.patch('/company', { manufacturingEnabled: true });
      await hydrateMe();
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to enable manufacturing');
    } finally {
      setEnabling(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Factory Floor ERP"
          title="Factory & Manufacturing Dashboard"
          subtitle="Raw material inventory, Bill of Materials (BOM), active production batches, unit manufacturing cost, and finished goods profitability."
          actions={
            company?.manufacturingEnabled && (
              <>
                <Link to="/owner/manufacturing/boms" className="erp-btn-secondary">
                  <Layers className="w-3.5 h-3.5 text-[#12B8A6]" /> BOM Recipes
                </Link>
                <Link to="/owner/manufacturing/orders" className="erp-btn-primary">
                  <Wrench className="w-3.5 h-3.5" /> Production Orders
                </Link>
              </>
            )
          }
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {loading ? (
          <div className="h-56 rounded-2xl bg-white border animate-pulse" />
        ) : data?.manufacturingEnabled === false || !company?.manufacturingEnabled ? (
          <div className="erp-card p-8 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#101827] text-[#12B8A6] flex items-center justify-center">
              <Factory className="w-7 h-7" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#101827] dark:text-white">Manufacturing Module is Currently Disabled</h2>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              Enable the Factory / Manufacturing module in Company Settings to manage Raw Materials, BOM recipes, Production Orders, Wastage/QC, and Finished Goods profitability.
            </p>
            {isOwner ? (
              <button
                type="button"
                disabled={enabling}
                onClick={enableManufacturing}
                className="erp-btn-primary"
              >
                <Settings className="w-4 h-4" /> {enabling ? 'Enabling...' : 'Enable Factory Manufacturing Now'}
              </button>
            ) : (
              <p className="text-xs text-amber-600 font-semibold">Ask the Company Owner to enable Manufacturing in Company Settings.</p>
            )}
          </div>
        ) : data?.kpis && (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard accent="gold" icon={<Boxes className="w-4 h-4" />} label="Raw Material Valuation" value={`₹${data.kpis.rawMaterialStockValue.toLocaleString('en-IN')}`} sub={`${data.lowStockRawMaterials.length} low-stock alert(s)`} />
              <StatCard accent="teal" icon={<PackageCheck className="w-4 h-4" />} label="Finished Goods Stock" value={`₹${data.kpis.finishedGoodsStockValue.toLocaleString('en-IN')}`} sub={`${data.kpis.finishedGoodsUnits} accepted units`} />
              <StatCard accent="navy" icon={<ClipboardList className="w-4 h-4" />} label="Production Batches" value={`${data.kpis.activeProductionOrders} Active`} sub={`${data.kpis.completedOrders} Completed · ${data.kpis.totalActiveBoms} BOMs`} />
              <StatCard accent="teal" icon={<TrendingUp className="w-4 h-4" />} label="Finished Goods Gross Profit" value={`₹${data.kpis.finishedGoodsGrossProfit.toLocaleString('en-IN')}`} sub={`Margin: ${data.kpis.finishedGoodsMarginPercent}% (Rev ₹${data.kpis.finishedGoodsSalesRevenue.toLocaleString('en-IN')})`} />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="erp-card p-4">
                <p className="text-[#64748B]">Total Material Cost</p>
                <p className="font-display text-lg font-bold font-mono mt-1">₹{data.kpis.totalMaterialCost.toLocaleString('en-IN')}</p>
              </div>
              <div className="erp-card p-4">
                <p className="text-[#64748B]">Total Overhead Cost</p>
                <p className="font-display text-lg font-bold font-mono mt-1">₹{data.kpis.totalOverheadCost.toLocaleString('en-IN')}</p>
              </div>
              <div className="erp-card p-4">
                <p className="text-[#64748B]">Avg Cost / Unit</p>
                <p className="font-display text-lg font-bold font-mono text-[#12B8A6] mt-1">₹{data.kpis.avgUnitProductionCost.toFixed(2)}</p>
              </div>
              <div className="erp-card p-4">
                <p className="text-[#64748B]">Rejected / Wastage Units</p>
                <p className="font-display text-lg font-bold font-mono text-rose-600 mt-1">{data.kpis.totalRejectedUnits} / {data.kpis.totalWastageUnits}</p>
              </div>
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              {/* Top Manufactured Products */}
              <div className="lg:col-span-7 erp-card overflow-hidden text-xs">
                <div className="p-4 border-b flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold">Manufactured Products &amp; Unit Costing</h2>
                  <Link to="/owner/manufacturing/reports" className="text-[#12B8A6] font-semibold hover:underline">Full Reports →</Link>
                </div>
                <table className="w-full">
                  <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                    <tr>
                      <th className="erp-th">Product</th>
                      <th className="erp-th text-right">Produced</th>
                      <th className="erp-th text-right">Avg Unit Cost</th>
                      <th className="erp-th text-right">Selling Price</th>
                      <th className="erp-th text-right">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.topManufacturedProducts.length === 0 ? (
                      <tr><td colSpan={5} className="p-6 text-center text-[#64748B]">No completed production batches yet.</td></tr>
                    ) : data.topManufacturedProducts.map((p) => (
                      <tr key={p.productId} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                        <td className="p-3 font-semibold">{p.name} <span className="font-mono text-[#64748B]">({p.sku})</span></td>
                        <td className="p-3 text-right font-mono">{p.acceptedQty} {p.unitSymbol}</td>
                        <td className="p-3 text-right font-mono">₹{p.avgUnitCost.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">₹{p.sellingPrice.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono font-bold text-[#12B8A6]">{p.estimatedMarginPercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Low Stock Raw Materials */}
              <div className="lg:col-span-5 erp-card overflow-hidden text-xs">
                <div className="p-4 border-b flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[#D6B46A]" /> Low-Stock Raw Materials
                  </h2>
                  <Link to="/owner/manufacturing/raw-materials" className="text-[#12B8A6] font-semibold hover:underline">View Stock →</Link>
                </div>
                <div className="divide-y max-h-72 overflow-y-auto">
                  {data.lowStockRawMaterials.length === 0 ? (
                    <div className="p-6 text-center text-slate-400">All raw materials are above minimum stock levels.</div>
                  ) : data.lowStockRawMaterials.map((m) => (
                    <div key={m.id} className="p-3 flex items-center justify-between">
                      <div>
                        <p className="font-semibold">{m.name}</p>
                        <p className="text-[11px] text-slate-400 font-mono">{m.sku} · {m.productClass.replace(/_/g, ' ')}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold text-rose-600">{m.currentStock} {m.unitSymbol}</p>
                        <p className="text-[10px] text-slate-400">Min: {m.minStockLevel}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}

function KpiCard({ icon: Icon, label, value, sub, accent }) {
  const colors = {
    blue: 'bg-blue-50 text-[#12B8A6]',
    amber: 'bg-amber-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    indigo: 'bg-indigo-50 text-indigo-600'
  };
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${colors[accent] || colors.blue}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-slate-500">{label}</p>
        <p className="text-lg font-bold mt-0.5 truncate">{value}</p>
        <p className="text-[11px] text-slate-400 mt-0.5 truncate">{sub}</p>
      </div>
    </div>
  );
}
