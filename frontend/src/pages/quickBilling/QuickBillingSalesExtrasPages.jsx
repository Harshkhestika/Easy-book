import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Ban,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  X
} from 'lucide-react';
import QuickBillingLayout from '../../layouts/QuickBillingLayout.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { downloadQbFile, printQbPdf, qbApi } from '../../services/quickBillingApi.js';
import QuickBillingPreview from './QuickBillingPreview.jsx';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function SalesDocListPage({
  docType,
  pageTitle,
  newPath,
  emptyHeading,
  emptySubheading,
  emptyCtaLabel,
  referenceLabel = 'Reference #'
}) {
  const { activeBusiness, activeBusinessId } = useQuickBilling();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [viewDoc, setViewDoc] = useState(null);
  const [viewLayout, setViewLayout] = useState('A4');
  const [cancelDoc, setCancelDoc] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = () => {
    if (!activeBusinessId) return;
    setLoading(true);
    qbApi.get(`/businesses/${activeBusinessId}/invoices`, {
      params: { invoiceType: docType, invoiceStatus: statusFilter, search, limit: 100 }
    })
      .then((r) => setDocs(r.data?.invoices || []))
      .catch((e) => setErr(e.response?.data?.error?.message || `Could not load ${pageTitle}`))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [activeBusinessId, statusFilter, search, docType]);

  const handleDeleteDraft = async (doc) => {
    if (!window.confirm(`Delete draft ${doc.invoiceNo}?`)) return;
    setErr('');
    try {
      await qbApi.delete(`/businesses/${activeBusinessId}/invoices/${doc.id}`);
      setMsg(`Deleted draft ${doc.invoiceNo}.`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Delete failed');
    }
  };

  const submitCancel = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await qbApi.post(`/businesses/${activeBusinessId}/invoices/${cancelDoc.id}/cancel`, { reason: cancelReason });
      setMsg(`${cancelDoc.invoiceNo} cancelled (record & PDF preserved with watermark).`);
      setCancelDoc(null);
      setCancelReason('');
      load();
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Cancellation failed');
    }
  };

  const isCleanEmpty = !loading && docs.length === 0 && !search && statusFilter === 'ALL';

  return (
    <QuickBillingLayout
      title={pageTitle}
      subtitle={`${docs.length} record(s) in ${activeBusiness?.businessName || 'Business'}`}
      actions={
        <Link to={newPath} className="px-4 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm">
          <Plus className="w-3.5 h-3.5" /> {docType === 'DELIVERY_CHALLAN' ? 'Create Delivery Challan' : 'Create Credit Note'}
        </Link>
      }
    >
      {msg && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="underline font-bold">Dismiss</button>
        </div>
      )}
      {err && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr('')} className="underline font-bold">Dismiss</button>
        </div>
      )}

      {isCleanEmpty ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#12B8A6]/15 text-[#0F766E] flex items-center justify-center">
            <Truck className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-extrabold text-[#101827]">{emptyHeading}</h2>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">{emptySubheading}</p>
          <div>
            <Link
              to={newPath}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] text-xs font-extrabold shadow-sm uppercase tracking-wide"
            >
              <Plus className="w-4 h-4" /> {emptyCtaLabel}
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 flex flex-wrap items-center gap-3 text-xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search #, Customer, or Reference..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300"
              />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-300 bg-white">
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="ISSUED">Issued</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <button type="button" onClick={() => { setSearch(''); setStatusFilter('ALL'); }} className="h-9 px-3 rounded-xl border border-slate-300 font-bold inline-flex items-center gap-1">
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b border-slate-200">
                  <th className="p-3">Number</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">{docType === 'DELIVERY_CHALLAN' ? 'Challan Type' : referenceLabel}</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="p-10 text-center text-[#64748B]">Loading...</td></tr>
                ) : docs.length === 0 ? (
                  <tr><td colSpan={7} className="p-10 text-center text-[#64748B]">No matching records found.</td></tr>
                ) : (
                  docs.map((d) => (
                    <tr key={d.id} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                      <td className="p-3 font-mono font-bold text-[#101827]">{d.invoiceNo}</td>
                      <td className="p-3 text-[#475569]">{new Date(d.invoiceDate).toLocaleDateString()}</td>
                      <td className="p-3 font-bold text-[#101827]">{d.customerSnapshotJson?.name || '—'}</td>
                      <td className="p-3 text-[#475569]">
                        {docType === 'DELIVERY_CHALLAN'
                          ? (d.challanType || d.referenceNo || '—')
                          : (d.referenceNo || '—')}
                      </td>
                      <td className="p-3 text-right font-extrabold text-[#101827]">₹{fmt(d.grandTotal)}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          d.invoiceStatus === 'CANCELLED' ? 'bg-rose-50 text-rose-700'
                            : d.invoiceStatus === 'DRAFT' ? 'bg-slate-100 text-slate-600'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}>
                          {d.invoiceStatus}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex justify-end gap-1">
                          <button type="button" onClick={() => { setViewDoc(d); setViewLayout(d.templateSnapshot || 'A4'); }} title="View" className="p-1.5 rounded-lg border border-slate-200"><Eye className="w-3.5 h-3.5" /></button>
                          {d.invoiceStatus === 'DRAFT' && (
                            <button type="button" onClick={() => navigate(`${newPath.replace(/\/new$/, '')}/${d.id}/edit`)} title="Edit Draft" className="p-1.5 rounded-lg border border-slate-200 text-sky-700"><Edit3 className="w-3.5 h-3.5" /></button>
                          )}
                          <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/${d.id}/pdf`, `${d.invoiceNo}.pdf`)} title="Download PDF" className="p-1.5 rounded-lg bg-[#101827] text-white"><Download className="w-3.5 h-3.5 text-[#12B8A6]" /></button>
                          <button type="button" onClick={() => printQbPdf(`/businesses/${activeBusinessId}/invoices/${d.id}/pdf?inline=true`)} title="Print" className="p-1.5 rounded-lg border border-slate-200"><Printer className="w-3.5 h-3.5" /></button>
                          {!['DRAFT', 'CANCELLED'].includes(d.invoiceStatus) && (
                            <button type="button" onClick={() => setCancelDoc(d)} title="Cancel" className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Ban className="w-3.5 h-3.5" /></button>
                          )}
                          {d.invoiceStatus === 'DRAFT' && (
                            <button type="button" onClick={() => handleDeleteDraft(d)} title="Delete Draft" className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {viewDoc && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-5xl w-full p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div className="font-extrabold text-sm">{viewDoc.invoiceNo} ({viewDoc.invoiceStatus})</div>
              <div className="flex gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/${viewDoc.id}/pdf?layout=${viewLayout}`, `${viewDoc.invoiceNo}.pdf`)}
                  className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button type="button" onClick={() => setViewDoc(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
            </div>
            <QuickBillingPreview
              business={viewDoc.supplierSnapshotJson}
              settings={viewDoc.supplierSnapshotJson?.bankDetails}
              layout={viewLayout}
              orientation={viewDoc.pdfOrientation || 'LANDSCAPE'}
              copyType={viewDoc.copyType || 'ORIGINAL'}
              invoiceNo={viewDoc.invoiceNo}
              invoiceDate={viewDoc.invoiceDate?.slice(0, 10)}
              dueDate={viewDoc.dueDate?.slice(0, 10)}
              supplyDate={viewDoc.supplyDate?.slice(0, 10)}
              invoiceType={viewDoc.invoiceType}
              invoiceStatus={viewDoc.invoiceStatus}
              placeOfSupply={viewDoc.placeOfSupply}
              placeOfSupplyCode={viewDoc.placeOfSupplyCode}
              reverseCharge={viewDoc.reverseCharge}
              transportMode={viewDoc.transportMode}
              vehicleNumber={viewDoc.vehicleNumber}
              customer={viewDoc.customerSnapshotJson}
              consignee={viewDoc.consigneeSnapshotJson}
              calc={{
                isIntraState: viewDoc.isIntraState,
                zeroTaxDoc: viewDoc.invoiceType === 'BILL_OF_SUPPLY',
                items: (viewDoc.items || []).map((it) => ({ ...it, itemDisc: Number(it.discountAmount || 0) })),
                totalQuantity: (viewDoc.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0),
                subtotalGross: Number(viewDoc.subtotalGross),
                itemDiscountTotal: Number(viewDoc.itemDiscountTotal),
                invoiceDiscountAmount: Number(viewDoc.invoiceDiscountAmount),
                totalDiscount: Number(viewDoc.totalDiscount),
                taxableTotal: Number(viewDoc.taxableTotal),
                cgstTotal: Number(viewDoc.cgstTotal),
                sgstTotal: Number(viewDoc.sgstTotal),
                igstTotal: Number(viewDoc.igstTotal),
                taxTotal: Number(viewDoc.taxTotal),
                freightCharge: Number(viewDoc.freightCharge || 0),
                insuranceCharge: Number(viewDoc.insuranceCharge || 0),
                packingForwardingCharge: Number(viewDoc.packingForwardingCharge || 0),
                otherCharges: Number(viewDoc.otherCharges || 0),
                additionalChargesTaxRate: Number(viewDoc.additionalChargesTaxRate || 0),
                additionalChargesTaxTotal: Number(viewDoc.additionalChargesTaxTotal || 0),
                otherChargesTotal: Number(viewDoc.otherChargesTotal),
                adjustmentAmount: Number(viewDoc.adjustmentAmount || 0),
                roundOff: Number(viewDoc.roundOff),
                grandTotal: Number(viewDoc.grandTotal),
                paidAmount: Number(viewDoc.paidAmount),
                balanceDue: Number(viewDoc.balanceDue)
              }}
              paymentMethod={viewDoc.paymentMethod}
              termsAndConditions={viewDoc.termsAndConditions}
            />
          </div>
        </div>
      )}

      {cancelDoc && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitCancel} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center">
              <h3 className="font-extrabold text-sm text-rose-700">Cancel {cancelDoc.invoiceNo}</h3>
              <button type="button" onClick={() => setCancelDoc(null)}><X className="w-4 h-4" /></button>
            </div>
            <textarea required minLength={3} rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Mandatory reason..." className="w-full p-2.5 rounded-xl border border-slate-300" />
            <button type="submit" className="w-full h-10 rounded-xl bg-rose-600 text-white font-extrabold">Confirm Cancellation</button>
          </form>
        </div>
      )}
    </QuickBillingLayout>
  );
}

