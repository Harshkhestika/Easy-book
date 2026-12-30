import React, { useEffect, useState } from 'react';
import { Eye, FileDown, Plus, Printer, RotateCcw, Search, XCircle } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ThermalReceiptModal from '../../components/billing/ThermalReceiptModal.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function SalesHistoryPage() {
  const { user, company, branches } = useAuth();
  const location = useLocation();
  const isWarehouseRoute = location.pathname.startsWith('/warehouse');
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = isWarehouseRoute || user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isWarehouseRoute ? WarehouseLayout : isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;

  const [invoices, setInvoices] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [branchId, setBranchId] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [thermalPreviewInv, setThermalPreviewInv] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadInvoices = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/billing/invoices', {
        params: {
          search,
          status: statusFilter,
          ...(isOwner && branchId !== 'ALL' ? { branchId } : {})
        }
      });
      setInvoices(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvoices();
  }, [statusFilter, branchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const openPdf = async (inv, format, disposition = 'inline') => {
    const width = company?.thermalPaperWidth === 58 ? 58 : 80;
    const res = await api.get(`/billing/invoices/${inv.id}/pdf`, {
      params: { format, ...(format === 'thermal' ? { paperWidth: width, disposition } : { disposition }) },
      responseType: 'blob'
    });
    const url = URL.createObjectURL(res.data);
    if (disposition === 'attachment') {
      const a = document.createElement('a');
      a.href = url;
      a.download = `${inv.invoiceNo.replace(/\//g, '-')}${format === 'thermal' ? `-thermal-${width}mm` : ''}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      window.open(url, '_blank');
    }
  };

  const printThermal = async (inv) => {
    const width = company?.thermalPaperWidth === 58 ? 58 : 80;
    const res = await api.get(`/billing/invoices/${inv.id}/pdf`, {
      params: { format: 'thermal', paperWidth: width, disposition: 'inline' },
      responseType: 'blob'
    });
    const url = URL.createObjectURL(res.data);
    const frame = document.createElement('iframe');
    frame.style.display = 'none';
    frame.src = url;
    document.body.appendChild(frame);
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    };
  };

  const handleConfirmDraft = async (id) => {
    setError('');
    setNotice('');
    try {
      await api.post(`/billing/invoices/${id}/confirm`);
      setNotice('Draft invoice confirmed, stock deducted, and accounting voucher posted.');
      loadInvoices();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Confirm failed');
    }
  };

  const handleCancel = async () => {
    setError('');
    try {
      await api.post(`/billing/invoices/${cancelTarget.id}/cancel`, { reason: 'Cancelled by authorized user' });
      setCancelTarget(null);
      setNotice('Invoice cancelled via reversal voucher and stock restored.');
      loadInvoices();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Cancel failed');
      setCancelTarget(null);
    }
  };

  const handleReturn = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await api.post(`/billing/invoices/${returnTarget.id}/return`, { reason: returnReason });
      setReturnTarget(null);
      setReturnReason('');
      setNotice(`Sales Return ${data.returnNo} & Credit Note ${data.creditNoteNo} posted.`);
      loadInvoices();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Return failed');
    }
  };

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Sales Register"
          title="Sales & GST Invoices"
          subtitle="Manage drafts, confirmed invoices, PDF prints, sales returns, and reversal cancellations."
          actions={
            <Link to={isOwner ? '/owner/billing' : isWarehouse ? '/warehouse/sales' : '/employee/billing'} className="erp-btn-primary">
              <Plus className="w-4 h-4" /> Create GST Invoice
            </Link>
          }
        />

        <form onSubmit={(e) => { e.preventDefault(); loadInvoices(); }} className="erp-card p-3.5 flex flex-wrap gap-2.5 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice # or customer..." className="erp-input pl-9" />
          </div>
          {isOwner && (
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="erp-input w-auto">
              <option value="ALL">All Branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.branchCode}</option>)}
            </select>
          )}
          <select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} className="erp-input w-auto">
            <option value="ALL">All Sales Channels</option>
            <option value="BRANCH_SALE">Branch Customer Sales</option>
            <option value="WAREHOUSE_DIRECT_SALE">Warehouse Direct Sales</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input w-auto">
            {['ALL', 'PAID', 'PARTIALLY_PAID', 'CONFIRMED', 'DRAFT', 'RETURNED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="submit" className="erp-btn-navy">Search</button>
        </form>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : invoices.length === 0 ? (
          <EmptyState title="No Invoices Found" description="Create your first GST sales invoice to view it here." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b border-slate-200">
                <tr>
                  <th className="erp-th">Invoice #</th>
                  <th className="erp-th">Branch</th>
                  <th className="erp-th">Customer</th>
                  <th className="erp-th">Status</th>
                  <th className="erp-th text-right">Grand Total</th>
                  <th className="erp-th text-right">Due</th>
                  <th className="erp-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {invoices
                  .filter((inv) => channelFilter === 'ALL' || (inv.saleChannel || 'BRANCH_SALE') === channelFilter)
                  .map((inv) => (
                  <tr key={inv.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                    <td className="p-3.5 font-mono font-bold text-[#12B8A6]">{inv.invoiceNo}</td>
                    <td className="p-3.5">
                      <span className="font-mono">{inv.branch.branchCode}</span>
                      <span className={`ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                        inv.saleChannel === 'WAREHOUSE_DIRECT_SALE'
                          ? 'bg-[#101827] text-[#D6B46A]'
                          : 'bg-slate-100 text-slate-600'
                      }`}>
                        {inv.saleChannel === 'WAREHOUSE_DIRECT_SALE' ? 'WH DIRECT' : 'BRANCH'}
                      </span>
                    </td>
                    <td className="p-3.5">{inv.customer.name}</td>
                    <td className="p-3.5"><StatusBadge status={inv.status} /></td>
                    <td className="p-3.5 text-right font-mono font-bold">₹{Number(inv.grandTotal).toLocaleString('en-IN')}</td>
                    <td className="p-3.5 text-right font-mono text-amber-600">₹{Number(inv.balanceDue).toFixed(2)}</td>
                    <td className="p-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button onClick={() => openPdf(inv, 'a4')} title="A4 PDF" className="p-1.5 rounded-lg border border-slate-200 hover:bg-[#12B8A6]/10 text-[#12B8A6]">
                          <FileDown className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => openPdf(inv, 'pattern')} title="Pattern Invoice PDF" className="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-semibold">
                          Pattern
                        </button>
                        <button onClick={() => setThermalPreviewInv(inv)} title="Preview Thermal Receipt" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700">
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => openPdf(inv, 'thermal', 'attachment')} title="Download Thermal PDF" className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[10px] font-semibold">
                          Thermal PDF
                        </button>
                        <button onClick={() => printThermal(inv)} title="Print Thermal Receipt" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {inv.status === 'DRAFT' && (
                          <button onClick={() => handleConfirmDraft(inv.id)} className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold">Confirm</button>
                        )}
                        {['CONFIRMED', 'PARTIALLY_PAID', 'PAID'].includes(inv.status) && (
                          <button onClick={() => setReturnTarget(inv)} title="Sales Return" className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-600">
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {inv.status !== 'CANCELLED' && inv.status !== 'RETURNED' && (
                          <button onClick={() => setCancelTarget(inv)} title="Cancel Invoice" className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600">
                            <XCircle className="w-3.5 h-3.5" />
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

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`Cancel Invoice ${cancelTarget?.invoiceNo}?`}
        message="This will post an accounting reversal voucher and restore branch stock without deleting audit history."
        confirmLabel="Cancel & Reverse"
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleCancel}
      />

      {returnTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleReturn} className="w-full max-w-md bg-white rounded-2xl p-6 space-y-4 text-xs">
            <h2 className="font-bold text-base">Sales Return / Credit Note — {returnTarget.invoiceNo}</h2>
            <textarea required rows={3} placeholder="Reason for return..." value={returnReason} onChange={(e) => setReturnReason(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReturnTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white font-semibold">Issue Credit Note</button>
            </div>
          </form>
        </div>
      )}
      <ThermalReceiptModal invoice={thermalPreviewInv} onClose={() => setThermalPreviewInv(null)} />
    </Layout>
  );
}
