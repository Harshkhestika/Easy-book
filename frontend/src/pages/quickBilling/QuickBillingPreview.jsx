import React, { useEffect, useState } from 'react';
import { fetchQbAssetBlobUrl } from '../../services/quickBillingApi.js';
import { numberToIndianWordsClient } from './quickBillingCalc.js';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function QuickBillingPreview({
  business,
  settings,
  layout = 'A4',
  orientation = 'LANDSCAPE',
  copyType = 'ORIGINAL',
  invoiceNo = 'AUTO-NEXT',
  invoiceDate,
  dueDate,
  supplyDate,
  invoiceType = 'TAX_INVOICE',
  invoiceStatus = 'ISSUED',
  placeOfSupply,
  placeOfSupplyCode,
  reverseCharge = false,
  transportMode = '',
  vehicleNumber = '',
  customer = {},
  consignee = null,
  calc,
  paymentMethod,
  termsAndConditions,
  logoOverrideUrl = null,
  signatureOverrideUrl = null
}) {
  const [logoUrl, setLogoUrl] = useState(logoOverrideUrl);
  const [sigUrl, setSigUrl] = useState(signatureOverrideUrl);

  useEffect(() => {
    let mounted = true;
    let lUrl = null; let sUrl = null;
    if (!logoOverrideUrl && business?.id && business?.hasLogo) {
      fetchQbAssetBlobUrl(business.id, 'logo').then((u) => { lUrl = u; if (mounted) setLogoUrl(u); }).catch(() => {});
    } else {
      setLogoUrl(logoOverrideUrl || null);
    }
    if (!signatureOverrideUrl && business?.id && business?.hasSignature) {
      fetchQbAssetBlobUrl(business.id, 'signature').then((u) => { sUrl = u; if (mounted) setSigUrl(u); }).catch(() => {});
    } else {
      setSigUrl(signatureOverrideUrl || null);
    }
    return () => {
      mounted = false;
      if (lUrl) URL.revokeObjectURL(lUrl);
      if (sUrl) URL.revokeObjectURL(sUrl);
    };
  }, [business?.id, business?.hasLogo, business?.hasSignature, logoOverrideUrl, signatureOverrideUrl]);

  const invTitle = invoiceType === 'BILL_OF_SUPPLY'
    ? 'BILL OF SUPPLY'
    : invoiceType === 'ESTIMATE'
      ? 'ESTIMATE'
      : invoiceType === 'PROFORMA'
        ? 'PROFORMA INVOICE'
        : invoiceType === 'DELIVERY_CHALLAN'
          ? 'Delivery Challan'
          : invoiceType === 'CREDIT_NOTE'
            ? 'Credit Note'
            : 'Tax Invoice';

  if (layout === 'THERMAL_58' || layout === 'THERMAL_80') {
    const is58 = layout === 'THERMAL_58';
    return (
      <div className="flex justify-center py-2">
        <div
          className={`bg-white text-black border border-slate-300 shadow-sm font-mono p-3 relative ${
            is58 ? 'w-[245px] text-[10px]' : 'w-[320px] text-[11px]'
          }`}
        >
          {invoiceStatus === 'CANCELLED' && (
            <div className="text-center font-bold text-rose-700 border border-rose-500 py-0.5 mb-1.5">
              *** CANCELLED INVOICE ***
            </div>
          )}
          <div className="text-center border-b border-dashed border-black pb-2">
            <div className="font-bold text-xs uppercase">{business?.businessName || 'Your Business Name'}</div>
            {(business?.address || business?.city) && (
              <div className="text-[9px] leading-tight mt-0.5">
                {[business.address, business.city, business.state, business.pinCode].filter(Boolean).join(', ')}
              </div>
            )}
            {business?.mobile && <div className="text-[9px]">Ph: {business.mobile}</div>}
            {business?.gstin && <div className="text-[9px]">GSTIN: {business.gstin}</div>}
            <div className="font-bold text-[11px] mt-1">{invTitle.toUpperCase()}</div>
          </div>

          <div className="py-1.5 border-b border-dashed border-black space-y-0.5 text-[9.5px]">
            <div className="flex justify-between">
              <span>Bill: {invoiceNo || 'AUTO'}</span>
              <span>{invoiceDate || new Date().toISOString().slice(0, 10)}</span>
            </div>
            <div>Cust: <strong>{customer.name || 'Walk-in Customer'}</strong></div>
            {paymentMethod && <div>Mode: {paymentMethod}</div>}
          </div>

          <div className="py-1.5 border-b border-dashed border-black">
            <div className="flex font-bold border-b border-dashed border-black pb-1 mb-1">
              <span className="flex-1">Item</span>
              <span className="w-10 text-center">Qty</span>
              <span className="w-16 text-right">Amt</span>
            </div>
            {calc.items.map((it, i) => (
              <div key={i} className="flex py-0.5 items-start">
                <span className="flex-1 pr-1 break-words">
                  {it.productName || 'Item'}{Number(it.gstRate) > 0 ? ` (${it.gstRate}%)` : ''}
                </span>
                <span className="w-10 text-center">{Number(it.quantity || 0)}{it.unit}</span>
                <span className="w-16 text-right">{fmt(it.lineTotal)}</span>
              </div>
            ))}
          </div>

          <div className="py-1.5 space-y-0.5 border-b border-dashed border-black">
            <div className="flex justify-between"><span>Subtotal</span><span>{fmt(calc.subtotalGross)}</span></div>
            {calc.totalDiscount > 0 && <div className="flex justify-between"><span>(-) Discount</span><span>{fmt(calc.totalDiscount)}</span></div>}
            {calc.cgstTotal > 0 && (
              <>
                <div className="flex justify-between"><span>CGST</span><span>{fmt(calc.cgstTotal)}</span></div>
                <div className="flex justify-between"><span>SGST</span><span>{fmt(calc.sgstTotal)}</span></div>
              </>
            )}
            {calc.igstTotal > 0 && <div className="flex justify-between"><span>IGST</span><span>{fmt(calc.igstTotal)}</span></div>}
            {calc.otherChargesTotal > 0 && <div className="flex justify-between"><span>Charges</span><span>{fmt(calc.otherChargesTotal)}</span></div>}
            {calc.roundOff !== 0 && <div className="flex justify-between"><span>Round Off</span><span>{fmt(calc.roundOff)}</span></div>}
          </div>

          <div className="py-1.5 font-bold text-xs flex justify-between border-b border-dashed border-black">
            <span>TOTAL</span>
            <span>₹{fmt(calc.grandTotal)}</span>
          </div>
          <div className="pt-1 text-[9.5px] space-y-0.5">
            <div className="flex justify-between"><span>Paid</span><span>₹{fmt(calc.paidAmount)}</span></div>
            {calc.balanceDue > 0 && <div className="flex justify-between font-bold"><span>Balance</span><span>₹{fmt(calc.balanceDue)}</span></div>}
            <div className="text-center pt-2 text-[9px] font-semibold">
              Thank you Visiting {business?.businessName || 'Our Shop'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // EXACT BORDERED INDIAN GST TAX INVOICE FORMAT (MATCHES UPLOADED REFERENCE)
  // ============================================================================
  const cons = consignee && !consignee.sameAsBilling ? consignee : customer;
  const activeCopy = String(copyType || 'ORIGINAL').toUpperCase();
  const copyRows = [
    { key: 'ORIGINAL', label: 'Original for Recipient' },
    { key: 'DUPLICATE', label: 'Duplicate for Transporter' },
    { key: 'TRIPLICATE', label: 'Triplicate for Supplier' },
    { key: 'EXTRA', label: 'Extra Copy' }
  ];

  const extraChargeRows = [
    { label: 'Freight Charges', val: Number(calc.freightCharge || 0) },
    { label: 'Insurance Charges', val: Number(calc.insuranceCharge || 0) },
    { label: 'Packing and Forwarding Charges', val: Number(calc.packingForwardingCharge || 0) },
    ...(Number(calc.deliveryCharge || 0) + Number(calc.transportCharge || 0) > 0
      ? [{ label: 'Delivery / Transport Charges', val: Number(calc.deliveryCharge || 0) + Number(calc.transportCharge || 0) }]
      : []),
    ...(Number(calc.packagingCharge || 0) + Number(calc.otherCharge || 0) > 0
      ? [{ label: 'Other Charges', val: Number(calc.packagingCharge || 0) + Number(calc.otherCharge || 0) }]
      : [])
  ];

  const totalQty = calc.totalQuantity ?? calc.items.reduce((s, it) => s + Number(it.quantity || 0), 0);

  return (
    <div className={`bg-white text-[#0F172A] border border-slate-400 shadow-sm relative overflow-hidden ${layout === 'COMPACT' ? 'text-[9.5px]' : 'text-[10.5px]'}`}>
      {invoiceStatus === 'CANCELLED' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="text-4xl sm:text-5xl font-black tracking-widest text-rose-600/20 border-4 border-rose-600/20 px-6 py-2 -rotate-12 select-none">
            CANCELLED
          </div>
        </div>
      )}

      {/* A. Header Table: Logo | Business Info | Copy Type */}
      <div className="grid grid-cols-12 border-b border-slate-400">
        <div className="col-span-3 border-r border-slate-400 p-2 flex items-center justify-center min-h-[74px]">
          {logoUrl ? (
            <img src={logoUrl} alt="Company Logo" className="max-h-14 max-w-full object-contain" />
          ) : (
            <span className="text-[10px] font-bold text-slate-400 text-center">Company Logo</span>
          )}
        </div>
        <div className="col-span-5 border-r border-slate-400 p-2 text-center flex flex-col justify-center">
          <div className="font-extrabold text-sm uppercase tracking-wide text-[#101827]">
            {business?.businessName || 'YOUR BUSINESS NAME'}
          </div>
          <div className="text-[9.5px] text-[#1E293B] leading-snug">
            {[business?.address, business?.city, business?.state, business?.pinCode ? `PIN: ${business.pinCode}` : ''].filter(Boolean).join(', ')}
          </div>
          {business?.mobile && <div className="text-[9.5px]">Tel: {business.mobile}</div>}
          <div className="text-[9.5px] font-bold">
            {business?.gstin ? `GSTIN: ${business.gstin}` : `GST Status: ${business?.gstStatus || 'UNREGISTERED'}`}
          </div>
        </div>
        <div className="col-span-4 flex flex-col">
          {copyRows.map((cr, idx) => {
            const sel = activeCopy === cr.key;
            return (
              <div key={cr.key} className={`flex-1 flex items-center text-[9px] ${idx < 3 ? 'border-b border-slate-400' : ''}`}>
                <div className={`flex-1 px-1.5 text-center truncate ${sel ? 'font-bold text-[#0F172A]' : 'text-[#475569]'}`}>
                  {cr.label}
                </div>
                <div className={`w-5 h-full border-l border-slate-400 ${sel ? 'bg-[#0F172A]' : 'bg-white'}`} />
              </div>
            );
          })}
        </div>
      </div>

      {/* B. Tax Invoice Heading */}
      <div className="bg-slate-200 border-b border-slate-400 py-1 text-center font-extrabold text-sm tracking-wide">
        {invTitle}
      </div>
      <div className="bg-slate-100 border-b border-slate-400 py-0.5 text-center text-[9px] font-semibold">
        {invoiceType === 'TAX_INVOICE' ? '(See rule 7, for a tax invoice referred to in section 31)' : `(${invoiceType.replace(/_/g, ' ')})`}
      </div>

      {/* C. Two-Column Invoice Info Table */}
      <div className="grid grid-cols-2 border-b border-slate-400 text-[9.5px]">
        <div className="border-r border-slate-400 divide-y divide-slate-300">
          <div className="px-2 py-1"><span className="font-bold">Invoice No:</span> {invoiceNo || 'AUTO'}</div>
          <div className="px-2 py-1"><span className="font-bold">Invoice Date:</span> {invoiceDate || new Date().toISOString().slice(0, 10)}</div>
          <div className="px-2 py-1"><span className="font-bold">Reverse Charge (Y/N):</span> {reverseCharge ? 'Yes' : 'No'}</div>
          <div className="px-2 py-1 flex justify-between">
            <span><span className="font-bold">State:</span> {business?.state || '-'}</span>
            <span><span className="font-bold">Code:</span> {business?.stateCode || '-'}</span>
          </div>
        </div>
        <div className="divide-y divide-slate-300">
          <div className="px-2 py-1"><span className="font-bold">Transport Mode:</span> {transportMode || '-'}</div>
          <div className="px-2 py-1"><span className="font-bold">Vehicle Number:</span> {vehicleNumber || '-'}</div>
          <div className="px-2 py-1"><span className="font-bold">Date of Supply:</span> {supplyDate || invoiceDate || '-'}</div>
          <div className="px-2 py-1"><span className="font-bold">Place of Supply:</span> {placeOfSupply || business?.state || '-'} ({placeOfSupplyCode || business?.stateCode || '-'})</div>
        </div>
      </div>

      {/* D. Detail of Receiver & Detail of Consignee */}
      <div className="grid grid-cols-2 border-b border-slate-400 text-[9.5px]">
        <div className="border-r border-slate-400">
          <div className="bg-slate-200 border-b border-slate-400 px-2 py-0.5 font-bold text-center">Detail of Receiver (Billed To)</div>
          <div className="divide-y divide-slate-300">
            <div className="px-2 py-1"><span className="font-bold">Name:</span> {customer.name || 'Customer Name'}</div>
            <div className="px-2 py-1 truncate"><span className="font-bold">Address:</span> {[customer.billingAddress, customer.city, customer.pinCode].filter(Boolean).join(', ') || '-'}{customer.mobile ? ` | ${customer.mobile}` : ''}</div>
            <div className="px-2 py-1"><span className="font-bold">GSTIN:</span> {customer.gstin || 'Unregistered'}</div>
            <div className="px-2 py-1 flex justify-between">
              <span><span className="font-bold">State:</span> {customer.state || '-'}</span>
              <span><span className="font-bold">Code:</span> {customer.stateCode || '-'}</span>
            </div>
          </div>
        </div>
        <div>
          <div className="bg-slate-200 border-b border-slate-400 px-2 py-0.5 font-bold text-center">Detail of Consignee (Shipped To)</div>
          <div className="divide-y divide-slate-300">
            <div className="px-2 py-1"><span className="font-bold">Name:</span> {cons.name || customer.name || 'Consignee Name'}</div>
            <div className="px-2 py-1 truncate"><span className="font-bold">Address:</span> {[cons.shippingAddress || customer.billingAddress, cons.city, cons.pinCode].filter(Boolean).join(', ') || '-'}</div>
            <div className="px-2 py-1"><span className="font-bold">GSTIN:</span> {cons.gstin || customer.gstin || 'Unregistered'}</div>
            <div className="px-2 py-1 flex justify-between">
              <span><span className="font-bold">State:</span> {cons.state || customer.state || '-'}</span>
              <span><span className="font-bold">Code:</span> {cons.stateCode || customer.stateCode || '-'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* E. 16-Column Main Product Table + Additional Charges + Total Row */}
      <div className="overflow-x-auto border-b border-slate-400">
        <table className="w-full border-collapse text-[8.5px]">
          <thead>
            <tr className="bg-slate-200 font-bold text-center">
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">S.No</th>
              <th rowSpan={2} className="border border-slate-400 px-1.5 py-1 min-w-[110px] text-left">Product Description</th>
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">HSN</th>
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">UOM</th>
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">Qty</th>
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">Rate</th>
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">Amount</th>
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">Disc</th>
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">Taxable</th>
              <th colSpan={2} className="border border-slate-400 px-1 py-0.5">CGST</th>
              <th colSpan={2} className="border border-slate-400 px-1 py-0.5">SGST</th>
              <th colSpan={2} className="border border-slate-400 px-1 py-0.5">IGST</th>
              <th rowSpan={2} className="border border-slate-400 px-1 py-1">Total</th>
            </tr>
            <tr className="bg-slate-100 font-bold text-center">
              <th className="border border-slate-400 px-1 py-0.5">Rate</th>
              <th className="border border-slate-400 px-1 py-0.5">Amt</th>
              <th className="border border-slate-400 px-1 py-0.5">Rate</th>
              <th className="border border-slate-400 px-1 py-0.5">Amt</th>
              <th className="border border-slate-400 px-1 py-0.5">Rate</th>
              <th className="border border-slate-400 px-1 py-0.5">Amt</th>
            </tr>
          </thead>
          <tbody>
            {calc.items.map((it, idx) => {
              const gross = Number(it.grossAmount ?? (Number(it.quantity || 0) * Number(it.unitPrice || 0)));
              const disc = Number(it.discountAmount ?? it.itemDisc ?? 0) + Number(it.allocatedInvDiscount || 0);
              return (
                <tr key={idx}>
                  <td className="border border-slate-300 px-1 py-1 text-center">{idx + 1}</td>
                  <td className="border border-slate-300 px-1.5 py-1 font-semibold">{it.productName || 'Product'}</td>
                  <td className="border border-slate-300 px-1 py-1 text-center font-mono">{it.hsnSac || '-'}</td>
                  <td className="border border-slate-300 px-1 py-1 text-center">{it.unit}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{Number(it.quantity || 0)}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{fmt(it.unitPrice)}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{fmt(gross)}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{disc > 0 ? fmt(disc) : '-'}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{fmt(it.taxableAmount)}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{Number(it.cgstRate) > 0 ? `${it.cgstRate}%` : ''}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{Number(it.cgstAmount) > 0 ? fmt(it.cgstAmount) : ''}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{Number(it.sgstRate) > 0 ? `${it.sgstRate}%` : ''}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{Number(it.sgstAmount) > 0 ? fmt(it.sgstAmount) : ''}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{Number(it.igstRate) > 0 ? `${it.igstRate}%` : ''}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right">{Number(it.igstAmount) > 0 ? fmt(it.igstAmount) : ''}</td>
                  <td className="border border-slate-300 px-1 py-1 text-right font-bold">{fmt(it.lineTotal)}</td>
                </tr>
              );
            })}

            {extraChargeRows.map((er) => (
              <tr key={er.label} className="bg-slate-50">
                <td colSpan={6} className="border border-slate-300 px-1.5 py-0.5 font-bold bg-slate-100">{er.label}</td>
                <td className="border border-slate-300 px-1 py-0.5 text-right">{fmt(er.val)}</td>
                <td className="border border-slate-300 px-1 py-0.5 text-right" />
                <td className="border border-slate-300 px-1 py-0.5 text-right">{fmt(er.val)}</td>
                <td colSpan={6} className="border border-slate-300 px-1 py-0.5 text-right text-slate-500">
                  {Number(calc.additionalChargesTaxRate || 0) > 0 && er.val > 0 ? `Tax @ ${calc.additionalChargesTaxRate}%` : ''}
                </td>
                <td className="border border-slate-300 px-1 py-0.5 text-right">{fmt(er.val)}</td>
              </tr>
            ))}

            <tr className="bg-slate-200 font-extrabold">
              <td colSpan={4} className="border border-slate-400 px-1.5 py-1 text-center">Total</td>
              <td className="border border-slate-400 px-1 py-1 text-right">{totalQty}</td>
              <td className="border border-slate-400 px-1 py-1" />
              <td className="border border-slate-400 px-1 py-1 text-right">{fmt(Number(calc.subtotalGross) + Number(calc.otherChargesTotal || 0))}</td>
              <td className="border border-slate-400 px-1 py-1 text-right">{fmt(calc.totalDiscount)}</td>
              <td className="border border-slate-400 px-1 py-1 text-right">{fmt(Number(calc.taxableTotal) + Number(calc.otherChargesTotal || 0))}</td>
              <td className="border border-slate-400 px-1 py-1" />
              <td className="border border-slate-400 px-1 py-1 text-right">{fmt(calc.cgstTotal)}</td>
              <td className="border border-slate-400 px-1 py-1" />
              <td className="border border-slate-400 px-1 py-1 text-right">{fmt(calc.sgstTotal)}</td>
              <td className="border border-slate-400 px-1 py-1" />
              <td className="border border-slate-400 px-1 py-1 text-right">{fmt(calc.igstTotal)}</td>
              <td className="border border-slate-400 px-1 py-1 text-right">₹{fmt(calc.grandTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* H. Tax & Amount Summary */}
      <div className="grid grid-cols-12 border-b border-slate-400 text-[9.5px]">
        <div className="col-span-7 border-r border-slate-400 flex flex-col justify-between">
          <div>
            <div className="bg-slate-200 border-b border-slate-400 px-2 py-0.5 font-bold text-center">Total Invoice Amount in Words</div>
            <div className="p-2 font-bold text-[#101827]">{numberToIndianWordsClient(calc.grandTotal)}</div>
          </div>
          <div className="px-2 py-1.5 text-[9px] text-[#475569] border-t border-slate-200">
            Payment Mode: <strong>{paymentMethod || 'CASH'}</strong> • Paid: <strong>₹{fmt(calc.paidAmount)}</strong> • Balance Due: <strong>₹{fmt(calc.balanceDue)}</strong>
          </div>
        </div>
        <div className="col-span-5 divide-y divide-slate-300">
          <div className="flex justify-between px-2 py-0.5"><span className="font-bold">Total Amount before Tax</span><span>₹{fmt(Number(calc.taxableTotal) + Number(calc.otherChargesTotal || 0))}</span></div>
          <div className="flex justify-between px-2 py-0.5"><span>Add: CGST</span><span>{calc.cgstTotal > 0 ? `₹${fmt(calc.cgstTotal)}` : '-'}</span></div>
          <div className="flex justify-between px-2 py-0.5"><span>Add: SGST</span><span>{calc.sgstTotal > 0 ? `₹${fmt(calc.sgstTotal)}` : '-'}</span></div>
          <div className="flex justify-between px-2 py-0.5"><span>Add: IGST</span><span>{calc.igstTotal > 0 ? `₹${fmt(calc.igstTotal)}` : '-'}</span></div>
          <div className="flex justify-between px-2 py-0.5 font-bold"><span>Total Tax Amount</span><span>₹{fmt(calc.taxTotal)}</span></div>
          <div className="flex justify-between px-2 py-0.5"><span>Round Off</span><span>₹{fmt(calc.roundOff)}</span></div>
          <div className="flex justify-between px-2 py-1 bg-slate-200 font-extrabold text-[10.5px]"><span>Total Amount After Tax</span><span>₹{fmt(calc.grandTotal)}</span></div>
          <div className="flex justify-between px-2 py-0.5"><span>GST on Reverse Charge</span><span>₹{reverseCharge ? fmt(calc.taxTotal) : '0.00'}</span></div>
        </div>
      </div>

      {/* I. Bank Details & Authorized Signature */}
      <div className="grid grid-cols-12 text-[9px]">
        <div className="col-span-7 border-r border-slate-400">
          <div className="bg-slate-200 border-b border-slate-400 px-2 py-0.5 font-bold">Bank Details &amp; Terms</div>
          <div className="p-2 space-y-0.5">
            <div><span className="font-bold">Bank Name:</span> {settings?.bankName || '-'}</div>
            <div><span className="font-bold">Bank A/C:</span> {settings?.bankAccountNo || '-'} | <span className="font-bold">IFSC:</span> {settings?.bankIfsc || '-'}</div>
            {settings?.upiId && <div><span className="font-bold">UPI ID:</span> {settings.upiId}</div>}
            <div><span className="font-bold">Terms &amp; Conditions:</span> {termsAndConditions || 'Goods once sold will not be taken back.'}</div>
          </div>
        </div>
        <div className="col-span-5 p-2 flex flex-col justify-between text-center min-h-[78px]">
          <div className="text-[8px] text-[#475569]">Certified that the particulars given above are true and correct.</div>
          <div className="font-bold text-[10px]">For {business?.businessName || 'Business'}</div>
          {sigUrl && <img src={sigUrl} alt="Signature" className="h-8 mx-auto object-contain my-1" />}
          <div className="font-bold text-[9px] border-t border-slate-300 pt-0.5">Authorised Signatory</div>
        </div>
      </div>

      <div className="border-t border-slate-400 bg-slate-50 px-2 py-1 text-center text-[8.5px] text-[#475569]">
        Regd / Head Office: {business?.headOfficeAddress || [business?.address, business?.city, business?.state, business?.pinCode].filter(Boolean).join(', ') || '-'}
        {business?.cinNo ? ` | CIN: ${business.cinNo}` : ''}
      </div>
    </div>
  );
}