export function QuickBillingDeliveryChallansPage() {
  return (
    <SalesDocListPage
      docType="DELIVERY_CHALLAN"
      pageTitle="All Delivery Challans"
      newPath="/quick-billing/challans/new"
      emptyHeading="Deliver Goods effectively!"
      emptySubheading="Create, customize and print professional Delivery Challans for stock transfer, job work, or supply on approval."
      emptyCtaLabel="CREATE DELIVERY CHALLAN"
    />
  );
}

export function QuickBillingCreditNotesPage() {
  return (
    <SalesDocListPage
      docType="CREDIT_NOTE"
      pageTitle="All Credit Notes"
      newPath="/quick-billing/credit-notes/new"
      emptyHeading="Manage Returns &amp; Credits!"
      emptySubheading="Issue GST-compliant Credit Notes for sales returns or post-sale price adjustments."
      emptyCtaLabel="CREATE CREDIT NOTE"
      referenceLabel="Original Invoice #"
    />
  );
}

export function QuickBillingPaymentsReceivedPage() {
  const { activeBusiness, activeBusinessId } = useQuickBilling();
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('ALL');
  const [data, setData] = useState({ totalReceived: 0, count: 0, payments: [], unpaidInvoices: [] });
  const [loading, setLoading] = useState(true);
  const [recordOpen, setRecordOpen] = useState(false);
  const [payForm, setPayForm] = useState({ invoiceId: '', amount: '', method: 'UPI', referenceNo: '', paymentDate: new Date().toISOString().slice(0, 10) });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => {
    if (!activeBusinessId) return;
    setLoading(true);
    qbApi.get(`/businesses/${activeBusinessId}/payments`, { params: { search, method } })
      .then((r) => setData(r.data))
      .catch((e) => setErr(e.response?.data?.error?.message || 'Could not load received payments'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [activeBusinessId, search, method]);

  const openRecorder = () => {
    const firstUnpaid = data.unpaidInvoices?.[0];
    setPayForm({
      invoiceId: firstUnpaid?.id || '',
      amount: firstUnpaid ? String(firstUnpaid.balanceDue) : '',
      method: 'UPI',
      referenceNo: '',
      paymentDate: new Date().toISOString().slice(0, 10)
    });
    setRecordOpen(true);
  };

  const submitPayment = async (e) => {
    e.preventDefault();
    if (!payForm.invoiceId) return;
    setErr('');
    try {
      await qbApi.post(`/businesses/${activeBusinessId}/invoices/${payForm.invoiceId}/payments`, payForm);
      setMsg('Payment recorded successfully.');
      setRecordOpen(false);
      load();
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Payment failed');
    }
  };

  const isCleanEmpty = !loading && data.payments.length === 0 && !search && method === 'ALL';

  return (
    <QuickBillingLayout
      title="All Received Payments"
      subtitle={`${data.count} payment(s) • Total Received: ₹${fmt(data.totalReceived)}`}
      actions={
        <button type="button" onClick={openRecorder} className="px-3.5 py-2 rounded-xl bg-[#101827] text-white text-xs font-extrabold inline-flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 text-[#12B8A6]" /> + New
        </button>
      }
    >
      {msg && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="underline font-bold">Dismiss</button>
        </div>
      )}
      {err && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr('')} className="underline font-bold">Dismiss</button>
        </div>
      )}

      {isCleanEmpty ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#12B8A6]/15 text-[#0F766E] flex items-center justify-center">
            <CreditCard className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-extrabold text-[#101827]">No payments received, yet</h2>
          <p className="text-xs text-[#64748B]">Payments will be added once your customers pay for their invoices.</p>
          <div className="flex justify-center gap-3">
            <Link
              to="/quick-billing/bills?tab=UNPAID"
              className="px-6 py-3 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] text-xs font-extrabold uppercase tracking-wide shadow-sm"
            >
              GO TO UNPAID INVOICES
            </Link>
            {data.unpaidInvoices?.length > 0 && (
              <button type="button" onClick={openRecorder} className="px-5 py-3 rounded-xl border border-slate-300 bg-white text-xs font-extrabold">
                + Record Payment Now
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 flex flex-wrap gap-3 text-xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-2.5" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Invoice #, Customer or Reference #..." className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300" />
            </div>
            <select value={method} onChange={(e) => setMethod(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-300 bg-white">
              <option value="ALL">All Payment Modes</option>
              {['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <div className="ml-auto px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold flex items-center">
              Total Collected: ₹{fmt(data.totalReceived)}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b border-slate-200">
                  <th className="p-3">Payment Date</th>
                  <th className="p-3">Invoice #</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Mode</th>
                  <th className="p-3">Reference #</th>
                  <th className="p-3 text-right">Amount Received</th>
                  <th className="p-3 text-right">Invoice</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="p-10 text-center text-[#64748B]">Loading payments...</td></tr>
                ) : data.payments.length === 0 ? (
                  <tr><td colSpan={7} className="p-10 text-center text-[#64748B]">No matching payment records.</td></tr>
                ) : (
                  data.payments.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                      <td className="p-3 text-[#475569]">{new Date(p.paymentDate).toLocaleDateString()}</td>
                      <td className="p-3 font-mono font-bold text-[#101827]">{p.invoice?.invoiceNo || '—'}</td>
                      <td className="p-3 font-bold text-[#101827]">{p.invoice?.customerSnapshotJson?.name || '—'}</td>
                      <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{p.method}</span></td>
                      <td className="p-3 font-mono text-[#64748B]">{p.referenceNo || '—'}</td>
                      <td className="p-3 text-right font-extrabold text-emerald-700">₹{fmt(p.amount)}</td>
                      <td className="p-3 text-right">
                        {p.invoice?.id && (
                          <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/${p.invoice.id}/pdf`, `${p.invoice.invoiceNo}.pdf`)} className="px-2.5 py-1 rounded-lg border border-slate-200 font-bold inline-flex items-center gap-1">
                            <FilePlus2 className="w-3 h-3 text-[#12B8A6]" /> PDF
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {recordOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitPayment} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-extrabold text-sm">Record Payment Received</h3>
              <button type="button" onClick={() => setRecordOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            {data.unpaidInvoices.length === 0 ? (
              <div className="p-4 text-center text-[#64748B]">All issued invoices in {activeBusiness?.businessName} are already paid.</div>
            ) : (
              <>
                <div>
                  <label className="block font-bold mb-1">Select Unpaid Invoice *</label>
                  <select
                    required
                    value={payForm.invoiceId}
                    onChange={(e) => {
                      const inv = data.unpaidInvoices.find((i) => i.id === e.target.value);
                      setPayForm({ ...payForm, invoiceId: e.target.value, amount: inv ? String(inv.balanceDue) : '' });
                    }}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    {data.unpaidInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNo} — {inv.customerSnapshotJson?.name} (Due ₹{fmt(inv.balanceDue)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold mb-1">Amount Received *</label>
                    <input type="number" step="0.01" min="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Date</label>
                    <input type="date" value={payForm.paymentDate} onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                  </div>
                </div>
                <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                  {['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER'].map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <input value={payForm.referenceNo} onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })} placeholder="UTR / Chq / Ref No (optional)" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                <button type="submit" className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Save Payment Received
                </button>
              </>
            )}
          </form>
        </div>
      )}
    </QuickBillingLayout>
  );
}
