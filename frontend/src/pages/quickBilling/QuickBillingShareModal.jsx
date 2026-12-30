import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Mail,
  MessageCircle,
  Printer,
  Share2,
  ShieldOff,
  X
} from 'lucide-react';
import { downloadQbFile, printQbPdf, qbApi } from '../../services/quickBillingApi.js';

export default function QuickBillingShareModal({ businessId, invoice, onClose }) {
  const [links, setLinks] = useState([]);
  const [expiryDays, setExpiryDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);

  const loadLinks = () => {
    if (!businessId || !invoice?.id) return;
    qbApi.get(`/businesses/${businessId}/invoices/${invoice.id}/share-links`)
      .then((r) => setLinks(r.data || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadLinks();
  }, [businessId, invoice?.id]);

  if (!invoice) return null;

  const activeLink = links.find((l) => !l.isRevoked && l.token && (!l.expiresAt || new Date(l.expiresAt) > new Date()));
  const shareUrl = activeLink ? `${window.location.origin}/billing/invoice/share/${activeLink.token}` : '';

  const createShareLink = async () => {
    setBusy(true);
    setErr('');
    try {
      await qbApi.post(`/businesses/${businessId}/invoices/${invoice.id}/share-links`, { expiryDays });
      loadLinks();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Could not create share link');
    } finally {
      setBusy(false);
    }
  };

  const revokeLink = async (linkId) => {
    await qbApi.post(`/businesses/${businessId}/share-links/${linkId}/revoke`);
    loadLinks();
  };

  const copyUrl = () => {
    if (!shareUrl) return;
    navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const custName = invoice.customerSnapshotJson?.name || 'Customer';
  const custPhone = String(invoice.customerSnapshotJson?.mobile || '').replace(/\D/g, '');
  const shareText = `Hello ${custName}, please find your invoice ${invoice.invoiceNo} for Rs ${Number(invoice.grandTotal || 0).toFixed(2)}.${shareUrl ? ` View & download PDF: ${shareUrl}` : ''}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-slate-200 max-w-lg w-full p-6 space-y-4 shadow-2xl text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#101827]">
            <Share2 className="w-4 h-4 text-[#12B8A6]" /> Share Invoice {invoice.invoiceNo}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        {err && <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">{err}</div>}

        {/* PDF & Print Quick Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => downloadQbFile(`/businesses/${businessId}/invoices/${invoice.id}/pdf`, `${invoice.invoiceNo}.pdf`)}
            className="py-2.5 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[#12B8A6]" /> Download PDF
          </button>
          <button
            type="button"
            onClick={() => printQbPdf(`/businesses/${businessId}/invoices/${invoice.id}/pdf?inline=true`)}
            className="py-2.5 rounded-xl border border-slate-300 font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Print Invoice
          </button>
        </div>

        {/* Public Link Generation */}
        <div className="p-3.5 rounded-2xl bg-[#F7F8FA] border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-extrabold text-[#101827]">Secure Customer View Link</div>
              <div className="text-[11px] text-[#64748B]">Customer can view &amp; download PDF without creating an account.</div>
            </div>
            {!activeLink && (
              <div className="flex items-center gap-1.5 shrink-0">
                <select value={expiryDays} onChange={(e) => setExpiryDays(Number(e.target.value))} className="h-8 px-2 rounded-lg border border-slate-300 bg-white">
                  <option value={7}>7 days</option>
                  <option value={30}>30 days</option>
                  <option value={90}>90 days</option>
                </select>
                <button type="button" disabled={busy} onClick={createShareLink} className="h-8 px-3 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">
                  {busy ? 'Creating...' : 'Generate Link'}
                </button>
              </div>
            )}
          </div>

          {activeLink && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <input readOnly value={shareUrl} className="flex-1 h-9 px-2.5 rounded-xl border border-slate-300 bg-white font-mono text-[11px]" />
                <button type="button" onClick={copyUrl} className="h-9 px-3 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center gap-1">
                  {copied ? <Check className="w-3.5 h-3.5 text-[#12B8A6]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <a href={shareUrl} target="_blank" rel="noreferrer" className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white inline-flex items-center justify-center" title="Open customer link">
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`https://wa.me/${custPhone ? (custPhone.length === 10 ? `91${custPhone}` : custPhone) : ''}?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Share on WhatsApp
                </a>
                <a
                  href={`mailto:${invoice.customerSnapshotJson?.email || ''}?subject=${encodeURIComponent(`Invoice ${invoice.invoiceNo}`)}&body=${encodeURIComponent(shareText)}`}
                  className="py-2 rounded-xl border border-slate-300 bg-white font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5" /> Open Email App
                </a>
              </div>

              <div className="p-2 rounded-lg bg-white border border-slate-200 text-[11px] text-[#475569]">
                <strong>Message preview (ready to paste):</strong> {shareText}
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                <span>Views: {activeLink.viewCount} • Expires {new Date(activeLink.expiresAt).toLocaleDateString()}</span>
                <button type="button" onClick={() => revokeLink(activeLink.id)} className="text-rose-600 font-bold inline-flex items-center gap-1 hover:underline">
                  <ShieldOff className="w-3 h-3" /> Revoke Link
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
