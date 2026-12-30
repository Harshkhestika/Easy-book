import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Edit3, Eye, FileSpreadsheet, FileText, History, Plus, Search, Truck, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const STATES = [
  { code: '08', name: 'Rajasthan' },
  { code: '07', name: 'Delhi' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '24', name: 'Gujarat' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '06', name: 'Haryana' },
  { code: '19', name: 'West Bengal' }
];

export default function SuppliersPage() {
  const { user, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const canCreate = isOwner || hasPermission?.('supplier.create') || hasPermission?.('purchase.create');
  const canEdit = isOwner || hasPermission?.('supplier.edit') || hasPermission?.('purchase.create');
  const canExport = isOwner || hasPermission?.('supplier.export') || hasPermission?.('reports.export');

  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [openAdd, setOpenAdd] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    mobile: '',
    email: '',
    address: '',
    gstin: '',
    state: 'Rajasthan',
    stateCode: '08',
    openingBalance: '0',
    notes: ''
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadSuppliers = async (query = search) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/purchases/suppliers', { params: { search: query } });
      setSuppliers(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSuppliers();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleStateChange = (code) => {
    const matched = STATES.find((s) => s.code === code);
    setForm((prev) => ({ ...prev, stateCode: code, state: matched ? matched.name : prev.state }));
  };

  const openCreateModal = () => {
    setEditingSupplier(null);
    setForm({ name: '', contactPerson: '', mobile: '', email: '', address: '', gstin: '', state: 'Rajasthan', stateCode: '08', openingBalance: '0', notes: '' });
    setOpenAdd(true);
  };

  const openEditModal = (s) => {
    setEditingSupplier(s);
    setForm({
      name: s.name || '',
      contactPerson: s.contactPerson || '',
      mobile: s.mobile || '',
      email: s.email || '',
      address: s.address || '',
      gstin: s.gstin || '',
      state: s.state || 'Rajasthan',
      stateCode: s.stateCode || '08',
      openingBalance: String(Number(s.openingBalance || 0)),
      notes: s.notes || ''
    });
    setOpenAdd(true);
  };

  const openProfile = async (supId) => {
    setError('');
    try {
      const { data } = await api.get(`/purchases/suppliers/${supId}/profile`);
      setProfileData(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load supplier profile');
    }
  };

  const handleExport = async (fmt) => {
    try {
      const res = await api.get(`/purchases/suppliers/export/${fmt}`, {
        params: { reportKind: 'suppliers' },
        responseType: 'blob'
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billmaster-suppliers.${fmt === 'excel' ? 'xlsx' : 'pdf'}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Export failed');
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      if (editingSupplier) {
        await api.patch(`/purchases/suppliers/${editingSupplier.id}`, form);
        setNotice(`Supplier ${form.name} updated.`);
      } else {
        const { data } = await api.post('/purchases/suppliers', form);
        setNotice(`Supplier ${data.name} (${data.supplierCode}) added.`);
      }
      setOpenAdd(false);
      setEditingSupplier(null);
      loadSuppliers();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to save supplier');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-6xl mx-auto space-y-6">
        <PageHeader
          badge="Vendor Directory"
          title="Suppliers & Payables"
          subtitle="Manage vendor GSTIN, origin state code, supply profiles, and payables."
          actions={
            <>
              <Link to={isOwner ? '/owner/supplier-history' : '/warehouse/supplier-history'} className="erp-btn-secondary">
                <History className="w-4 h-4 text-[#12B8A6]" /> Supplier History
              </Link>
              {canExport && (
                <>
                  <button onClick={() => handleExport('excel')} className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4" /> Excel
                  </button>
                  <button onClick={() => handleExport('pdf')} className="erp-btn-navy">
                    <FileText className="w-4 h-4" /> PDF
                  </button>
                </>
              )}
              {canCreate && (
                <button
                  onClick={openCreateModal}
                  className="erp-btn-primary"
                >
                  <Plus className="w-4 h-4" /> Add Supplier
                </button>
              )}
            </>
          }
        />

        <form onSubmit={(e) => { e.preventDefault(); loadSuppliers(search); }} className="erp-card p-3.5 flex gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search suppliers by name, code, mobile, or GSTIN..."
              className="erp-input pl-9"
            />
          </div>
          <button type="submit" className="erp-btn-navy">Search</button>
        </form>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : suppliers.length === 0 ? (
          <EmptyState icon={<Building2 className="w-6 h-6" />} title="No Suppliers Yet" description="Add suppliers here or directly while recording a purchase bill." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800/60 text-[#64748B] border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="erp-th">Code</th>
                  <th className="erp-th">Supplier</th>
                  <th className="erp-th">State</th>
                  <th className="erp-th">GSTIN</th>
                  <th className="erp-th text-right">Total Purchased</th>
                  <th className="erp-th text-right">Balance Due</th>
                  <th className="erp-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F7F8FA]/70 dark:hover:bg-slate-800/40">
                    <td className="p-3.5 font-mono font-semibold text-[#12B8A6]">{s.supplierCode}</td>
                    <td className="p-3.5">
                      <button type="button" onClick={() => openProfile(s.id)} className="text-left font-semibold text-[#101827] dark:text-white hover:text-[#12B8A6]">
                        {s.name}
                      </button>
                      <p className="text-[11px] text-[#64748B]">{s.contactPerson ? `${s.contactPerson} • ` : ''}{s.mobile || s.email || s.address || '—'}</p>
                    </td>
                    <td className="p-3.5 text-[#64748B] dark:text-slate-300">
                      {s.state || '—'} {s.stateCode ? `(${s.stateCode})` : ''}
                    </td>
                    <td className="p-3.5 font-mono text-[#64748B] dark:text-slate-300">{s.gstin || 'Unregistered'}</td>
                    <td className="p-3.5 text-right font-semibold">₹{Number(s.totalPurchased || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="p-3.5 text-right font-bold text-amber-600">₹{Number(s.balanceDue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="p-3.5">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => openProfile(s.id)} title="View Supplier Profile & Product History" className="erp-btn-secondary py-1 px-2.5 text-[#12B8A6]">
                          <Eye className="w-3.5 h-3.5" /> Profile
                        </button>
                        {canEdit && (
                          <button onClick={() => openEditModal(s)} title="Edit Supplier" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50">
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">{editingSupplier ? `Edit Supplier (${editingSupplier.supplierCode})` : 'Add Supplier'}</h2>
              <button onClick={() => setOpenAdd(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Supplier / Firm Name *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Bharat Electronics Distributors"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Contact Person</label>
                  <input
                    value={form.contactPerson}
                    onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                    placeholder="Sales Manager / Rep"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Mobile</label>
                  <input
                    value={form.mobile}
                    onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))}
                    placeholder="9876543210"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="accounts@vendor.in"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">GSTIN</label>
                  <input
                    value={form.gstin}
                    onChange={(e) => setForm((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))}
                    placeholder="08ABCDE1234F1Z5"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Origin State (GST)</label>
                  <select
                    value={form.stateCode}
                    onChange={(e) => handleStateChange(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  >
                    {STATES.map((s) => (
                      <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Address</label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Industrial Area, Phase II..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpenAdd(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold disabled:opacity-60">
                  {submitting ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {profileData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-2xl my-8 space-y-4 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Truck className="w-5 h-5 text-[#12B8A6]" /> {profileData.supplier.name} ({profileData.supplier.supplierCode})
                </h2>
                <p className="text-slate-500 mt-0.5">
                  Latest Supply: {profileData.summary.latestSupplyDate ? new Date(profileData.summary.latestSupplyDate).toLocaleDateString() : 'Never'} • GSTIN: {profileData.supplier.gstin || 'Unregistered'}
                </p>
              </div>
              <button onClick={() => setProfileData(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="p-3 rounded-xl bg-[#F7F8FA] border"><div className="text-[10px] text-slate-500">Purchase Orders</div><div className="font-bold text-sm">{profileData.summary.totalPurchaseOrders}</div></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] border"><div className="text-[10px] text-slate-500">Products</div><div className="font-bold text-sm">{profileData.summary.totalProductsSupplied}</div></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] border"><div className="text-[10px] text-slate-500">Total Qty</div><div className="font-bold text-sm">{profileData.summary.totalQuantitySupplied}</div></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] border"><div className="text-[10px] text-slate-500">Total Value</div><div className="font-bold text-sm">₹{profileData.summary.totalPurchaseValue.toLocaleString('en-IN')}</div></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] border"><div className="text-[10px] text-slate-500">Outstanding</div><div className="font-bold text-sm text-amber-600">₹{profileData.summary.outstandingAmount.toLocaleString('en-IN')}</div></div>
            </div>
            <div>
              <h3 className="font-bold text-sm mb-2">Product-Wise Supply History</h3>
              <div className="border rounded-xl divide-y max-h-64 overflow-y-auto">
                {profileData.productBreakdown.length === 0 ? (
                  <div className="p-4 text-center text-slate-400">No supply transactions recorded yet.</div>
                ) : (
                  profileData.productBreakdown.map((pb) => (
                    <div key={pb.productId} className="p-3 flex justify-between">
                      <div>
                        <span className="font-semibold">{pb.productName}</span> <span className="font-mono text-slate-400">({pb.sku})</span>
                      </div>
                      <span className="font-mono font-bold text-[#12B8A6]">{pb.totalQuantity} {pb.unitSymbol} · ₹{pb.totalValue.toLocaleString('en-IN')}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
