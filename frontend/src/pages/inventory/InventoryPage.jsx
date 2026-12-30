import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownToLine, CheckCircle2, Edit3, History, Package, Plus, Search, ShoppingBag, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import StockInwardModal from '../../components/inventory/StockInwardModal.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const MOVE_TYPES = [
  'ALL',
  'OPENING',
  'PURCHASE_IN',
  'TRANSFER_IN',
  'RECEIPT_IN',
  'SALES_RETURN',
  'DISPATCH_OUT',
  'TRANSFER_OUT',
  'SALE_OUT',
  'DAMAGE_RECORDED',
  'ADJUSTMENT_ADD',
  'ADJUSTMENT_SUB'
];

export default function InventoryPage({ lowStockDefault = false }) {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;

  const canWarehouseInward = isOwner || (isWarehouse && hasPermission?.('stock.inward'));
  const canEditBranchPrice = isOwner || hasPermission?.('product.edit');

  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(lowStockDefault);
  const [loading, setLoading] = useState(true);
  const [inwardTarget, setInwardTarget] = useState(null);
  const [priceTarget, setPriceTarget] = useState(null);
  const [priceValue, setPriceValue] = useState('');

  // History modal + Section 2 filters
  const [historyData, setHistoryData] = useState(null);
  const [histProductId, setHistProductId] = useState(null);
  const [histFilters, setHistFilters] = useState({
    startDate: '',
    endDate: '',
    type: 'ALL',
    supplier: '',
    destinationBranch: '',
    txId: '',
    employeeUid: ''
  });

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadInventory = async () => {
    setLoading(true);
    setError('');
    try {
      const [invRes, prodRes] = await Promise.all([
        api.get('/inventory', {
          params: {
            search,
            lowStockOnly: lowStockOnly ? 'true' : 'false',
            ...(isOwner && branchId !== 'ALL' ? { branchId } : {})
          }
        }),
        canWarehouseInward ? api.get('/products') : Promise.resolve({ data: [] })
      ]);
      setRows(invRes.data || []);
      setProducts(prodRes.data || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLowStockOnly(lowStockDefault);
  }, [lowStockDefault]);

  useEffect(() => {
    loadInventory();
  }, [branchId, lowStockOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  const openHistory = async (productId, customFilters = histFilters) => {
    setHistProductId(productId);
    setHistoryData({ loading: true });
    try {
      const { data } = await api.get(`/inventory/history/${productId}`, {
        params: {
          ...(isOwner && branchId !== 'ALL' ? { branchId } : {}),
          ...(customFilters.startDate ? { startDate: customFilters.startDate } : {}),
          ...(customFilters.endDate ? { endDate: customFilters.endDate } : {}),
          ...(customFilters.type && customFilters.type !== 'ALL' ? { type: customFilters.type } : {}),
          ...(customFilters.supplier ? { supplier: customFilters.supplier } : {}),
          ...(customFilters.destinationBranch ? { destinationBranch: customFilters.destinationBranch } : {}),
          ...(customFilters.txId ? { txId: customFilters.txId } : {}),
          ...(customFilters.employeeUid ? { employeeUid: customFilters.employeeUid } : {})
        }
      });
      setHistoryData({ loading: false, ...data });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load history');
      setHistoryData(null);
    }
  };

  const saveBranchSellingPrice = async (e) => {
    e.preventDefault();
    if (!priceTarget) return;
    setError('');
    try {
      await api.patch('/inventory/branch-price', {
        branchId: priceTarget.branchId,
        productId: priceTarget.productId,
        branchSellingPrice: priceValue === '' ? null : Number(priceValue)
      });
      setNotice(`Updated selling price for ${priceTarget.product.name} in ${priceTarget.branch.name}.`);
      setPriceTarget(null);
      loadInventory();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update branch selling price');
    }
  };

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge={isWarehouse ? 'Warehouse Control' : 'Stock Ledger'}
          title={
            lowStockOnly
              ? 'Low-Stock Alerts'
              : isWarehouse
                ? 'Warehouse Inventory & Stock Inward'
                : 'Branch Inventory & Valuation'
          }
          subtitle={
            isWarehouse
              ? 'Manage warehouse quantities with traceable Stock Inward sources, weighted-average costing, and full movement history.'
              : isOwner
                ? 'Real-time multi-location stock balances, warehouse inward additions, and auditable movement ledgers.'
                : 'Read-only branch stock balances. Request replenishment from a Warehouse and confirm physical receipt to increase stock.'
          }
          actions={
            canWarehouseInward && (
              <button
                type="button"
                onClick={() => setInwardTarget({ row: null })}
                className="erp-btn-primary"
              >
                <Plus className="w-4 h-4" /> Stock Inward / Add Stock
              </button>
            )
          }
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadInventory();
          }}
          className="erp-card p-3.5 flex flex-wrap gap-3 items-center"
        >
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product, SKU, or barcode..."
              className="erp-input pl-9"
            />
          </div>
          {isOwner && (
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="erp-input w-auto"
            >
              <option value="ALL">All Locations</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.warehouseCode || b.branchCode} — {b.name} ({b.branchType === 'WAREHOUSE' ? 'WH' : 'Branch'})
                </option>
              ))}
            </select>
          )}
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer text-[#101827] dark:text-slate-200">
            <input type="checkbox" checked={lowStockOnly} onChange={(e) => setLowStockOnly(e.target.checked)} className="accent-[#12B8A6]" />
            Low Stock Only
          </label>
          <button type="submit" className="erp-btn-navy">
            Filter
          </button>
        </form>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> {notice}
          </div>
        )}

        {loading ? (
          <div className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Package className="w-6 h-6" />}
            title="No Inventory Records Found"
            description={
              isWarehouse || isOwner
                ? 'Add products or click Stock Inward / Add Stock to populate warehouse balances.'
                : 'Request stock from a company Warehouse and confirm physical receipt to add branch inventory.'
            }
          />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="p-3.5 text-left">Location</th>
                  <th className="p-3.5 text-left">SKU</th>
                  <th className="p-3.5 text-left">Product</th>
                  <th className="p-3.5 text-right">Sellable</th>
                  <th className="p-3.5 text-right">In Transit</th>
                  <th className="p-3.5 text-right">Damaged</th>
                  <th className="p-3.5 text-right">Inv. Cost</th>
                  <th className="p-3.5 text-right">Sell Price</th>
                  <th className="p-3.5 text-right">Valuation</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-800">
                {rows.map((r) => {
                  const qty = Number(r.quantity);
                  const isLow = qty <= Number(r.product.minStockLevel);
                  const val = qty * Number(r.avgCost);
                  const isWhRow = r.branch?.branchType === 'WAREHOUSE';
                  const effectiveSell = r.branchSellingPrice != null ? Number(r.branchSellingPrice) : Number(r.product.sellingPrice);
                  return (
                    <tr key={r.id}>
                      <td className="p-3.5">
                        <span className={`font-mono font-semibold ${isWhRow ? 'text-indigo-700' : 'text-[#12B8A6]'}`}>
                          {isWhRow ? r.branch.warehouseCode || r.branch.branchCode : r.branch.branchCode}
                        </span>
                        <div className="text-[10px] text-slate-400">{r.branch.name}</div>
                      </td>
                      <td className="p-3.5 font-mono">{r.product.sku}</td>
                      <td className="p-3.5">
                        <div className="font-medium">{r.product.name}</div>
                        {(r.storageLocation || r.rackNumber) && (
                          <div className="text-[10px] text-slate-400">
                            {[r.storageLocation, r.rackNumber].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className={`p-3.5 text-right font-mono font-bold ${isLow ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {qty} {r.product.unitSymbol}
                      </td>
                      <td className="p-3.5 text-right font-mono text-sky-600">
                        {Number(r.inTransitQty || 0) > 0 ? Number(r.inTransitQty) : '—'}
                      </td>
                      <td className="p-3.5 text-right font-mono text-rose-600">
                        {Number(r.damagedQty || 0) > 0 ? Number(r.damagedQty) : '—'}
                      </td>
                      <td className="p-3.5 text-right font-mono">₹{Number(r.avgCost).toFixed(2)}</td>
                      <td className="p-3.5 text-right font-mono">
                        ₹{effectiveSell.toFixed(2)}
                        {r.branchSellingPrice != null && <span className="ml-1 text-[9px] text-indigo-600">(Custom)</span>}
                      </td>
                      <td className="p-3.5 text-right font-mono font-semibold">
                        ₹{val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {(isWhRow || isOwner) && canWarehouseInward && (
                            <button
                              onClick={() => setInwardTarget({ row: r })}
                              className="px-2.5 py-1 rounded-lg bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold inline-flex items-center gap-1"
                            >
                              <ArrowDownToLine className="w-3.5 h-3.5" /> Add Stock
                            </button>
                          )}
                          {isWhRow && (isOwner || hasPermission?.('warehouse.sale') || hasPermission?.('billing.create')) && (
                            <Link
                              to={`/warehouse/sales?productId=${r.productId}`}
                              className="px-2.5 py-1 rounded-lg bg-[#101827] hover:bg-[#17243A] text-white font-semibold inline-flex items-center gap-1"
                            >
                              <ShoppingBag className="w-3.5 h-3.5 text-[#D6B46A]" /> Sell
                            </Link>
                          )}
                          {canEditBranchPrice && (
                            <button
                              onClick={() => {
                                setPriceTarget(r);
                                setPriceValue(r.branchSellingPrice != null ? String(Number(r.branchSellingPrice)) : '');
                              }}
                              className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-[#F7F8FA] text-[#101827] dark:text-slate-200 font-semibold inline-flex items-center gap-1"
                              title="Override Branch Selling Price"
                            >
                              <Edit3 className="w-3 h-3" /> Price
                            </button>
                          )}
                          <button
                            onClick={() => {
                              const resetF = { startDate: '', endDate: '', type: 'ALL', supplier: '', destinationBranch: '', txId: '', employeeUid: '' };
                              setHistFilters(resetF);
                              openHistory(r.productId, resetF);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-[#12B8A6]/10 text-[#0e9384] font-semibold inline-flex items-center gap-1"
                          >
                            <History className="w-3.5 h-3.5" /> History
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Warehouse Stock Inward Modal */}
      <StockInwardModal
        isOpen={Boolean(inwardTarget)}
        onClose={() => setInwardTarget(null)}
        initialRow={inwardTarget?.row || null}
        products={products}
        onSuccess={(data, prod) => {
          setNotice(
            data.duplicate
              ? data.message
              : `Stock Inward saved for ${prod?.name || 'product'}! Updated balance: ${Number(data.inventory.quantity)}`
          );
          loadInventory();
        }}
      />

      {/* Branch Selling Price Override Modal */}
      {priceTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={saveBranchSellingPrice} className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-sm">Location Selling Price — {priceTarget.product.name}</h3>
              <button type="button" onClick={() => setPriceTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-slate-500">
              Location: <span className="font-semibold">{priceTarget.branch.name}</span> · Master Price: ₹{Number(priceTarget.product.sellingPrice).toFixed(2)}
            </p>
            <div>
              <label className="block font-semibold mb-1">Custom Selling Price (leave blank for master price)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={priceValue}
                onChange={(e) => setPriceValue(e.target.value)}
                placeholder={String(Number(priceTarget.product.sellingPrice))}
                className="w-full h-9 px-3 rounded-xl border bg-[#F7F8FA]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPriceTarget(null)} className="px-3.5 py-2 rounded-xl border font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Save Price</button>
            </div>
          </form>
        </div>
      )}

      {/* Enhanced Product Movement History Modal */}
      {historyData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-5xl bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-4 max-h-[88vh] overflow-y-auto text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="font-bold text-base">
                {historyData.loading ? 'Loading History...' : `Stock Movement History — ${historyData.product.name} (${historyData.product.sku})`}
              </h2>
              <button onClick={() => setHistoryData(null)}><X className="w-4 h-4" /></button>
            </div>
            {!historyData.loading && (
              <>
                <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
                  <MiniStat label="Opening" value={historyData.summary.openingStock} />
                  <MiniStat label="Supplier Purch." value={historyData.summary.supplierPurchases} />
                  <MiniStat label="WH Transf. In" value={historyData.summary.warehouseTransfersReceived} />
                  <MiniStat label="Cust. Returns" value={historyData.summary.customerReturns} />
                  <MiniStat label="Branch Disp." value={historyData.summary.branchDispatches} />
                  <MiniStat label="Cust. Sales" value={historyData.summary.directCustomerSales} />
                  <MiniStat label="Damaged" value={historyData.summary.damagedStock} />
                  <MiniStat label="Adj. (+/-)" value={`+${historyData.summary.adjustmentsAdded}/-${historyData.summary.adjustmentsSubtracted}`} />
                  <MiniStat label="Closing Stock" value={historyData.summary.closingStock} highlight />
                </div>

                {/* History Filters */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    openHistory(histProductId, histFilters);
                  }}
                  className="grid sm:grid-cols-4 lg:grid-cols-7 gap-2 bg-[#F7F8FA] p-3 rounded-xl border"
                >
                  <input type="date" value={histFilters.startDate} onChange={(e) => setHistFilters({ ...histFilters, startDate: e.target.value })} className="h-8 px-2 rounded-lg border bg-white" />
                  <input type="date" value={histFilters.endDate} onChange={(e) => setHistFilters({ ...histFilters, endDate: e.target.value })} className="h-8 px-2 rounded-lg border bg-white" />
                  <select value={histFilters.type} onChange={(e) => setHistFilters({ ...histFilters, type: e.target.value })} className="h-8 px-2 rounded-lg border bg-white">
                    {MOVE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <input placeholder="Supplier..." value={histFilters.supplier} onChange={(e) => setHistFilters({ ...histFilters, supplier: e.target.value })} className="h-8 px-2 rounded-lg border bg-white" />
                  <input placeholder="Dest Branch..." value={histFilters.destinationBranch} onChange={(e) => setHistFilters({ ...histFilters, destinationBranch: e.target.value })} className="h-8 px-2 rounded-lg border bg-white" />
                  <input placeholder="Tx / Ref ID / UID..." value={histFilters.txId} onChange={(e) => setHistFilters({ ...histFilters, txId: e.target.value })} className="h-8 px-2 rounded-lg border bg-white" />
                  <button type="submit" className="h-8 px-3 rounded-lg bg-slate-900 text-white font-semibold">Apply Filters</button>
                </form>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-2.5 text-left">Date</th>
                        <th className="p-2.5 text-left">Location</th>
                        <th className="p-2.5 text-left">Transaction</th>
                        <th className="p-2.5 text-right">In / Out</th>
                        <th className="p-2.5 text-right">Cost</th>
                        <th className="p-2.5 text-right">Balance</th>
                        <th className="p-2.5 text-left">By UID</th>
                        <th className="p-2.5 text-left">Source / Ref / Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {historyData.movements.map((m) => {
                        const isOut = Number(m.quantityOut) > 0 || ['SALE_OUT', 'DISPATCH_OUT', 'TRANSFER_OUT', 'PURCHASE_RETURN', 'ADJUSTMENT_SUB'].includes(m.type);
                        return (
                          <tr key={m.id}>
                            <td className="p-2.5 text-slate-500">{new Date(m.createdAt).toLocaleString()}</td>
                            <td className="p-2.5 font-mono">{m.branch.warehouseCode || m.branch.branchCode}</td>
                            <td className="p-2.5">
                              <span className="font-mono font-semibold text-[#12B8A6]">{m.type}</span>
                              {m.sourceType && <div className="text-[10px] text-slate-400">{m.sourceType}</div>}
                            </td>
                            <td className={`p-2.5 text-right font-mono font-bold ${isOut ? 'text-rose-600' : 'text-emerald-600'}`}>
                              {isOut ? `-${Number(m.quantityOut || m.quantity)}` : `+${Number(m.quantityIn || m.quantity)}`}
                            </td>
                            <td className="p-2.5 text-right font-mono">₹{Number(m.unitCost).toFixed(2)}</td>
                            <td className="p-2.5 text-right font-mono font-bold">{Number(m.balanceAfter)}</td>
                            <td className="p-2.5 font-mono">{m.createdByUid}</td>
                            <td className="p-2.5 text-slate-500">
                              <div>{m.reason || m.referenceType}</div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {[m.referenceId, m.supplierName, m.sourceLocation && m.destinationLocation ? `${m.sourceLocation} → ${m.destinationLocation}` : ''].filter(Boolean).join(' · ')}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
}

function MiniStat({ label, value, highlight = false }) {
  return (
    <div className="p-2 rounded-xl bg-[#F7F8FA] border border-slate-200">
      <div className="text-[10px] text-slate-400 truncate">{label}</div>
      <div className={`text-xs font-bold mt-0.5 ${highlight ? 'text-[#12B8A6]' : ''}`}>{value}</div>
    </div>
  );
}
