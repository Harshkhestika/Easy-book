import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, Eye, FileDown, Plus, Printer, Save, Share2, Trash2 } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import ThermalReceiptModal from '../../components/billing/ThermalReceiptModal.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatBaseConversionPreview, getConversionFactor, getDefaultUnitForMode, getProductUnitOptions } from '../../utils/unitOptions.js';

const STATES = [
  { code: '08', name: 'Rajasthan' },
  { code: '07', name: 'Delhi' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '24', name: 'Gujarat' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '33', name: 'Tamil Nadu' }
];

const DEFAULT_PAYMENT_METHOD = 'UPI';
const makeInvKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `inv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export default function BillingCreatePage() {
  const { user, company, branches } = useAuth();
  const location = useLocation();
  const isWarehouseRoute = location.pathname.startsWith('/warehouse');
  const isOwner = user?.userType === 'OWNER';
  const isWarehouseUser = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isWarehouseRoute
    ? WarehouseLayout
    : isOwner
      ? OwnerLayout
      : isWarehouseUser
        ? WarehouseLayout
        : EmployeeLayout;

  const warehouseBranches = branches.filter((b) => b.branchType === 'WAREHOUSE');
  const selectableBranches = isWarehouseRoute && isOwner && warehouseBranches.length > 0 ? warehouseBranches : branches;

  const [selectedBranchId, setSelectedBranchId] = useState(
    (isWarehouseRoute && isOwner ? warehouseBranches[0]?.id : user?.assignedBranchId) || selectableBranches[0]?.id || ''
  );
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);

  const [customerId, setCustomerId] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(user?.assignedBranch?.stateCode || branches[0]?.stateCode || '08');
  const [isTaxInclusive, setIsTaxInclusive] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(DEFAULT_PAYMENT_METHOD);
  const [amountPaid, setAmountPaid] = useState('');
  const [cashTendered, setCashTendered] = useState('');
  const [deliveryRef, setDeliveryRef] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([{ productId: '', quantity: 1, rate: 0, discount: 0, gstRate: 0 }]);
  const [idempotencyKey, setIdempotencyKey] = useState(makeInvKey);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');
  const [createdInvoice, setCreatedInvoice] = useState(null);
  const [thermalPreviewInv, setThermalPreviewInv] = useState(null);

  useEffect(() => {
    const defaultId = (isWarehouseRoute && isOwner ? warehouseBranches[0]?.id : user?.assignedBranchId) || selectableBranches[0]?.id;
    if (!selectedBranchId && defaultId) {
      setSelectedBranchId(defaultId);
    }
  }, [branches, user, selectedBranchId, isWarehouseRoute, isOwner, warehouseBranches, selectableBranches]);

  const resolveProductRate = (prod, brId) => {
    if (!prod) return 0;
    const inv = (prod.branchInventories || []).find((bi) => bi.branchId === brId);
    return Number(inv?.branchSellingPrice ?? prod.sellingPrice ?? 0);
  };

  useEffect(() => {
    Promise.all([api.get('/products'), api.get('/billing/customers')])
      .then(([pRes, cRes]) => {
        setProducts(pRes.data);
        setCustomers(cRes.data);
        const queryPid = new URLSearchParams(location.search).get('productId');
        if (queryPid) {
          const initialProd = pRes.data.find((p) => p.id === queryPid);
          if (initialProd) {
            const brId = selectedBranchId || user?.assignedBranchId || selectableBranches[0]?.id;
            setItems([{ productId: initialProd.id, quantity: 1, rate: resolveProductRate(initialProd, brId), discount: 0, gstRate: Number(initialProd.gstRate) }]);
          }
        }
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeBranch = branches.find((b) => b.id === selectedBranchId) || user?.assignedBranch || selectableBranches[0];
  const isWarehouse = activeBranch?.branchType === 'WAREHOUSE' || isWarehouseUser || isWarehouseRoute;
  const isIntraState = activeBranch?.stateCode === placeOfSupplyCode;

  const computedRows = items.map((row) => {
    const prod = products.find((p) => p.id === row.productId);
    const qty = Number(row.quantity || 0);
    const rate = Number(row.rate ?? prod?.sellingPrice ?? 0);
    const disc = Number(row.discount || 0);
    const gstRate = Number(row.gstRate ?? prod?.gstRate ?? 0);
    const net = Math.max(0, qty * rate - disc);
    const taxable = isTaxInclusive ? net * (100 / (100 + gstRate)) : net;
    const tax = isTaxInclusive ? net - taxable : taxable * (gstRate / 100);
    return { ...row, prod, taxable, tax, lineTotal: taxable + tax };
  });

  const taxableSum = computedRows.reduce((s, r) => s + r.taxable, 0);
  const taxSum = computedRows.reduce((s, r) => s + r.tax, 0);
  const grandTotal = Math.round(taxableSum + taxSum);
  const effectivePaid = amountPaid !== '' ? Number(amountPaid) : (paymentMethod === 'CREDIT' ? 0 : grandTotal);
  const balanceDue = Math.max(0, grandTotal - effectivePaid);

  const handleSelectCustomer = (id) => {
    setCustomerId(id);
    const c = customers.find((item) => item.id === id);
    if (c) {
      setCustomerName(c.name);
      setCustomerMobile(c.mobile || '');
      setCustomerGstin(c.gstin || '');
      setPlaceOfSupplyCode(c.stateCode);
    }
  };

  const resetFormForNextBill = () => {
    setCustomerId('');
    setCustomerSearch('');
    setProductSearch('');
    setCustomerName('Walk-in Customer');
    setCustomerMobile('');
    setCustomerGstin('');
    setPlaceOfSupplyCode(activeBranch?.stateCode || user?.assignedBranch?.stateCode || '08');
    setIsTaxInclusive(false);
    setPaymentMethod(DEFAULT_PAYMENT_METHOD);
    setAmountPaid('');
    setCashTendered('');
    setDeliveryRef('');
    setNotes('');
    setItems([{ productId: '', quantity: 1, unitSymbol: '', rate: 0, discount: 0, gstRate: 0 }]);
    setIdempotencyKey(makeInvKey());
    setError('');
  };

  const submitInvoice = async (action) => {
    if (submitting) return;
    setError('');
    setSuccessNotice('');

    const validItems = items.filter((it) => it.productId && Number(it.quantity) > 0);
    if (validItems.length === 0) {
      setError('Select at least one product with quantity > 0 before generating an invoice.');
      return;
    }

    setSubmitting(true);
    try {
      const posName = STATES.find((s) => s.code === placeOfSupplyCode)?.name || activeBranch?.state || 'Rajasthan';
      const { data } = await api.post('/billing/invoices', {
        branchId: activeBranch?.id,
        customerId: customerId || undefined,
        customerName,
        customerMobile,
        customerGstin,
        placeOfSupply: posName,
        placeOfSupplyCode,
        isTaxInclusive,
        paymentMethod,
        amountPaid: amountPaid !== '' ? Number(amountPaid) : undefined,
        cashTendered: cashTendered !== '' ? Number(cashTendered) : undefined,
        deliveryRef: deliveryRef.trim() || undefined,
        notes,
        idempotencyKey,
        action,
        items: validItems.map((it) => ({
          productId: it.productId,
          quantity: Number(it.quantity),
          unitSymbol: it.unitSymbol || undefined,
          rate: Number(it.rate),
          discount: Number(it.discount || 0),
          gstRate: Number(it.gstRate)
        }))
      });
      setCreatedInvoice(data);
      setSuccessNotice(
        data.duplicate
          ? `Invoice ${data.invoiceNo} was already recorded (duplicate prevented).`
          : `Invoice ${data.invoiceNo} generated successfully! Form cleared for next bill.`
      );
      resetFormForNextBill();
      api.get('/products').then((pRes) => setProducts(pRes.data)).catch(() => {});
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to create invoice');
    } finally {
      setSubmitting(false);
    }
  };

  const openPdf = async (format, disposition = 'inline') => {
    if (!createdInvoice) return;
    try {
      const width = company?.thermalPaperWidth === 58 ? 58 : 80;
      const res = await api.get(`/billing/invoices/${createdInvoice.id}/pdf`, {
        params: { format, ...(format === 'thermal' ? { paperWidth: width, disposition } : { disposition }) },
        responseType: 'blob'
      });
      const url = URL.createObjectURL(res.data);
      if (disposition === 'attachment') {
        const a = document.createElement('a');
        a.href = url;
        a.download = `${createdInvoice.invoiceNo.replace(/\//g, '-')}${format === 'thermal' ? `-thermal-${width}mm` : ''}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        window.open(url, '_blank');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to generate invoice PDF. Invoice itself remains saved.');
    }
  };

  const printThermalDirect = async () => {
    if (!createdInvoice) return;
    try {
      const width = company?.thermalPaperWidth === 58 ? 58 : 80;
      const res = await api.get(`/billing/invoices/${createdInvoice.id}/pdf`, {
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
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to print thermal receipt. Saved invoice remains available.');
    }
  };

  const shareInvoice = async () => {
    if (!createdInvoice) return;
    const summary = `BillMaster GST Invoice ${createdInvoice.invoiceNo} | Total: Rs.${Number(createdInvoice.grandTotal).toFixed(2)} | Status: ${createdInvoice.status}`;
    if (navigator.share) {
      await navigator.share({ title: `Invoice ${createdInvoice.invoiceNo}`, text: summary }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(summary);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 erp-card p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#101827] text-[#D6B46A] mb-1">
                POS &amp; Invoicing
              </span>
              <h1 className="font-display text-xl font-extrabold text-[#101827] dark:text-white">GST Sales Billing</h1>
              <p className="text-[#64748B] mt-0.5">Branch: <span className="font-mono font-semibold text-[#12B8A6]">{activeBranch?.branchCode} — {activeBranch?.name}</span></p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                {isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input type="checkbox" checked={isTaxInclusive} onChange={(e) => setIsTaxInclusive(e.target.checked)} />
                Tax Inclusive
              </label>
            </div>
          </div>

          {isWarehouse && company?.allowWarehouseDirectSales === false && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
              Direct Warehouse Customer Sales are disabled in Company Settings. Enable "Allow Direct Customer Sales from Warehouses" to confirm warehouse customer invoices.
            </div>
          )}

          {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>}
          {successNotice && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">{successNotice}</div>}

          <div className="grid sm:grid-cols-4 gap-2.5">
            {isOwner && (
              <select
                value={selectedBranchId}
                onChange={(e) => {
                  const newBrId = e.target.value;
                  setSelectedBranchId(newBrId);
                  setItems((prev) =>
                    prev.map((it) => {
                      const p = products.find((item) => item.id === it.productId);
                      return p ? { ...it, rate: resolveProductRate(p, newBrId) } : it;
                    })
                  );
                }}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
              >
                {selectableBranches.map((b) => <option key={b.id} value={b.id}>{b.branchCode} — {b.name}</option>)}
              </select>
            )}
            <input
              placeholder="Search Customer..."
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
            />
            <select value={customerId} onChange={(e) => handleSelectCustomer(e.target.value)} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
              <option value="">Walk-in / New Customer</option>
              {customers
                .filter((c) => !customerSearch.trim() || `${c.customerCode} ${c.name} ${c.mobile || ''}`.toLowerCase().includes(customerSearch.toLowerCase()))
                .map((c) => <option key={c.id} value={c.id}>{c.customerCode} — {c.name}</option>)}
            </select>
            <input placeholder="Customer Name" value={customerName} onChange={(e) => { setCustomerId(''); setCustomerName(e.target.value); }} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
            <input placeholder="Mobile" value={customerMobile} onChange={(e) => setCustomerMobile(e.target.value)} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
            <input placeholder="Customer GSTIN (Optional)" value={customerGstin} onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] uppercase" />
            <select value={placeOfSupplyCode} onChange={(e) => setPlaceOfSupplyCode(e.target.value)} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
              {STATES.map((s) => <option key={s.code} value={s.code}>POS: {s.name} ({s.code})</option>)}
            </select>
          </div>

          {/* Line Items */}
          {products.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-[#F7F8FA] border border-slate-200 text-slate-500">
              No products available for billing in this branch. Add products and stock first.
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600">Invoice Line Items</span>
                <input
                  placeholder="Filter products..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  className="w-48 h-8 px-2.5 rounded-lg border border-slate-200 bg-[#F7F8FA] text-[11px]"
                />
              </div>
              {computedRows.map((row, idx) => {
                const unitOpts = getProductUnitOptions(row.prod);
                const selectedUnit = row.unitSymbol || row.prod?.unitSymbol || 'PCS';
                return (
                <div key={idx} className="p-2.5 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-1">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={row.productId}
                      onChange={(e) => {
                        const p = products.find((item) => item.id === e.target.value);
                        const defUnit = p ? getDefaultUnitForMode(p, 'SALES') : '';
                        const factor = p ? getConversionFactor(p, defUnit) : 1;
                        const baseRate = p ? resolveProductRate(p, activeBranch?.id) : 0;
                        setItems(items.map((it, i) => i === idx ? {
                          ...it,
                          productId: e.target.value,
                          unitSymbol: defUnit,
                          rate: Number((baseRate * factor).toFixed(2)),
                          gstRate: p ? Number(p.gstRate) : 0
                        } : it));
                      }}
                      className="col-span-4 h-9 px-2 rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="">-- Select Product --</option>
                      {products
                        .filter((p) => !productSearch.trim() || `${p.name} ${p.sku}`.toLowerCase().includes(productSearch.toLowerCase()) || p.id === row.productId)
                        .map((p) => {
                          const brInv = (p.branchInventories || []).find((bi) => bi.branchId === activeBranch?.id);
                          return <option key={p.id} value={p.id}>{p.name} (Stock: {brInv ? Number(brInv.quantity) : 0} {p.unitSymbol})</option>;
                        })}
                    </select>
                    <input type="number" step="0.001" min="0.001" value={row.quantity} onChange={(e) => setItems(items.map((it, i) => i === idx ? { ...it, quantity: e.target.value } : it))} className="col-span-1 h-9 px-2 rounded-lg border border-slate-200 bg-white" placeholder="Qty" />
                    <select
                      value={selectedUnit}
                      disabled={!row.prod}
                      onChange={(e) => {
                        const newUnit = e.target.value;
                        const p = row.prod;
                        const factor = getConversionFactor(p, newUnit);
                        const baseRate = p ? resolveProductRate(p, activeBranch?.id) : 0;
                        setItems(items.map((it, i) => i === idx ? {
                          ...it,
                          unitSymbol: newUnit,
                          rate: Number((baseRate * factor).toFixed(2))
                        } : it));
                      }}
                      className="col-span-2 h-9 px-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-50"
                    >
                      {unitOpts.length ? unitOpts.map((u) => <option key={u.unitSymbol} value={u.unitSymbol}>{u.unitSymbol}</option>) : <option value="PCS">PCS</option>}
                    </select>
                    <input type="number" step="0.01" value={row.rate} onChange={(e) => setItems(items.map((it, i) => i === idx ? { ...it, rate: e.target.value } : it))} className="col-span-2 h-9 px-2 rounded-lg border border-slate-200 bg-white" placeholder="Rate" />
                    <input type="number" step="0.01" min="0" value={row.discount} onChange={(e) => setItems(items.map((it, i) => i === idx ? { ...it, discount: e.target.value } : it))} className="col-span-1 h-9 px-1.5 rounded-lg border border-slate-200 bg-white" placeholder="Disc" title="Discount (₹)" />
                    <div className="col-span-1 text-right font-bold">₹{row.lineTotal.toFixed(0)}</div>
                    <button type="button" disabled={items.length === 1} onClick={() => setItems(items.filter((_, i) => i !== idx))} className="col-span-1 flex justify-center text-rose-500 disabled:opacity-30">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {row.prod && (
                    <div className="text-[11px] text-slate-500 pl-1">
                      Stock Deducted: <span className="font-mono font-semibold text-[#12B8A6]">{formatBaseConversionPreview(row.prod, row.quantity, selectedUnit)}</span>
                    </div>
                  )}
                </div>
                );
              })}
              <button
                type="button"
                onClick={() => setItems([...items, { productId: '', quantity: 1, rate: 0, discount: 0, gstRate: 0 }])}
                className="inline-flex items-center gap-1 text-[#12B8A6] hover:text-[#0e9f90] font-semibold"
              >
                <Plus className="w-4 h-4" /> Add Line Item
              </button>
            </div>
          )}

          <input placeholder="Invoice Notes / Terms" value={notes} onChange={(e) => setNotes(e.target.value)} className="erp-input" />
        </div>

        {/* Summary & Actions */}
        <div className="lg:col-span-4 erp-card p-6 flex flex-col justify-between space-y-5 text-xs">
          <div className="space-y-3">
            <h2 className="font-display font-bold text-base text-[#101827] dark:text-white">Invoice Summary</h2>
            <div className="flex justify-between"><span>Taxable Value</span><span className="font-mono">₹{taxableSum.toFixed(2)}</span></div>
            {isIntraState ? (
              <>
                <div className="flex justify-between text-[#64748B]"><span>CGST</span><span className="font-mono">₹{(taxSum / 2).toFixed(2)}</span></div>
                <div className="flex justify-between text-[#64748B]"><span>SGST</span><span className="font-mono">₹{(taxSum / 2).toFixed(2)}</span></div>
              </>
            ) : (
              <div className="flex justify-between text-[#64748B]"><span>IGST</span><span className="font-mono">₹{taxSum.toFixed(2)}</span></div>
            )}
            <div className="pt-3 border-t border-slate-200 flex justify-between text-lg font-bold">
              <span>Grand Total</span>
              <span className="text-[#12B8A6] font-mono">₹{grandTotal.toLocaleString('en-IN')}</span>
            </div>

            <div className="pt-2 space-y-2.5">
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="erp-input">
                {['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <input type="number" step="0.01" placeholder={`Amount Paid (Default ₹${paymentMethod === 'CREDIT' ? 0 : grandTotal})`} value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} className="erp-input" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" step="0.01" placeholder="Cash Tendered (Opt.)" value={cashTendered} onChange={(e) => setCashTendered(e.target.value)} className="erp-input" />
                <input placeholder="DR Ref (Optional)" value={deliveryRef} onChange={(e) => setDeliveryRef(e.target.value)} className="erp-input" />
              </div>
              <div className="flex justify-between text-[#64748B]">
                <span>Balance Due</span>
                <span className="font-mono font-bold text-amber-600">₹{balanceDue.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <button disabled={submitting || !computedRows.some((r) => r.productId && Number(r.quantity) > 0)} onClick={() => submitInvoice('CONFIRM')} className="erp-btn-primary w-full h-11 disabled:opacity-60">
              <CheckCircle2 className="w-4 h-4" /> {submitting ? 'Processing...' : 'Confirm GST Invoice'}
            </button>
            <button disabled={submitting || !computedRows.some((r) => r.productId && Number(r.quantity) > 0)} onClick={() => submitInvoice('DRAFT')} className="erp-btn-secondary w-full h-10 disabled:opacity-60">
              <Save className="w-4 h-4" /> Save as Draft
            </button>
          </div>

          {createdInvoice && (
            <div className="p-4 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 space-y-2.5">
              <div className="font-bold text-[#0e9384]">
                {createdInvoice.status === 'DRAFT' ? 'Draft Saved:' : 'Invoice Confirmed:'} {createdInvoice.invoiceNo}
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => openPdf('a4')} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-white font-semibold inline-flex items-center gap-1">
                  <FileDown className="w-3.5 h-3.5" /> A4 PDF
                </button>
                <button onClick={() => openPdf('pattern')} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold inline-flex items-center gap-1">
                  <FileDown className="w-3.5 h-3.5" /> Pattern Invoice
                </button>
                <button onClick={() => setThermalPreviewInv(createdInvoice)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[#101827] font-semibold inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" /> Preview Thermal
                </button>
                <button onClick={() => openPdf('thermal', 'attachment')} className="px-3 py-1.5 rounded-lg bg-[#101827] text-white font-semibold inline-flex items-center gap-1">
                  <FileDown className="w-3.5 h-3.5" /> Download Thermal PDF
                </button>
                <button onClick={printThermalDirect} className="px-3 py-1.5 rounded-lg bg-slate-700 text-white font-semibold inline-flex items-center gap-1">
                  <Printer className="w-3.5 h-3.5" /> Print Thermal
                </button>
                <button onClick={shareInvoice} className="px-3 py-1.5 rounded-lg border border-emerald-300 text-emerald-800 font-semibold inline-flex items-center gap-1">
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <ThermalReceiptModal invoice={thermalPreviewInv} onClose={() => setThermalPreviewInv(null)} />
    </Layout>
  );
}
