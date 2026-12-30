import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, Plus, Search } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function RawMaterialsPage() {
  const { user, branches } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const warehouses = (branches || []).filter((b) => b.branchType === 'WAREHOUSE' && b.isActive !== false);

  const [items, setItems] = useState([]);
  const [productClass, setProductClass] = useState('RAW_MATERIAL');
  const [warehouseId, setWarehouseId] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/manufacturing/materials', {
        params: { productClass, warehouseId, search }
      });
      setItems(data || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load materials catalog');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [productClass, warehouseId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-5">
        <PageHeader
          badge="Raw Material Inventory"
          title="Raw Materials & Manufacturing Stock"
          subtitle="Track raw materials, packaging materials, consumables, semi-finished, and finished inventory across warehouses."
          actions={
            <>
              <Link to="/warehouse/stock-inward" className="erp-btn-primary">
                <Plus className="w-3.5 h-3.5" /> Bulk Inward Raw Material
              </Link>
              <Link to={isOwner ? '/owner/products' : '/warehouse/products'} className="erp-btn-secondary">
                Manage Product Catalogue
              </Link>
            </>
          }
        />

        <div className="erp-card p-3.5 flex flex-wrap gap-2.5 text-xs items-center">
          <select value={productClass} onChange={(e) => setProductClass(e.target.value)} className="erp-input h-9 w-auto">
            <option value="RAW_MATERIAL">Raw Materials</option>
            <option value="PACKAGING_MATERIAL">Packaging Materials</option>
            <option value="CONSUMABLE">Consumables</option>
            <option value="SEMI_FINISHED">Semi-Finished</option>
            <option value="FINISHED_PRODUCT">Finished Products</option>
            <option value="ALL">All Classifications</option>
          </select>
          <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="erp-input h-9 w-auto">
            <option value="ALL">All Warehouses</option>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.warehouseCode || w.branchCode} — {w.name}</option>)}
          </select>
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              placeholder="Search material name or SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') loadData(); }}
              className="erp-input h-9 pl-8"
            />
          </div>
          <button type="button" onClick={loadData} className="erp-btn-navy h-9">Filter</button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border animate-pulse" />
        ) : (
          <div className="erp-card overflow-x-auto text-xs">
            <table className="w-full">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b">
                <tr>
                  <th className="erp-th">SKU</th>
                  <th className="erp-th">Product / Class</th>
                  <th className="erp-th">Base / Alt Units</th>
                  <th className="erp-th text-right">Purchase Rate</th>
                  <th className="erp-th text-right">Warehouse Stock</th>
                  <th className="erp-th text-right">Valuation</th>
                  <th className="erp-th text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.length === 0 ? (
                  <tr><td colSpan={7} className="p-6 text-center text-[#64748B]">No items matching this classification filter.</td></tr>
                ) : items.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                    <td className="p-3.5 font-mono font-bold text-[#12B8A6]">{m.sku}</td>
                    <td className="p-3.5">
                      <div className="font-semibold">{m.name}</div>
                      <div className="text-[11px] text-[#64748B]">{m.productClass.replace(/_/g, ' ')}</div>
                    </td>
                    <td className="p-3.5 font-mono">
                      {m.unitSymbol}
                      {(m.unitConversions || []).length > 0 && (
                        <div className="text-[10px] text-[#64748B]">
                          {m.unitConversions.map((c) => `1 ${c.unitSymbol}=${Number(c.conversionFactor)} ${m.unitSymbol}`).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-right font-mono">₹{Number(m.purchasePrice).toFixed(2)}</td>
                    <td className="p-3.5 text-right font-mono font-bold">{m.totalWarehouseQty} {m.unitSymbol}</td>
                    <td className="p-3.5 text-right font-mono">₹{m.stockValuation.toLocaleString('en-IN')}</td>
                    <td className="p-3.5 text-center">
                      <StatusBadge status={m.isLowStock ? 'REJECTED' : 'ACTIVE'} label={m.isLowStock ? 'LOW STOCK' : 'HEALTHY'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Layout>
  );
}
