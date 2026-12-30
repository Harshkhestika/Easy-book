import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Plus, RotateCcw, Send, Trash2, Upload, X } from 'lucide-react';
import { api } from '../../services/api.js';
import { formatBaseConversionPreview, getDefaultUnitForMode, getProductUnitOptions } from '../../utils/unitOptions.js';

const newKey = (p = 'ext') =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const EMPTY_DEST = {
  destinationName: '',
  companyName: '',
  contactPerson: '',
  mobile: '',
  email: '',
  address: '',
  city: '',
  state: '',
  pinCode: '',
  gstin: '',
  destinationType: 'CUSTOMER'
};

export function ExternalDispatchModal({ open, onClose, onSuccess, warehouses, products }) {
  const [destinations, setDestinations] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [whInventory, setWhInventory] = useState([]);

  const [warehouseId, setWarehouseId] = useState('');
  const [dispatchPurpose, setDispatchPurpose] = useState('CUSTOMER_SALE');
  const [linkedInvoiceId, setLinkedInvoiceId] = useState('');
  const [destMode, setDestMode] = useState('MANUAL'); // SAVED | MANUAL
  const [externalDestinationId, setExternalDestinationId] = useState('');
  const [manualDest, setManualDest] = useState(EMPTY_DEST);
  const [saveToDirectory, setSaveToDirectory] = useState(true);

  const [vehicleType, setVehicleType] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverMobile, setDriverMobile] = useState('');
  const [transportCompany, setTransportCompany] = useState('');
  const [lrNumber, setLrNumber] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [transportCharges, setTransportCharges] = useState('0');
  const [otherCharges, setOtherCharges] = useState('0');
  const [remarks, setRemarks] = useState('');
  const [challanFile, setChallanFile] = useState(null);
  const [items, setItems] = useState([{ productId: '', dispatchedQty: 1, unitSymbol: '', batchNumber: '' }]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => newKey('ext'));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setIdempotencyKey(newKey('ext'));
    if (warehouses[0] && !warehouseId) setWarehouseId(warehouses[0].id);
    Promise.all([
      api.get('/warehouse/destinations', { params: { activeOnly: 'true' } }),
      api.get('/inventory'),
      api.get('/billing/invoices').catch(() => ({ data: [] }))
    ]).then(([dRes, invRes, invcRes]) => {
      setDestinations(dRes.data || []);
      const rawInv = Array.isArray(invRes.data) ? invRes.data : (invRes.data?.items || []);
      setWhInventory(rawInv);
      setInvoices(Array.isArray(invcRes.data) ? invcRes.data : (invcRes.data?.invoices || []));
    }).catch(() => {});
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const stockForProduct = (pid) => {
    const row = whInventory.find((i) => i.branchId === warehouseId && i.productId === pid);
    return Number(row?.quantity || 0);
  };

  const handleSubmit = async (action) => {
    setError('');
    const validItems = items.filter((it) => it.productId && Number(it.dispatchedQty) > 0);
    if (!warehouseId) return setError('Select a source warehouse.');
    if (!validItems.length) return setError('Add at least one product with quantity > 0.');
    if (destMode === 'SAVED' && !externalDestinationId) return setError('Select a saved external destination.');
    if (destMode === 'MANUAL' && (!manualDest.destinationName || !manualDest.mobile || !manualDest.address || !manualDest.city || !manualDest.state || !manualDest.pinCode)) {
      return setError('Fill destination name, mobile, address, city, state, and PIN code.');
    }
    if (dispatchPurpose === 'AGAINST_INVOICE' && !linkedInvoiceId) {
      return setError('Select a linked sales invoice when purpose is Against Invoice.');
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('warehouseId', warehouseId);
      fd.append('action', action);
      fd.append('dispatchPurpose', dispatchPurpose);
      if (linkedInvoiceId) fd.append('linkedInvoiceId', linkedInvoiceId);
      if (destMode === 'SAVED') {
        fd.append('externalDestinationId', externalDestinationId);
      } else {
        fd.append('externalDestination', JSON.stringify(manualDest));
        fd.append('saveToDirectory', String(saveToDirectory));
      }
      if (vehicleType) fd.append('vehicleType', vehicleType);
      if (vehicleNumber) fd.append('vehicleNumber', vehicleNumber);
      if (driverName) fd.append('driverName', driverName);
      if (driverMobile) fd.append('driverMobile', driverMobile);
      if (transportCompany) fd.append('transportCompany', transportCompany);
      if (lrNumber) fd.append('lrNumber', lrNumber);
      if (expectedDeliveryDate) fd.append('expectedDeliveryDate', new Date(`${expectedDeliveryDate}T00:00:00.000Z`).toISOString());
      fd.append('transportCharges', String(Number(transportCharges || 0)));
      fd.append('otherCharges', String(Number(otherCharges || 0)));
      if (remarks) fd.append('remarks', remarks);
      fd.append('idempotencyKey', idempotencyKey);
      fd.append('items', JSON.stringify(validItems.map((it) => ({
        productId: it.productId,
        dispatchedQty: Number(it.dispatchedQty),
        unitSymbol: it.unitSymbol || undefined,
        batchNumber: it.batchNumber || ''
      }))));
      if (challanFile) fd.append('challan', challanFile);

      const { data } = await api.post('/warehouse/external-dispatches', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      onSuccess?.(data.dispatch, action);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'External dispatch failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-6 space-y-4 text-xs">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold">Manual / External Warehouse Dispatch</h2>
            <p className="text-slate-500">Dispatch stock to customers, factories, dealers, distributors, or custom project locations (no revenue double-counting).</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>}

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Source Warehouse *</label>
            <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.warehouseCode || w.branchCode} — {w.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Dispatch Purpose *</label>
            <select value={dispatchPurpose} onChange={(e) => setDispatchPurpose(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
              <option value="CUSTOMER_SALE">Customer Direct Delivery</option>
              <option value="AGAINST_INVOICE">Against Existing Invoice</option>
              <option value="SAMPLE_FREE_GOODS">Sample / Free Goods</option>
              <option value="PROJECT_JOB_WORK">Project / Job Work / Site</option>
              <option value="RETURNABLE_GOODS">Returnable Demo / Goods</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Linked Invoice {dispatchPurpose === 'AGAINST_INVOICE' ? '*' : '(Optional)'}</label>
            <select value={linkedInvoiceId} onChange={(e) => setLinkedInvoiceId(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
              <option value="">None</option>
              {invoices.slice(0, 60).map((inv) => (
                <option key={inv.id} value={inv.id}>{inv.invoiceNo} — {inv.customerName} (₹{Number(inv.grandTotal)})</option>
              ))}
            </select>
          </div>
        </div>

        {/* External Destination */}
        <div className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-[#12B8A6]" /> External Destination</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDestMode('SAVED')} className={`px-2.5 py-1 rounded-lg font-semibold ${destMode === 'SAVED' ? 'bg-[#12B8A6] text-white' : 'bg-white border'}`}>
                Saved Destination ({destinations.length})
              </button>
              <button type="button" onClick={() => setDestMode('MANUAL')} className={`px-2.5 py-1 rounded-lg font-semibold ${destMode === 'MANUAL' ? 'bg-[#12B8A6] text-white' : 'bg-white border'}`}>
                Enter Custom Address
              </button>
            </div>
          </div>

          {destMode === 'SAVED' ? (
            <select value={externalDestinationId} onChange={(e) => setExternalDestinationId(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-white">
              <option value="">-- Select Saved Destination --</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  [{d.destinationType}] {d.destinationName} — {d.city}, {d.state} ({d.mobile})
                </option>
              ))}
            </select>
          ) : (
            <div className="space-y-2.5">
              <div className="grid sm:grid-cols-4 gap-2">
                <input placeholder="Recipient / Site Name *" value={manualDest.destinationName} onChange={(e) => setManualDest({ ...manualDest, destinationName: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white" />
                <select value={manualDest.destinationType} onChange={(e) => setManualDest({ ...manualDest, destinationType: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
                  {['CUSTOMER', 'FACTORY', 'DEALER', 'DISTRIBUTOR', 'PROJECT_SITE', 'OTHER'].map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                </select>
                <input placeholder="Contact Person" value={manualDest.contactPerson} onChange={(e) => setManualDest({ ...manualDest, contactPerson: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white" />
                <input placeholder="Mobile Number *" value={manualDest.mobile} onChange={(e) => setManualDest({ ...manualDest, mobile: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white" />
              </div>
              <div className="grid sm:grid-cols-5 gap-2">
                <input placeholder="Full Address *" value={manualDest.address} onChange={(e) => setManualDest({ ...manualDest, address: e.target.value })} className="sm:col-span-2 h-9 px-2.5 rounded-lg border bg-white" />
                <input placeholder="City *" value={manualDest.city} onChange={(e) => setManualDest({ ...manualDest, city: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white" />
                <input placeholder="State *" value={manualDest.state} onChange={(e) => setManualDest({ ...manualDest, state: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white" />
                <input placeholder="PIN Code *" value={manualDest.pinCode} onChange={(e) => setManualDest({ ...manualDest, pinCode: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white" />
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={saveToDirectory} onChange={(e) => setSaveToDirectory(e.target.checked)} />
                <span>Save this destination in Company External Address Book for reuse</span>
              </label>
            </div>
          )}
        </div>

        {/* Products Table */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold">Products to Dispatch</span>
            <button type="button" onClick={() => setItems([...items, { productId: '', dispatchedQty: 1, unitSymbol: '', batchNumber: '' }])} className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#12B8A6] font-semibold inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Add Product
            </button>
          </div>
          <div className="border rounded-xl divide-y">
            {items.map((row, idx) => {
              const prod = products.find((p) => p.id === row.productId);
              const unitOpts = getProductUnitOptions(prod);
              const selUnit = row.unitSymbol || prod?.unitSymbol || 'PCS';
              const avail = stockForProduct(row.productId);
              return (
                <div key={idx} className="p-2.5 space-y-1">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={row.productId}
                      onChange={(e) => {
                        const np = products.find((x) => x.id === e.target.value);
                        setItems(items.map((r, i) => (i === idx ? { ...r, productId: e.target.value, unitSymbol: np ? getDefaultUnitForMode(np, 'DISPATCH') : '' } : r)));
                      }}
                      className="col-span-5 h-9 px-2 rounded-lg border bg-white"
                    >
                      <option value="">-- Select Product --</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.sku} — {p.name} (Stock: {stockForProduct(p.id)} {p.unitSymbol})</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={row.dispatchedQty}
                      onChange={(e) => setItems(items.map((r, i) => (i === idx ? { ...r, dispatchedQty: e.target.value } : r)))}
                      className="col-span-2 h-9 px-2 rounded-lg border bg-white"
                      placeholder="Qty"
                    />
                    <select
                      value={selUnit}
                      disabled={!prod}
                      onChange={(e) => setItems(items.map((r, i) => (i === idx ? { ...r, unitSymbol: e.target.value } : r)))}
                      className="col-span-2 h-9 px-2 rounded-lg border bg-white"
                    >
                      {unitOpts.length ? unitOpts.map((u) => <option key={u.unitSymbol} value={u.unitSymbol}>{u.unitSymbol}</option>) : <option value="PCS">PCS</option>}
                    </select>
                    <input
                      placeholder="Batch #"
                      value={row.batchNumber}
                      onChange={(e) => setItems(items.map((r, i) => (i === idx ? { ...r, batchNumber: e.target.value } : r)))}
                      className="col-span-2 h-9 px-2 rounded-lg border bg-white"
                    />
                    <button type="button" disabled={items.length === 1} onClick={() => setItems(items.filter((_, i) => i !== idx))} className="col-span-1 flex justify-center text-rose-500 disabled:opacity-30">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {prod && (
                    <div className="text-[10px] font-mono text-slate-500">
                      Avail: {avail} {prod.unitSymbol} • Deducting: <span className="text-[#12B8A6] font-semibold">{formatBaseConversionPreview(prod, row.dispatchedQty, selUnit)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Transport & Driver Details */}
        <div className="grid sm:grid-cols-4 gap-2.5">
          <input placeholder="Vehicle Type (Truck/Tempo)" value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
          <input placeholder="Vehicle Number" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA] font-mono" />
          <input placeholder="Driver Name" value={driverName} onChange={(e) => setDriverName(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
          <input placeholder="Driver Mobile" value={driverMobile} onChange={(e) => setDriverMobile(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
          <input placeholder="Transport Company" value={transportCompany} onChange={(e) => setTransportCompany(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
          <input placeholder="LR / Bilty Number" value={lrNumber} onChange={(e) => setLrNumber(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
          <input type="number" min="0" step="0.01" placeholder="Transport Charges (₹)" value={transportCharges} onChange={(e) => setTransportCharges(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
          <input type="date" title="Expected Delivery Date" value={expectedDeliveryDate} onChange={(e) => setExpectedDeliveryDate(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
        </div>

        <div className="grid sm:grid-cols-2 gap-3 items-center">
          <input placeholder="Dispatch Remarks / Instructions" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border hover:bg-slate-50 cursor-pointer font-semibold">
            <Upload className="w-3.5 h-3.5 text-[#12B8A6]" />
            <span>{challanFile ? challanFile.name : 'Upload Delivery Challan / LR (Optional)'}</span>
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setChallanFile(e.target.files?.[0] || null)} className="hidden" />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
          <button type="button" disabled={submitting} onClick={() => handleSubmit('DRAFT')} className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-semibold">
            Save as Draft
          </button>
          <button type="button" disabled={submitting} onClick={() => handleSubmit('CONFIRM')} className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold inline-flex items-center gap-1.5">
            <Send className="w-4 h-4" /> {submitting ? 'Dispatching...' : 'Confirm & Dispatch'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ManualReceiptModal({ dispatch, onClose, onSuccess }) {
  const [rows, setRows] = useState([]);
  const [isPartial, setIsPartial] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [podFile, setPodFile] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => newKey('rcp'));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dispatch) return;
    setError('');
    setIdempotencyKey(newKey('rcp'));
    setIsPartial(false);
    setRemarks('');
    setPodFile(null);
    setRows(
      (dispatch.items || []).map((it) => {
        const accounted = Number(it.receivedQty || 0) + Number(it.shortageQty || 0) + Number(it.damagedQty || 0) + Number(it.returnedQty || 0);
        const remaining = Math.max(0, Number(it.dispatchedQty) - accounted);
        return {
          productId: it.productId,
          name: it.product?.name || it.productId,
          sku: it.product?.sku || '',
          unit: it.product?.unitSymbol || 'PCS',
          dispatchedQty: Number(it.dispatchedQty),
          remaining,
          receivedQty: remaining,
          shortageQty: 0,
          damagedQty: 0,
          remarks: ''
        };
      })
    );
  }, [dispatch]);

  if (!dispatch) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const activeRows = rows.filter((r) => Number(r.receivedQty) + Number(r.shortageQty) + Number(r.damagedQty) > 0);
    if (!activeRows.length) return setError('Specify received, shortage, or damaged quantity > 0.');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('isPartial', String(isPartial));
      if (remarks) fd.append('remarks', remarks);
      fd.append('idempotencyKey', idempotencyKey);
      fd.append('items', JSON.stringify(activeRows.map((r) => ({
        productId: r.productId,
        receivedQty: Number(r.receivedQty || 0),
        shortageQty: Number(r.shortageQty || 0),
        damagedQty: Number(r.damagedQty || 0),
        remarks: r.remarks
      }))));
      if (podFile) fd.append('pod', podFile);

      const { data } = await api.post(`/warehouse/external-dispatches/${dispatch.id}/receive`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      onSuccess?.(data.dispatch, data.receipt);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to record manual dispatch receipt');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverse = async (receiptId) => {
    const reason = window.prompt('Enter audit reason for reversing this manual delivery receipt:');
    if (!reason || reason.trim().length < 3) return;
    try {
      const { data } = await api.post(`/warehouse/external-dispatches/${dispatch.id}/receipts/${receiptId}/reverse`, { reason: reason.trim() });
      onSuccess?.(data, null);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to reverse receipt');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-xl my-6 space-y-4 text-xs">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold">Owner / Authorized Delivery Receipt — {dispatch.dispatchNo}</h2>
            <p className="text-slate-500">
              Destination: {dispatch.externalDestSnapshot?.destinationName || 'External'} ({dispatch.dispatchPurpose?.replace(/_/g, ' ')})
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                <tr>
                  <th className="p-2.5 text-left">Product</th>
                  <th className="p-2.5 text-right">Dispatched</th>
                  <th className="p-2.5 text-right">Remaining</th>
                  <th className="p-2.5 text-right">Received</th>
                  <th className="p-2.5 text-right">Shortage</th>
                  <th className="p-2.5 text-right">Damaged</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r, idx) => (
                  <tr key={r.productId}>
                    <td className="p-2.5 font-semibold">{r.name} <span className="font-mono text-slate-400">({r.unit})</span></td>
                    <td className="p-2.5 text-right font-mono">{r.dispatchedQty}</td>
                    <td className="p-2.5 text-right font-mono text-[#12B8A6]">{r.remaining}</td>
                    <td className="p-2.5 text-right">
                      <input type="number" step="0.001" min="0" max={r.remaining} value={r.receivedQty} onChange={(e) => setRows(rows.map((x, i) => (i === idx ? { ...x, receivedQty: e.target.value } : x)))} className="w-20 h-8 px-2 text-right rounded border bg-[#F7F8FA]" />
                    </td>
                    <td className="p-2.5 text-right">
                      <input type="number" step="0.001" min="0" max={r.remaining} value={r.shortageQty} onChange={(e) => setRows(rows.map((x, i) => (i === idx ? { ...x, shortageQty: e.target.value } : x)))} className="w-20 h-8 px-2 text-right rounded border bg-[#F7F8FA]" />
                    </td>
                    <td className="p-2.5 text-right">
                      <input type="number" step="0.001" min="0" max={r.remaining} value={r.damagedQty} onChange={(e) => setRows(rows.map((x, i) => (i === idx ? { ...x, damagedQty: e.target.value } : x)))} className="w-20 h-8 px-2 text-right rounded border bg-[#F7F8FA]" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 items-center">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={isPartial} onChange={(e) => setIsPartial(e.target.checked)} />
              <span>Mark as Partial Delivery (more items pending later)</span>
            </label>
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border hover:bg-slate-50 cursor-pointer font-semibold">
              <Upload className="w-3.5 h-3.5 text-[#12B8A6]" />
              <span>{podFile ? podFile.name : 'Upload Signed POD / Delivery Slip (Optional)'}</span>
              <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setPodFile(e.target.files?.[0] || null)} className="hidden" />
            </label>
          </div>

          <input placeholder="Receipt Remarks / Condition Notes" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="w-full h-9 px-3 rounded-xl border bg-[#F7F8FA]" />

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
            <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> {submitting ? 'Recording...' : 'Confirm Manual Receipt'}
            </button>
          </div>
        </form>

        {(dispatch.externalReceipts || []).length > 0 && (
          <div className="pt-3 border-t space-y-2">
            <h3 className="font-bold text-slate-600">Recorded Manual Receipts</h3>
            {dispatch.externalReceipts.map((rc) => (
              <div key={rc.id} className="p-2.5 rounded-xl border bg-[#F7F8FA] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#12B8A6]">{rc.receiptNo}</span> · By {rc.receivedByUid} · {new Date(rc.receivedAt).toLocaleString('en-IN')}
                  {rc.isReversed && <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">REVERSED ({rc.reversalReason})</span>}
                </div>
                {!rc.isReversed && (
                  <button type="button" onClick={() => handleReverse(rc.id)} className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-semibold inline-flex items-center gap-1">
                    <RotateCcw className="w-3 h-3" /> Reverse Receipt
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
