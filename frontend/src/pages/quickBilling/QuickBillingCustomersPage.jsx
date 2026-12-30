import React, { useEffect, useState } from 'react';
import { Download, Edit3, Plus, Search, Trash2, Users, X } from 'lucide-react';
import QuickBillingLayout from '../../layouts/QuickBillingLayout.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { downloadQbFile, qbApi } from '../../services/quickBillingApi.js';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function QuickBillingCustomersPage() {
  const { activeBusiness, activeBusinessId, meta } = useQuickBilling();
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', mobile: '', email: '', gstStatus: 'UNREGISTERED', gstin: '', billingAddress: '', city: '', state: 'Delhi', pinCode: '' });
  const [statement, setStatement] = useState(null);
  const [err, setErr] = useState('');

  const load = () => {
    if (!activeBusinessId) return;
    qbApi.get(`/businesses/${activeBusinessId}/customers`, { params: search ? { search } : {} })
      .then((r) => setCustomers(r.data || []))
      .catch(() => {});
  };
  useEffect(() => { load(); }, [activeBusinessId, search]);

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', mobile: '', email: '', gstStatus: 'UNREGISTERED', gstin: '', billingAddress: '', city: '', state: activeBusiness?.state || 'Delhi', pinCode: '' });
    setFormOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({
      name: c.name, mobile: c.mobile || '', email: c.email || '', gstStatus: c.gstStatus || 'UNREGISTERED',
      gstin: c.gstin || '', billingAddress: c.billingAddress || '', city: c.city || '', state: c.state || 'Delhi', pinCode: c.pinCode || ''
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      if (editing) {
        await qbApi.patch(`/businesses/${activeBusinessId}/customers/${editing.id}`, form);
      } else {
        await qbApi.post(`/businesses/${activeBusinessId}/customers`, form);
      }
      setFormOpen(false);
      load();
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Save customer failed');
    }
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`Remove customer "${c.name}"? Historical invoices will be kept intact.`)) return;
    await qbApi.delete(`/businesses/${activeBusinessId}/customers/${c.id}`);
    load();
  };

  const openStatement = async (c) => {
    const { data } = await qbApi.get(`/businesses/${activeBusinessId}/customers/${c.id}/statement`);
    setStatement(data);
  };

  return (
    <QuickBillingLayout
      title="Customers"
      subtitle={`Manage customer directory, purchase totals, outstanding balances & statements for ${activeBusiness?.businessName || ''}`}
      actions={
        <button type="button" onClick={openNew} className="px-3.5 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold inline-flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 text-[#12B8A6]" /> Add Customer
        </button>
      }
    >
      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 flex items-center gap-2 text-xs">
        <Search className="w-4 h-4 text-[#64748B]" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer by name, mobile or GSTIN..." className="flex-1 h-8 focus:outline-none" />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
        <table className="w-full">
          <thead>
            <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b border-slate-200">
              <th className="p-3">Customer</th>
              <th className="p-3">Mobile / Email</th>
              <th className="p-3">GSTIN / State</th>
              <th className="p-3 text-right">Bills</th>
              <th className="p-3 text-right">Total Purchases</th>
              <th className="p-3 text-right">Outstanding</th>
              <th className="p-3">Last Invoice</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {customers.length === 0 ? (
              <tr><td colSpan={8} className="p-10 text-center text-[#64748B]">No saved customers yet. Save customers directly while creating a bill or click Add Customer.</td></tr>
            ) : (
              customers.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                  <td className="p-3 font-bold text-[#101827]">{c.name}</td>
                  <td className="p-3"><div>{c.mobile || '—'}</div><div className="text-[10px] text-[#64748B]">{c.email || ''}</div></td>
                  <td className="p-3"><div className="font-mono">{c.gstin || c.gstStatus}</div><div className="text-[10px] text-[#64748B]">{c.state || ''}</div></td>
                  <td className="p-3 text-right font-semibold">{c.invoiceCount || 0}</td>
                  <td className="p-3 text-right font-bold">₹{fmt(c.totalPurchases)}</td>
                  <td className="p-3 text-right font-bold text-amber-700">₹{fmt(c.totalOutstanding)}</td>
                  <td className="p-3 text-[#64748B]">{c.lastInvoiceDate ? new Date(c.lastInvoiceDate).toLocaleDateString() : '—'}</td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => openStatement(c)} className="px-2.5 py-1 rounded-lg bg-[#101827] text-white font-bold">Statement</button>
                      <button type="button" onClick={() => openEdit(c)} className="p-1.5 rounded-lg border border-slate-200"><Edit3 className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => handleDelete(c)} className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Customer Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <div className="font-extrabold text-sm flex items-center gap-1.5"><Users className="w-4 h-4 text-[#12B8A6]" /> {editing ? 'Edit Customer' : 'Add Customer'}</div>
              <button type="button" onClick={() => setFormOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            {err && <div className="p-2 rounded bg-rose-50 text-rose-700">{err}</div>}
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Customer Name *" className="h-9 px-3 rounded-xl border border-slate-300 sm:col-span-2" />
              <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="Mobile Number" className="h-9 px-3 rounded-xl border border-slate-300" />
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="h-9 px-3 rounded-xl border border-slate-300" />
              <select value={form.gstStatus} onChange={(e) => setForm({ ...form, gstStatus: e.target.value })} className="h-9 px-3 rounded-xl border border-slate-300 bg-white">
                <option value="UNREGISTERED">Unregistered</option>
                <option value="REGULAR">GST Registered</option>
                <option value="COMPOSITION">Composition</option>
              </select>
              <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="GSTIN (optional)" maxLength={15} className="h-9 px-3 rounded-xl border border-slate-300 font-mono" />
              <input value={form.billingAddress} onChange={(e) => setForm({ ...form, billingAddress: e.target.value })} placeholder="Address" className="h-9 px-3 rounded-xl border border-slate-300 sm:col-span-2" />
              <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="City" className="h-9 px-3 rounded-xl border border-slate-300" />
              <select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="h-9 px-3 rounded-xl border border-slate-300 bg-white">
                {(meta.states?.length ? meta.states : [{ name: 'Delhi', code: '07' }]).map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
              </select>
              <input value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} placeholder="PIN Code" className="h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <button type="submit" className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Customer</button>
          </form>
        </div>
      )}

      {/* Statement Modal */}
      {statement && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-5 space-y-4 text-xs max-h-[88vh] overflow-y-auto">
            <div className="flex flex-wrap justify-between items-center gap-2 border-b pb-3">
              <div>
                <div className="font-extrabold text-sm">{statement.customer.name} — Customer Statement</div>
                <div className="text-[#64748B]">Billed: ₹{fmt(statement.summary.totalPurchases)} • Paid: ₹{fmt(statement.summary.totalPaid)} • Outstanding: ₹{fmt(statement.summary.totalOutstanding)}</div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/customers/${statement.customer.id}/statement?export=pdf`, `statement-${statement.customer.name}.pdf`)} className="px-3 py-1.5 rounded-lg bg-[#101827] text-white font-bold inline-flex items-center gap-1"><Download className="w-3.5 h-3.5 text-[#12B8A6]" /> PDF</button>
                <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/customers/${statement.customer.id}/statement?export=csv`, `statement-${statement.customer.name}.csv`)} className="px-3 py-1.5 rounded-lg border font-bold">CSV</button>
                <button type="button" onClick={() => setStatement(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
            </div>
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left">
                  <th className="p-2">Invoice #</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Status</th>
                  <th className="p-2 text-right">Total</th>
                  <th className="p-2 text-right">Paid</th>
                  <th className="p-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {statement.invoices.map((i) => (
                  <tr key={i.id} className="border-t border-slate-100">
                    <td className="p-2 font-mono font-bold">{i.invoiceNo}</td>
                    <td className="p-2">{new Date(i.invoiceDate).toLocaleDateString()}</td>
                    <td className="p-2">{i.invoiceStatus}</td>
                    <td className="p-2 text-right font-bold">₹{fmt(i.grandTotal)}</td>
                    <td className="p-2 text-right text-emerald-700">₹{fmt(i.paidAmount)}</td>
                    <td className="p-2 text-right text-amber-700 font-bold">₹{fmt(i.balanceDue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </QuickBillingLayout>
  );
}
