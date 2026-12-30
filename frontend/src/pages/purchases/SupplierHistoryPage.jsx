import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2, Download, ExternalLink, FileSpreadsheet, FileText, Package,
  Search, Truck, UserCheck, Warehouse, X
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function SupplierHistoryPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const canExport = isOwner || hasPermission?.('supplier.export') || hasPermission?.('reports.export') || hasPermission?.('purchase.reports');

  const [data, setData] = useState({ summary: {}, items: [] });
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [supplierId, setSupplierId] = useState('ALL');
  const [productId, setProductId] = useState('ALL');
  const [branchId, setBranchId] = useState(isOwner ? 'ALL' : (user?.assignedBranchId || 'ALL'));
  const [dateRange, setDateRange] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [purchaseId, setPurchaseId] = useState('');
  const [supplierInvNo, setSupplierInvNo] = useState('');
  const [search, setSearch] = useState('');
  const [exportKind, setExportKind] = useState('supplier-history');

  // Drill-down Modals
  const [profileData, setProfileData] = useState(null);
  const [prodTraceData, setProdTraceData] = useState(null);
  const [expandedProdTx, setExpandedProdTx] = useState(null);

  const buildParams = () => ({
    ...(supplierId !== 'ALL' ? { supplierId } : {}),
    ...(productId !== 'ALL' ? { productId } : {}),
    ...(isOwner && branchId !== 'ALL' ? { branchId } : {}),
    dateRange,
    ...(dateRange === 'CUSTOM' && startDate && endDate ? { startDate, endDate } : {}),
    ...(purchaseId.trim() ? { purchaseId: purchaseId.trim() } : {}),
    ...(supplierInvNo.trim() ? { supplierInvNo: supplierInvNo.trim() } : {}),
    ...(search.trim() ? { search: search.trim() } : {})
  });

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [hRes, sRes, pRes] = await Promise.all([
        api.get('/purchases/supplier-history', { params: buildParams() }),
        api.get('/purchases/suppliers'),
        api.get('/products')
      ]);
      setData(hRes.data);
      setSuppliers(sRes.data || []);
      setProducts(pRes.data || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load supplier history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [supplierId, productId, branchId, dateRange]); // eslint-disable-line react-hooks/exhaustive-deps

  const openSupplierProfile = async (supId) => {
    if (!supId) return;
    setError('');
    setExpandedProdTx(null);
    try {
      const { data: res } = await api.get(`/purchases/suppliers/${supId}/profile`);
      setProfileData(res);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load supplier profile');
    }
  };

  const openProductTrace = async (pid) => {
    if (!pid) return;
    setError('');
    try {
      const { data: res } = await api.get(`/purchases/products/${pid}/suppliers`);
      setProdTraceData(res);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load product supplier history');
    }
  };

  const handleExport = async (fmtType) => {
    try {
      const res = await api.get(`/purchases/suppliers/export/${fmtType}`, {
        params: { ...buildParams(), reportKind: exportKind },
        responseType: 'blob'
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billmaster-${exportKind}.${fmtType === 'excel' ? 'xlsx' : 'pdf'}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to export supplier report');
    }
  };

  const warehouseBranches = branches.filter((b) => b.branchType === 'WAREHOUSE');

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Supply Chain Traceability"
          title="Supplier History & Product Supply Tracking"
          subtitle="Full supplier-to-product supply traceability across purchase bills and warehouse stock inwards."
          actions={
            <>
              <Link to={isOwner ? '/owner/suppliers' : isWarehouse ? '/warehouse/suppliers' : '/employee/suppliers'} className="erp-btn-secondary">
                <Truck className="w-4 h-4 text-[#12B8A6]" /> Manage Suppliers
              </Link>
              {canExport && (
                <>
                  <select value={exportKind} onChange={(e) => setExportKind(e.target.value)} className="erp-input w-auto font-medium">
                    <option value="supplier-history">Supplier-wise Purchase History</option>
                    <option value="suppliers">Supplier Directory List</option>
                    <option value="product-suppliers">Product-wise Supplier History</option>
                    <option value="warehouse-supply">Warehouse-wise Supply Report</option>
                    <option value="date-purchases">Date-wise Purchase Report</option>
                  </select>
                  <button onClick={() => handleExport('excel')} className="px-3.5 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4" /> Excel
                  </button>
                  <button onClick={() => handleExport('pdf')} className="erp-btn-navy">
                    <FileText className="w-4 h-4" /> PDF
                  </button>
                </>
              )}
            </>
          }
        />

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <StatCard accent="navy" label="Supply Line Records" value={data.summary?.recordCount || 0} />
          <StatCard accent="teal" label="Total Quantity Supplied" value={Number(data.summary?.totalQuantity || 0).toLocaleString('en-IN')} />
          <StatCard accent="teal" label="Total Purchase / Inward Value" value={`₹${Number(data.summary?.totalValue || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="gold" label="Suppliers Represented" value={data.summary?.uniqueSuppliersCount || 0} />
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {/* Filters */}
        <form onSubmit={(e) => { e.preventDefault(); loadAll(); }} className="erp-card p-3.5 flex flex-wrap gap-2 items-center text-xs">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search supplier, product, SKU..." className="erp-input h-9 pl-8" />
          </div>
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="erp-input h-9 w-auto">
            <option value="ALL">All Suppliers</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.supplierCode})</option>)}
          </select>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="erp-input h-9 w-auto">
            <option value="ALL">All Products</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
          </select>
          {isOwner && (
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="erp-input h-9 w-auto">
              <option value="ALL">All Warehouses &amp; Branches</option>
              {warehouseBranches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.warehouseCode || b.branchCode})</option>)}
              {branches.filter((b) => b.branchType !== 'WAREHOUSE').map((b) => <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>)}
            </select>
          )}
          <select value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="erp-input h-9 w-auto">
            <option value="ALL">All Dates</option>
            <option value="TODAY">Today</option>
            <option value="THIS_WEEK">This Week</option>
            <option value="THIS_MONTH">This Month</option>
            <option value="THIS_YEAR">This Year</option>
            <option value="CUSTOM">Custom Range</option>
          </select>
          {dateRange === 'CUSTOM' && (
            <>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="erp-input h-9 w-auto" />
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="erp-input h-9 w-auto" />
            </>
          )}
          <input value={supplierInvNo} onChange={(e) => setSupplierInvNo(e.target.value)} placeholder="Supplier Inv #" className="erp-input h-9 w-32" />
          <input value={purchaseId} onChange={(e) => setPurchaseId(e.target.value)} placeholder="Purchase ID" className="erp-input h-9 w-28" />
          <button type="submit" className="erp-btn-navy h-9">Apply</button>
        </form>

        {/* Table */}
        {loading ? (
          <div className="h-56 rounded-2xl bg-white border animate-pulse" />
        ) : data.items.length === 0 ? (
          <EmptyState icon={<Truck className="w-6 h-6" />} title="No Supplier Supply Records" description="Record warehouse stock inwards or supplier purchases to trace product origins." />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                <tr>
                  <th className="p-3 text-left">Supplier</th>
                  <th className="p-3 text-left">Product</th>
                  <th className="p-3 text-right">Quantity</th>
                  <th className="p-3 text-right">Purchase Rate</th>
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3 text-left">Date</th>
                  <th className="p-3 text-left">Warehouse</th>
                  <th className="p-3 text-left">Invoice / Ref</th>
                  <th className="p-3 text-left">Source &amp; Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((r) => (
                  <tr key={r.recordId} className="hover:bg-slate-50/50">
                    <td className="p-3">
                      {r.supplierId ? (
                        <button type="button" onClick={() => openSupplierProfile(r.supplierId)} className="text-left font-bold text-[#12B8A6] hover:underline">
                          {r.supplierName}
                          <div className="font-mono text-[10px] text-slate-400">{r.supplierCode}</div>
                        </button>
                      ) : (
                        <span className={r.supplierName === 'Supplier information unavailable' ? 'text-slate-400 italic' : 'font-semibold'}>
                          {r.supplierName}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <button type="button" onClick={() => openProductTrace(r.productId)} className="text-left font-semibold hover:text-[#12B8A6]">
                        {r.productName}
                        <div className="font-mono text-[10px] text-slate-400">{r.sku} • HSN {r.hsnCode}</div>
                      </button>
                    </td>
                    <td className="p-3 text-right font-mono font-bold">{r.quantity}</td>
                    <td className="p-3 text-right font-mono">₹{r.purchaseRate.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold">₹{r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="p-3">{new Date(r.purchaseDate).toLocaleDateString()}</td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1 font-medium">
                        {r.branchType === 'WAREHOUSE' ? <Warehouse className="w-3.5 h-3.5 text-indigo-600" /> : <Building2 className="w-3.5 h-3.5 text-[#12B8A6]" />}
                        {r.warehouseName}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[11px]">{r.supplierInvoiceNo}</td>
                    <td className="p-3">
                      <div className="text-[10px] font-semibold text-slate-600">{r.sourceRecordType.replace('_', ' ')}</div>
                      <div className="font-mono text-[10px] text-slate-400">By {r.addedBy}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detailed Supplier Profile Modal */}
      {profileData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-2xl my-8 space-y-5 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Truck className="w-5 h-5 text-[#12B8A6]" />
                  {profileData.supplier.name} <span className="font-mono text-xs text-[#12B8A6]">({profileData.supplier.supplierCode})</span>
                </h2>
                <p className="text-slate-500 mt-0.5">
                  {[profileData.supplier.contactPerson ? `Contact: ${profileData.supplier.contactPerson}` : '', profileData.supplier.mobile, profileData.supplier.email, profileData.supplier.gstin ? `GSTIN: ${profileData.supplier.gstin}` : '', profileData.supplier.state].filter(Boolean).join(' • ')}
                </p>
              </div>
              <button onClick={() => setProfileData(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <MiniStat label="Orders / Inwards" value={profileData.summary.totalPurchaseOrders} />
              <MiniStat label="Products Supplied" value={profileData.summary.totalProductsSupplied} />
              <MiniStat label="Total Qty Supplied" value={profileData.summary.totalQuantitySupplied} />
              <MiniStat label="Total Value" value={`₹${profileData.summary.totalPurchaseValue.toLocaleString('en-IN')}`} />
              <MiniStat label="Total Paid" value={`₹${profileData.summary.totalAmountPaid.toLocaleString('en-IN')}`} />
              <MiniStat label="Outstanding" value={`₹${profileData.summary.outstandingAmount.toLocaleString('en-IN')}`} />
            </div>

            <div className="space-y-2">
              <h3 className="font-bold text-sm">Product-Wise Supply Breakdown (Click product to inspect entries)</h3>
              <div className="border rounded-xl divide-y max-h-72 overflow-y-auto">
                {profileData.productBreakdown.map((pb) => (
                  <div key={pb.productId} className="p-3">
                    <button
                      type="button"
                      onClick={() => setExpandedProdTx(expandedProdTx === pb.productId ? null : pb.productId)}
                      className="w-full flex items-center justify-between text-left font-semibold hover:text-[#12B8A6]"
                    >
                      <span>{pb.productName} <span className="font-mono text-slate-400">({pb.sku})</span></span>
                      <span className="font-mono">{pb.totalQuantity} {pb.unitSymbol} supplied · ₹{pb.totalValue.toLocaleString('en-IN')}</span>
                    </button>
                    {expandedProdTx === pb.productId && (
                      <div className="mt-2 pl-3 border-l-2 border-blue-200 space-y-1 text-[11px] text-slate-600">
                        {pb.transactions.map((tx, idx) => (
                          <div key={idx} className="flex justify-between">
                            <span>{new Date(tx.date).toLocaleDateString()} • {tx.type} • Inv: {tx.invoiceNo} • {tx.branchName}</span>
                            <span className="font-mono font-semibold">{tx.quantity} @ ₹{tx.rate.toFixed(2)} = ₹{tx.total.toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Product Supplier Traceability Modal */}
      {prodTraceData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-2xl my-8 space-y-4 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Package className="w-5 h-5 text-[#12B8A6]" />
                  Supplier &amp; Purchase Trace — {prodTraceData.product.name} ({prodTraceData.product.sku})
                </h2>
                <p className="text-slate-500 mt-0.5">
                  Current Stock: <strong>{prodTraceData.currentStockTotal}</strong> • Attributed Supplied: <strong>{prodTraceData.attributedSuppliedTotal}</strong>
                </p>
              </div>
              <button onClick={() => setProdTraceData(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            {prodTraceData.unattributedMessage && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                {prodTraceData.unattributedMessage} ({prodTraceData.unattributedStockQty} legacy/opening units without supplier metadata).
              </div>
            )}

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {prodTraceData.suppliers.length === 0 ? (
                <div className="p-6 text-center text-slate-400 border rounded-xl">Supplier information unavailable for this product.</div>
              ) : (
                prodTraceData.suppliers.map((s, idx) => (
                  <div key={idx} className="p-3 rounded-xl border space-y-2 bg-[#F7F8FA]">
                    <div className="flex justify-between font-bold">
                      <span>{s.supplierName} ({s.supplierCode})</span>
                      <span className="font-mono text-[#12B8A6]">{s.totalSuppliedQty} units • ₹{s.totalValue.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="space-y-1 text-[11px] text-slate-600">
                      {s.records.map((rec, rIdx) => (
                        <div key={rIdx} className="flex justify-between">
                          <span>{new Date(rec.date).toLocaleDateString()} • Inv: {rec.supplierInvoiceNo} • {rec.branchName}{rec.batchNumber ? ` • Batch ${rec.batchNumber}` : ''}</span>
                          <span className="font-mono">{rec.quantity} @ ₹{rec.rate.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="p-3 rounded-xl bg-[#F7F8FA] border">
      <div className="text-[10px] text-slate-500">{label}</div>
      <div className="font-bold text-sm mt-0.5">{value}</div>
    </div>
  );
}
