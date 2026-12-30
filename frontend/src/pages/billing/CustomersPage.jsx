import React, { useEffect, useState } from 'react';
import { Plus, Search, Users, X } from 'lucide-react';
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
  { code: '33', name: 'Tamil Nadu' }
];

export default function CustomersPage() {
  const { user } = useAuth();
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = user?.userType === 'OWNER' ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [openAdd, setOpenAdd] = useState(false);
  const [form, setForm] = useState({ name: '', mobile: '', email: '', address: '', gstin: '', state: 'Rajasthan', stateCode: '08' });
  const [error, setError] = useState('');

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/billing/customers', { params: { search } });
      setCustomers(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load customers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/billing/customers', form);
      setOpenAdd(false);
      setForm({ name: '', mobile: '', email: '', address: '', gstin: '', state: 'Rajasthan', stateCode: '08' });
      loadCustomers();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to create customer');
    }
  };

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-6xl mx-auto space-y-6">
        <PageHeader
          badge="Customer Ledger"
          title="Customers & Receivables"
          subtitle="Manage B2B/B2C customer GSTIN, place of supply, and pending balances."
          actions={
            <button onClick={() => setOpenAdd(true)} className="erp-btn-primary">
              <Plus className="w-4 h-4" /> Add Customer
            </button>
          }
        />

        <form onSubmit={(e) => { e.preventDefault(); loadCustomers(); }} className="erp-card p-3.5 flex gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, code, or mobile..." className="erp-input pl-9" />
          </div>
          <button type="submit" className="erp-btn-navy">Search</button>
        </form>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : customers.length === 0 ? (
          <EmptyState icon={<Users className="w-6 h-6" />} title="No Customers Yet" description="Add customers here or directly from GST Sales Billing." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b border-slate-200">
                <tr>
                  <th className="erp-th">Code</th>
                  <th className="erp-th">Customer</th>
                  <th className="erp-th">State</th>
                  <th className="erp-th">GSTIN</th>
                  <th className="erp-th text-right">Total Billed</th>
                  <th className="erp-th text-right">Balance Due</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                    <td className="p-3.5 font-mono font-bold text-[#12B8A6]">{c.customerCode}</td>
                    <td className="p-3.5">
                      <div className="font-semibold">{c.name}</div>
                      <div className="text-slate-500">{c.mobile || '-'}</div>
                    </td>
                    <td className="p-3.5">{c.state} ({c.stateCode})</td>
                    <td className="p-3.5 font-mono">{c.gstin || 'B2C'}</td>
                    <td className="p-3.5 text-right font-mono">₹{c.totalBilled.toLocaleString('en-IN')}</td>
                    <td className={`p-3.5 text-right font-mono font-bold ${c.balanceDue > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      ₹{c.balanceDue.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openAdd && (
        <div className="fixed inset-0 z-50 bg-[#101827]/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md erp-card p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="font-display font-bold text-base">Add New Customer</h2>
              <button onClick={() => setOpenAdd(false)} className="p-1 rounded-lg hover:bg-[#F7F8FA]"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAdd} className="space-y-3">
              <input required placeholder="Customer Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="erp-input" />
              <div className="grid grid-cols-2 gap-2.5">
                <input placeholder="Mobile" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="erp-input" />
                <input placeholder="GSTIN (Optional)" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className="erp-input uppercase" />
              </div>
              <select
                value={form.stateCode}
                onChange={(e) => {
                  const st = STATES.find((s) => s.code === e.target.value);
                  setForm({ ...form, stateCode: e.target.value, state: st?.name || 'Rajasthan' });
                }}
                className="erp-input"
              >
                {STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
              </select>
              <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="erp-input" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpenAdd(false)} className="erp-btn-secondary">Cancel</button>
                <button type="submit" className="erp-btn-primary">Create Customer</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
