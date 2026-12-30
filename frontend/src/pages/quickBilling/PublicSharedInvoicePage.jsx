import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, Download, Printer } from 'lucide-react';
import { API_BASE, qbApi } from '../../services/quickBillingApi.js';
import QuickBillingPreview from './QuickBillingPreview.jsx';

export default function PublicSharedInvoicePage() {
  const { token } = useParams();
  const [inv, setInv] = useState(null);
  const [layout, setLayout] = useState('A4');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    setLoading(true);
    qbApi.get(`/public/share/${encodeURIComponent(token)}`)
      .then((r) => {
        setInv(r.data);
        setLayout(r.data.templateSnapshot || 'A4');
      })
      .catch((e) => setErr(e.response?.data?.error?.message || 'Invoice link invalid, revoked, or expired'))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center text-sm text-[#64748B]">Loading invoice...</div>;
  }

  if (err || !inv) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-8 text-center space-y-3">
          <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
          <h1 className="text-lg font-extrabold text-[#101827]">Invoice Link Unavailable</h1>
          <p className="text-xs text-[#64748B]">{err}</p>
          <Link to="/" className="inline-block px-4 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold">Go to BillMaster</Link>
        </div>
      </div>
    );
  }

  const pdfUrl = `${API_BASE}/quick-billing/public/share/${encodeURIComponent(token)}/pdf?layout=${layout}&orientation=${inv.pdfOrientation || 'LANDSCAPE'}&copyType=${inv.copyType || 'ORIGINAL'}`;

  const calc = {
    isIntraState: inv.isIntraState,
    zeroTaxDoc: inv.invoiceType === 'BILL_OF_SUPPLY' || inv.supplier?.gstStatus === 'UNREGISTERED' || inv.supplier?.gstStatus === 'COMPOSITION',
    items: (inv.items || []).map((it) => ({
      ...it,
      itemDisc: Number(it.discountAmount || 0),
      taxableAmount: Number(it.taxableAmount || 0),
      gstRate: Number(it.gstRate || 0),
      cgstRate: Number(it.cgstRate || 0),
      sgstRate: Number(it.sgstRate || 0),
      igstRate: Number(it.igstRate || 0),
      cgstAmount: Number(it.cgstAmount || 0),
      sgstAmount: Number(it.sgstAmount || 0),
      igstAmount: Number(it.igstAmount || 0),
      taxAmount: Number(it.taxAmount || 0),
      lineTotal: Number(it.lineTotal || 0)
    })),
    subtotalGross: Number(inv.subtotalGross || 0),
    itemDiscountTotal: Number(inv.itemDiscountTotal || 0),
    invoiceDiscountAmount: Number(inv.invoiceDiscountAmount || 0),
    totalDiscount: Number(inv.totalDiscount || 0),
    taxableTotal: Number(inv.taxableTotal || 0),
    cgstTotal: Number(inv.cgstTotal || 0),
    sgstTotal: Number(inv.sgstTotal || 0),
    igstTotal: Number(inv.igstTotal || 0),
    taxTotal: Number(inv.taxTotal || 0),
    freightCharge: Number(inv.freightCharge || 0),
    insuranceCharge: Number(inv.insuranceCharge || 0),
    packingForwardingCharge: Number(inv.packingForwardingCharge || 0),
    deliveryCharge: Number(inv.deliveryCharge || 0),
    packagingCharge: Number(inv.packagingCharge || 0),
    transportCharge: Number(inv.transportCharge || 0),
    otherCharge: Number(inv.otherCharge || 0),
    otherChargesTotal: Number(inv.otherChargesTotal || 0),
    additionalChargesTaxRate: Number(inv.additionalChargesTaxRate || 0),
    roundOff: Number(inv.roundOff || 0),
    grandTotal: Number(inv.grandTotal || 0),
    paidAmount: Number(inv.paidAmount || 0),
    balanceDue: Number(inv.balanceDue || 0)
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] py-6 px-4">
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-extrabold text-sm text-[#101827]">{inv.supplier?.businessName} — {inv.invoiceNo}</div>
            <div className="text-[#64748B]">Read-only verified customer copy • Status: <strong>{inv.invoiceStatus} ({inv.paymentStatus})</strong></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {['A4', 'COMPACT', 'THERMAL_80', 'THERMAL_58'].map((l) => (
              <button key={l} type="button" onClick={() => setLayout(l)} className={`px-2.5 py-1.5 rounded-lg font-bold ${layout === l ? 'bg-[#101827] text-white' : 'bg-[#F7F8FA] text-[#475569]'}`}>
                {l.replace('THERMAL_', '')}
              </button>
            ))}
            <a href={pdfUrl} download={`${inv.invoiceNo}.pdf`} className="px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> Download PDF
            </a>
            <button type="button" onClick={() => window.print()} className="px-4 py-2 rounded-xl border border-slate-300 font-bold inline-flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        <QuickBillingPreview
          business={inv.supplier}
          settings={{ bankName: inv.supplier?.bankDetails?.bankName, bankAccountNo: inv.supplier?.bankDetails?.bankAccountNo, bankIfsc: inv.supplier?.bankDetails?.bankIfsc, upiId: inv.supplier?.bankDetails?.upiId }}
          layout={layout}
          orientation={inv.pdfOrientation || 'LANDSCAPE'}
          copyType={inv.copyType || 'ORIGINAL'}
          invoiceNo={inv.invoiceNo}
          invoiceDate={inv.invoiceDate?.slice(0, 10)}
          dueDate={inv.dueDate?.slice(0, 10)}
          supplyDate={inv.supplyDate?.slice(0, 10)}
          invoiceType={inv.invoiceType}
          invoiceStatus={inv.invoiceStatus}
          placeOfSupply={inv.placeOfSupply}
          placeOfSupplyCode={inv.placeOfSupplyCode}
          reverseCharge={inv.reverseCharge}
          transportMode={inv.transportMode}
          vehicleNumber={inv.vehicleNumber}
          customer={inv.customer || {}}
          consignee={inv.consignee}
          calc={calc}
          paymentMethod={inv.paymentMethod}
          termsAndConditions={inv.termsAndConditions}
          logoOverrideUrl={inv.supplier?.logoUrl ? `${API_BASE.replace('/api/v1', '')}${inv.supplier.logoUrl}` : null}
          signatureOverrideUrl={inv.supplier?.signatureUrl ? `${API_BASE.replace('/api/v1', '')}${inv.supplier.signatureUrl}` : null}
        />
      </div>
    </div>
  );
}
