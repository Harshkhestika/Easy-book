import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FilePlus2,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Share2,
  Trash2
} from 'lucide-react';
import QuickBillingLayout from '../../layouts/QuickBillingLayout.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { downloadQbFile, printQbPdf, qbApi } from '../../services/quickBillingApi.js';
import { calculateQuickBillPreview } from './quickBillingCalc.js';
import QuickBillingPreview from './QuickBillingPreview.jsx';
import QuickBillingShareModal from './QuickBillingShareModal.jsx';

const AUTOSAVE_KEY = 'eb_qb_autosave_draft';

const makeKey = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `qb-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

const makeBlankItem = (defaultUnit = 'PCS', defaultGst = 18, zeroTax = false) => ({
  productName: '',
  hsnSac: '',
  quantity: 1,
  unit: defaultUnit,
  customUnit: '',
  unitPrice: '',
  discountType: 'FIXED',
  discountValue: 0,
  gstRate: zeroTax ? 0 : defaultGst,
  customRateMode: false,
  taxTreatment: ''
});

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'CARD', label: 'Card' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CREDIT', label: 'Credit' },
  { value: 'OTHER', label: 'Other' }
];

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function QuickBillingCreatePage({ presetInvoiceType = null }) {
  const { invoiceId } = useParams();
  const navigate = useNavigate();
  const { activeBusiness, activeBusinessId, meta } = useQuickBilling();
  const settings = activeBusiness?.settings || {};

  const isZeroTaxBusiness = activeBusiness?.gstStatus === 'UNREGISTERED' || activeBusiness?.gstStatus === 'COMPOSITION';
  const defaultUnit = settings.defaultUnit || 'PCS';
  const defaultGst = isZeroTaxBusiness ? 0 : Number(settings.defaultGstRate ?? 18);
  const resolvedDefaultDocType = presetInvoiceType || (isZeroTaxBusiness ? 'BILL_OF_SUPPLY' : 'TAX_INVOICE');

  const [savedCustomers, setSavedCustomers] = useState([]);
  const [custQuery, setCustQuery] = useState('');
  const [showCustDropdown, setShowCustDropdown] = useState(false);

  const [idempotencyKey, setIdempotencyKey] = useState(() => makeKey());
  const [nextAutoNo, setNextAutoNo] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [supplyDate, setSupplyDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [invoiceType, setInvoiceType] = useState(() => resolvedDefaultDocType);
  const [challanType, setChallanType] = useState('Supply of Goods');
  const [referenceNo, setReferenceNo] = useState('');
  const [adjustmentAmount, setAdjustmentAmount] = useState(0);
  const [placeOfSupply, setPlaceOfSupply] = useState(activeBusiness?.state || 'Delhi');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(activeBusiness?.stateCode || '07');
  const [reverseCharge, setReverseCharge] = useState(false);
  const [transportMode, setTransportMode] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');

  const [previewLayout, setPreviewLayout] = useState(settings.defaultLayout || 'A4');
  const [pdfOrientation, setPdfOrientation] = useState(settings.pdfOrientation || 'LANDSCAPE');
  const [copyType, setCopyType] = useState(settings.defaultCopyType || 'ORIGINAL');

  const [customerId, setCustomerId] = useState(null);
  const [saveCustomer, setSaveCustomer] = useState(false);
  const [customer, setCustomer] = useState({
    name: '',
    mobile: '',
    email: '',
    gstStatus: 'UNREGISTERED',
    gstin: '',
    billingAddress: '',
    shippingAddress: '',
    shippingSameAsBilling: true,
    city: '',
    state: activeBusiness?.state || 'Delhi',
    stateCode: activeBusiness?.stateCode || '07',
    pinCode: ''
  });

  const [consigneeSameAsBilling, setConsigneeSameAsBilling] = useState(true);
  const [consignee, setConsignee] = useState({
    name: '',
    shippingAddress: '',
    gstin: '',
    city: '',
    state: activeBusiness?.state || 'Delhi',
    stateCode: activeBusiness?.stateCode || '07',
    pinCode: ''
  });

  const [items, setItems] = useState(() => [makeBlankItem(defaultUnit, defaultGst, isZeroTaxBusiness)]);
  const [invoiceDiscountType, setInvoiceDiscountType] = useState(settings.defaultDiscountType || 'FIXED');
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState(0);

  // Additional charges + payment
  const [freightCharge, setFreightCharge] = useState(0);
  const [insuranceCharge, setInsuranceCharge] = useState(0);
  const [packingForwardingCharge, setPackingForwardingCharge] = useState(0);
  const [deliveryCharge, setDeliveryCharge] = useState(0);
  const [packagingCharge, setPackagingCharge] = useState(0);
  const [transportCharge, setTransportCharge] = useState(0);
  const [otherCharge, setOtherCharge] = useState(0);
  const [additionalChargesTaxRate, setAdditionalChargesTaxRate] = useState(0);
  const [shippingInfo, setShippingInfo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(settings.defaultPaymentMethod || 'CASH');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentReferenceNo, setPaymentReferenceNo] = useState('');
  const [paymentTerms, setPaymentTerms] = useState(settings.defaultPaymentTerms || '');
  const [termsAndConditions, setTermsAndConditions] = useState(settings.termsAndConditions || activeBusiness?.defaultTerms || '');
  const [customerNotes, setCustomerNotes] = useState(settings.defaultNotes || '');
  const [internalNotes, setInternalNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [savedInvoice, setSavedInvoice] = useState(null);
  const [lastPayloadCopy, setLastPayloadCopy] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  const fetchNextInvoicePreview = (docTypeArg = invoiceType) => {
    if (!activeBusinessId) return;
    qbApi.get(`/businesses/${activeBusinessId}/next-invoice-no`, { params: { invoiceType: docTypeArg } })
      .then((r) => setNextAutoNo(r.data?.nextInvoiceNo || ''))
      .catch(() => {});
  };

  useEffect(() => {
    if (presetInvoiceType && !invoiceId) {
      setInvoiceType(presetInvoiceType);
      fetchNextInvoicePreview(presetInvoiceType);
    }
  }, [presetInvoiceType]);

  useEffect(() => {
    if (!activeBusinessId) return;
    qbApi.get(`/businesses/${activeBusinessId}/customers`).then((r) => setSavedCustomers(r.data || [])).catch(() => {});
    fetchNextInvoicePreview(resolvedDefaultDocType);

    if (invoiceId) {
      qbApi.get(`/businesses/${activeBusinessId}/invoices/${invoiceId}`).then((r) => {
        const inv = r.data;
        setInvoiceNo(inv.invoiceStatus === 'DRAFT' ? '' : inv.invoiceNo);
        setInvoiceDate(inv.invoiceDate?.slice(0, 10) || new Date().toISOString().slice(0, 10));
        setDueDate(inv.dueDate ? inv.dueDate.slice(0, 10) : '');
        setSupplyDate(inv.supplyDate ? inv.supplyDate.slice(0, 10) : (inv.invoiceDate?.slice(0, 10) || new Date().toISOString().slice(0, 10)));
        setInvoiceType(inv.invoiceType);
        setChallanType(inv.challanType || 'Supply of Goods');
        setReferenceNo(inv.referenceNo || '');
        setAdjustmentAmount(Number(inv.adjustmentAmount || 0));
        setPlaceOfSupply(inv.placeOfSupply);
        setPlaceOfSupplyCode(inv.placeOfSupplyCode);
        setReverseCharge(Boolean(inv.reverseCharge));
        setTransportMode(inv.transportMode || '');
        setVehicleNumber(inv.vehicleNumber || '');
        setPreviewLayout(inv.templateSnapshot || 'A4');
        setPdfOrientation(inv.pdfOrientation || 'LANDSCAPE');
        setCopyType(inv.copyType || 'ORIGINAL');
        setCustomerId(inv.customerId || null);

        const cSnap = inv.customerSnapshotJson || {};
        setCustomer({
          name: cSnap.name || '',
          mobile: cSnap.mobile || '',
          email: cSnap.email || '',
          gstStatus: cSnap.gstStatus || 'UNREGISTERED',
          gstin: cSnap.gstin || '',
          billingAddress: cSnap.billingAddress || '',
          shippingAddress: cSnap.shippingAddress || '',
          shippingSameAsBilling: !cSnap.shippingAddress || cSnap.shippingAddress === cSnap.billingAddress,
          city: cSnap.city || '',
          state: cSnap.state || activeBusiness?.state || 'Delhi',
          stateCode: cSnap.stateCode || activeBusiness?.stateCode || '07',
          pinCode: cSnap.pinCode || ''
        });

        const conSnap = inv.consigneeSnapshotJson || {};
        const sameCon = !conSnap.name || (conSnap.name === cSnap.name && conSnap.shippingAddress === (cSnap.shippingAddress || cSnap.billingAddress));
        setConsigneeSameAsBilling(sameCon);
        setConsignee({
          name: conSnap.name || '',
          shippingAddress: conSnap.shippingAddress || '',
          gstin: conSnap.gstin || '',
          city: conSnap.city || '',
          state: conSnap.state || activeBusiness?.state || 'Delhi',
          stateCode: conSnap.stateCode || activeBusiness?.stateCode || '07',
          pinCode: conSnap.pinCode || ''
        });

        const unitSet = new Set((meta.units || []).map((u) => u.code));
        setItems((inv.items || []).map((it) => {
          const isStdUnit = unitSet.size === 0 || unitSet.has(it.unit);
          return {
            productName: it.productName,
            hsnSac: it.hsnSac || '',
            quantity: Number(it.quantity),
            unit: isStdUnit ? it.unit : 'OTHER',
            customUnit: isStdUnit ? '' : it.unit,
            unitPrice: Number(it.unitPrice),
            discountType: it.discountType || 'FIXED',
            discountValue: Number(it.discountValue || 0),
            gstRate: Number(it.gstRate || 0),
            customRateMode: Boolean(it.isCustomRate),
            taxTreatment: it.taxTreatment || ''
          };
        }));

        setInvoiceDiscountType(inv.invoiceDiscountType || 'FIXED');
        setInvoiceDiscountValue(Number(inv.invoiceDiscountValue || 0));
        setFreightCharge(Number(inv.freightCharge || 0));
        setInsuranceCharge(Number(inv.insuranceCharge || 0));
        setPackingForwardingCharge(Number(inv.packingForwardingCharge || 0));
        setDeliveryCharge(Number(inv.deliveryCharge || 0));
        setPackagingCharge(Number(inv.packagingCharge || 0));
        setTransportCharge(Number(inv.transportCharge || 0));
        setOtherCharge(Number(inv.otherCharge || 0));
        setAdditionalChargesTaxRate(Number(inv.additionalChargesTaxRate || 0));
        setShippingInfo(inv.shippingInfo || '');
        setPaymentMethod(inv.paymentMethod || 'CASH');
        setPaidAmount(Number(inv.paidAmount || 0) > 0 ? String(inv.paidAmount) : '');
        setPaymentTerms(inv.paymentTerms || '');
        setTermsAndConditions(inv.termsAndConditions || '');
        setCustomerNotes(inv.customerNotes || '');
        setInternalNotes(inv.internalNotes || '');
        setDirty(false);
      }).catch((e) => setErr(e.response?.data?.error?.message || 'Could not load draft'));
    } else if (activeBusiness) {
      resetFormFields();
    }
  }, [activeBusinessId, invoiceId]);

  useEffect(() => {
    const handler = (e) => {
      if (dirty && !savedInvoice) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, savedInvoice]);

  const effectiveItems = useMemo(() => items.map((it) => ({
    ...it,
    unit: it.unit === 'OTHER' ? (it.customUnit?.trim() || 'UNIT') : it.unit
  })), [items]);

  const calc = useMemo(() => calculateQuickBillPreview({
    business: activeBusiness,
    settings,
    invoiceType,
    placeOfSupplyCode,
    items: effectiveItems,
    invoiceDiscountType,
    invoiceDiscountValue,
    freightCharge,
    insuranceCharge,
    packingForwardingCharge,
    deliveryCharge,
    packagingCharge,
    transportCharge,
    otherCharge,
    additionalChargesTaxRate,
    adjustmentAmount,
    paidAmount: paidAmount === '' ? 0 : Number(paidAmount)
  }), [
    activeBusiness, settings, invoiceType, placeOfSupplyCode, effectiveItems,
    invoiceDiscountType, invoiceDiscountValue, freightCharge, insuranceCharge, packingForwardingCharge,
    deliveryCharge, packagingCharge, transportCharge, otherCharge, additionalChargesTaxRate, adjustmentAmount, paidAmount
  ]);

  const filteredCustomers = useMemo(() => {
    const q = custQuery.trim().toLowerCase();
    if (!q) return savedCustomers.slice(0, 6);
    return savedCustomers.filter((c) =>
      c.name.toLowerCase().includes(q) || String(c.mobile || '').toLowerCase().includes(q) || String(c.gstin || '').toLowerCase().includes(q)
    ).slice(0, 8);
  }, [savedCustomers, custQuery]);

  const selectSavedCustomer = (c) => {
    setCustomerId(c.id);
    setSaveCustomer(false);
    setCustomer({
      name: c.name,
      mobile: c.mobile || '',
      email: c.email || '',
      gstStatus: c.gstStatus || 'UNREGISTERED',
      gstin: c.gstin || '',
      billingAddress: c.billingAddress || '',
      shippingAddress: c.shippingAddress || c.billingAddress || '',
      shippingSameAsBilling: !c.shippingAddress || c.shippingAddress === c.billingAddress,
      city: c.city || '',
      state: c.state || activeBusiness?.state || 'Delhi',
      stateCode: c.stateCode || activeBusiness?.stateCode || '07',
      pinCode: c.pinCode || ''
    });
    if (c.state && c.stateCode) {
      setPlaceOfSupply(c.state);
      setPlaceOfSupplyCode(c.stateCode);
    }
    setCustQuery(c.name);
    setShowCustDropdown(false);
    setDirty(true);
  };

  const handlePosChange = (stateName) => {
    const st = meta.states?.find((s) => s.name === stateName);
    setPlaceOfSupply(stateName);
    if (st) setPlaceOfSupplyCode(st.code);
    setDirty(true);
  };

  const updateItem = (idx, patch) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
    setDirty(true);
  };

  const resetFormFields = () => {
    const today = new Date().toISOString().slice(0, 10);
    setIdempotencyKey(makeKey());
    setInvoiceNo('');
    setInvoiceDate(today);
    setDueDate('');
    setSupplyDate(today);
    setInvoiceType(resolvedDefaultDocType);
    setChallanType('Supply of Goods');
    setReferenceNo('');
    setAdjustmentAmount(0);
    setPlaceOfSupply(activeBusiness?.state || 'Delhi');
    setPlaceOfSupplyCode(activeBusiness?.stateCode || '07');
    setReverseCharge(false);
    setTransportMode('');
    setVehicleNumber('');
    setPreviewLayout(settings.defaultLayout || 'A4');
    setPdfOrientation(settings.pdfOrientation || 'LANDSCAPE');
    setCopyType(settings.defaultCopyType || 'ORIGINAL');
    setCustomerId(null);
    setSaveCustomer(false);
    setCustQuery('');
    setCustomer({
      name: '',
      mobile: '',
      email: '',
      gstStatus: 'UNREGISTERED',
      gstin: '',
      billingAddress: '',
      shippingAddress: '',
      shippingSameAsBilling: true,
      city: '',
      state: activeBusiness?.state || 'Delhi',
      stateCode: activeBusiness?.stateCode || '07',
      pinCode: ''
    });
    setConsigneeSameAsBilling(true);
    setConsignee({
      name: '',
      shippingAddress: '',
      gstin: '',
      city: '',
      state: activeBusiness?.state || 'Delhi',
      stateCode: activeBusiness?.stateCode || '07',
      pinCode: ''
    });
    setItems([makeBlankItem(defaultUnit, defaultGst, isZeroTaxBusiness)]);
    setInvoiceDiscountType(settings.defaultDiscountType || 'FIXED');
    setInvoiceDiscountValue(0);
    setFreightCharge(0);
    setInsuranceCharge(0);
    setPackingForwardingCharge(0);
    setDeliveryCharge(0);
    setPackagingCharge(0);
    setTransportCharge(0);
    setOtherCharge(0);
    setAdditionalChargesTaxRate(0);
    setShippingInfo('');
    setPaymentMethod(settings.defaultPaymentMethod || 'CASH');
    setPaidAmount('');
    setPaymentReferenceNo('');
    setPaymentTerms(settings.defaultPaymentTerms || '');
    setTermsAndConditions(settings.termsAndConditions || activeBusiness?.defaultTerms || '');
    setCustomerNotes(settings.defaultNotes || '');
    setInternalNotes('');
    setDirty(false);
    fetchNextInvoicePreview();
  };

  const reusePreviousBill = () => {
    if (!lastPayloadCopy) return;
    setCustomer(lastPayloadCopy.customer);
    setConsigneeSameAsBilling(lastPayloadCopy.consigneeSameAsBilling);
    setConsignee(lastPayloadCopy.consignee);
    setItems(lastPayloadCopy.items);
    setInvoiceDiscountType(lastPayloadCopy.invoiceDiscountType);
    setInvoiceDiscountValue(lastPayloadCopy.invoiceDiscountValue);
    setFreightCharge(lastPayloadCopy.freightCharge);
    setInsuranceCharge(lastPayloadCopy.insuranceCharge);
    setPackingForwardingCharge(lastPayloadCopy.packingForwardingCharge);
    setDeliveryCharge(lastPayloadCopy.deliveryCharge);
    setOtherCharge(lastPayloadCopy.otherCharge);
    setAdditionalChargesTaxRate(lastPayloadCopy.additionalChargesTaxRate);
    setIdempotencyKey(makeKey());
    setDirty(true);
  };

  const submitBill = async (mode = 'ISSUE') => {
    if (busy) return;
    setErr('');
    if (!customer.name.trim()) {
      setErr('Customer Name is required');
      return;
    }
    if (items.some((it) => !it.productName.trim() || Number(it.quantity) <= 0)) {
      setErr('Every item must have a Product Name and Quantity > 0');
      return;
    }

    setBusy(true);
    const snapshotToReuse = {
      customer: { ...customer },
      consigneeSameAsBilling,
      consignee: { ...consignee },
      items: items.map((x) => ({ ...x })),
      invoiceDiscountType,
      invoiceDiscountValue,
      freightCharge,
      insuranceCharge,
      packingForwardingCharge,
      deliveryCharge,
      otherCharge,
      additionalChargesTaxRate
    };

    try {
      const payload = {
        mode,
        idempotencyKey,
        invoiceNo: invoiceNo.trim() || null,
        invoiceDate,
        dueDate: dueDate || null,
        supplyDate: supplyDate || null,
        invoiceType,
        challanType: invoiceType === 'DELIVERY_CHALLAN' ? challanType : null,
        referenceNo: referenceNo.trim() || null,
        adjustmentAmount: Number(adjustmentAmount || 0),
        placeOfSupply,
        placeOfSupplyCode,
        reverseCharge,
        transportMode: transportMode.trim() || null,
        templateSnapshot: previewLayout,
        pdfOrientation,
        copyType,
        customerId,
        saveCustomer,
        customer: {
          ...customer,
          shippingAddress: customer.shippingSameAsBilling ? customer.billingAddress : customer.shippingAddress
        },
        consignee: consigneeSameAsBilling
          ? { sameAsBilling: true }
          : { sameAsBilling: false, ...consignee },
        items: effectiveItems.map((it) => ({
          productName: it.productName.trim(),
          hsnSac: it.hsnSac?.trim() || null,
          quantity: Number(it.quantity),
          unit: it.unit || 'PCS',
          unitPrice: Number(it.unitPrice || 0),
          discountType: it.discountType,
          discountValue: Number(it.discountValue || 0),
          gstRate: Number(it.gstRate || 0),
          taxTreatment: it.taxTreatment || null
        })),
        invoiceDiscountType,
        invoiceDiscountValue: Number(invoiceDiscountValue || 0),
        freightCharge: Number(freightCharge || 0),
        insuranceCharge: Number(insuranceCharge || 0),
        packingForwardingCharge: Number(packingForwardingCharge || 0),
        deliveryCharge: Number(deliveryCharge || 0),
        packagingCharge: Number(packagingCharge || 0),
        transportCharge: Number(transportCharge || 0),
        otherCharge: Number(otherCharge || 0),
        additionalChargesTaxRate: Number(additionalChargesTaxRate || 0),
        paymentMethod,
        initialPaidAmount: paidAmount === '' ? 0 : Number(paidAmount),
        paymentReferenceNo: paymentReferenceNo.trim() || null,
        vehicleNumber: vehicleNumber.trim() || null,
        shippingInfo: shippingInfo.trim() || null,
        paymentTerms: paymentTerms.trim() || null,
        termsAndConditions: termsAndConditions.trim() || null,
        customerNotes: customerNotes.trim() || null,
        internalNotes: internalNotes.trim() || null
      };

      const { data } = invoiceId
        ? await qbApi.patch(`/businesses/${activeBusinessId}/invoices/${invoiceId}`, payload)
        : await qbApi.post(`/businesses/${activeBusinessId}/invoices`, payload);

      setSavedInvoice(data);
      setLastPayloadCopy(snapshotToReuse);
      localStorage.removeItem(`${AUTOSAVE_KEY}_${activeBusinessId}`);
      if (saveCustomer) {
        qbApi.get(`/businesses/${activeBusinessId}/customers`).then((r) => setSavedCustomers(r.data || [])).catch(() => {});
      }

      // AUTOMATIC FORM RESET AFTER CONFIRMED BACKEND GENERATION
      resetFormFields();
      if (invoiceId) navigate('/quick-billing/bills/new', { replace: true });
    } catch (error) {
      setErr(error.response?.data?.error?.message || error.message || 'Could not save bill (your entered fields have been preserved)');
    } finally {
      setBusy(false);
    }
  };

  if (!activeBusiness) {
    return (
      <QuickBillingLayout title="Create New Bill">
        <div className="bg-white rounded-2xl border p-8 text-center space-y-3">
          <div className="font-extrabold text-sm">Set up a Quick Billing Business First</div>
          <Link to="/quick-billing/setup" className="inline-block px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-bold text-xs">
            Complete Business Setup
          </Link>
        </div>
      </QuickBillingLayout>
    );
  }

  const pageHeading = invoiceType === 'DELIVERY_CHALLAN'
    ? (invoiceId ? 'Edit Draft Delivery Challan' : 'New Delivery Challan')
    : invoiceType === 'CREDIT_NOTE'
      ? (invoiceId ? 'Edit Draft Credit Note' : 'New Credit Note')
      : (invoiceId ? 'Edit Draft Bill' : 'Create New Bill');

  const listPath = invoiceType === 'DELIVERY_CHALLAN'
    ? '/quick-billing/challans'
    : invoiceType === 'CREDIT_NOTE'
      ? '/quick-billing/credit-notes'
      : '/quick-billing/bills';

  return (
    <QuickBillingLayout
      title={pageHeading}
      subtitle={`${activeBusiness.businessName} • Next #: ${nextAutoNo || 'AUTO'} • Form automatically resets ready for next entry after issue`}
      actions={
        <Link to={listPath} className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#101827]">
          ← Back to List
        </Link>
      }
    >
      {savedInvoice && (
        <div className="mb-5 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
          <div className="flex items-center gap-2.5 text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <div className="font-extrabold text-sm">
                {savedInvoice.invoiceStatus === 'DRAFT' ? 'Draft saved successfully!' : 'Invoice generated successfully!'} ({savedInvoice.invoiceNo})
              </div>
              <div className="text-emerald-800">
                Total: ₹{fmt(savedInvoice.grandTotal)} • Form cleared and ready for your next bill ({nextAutoNo || 'Next #'}).
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/${savedInvoice.id}/pdf?layout=${savedInvoice.templateSnapshot || 'A4'}&orientation=${savedInvoice.pdfOrientation || 'LANDSCAPE'}&copyType=${savedInvoice.copyType || 'ORIGINAL'}`, `${savedInvoice.invoiceNo}.pdf`)} className="px-3.5 py-2 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-[#12B8A6]" /> Download Invoice
            </button>
            <button type="button" onClick={() => printQbPdf(`/businesses/${activeBusinessId}/invoices/${savedInvoice.id}/pdf?layout=${savedInvoice.templateSnapshot || 'A4'}&orientation=${savedInvoice.pdfOrientation || 'LANDSCAPE'}&copyType=${savedInvoice.copyType || 'ORIGINAL'}&inline=true`)} className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 font-bold inline-flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Print Invoice
            </button>
            {savedInvoice.invoiceStatus !== 'DRAFT' && (
              <button type="button" onClick={() => setShareOpen(true)} className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 font-bold inline-flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5 text-[#12B8A6]" /> Share Invoice
              </button>
            )}
            {lastPayloadCopy && (
              <button type="button" onClick={reusePreviousBill} className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 font-bold inline-flex items-center gap-1.5">
                <Copy className="w-3.5 h-3.5" /> Reuse Previous Bill
              </button>
            )}
            <Link to="/quick-billing/bills" className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 font-bold inline-flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" /> All Bills
            </Link>
            <button type="button" onClick={() => { setSavedInvoice(null); resetFormFields(); }} className="px-3.5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1.5">
              <FilePlus2 className="w-3.5 h-3.5" /> Create New Bill
            </button>
          </div>
        </div>
      )}

      {err && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
          {err}
        </div>
      )}

      {/* FULL-WIDTH ZOHO-STYLE BILLING COMPOSER (Preview sits cleanly below when scrolling down) */}
      <div className="space-y-5 text-xs">
        {/* A. Customer & Invoice Header Details */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          {/* Customer Selection Row */}
          <div className="grid lg:grid-cols-12 gap-4 items-start pb-5 border-b border-slate-100">
            <label className="lg:col-span-2 pt-2 font-bold text-rose-600">
              Customer Name*
            </label>
            <div className="lg:col-span-10 space-y-3">
              <div className="flex flex-wrap gap-2 items-center">
                <div className="relative flex-1 min-w-[260px] max-w-xl">
                  <input
                    required
                    value={customer.name}
                    onFocus={() => setShowCustDropdown(true)}
                    onBlur={() => setTimeout(() => setShowCustDropdown(false), 180)}
                    onChange={(e) => {
                      setCustomer({ ...customer, name: e.target.value });
                      setCustQuery(e.target.value);
                      setShowCustDropdown(true);
                      setDirty(true);
                    }}
                    placeholder="Select or type customer name..."
                    className="w-full h-10 pl-3.5 pr-12 rounded-xl border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-[#12B8A6]/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCustDropdown((v) => !v)}
                    title="Search saved customers"
                    className="absolute right-0 top-0 bottom-0 w-10 rounded-r-xl bg-[#12B8A6] text-[#101827] flex items-center justify-center"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  {showCustDropdown && filteredCustomers.length > 0 && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto">
                      {filteredCustomers.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={() => selectSavedCustomer(c)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-[#F7F8FA] border-b border-slate-100 last:border-b-0 flex justify-between"
                        >
                          <span className="font-bold text-[#101827]">{c.name}</span>
                          <span className="text-[#64748B]">{c.mobile || ''} {c.gstin ? `• ${c.gstin}` : ''}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F7F8FA] border border-slate-200 font-bold text-[#0F766E] cursor-pointer">
                  <input type="checkbox" checked={saveCustomer} onChange={(e) => setSaveCustomer(e.target.checked)} className="rounded" />
                  Save Customer
                </label>

                <button
                  type="button"
                  onClick={resetFormFields}
                  className="ml-auto px-3 py-2 rounded-xl border border-slate-200 text-[#64748B] hover:text-[#101827] font-bold inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Clear Form
                </button>
              </div>

              {/* Compact Customer Metadata Row */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  value={customer.mobile}
                  onChange={(e) => { setCustomer({ ...customer, mobile: e.target.value }); setDirty(true); }}
                  placeholder="Mobile Number"
                  className="h-9 px-3 rounded-xl border border-slate-300 bg-[#F7F8FA]"
                />
                <input
                  value={customer.gstin}
                  onChange={(e) => { setCustomer({ ...customer, gstin: e.target.value.toUpperCase() }); setDirty(true); }}
                  maxLength={15}
                  placeholder="Customer GSTIN (optional)"
                  className="h-9 px-3 rounded-xl border border-slate-300 bg-[#F7F8FA] font-mono"
                />
                <select
                  value={customer.state}
                  onChange={(e) => {
                    const st = meta.states?.find((s) => s.name === e.target.value);
                    setCustomer({ ...customer, state: e.target.value, stateCode: st?.code || customer.stateCode });
                    setDirty(true);
                  }}
                  className="h-9 px-3 rounded-xl border border-slate-300 bg-[#F7F8FA]"
                >
                  {(meta.states?.length ? meta.states : [{ name: 'Delhi', code: '07' }]).map((s) => (
                    <option key={s.code} value={s.name}>{s.name} ({s.code})</option>
                  ))}
                </select>
                <input
                  value={customer.billingAddress}
                  onChange={(e) => { setCustomer({ ...customer, billingAddress: e.target.value }); setDirty(true); }}
                  placeholder="Billing Address"
                  className="h-9 px-3 rounded-xl border border-slate-300 bg-[#F7F8FA]"
                />
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-[#475569] cursor-pointer">
                <input type="checkbox" checked={consigneeSameAsBilling} onChange={(e) => { setConsigneeSameAsBilling(e.target.checked); setDirty(true); }} />
                Consignee (Shipped To) address is same as Billed To address
              </label>

              {!consigneeSameAsBilling && (
                <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input value={consignee.name} onChange={(e) => { setConsignee({ ...consignee, name: e.target.value }); setDirty(true); }} placeholder="Consignee Name" className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white" />
                  <input value={consignee.gstin} onChange={(e) => { setConsignee({ ...consignee, gstin: e.target.value.toUpperCase() }); setDirty(true); }} placeholder="Consignee GSTIN" maxLength={15} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white font-mono" />
                  <input value={consignee.shippingAddress} onChange={(e) => { setConsignee({ ...consignee, shippingAddress: e.target.value }); setDirty(true); }} placeholder="Shipping Address" className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white" />
                  <select
                    value={consignee.state}
                    onChange={(e) => {
                      const st = meta.states?.find((s) => s.name === e.target.value);
                      setConsignee({ ...consignee, state: e.target.value, stateCode: st?.code || consignee.stateCode });
                      setDirty(true);
                    }}
                    className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    {(meta.states?.length ? meta.states : [{ name: 'Delhi', code: '07' }]).map((s) => (
                      <option key={s.code} value={s.name}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Two-Column Clean Invoice Specification Rows */}
          <div className="grid lg:grid-cols-2 gap-x-10 gap-y-3.5 max-w-5xl">
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-bold text-rose-600">
                {invoiceType === 'DELIVERY_CHALLAN' ? 'Delivery Challan#*' : invoiceType === 'CREDIT_NOTE' ? 'Credit Note#*' : 'Invoice#*'}
              </label>
              <div className="col-span-8">
                <input
                  value={invoiceNo}
                  onChange={(e) => { setInvoiceNo(e.target.value.toUpperCase()); setDirty(true); }}
                  placeholder={nextAutoNo || 'AUTO'}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-semibold text-[#334155]">Document Type</label>
              <div className="col-span-8">
                <select value={invoiceType} onChange={(e) => { setInvoiceType(e.target.value); fetchNextInvoicePreview(e.target.value); setDirty(true); }} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white font-semibold">
                  {!isZeroTaxBusiness && <option value="TAX_INVOICE">Tax Invoice (GST)</option>}
                  <option value="BILL_OF_SUPPLY">Bill of Supply</option>
                  <option value="ESTIMATE">Estimate / Quote</option>
                  <option value="PROFORMA">Proforma Invoice</option>
                  <option value="DELIVERY_CHALLAN">Delivery Challan</option>
                  <option value="CREDIT_NOTE">Credit Note</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-bold text-rose-600">
                {invoiceType === 'DELIVERY_CHALLAN' ? 'Challan Date*' : invoiceType === 'CREDIT_NOTE' ? 'Credit Note Date*' : 'Invoice Date*'}
              </label>
              <div className="col-span-8">
                <input type="date" value={invoiceDate} onChange={(e) => { setInvoiceDate(e.target.value); setDirty(true); }} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-semibold text-[#334155]">Reference#</label>
              <div className="col-span-8">
                <input
                  value={referenceNo}
                  onChange={(e) => { setReferenceNo(e.target.value); setDirty(true); }}
                  placeholder={invoiceType === 'CREDIT_NOTE' ? 'Original Invoice # / Ref #' : 'Order # / Reference #'}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            {invoiceType === 'DELIVERY_CHALLAN' && (
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-bold text-rose-600">Challan Type*</label>
                <div className="col-span-8">
                  <select value={challanType} onChange={(e) => { setChallanType(e.target.value); setDirty(true); }} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white font-semibold">
                    <option value="Supply of Goods">Supply of Goods</option>
                    <option value="Supply of Liquid Gas">Supply of Liquid Gas</option>
                    <option value="Job Work">Job Work</option>
                    <option value="Supply on Approval">Supply on Approval</option>
                    <option value="Others">Others</option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-semibold text-[#334155]">Due Date &amp; Supply</label>
              <div className="col-span-8 grid grid-cols-2 gap-2">
                <input type="date" value={dueDate} onChange={(e) => { setDueDate(e.target.value); setDirty(true); }} title="Due Date (Optional)" className="h-9 px-2.5 rounded-xl border border-slate-300" />
                <input type="date" value={supplyDate} onChange={(e) => { setSupplyDate(e.target.value); setDirty(true); }} title="Date of Supply" className="h-9 px-2.5 rounded-xl border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-semibold text-[#334155]">Place of Supply</label>
              <div className="col-span-8">
                <select value={placeOfSupply} onChange={(e) => handlePosChange(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                  {(meta.states?.length ? meta.states : [{ name: activeBusiness.state, code: activeBusiness.stateCode }]).map((s) => (
                    <option key={s.code} value={s.name}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-semibold text-[#334155]">Copy Type</label>
              <div className="col-span-8">
                <select value={copyType} onChange={(e) => setCopyType(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white font-semibold">
                  <option value="ORIGINAL">Original for Recipient</option>
                  <option value="DUPLICATE">Duplicate for Transporter</option>
                  <option value="TRIPLICATE">Triplicate for Supplier</option>
                  <option value="EXTRA">Extra Copy</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-semibold text-[#334155]">Transport Mode</label>
              <div className="col-span-8">
                <input value={transportMode} onChange={(e) => { setTransportMode(e.target.value); setDirty(true); }} placeholder="e.g. Road Express / Courier" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 font-semibold text-[#334155]">Vehicle Number</label>
              <div className="col-span-8">
                <input value={vehicleNumber} onChange={(e) => { setVehicleNumber(e.target.value.toUpperCase()); setDirty(true); }} placeholder="e.g. RJ-14-GC-4582" className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
              </div>
            </div>
          </div>
        </div>

        {/* B. Full-Width Clean Item Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-[#F7F8FA]">
            <span className="font-extrabold text-sm text-[#101827]">Item Table</span>
            <div className="flex items-center gap-3">
              <span className="px-2.5 py-1 rounded-full bg-[#12B8A6]/15 text-[#0F766E] font-bold text-[11px]">
                {calc.zeroTaxDoc ? 'Nil Tax / Bill of Supply' : calc.isIntraState ? 'Same-State: CGST + SGST' : 'Inter-State: IGST'}
              </span>
              <label className="inline-flex items-center gap-1.5 font-semibold text-[#475569] cursor-pointer">
                <input type="checkbox" checked={reverseCharge} onChange={(e) => setReverseCharge(e.target.checked)} />
                Reverse Charge (Y/N)
              </label>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[#64748B] uppercase text-[11px] bg-white">
                  <th className="py-3 px-3 text-left w-10">#</th>
                  <th className="py-3 px-3 text-left min-w-[230px]">Item Details / HSN</th>
                  <th className="py-3 px-2 text-right w-24">Quantity</th>
                  <th className="py-3 px-2 text-left w-28">UOM</th>
                  <th className="py-3 px-2 text-right w-28">Rate (₹)</th>
                  <th className="py-3 px-2 text-left w-32">Discount</th>
                  <th className="py-3 px-2 text-left w-28">GST %</th>
                  <th className="py-3 px-2 text-left w-28">Tax Regime</th>
                  <th className="py-3 px-3 text-right w-28">Amount (₹)</th>
                  <th className="py-3 px-2 w-10" />
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => {
                  const cLine = calc.items[idx] || {};
                  return (
                    <tr key={idx} className="border-b border-slate-100 align-top hover:bg-[#F7F8FA]/60">
                      <td className="p-3 font-bold text-[#64748B] pt-4">{idx + 1}</td>
                      <td className="p-2.5 space-y-1.5">
                        <input
                          required
                          value={it.productName}
                          onChange={(e) => updateItem(idx, { productName: e.target.value })}
                          placeholder="Type item or product description..."
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold"
                        />
                        <input
                          value={it.hsnSac}
                          onChange={(e) => updateItem(idx, { hsnSac: e.target.value })}
                          placeholder="HSN / SAC Code (optional)"
                          className="w-40 h-7 px-2 rounded-lg border border-slate-200 bg-[#F7F8FA] font-mono text-[11px]"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          value={it.quantity}
                          onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                          className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-right font-semibold"
                        />
                      </td>
                      <td className="p-2.5 space-y-1">
                        <select
                          value={it.unit}
                          onChange={(e) => updateItem(idx, { unit: e.target.value })}
                          className="w-full h-9 px-1.5 rounded-lg border border-slate-300 bg-white"
                        >
                          {(meta.units?.length ? meta.units : [{ code: 'PCS', label: 'PCS' }, { code: 'KG', label: 'KG' }, { code: 'OTHER', label: 'Other' }]).map((u) => (
                            <option key={u.code} value={u.code}>{u.code}</option>
                          ))}
                        </select>
                        {it.unit === 'OTHER' && (
                          <input
                            value={it.customUnit}
                            onChange={(e) => updateItem(idx, { customUnit: e.target.value })}
                            placeholder="Unit"
                            className="w-full h-7 px-2 rounded-lg border border-slate-300 bg-white font-mono text-[11px]"
                          />
                        )}
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={it.unitPrice}
                          onChange={(e) => updateItem(idx, { unitPrice: e.target.value })}
                          placeholder="0.00"
                          className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-right"
                        />
                      </td>
                      <td className="p-2.5">
                        <div className="flex gap-1">
                          <select
                            value={it.discountType}
                            onChange={(e) => updateItem(idx, { discountType: e.target.value })}
                            className="h-9 px-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                          >
                            <option value="FIXED">₹</option>
                            <option value="PERCENT">%</option>
                          </select>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={it.discountValue}
                            onChange={(e) => updateItem(idx, { discountValue: e.target.value })}
                            className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-right"
                          />
                        </div>
                      </td>
                      <td className="p-2.5">
                        {!it.customRateMode ? (
                          <select
                            disabled={calc.zeroTaxDoc}
                            value={calc.zeroTaxDoc ? 0 : it.gstRate}
                            onChange={(e) => {
                              if (e.target.value === 'CUSTOM') updateItem(idx, { customRateMode: true });
                              else updateItem(idx, { gstRate: Number(e.target.value) });
                            }}
                            className="w-full h-9 px-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                          >
                            {(meta.gstRates || [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28]).map((r) => (
                              <option key={r} value={r}>{r}%</option>
                            ))}
                            {settings.allowCustomGstRate !== false && !calc.zeroTaxDoc && <option value="CUSTOM">Custom</option>}
                          </select>
                        ) : (
                          <div className="flex gap-1">
                            <input type="number" step="any" min="0" max="100" value={it.gstRate} onChange={(e) => updateItem(idx, { gstRate: e.target.value })} className="w-full h-9 px-1.5 rounded-lg border border-slate-300 bg-white" />
                            <button type="button" onClick={() => updateItem(idx, { customRateMode: false, gstRate: defaultGst })} className="px-1.5 rounded border text-[10px]">Std</button>
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">
                        <select
                          disabled={calc.zeroTaxDoc}
                          value={cLine.taxTreatment || ''}
                          onChange={(e) => updateItem(idx, { taxTreatment: e.target.value })}
                          className="w-full h-9 px-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                        >
                          {!calc.zeroTaxDoc && (
                            <option value={calc.isIntraState ? 'CGST_SGST' : 'IGST'}>{calc.isIntraState ? 'CGST+SGST' : 'IGST'}</option>
                          )}
                          <option value="EXEMPT">Exempt</option>
                          <option value="NIL_RATED">Nil Rated</option>
                          <option value="NON_GST">Non-GST</option>
                        </select>
                      </td>
                      <td className="p-3 text-right font-extrabold text-[#101827] pt-4">
                        {fmt(cLine.lineTotal)}
                      </td>
                      <td className="p-2.5 pt-3.5 text-center">
                        {items.length > 1 && (
                          <button type="button" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))} className="text-rose-600 p-1 rounded-lg hover:bg-rose-50">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="p-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setItems((p) => [...p, makeBlankItem(defaultUnit, defaultGst, isZeroTaxBusiness)])}
              className="px-4 py-2 rounded-xl bg-[#F7F8FA] border border-slate-300 hover:border-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4 text-[#12B8A6]" /> Add New Row
            </button>
          </div>
        </div>

        {/* C. Split Summary Row: Left (Notes, Terms, Payment) | Right (Totals Box) */}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: Notes, Terms & Payment */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div>
              <label className="block font-bold text-[#101827] mb-1">Customer Notes</label>
              <textarea
                rows={2}
                value={customerNotes}
                onChange={(e) => { setCustomerNotes(e.target.value); setDirty(true); }}
                placeholder="Thanks for your business."
                className="w-full p-2.5 rounded-xl border border-slate-300"
              />
              <div className="text-[11px] text-[#64748B] mt-0.5">Will be displayed on the invoice</div>
            </div>

            <div>
              <label className="block font-bold text-[#101827] mb-1">Terms &amp; Conditions</label>
              <textarea
                rows={3}
                value={termsAndConditions}
                onChange={(e) => { setTermsAndConditions(e.target.value); setDirty(true); }}
                placeholder="Enter the terms and conditions of your business to be displayed in your transaction"
                className="w-full p-2.5 rounded-xl border border-slate-300"
              />
              <div className="mt-2 p-2.5 rounded-xl bg-[#F7F8FA] border border-slate-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
                <div className="text-[#475569]">
                  <strong>Bank on Bill:</strong>{' '}
                  {settings.bankName || settings.bankAccountNo || settings.bankIfsc
                    ? `${settings.bankName || '—'} • A/C: ${settings.bankAccountNo || '—'} • IFSC: ${settings.bankIfsc || '—'}`
                    : 'Not set yet (shows "-")'}
                </div>
                <Link to="/quick-billing/business" className="text-[#0F766E] font-extrabold underline shrink-0">
                  Edit Bank &amp; Terms in Business Profile →
                </Link>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 grid sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Payment Method</label>
                <select value={paymentMethod} onChange={(e) => { setPaymentMethod(e.target.value); setDirty(true); }} className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
                  {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Amount Received (₹)</label>
                <div className="flex gap-1">
                  <input type="number" min="0" step="any" value={paidAmount} onChange={(e) => { setPaidAmount(e.target.value); setDirty(true); }} placeholder="0.00" className="w-full h-9 px-2.5 rounded-xl border border-slate-300" />
                  <button type="button" onClick={() => setPaidAmount(String(calc.grandTotal))} className="px-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10px]">Full</button>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Payment Ref #</label>
                <input value={paymentReferenceNo} onChange={(e) => setPaymentReferenceNo(e.target.value)} placeholder="UTR / Chq No" className="w-full h-9 px-2.5 rounded-xl border border-slate-300" />
              </div>
            </div>
          </div>

          {/* Right: Clean Zoho-Style Calculation & Additional Charges Box */}
          <div className="lg:col-span-6 bg-[#F7F8FA] rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between text-sm font-bold text-[#101827]">
              <span>Sub Total</span>
              <span>{fmt(calc.subtotalGross)}</span>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 font-semibold text-[#334155]">Invoice Discount</span>
              <div className="col-span-5 flex gap-1">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={invoiceDiscountValue}
                  onChange={(e) => { setInvoiceDiscountValue(e.target.value); setDirty(true); }}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-right"
                />
                <select
                  value={invoiceDiscountType}
                  onChange={(e) => { setInvoiceDiscountType(e.target.value); setDirty(true); }}
                  className="h-8 px-2 rounded-lg border border-slate-300 bg-white font-bold"
                >
                  <option value="PERCENT">%</option>
                  <option value="FIXED">₹</option>
                </select>
              </div>
              <span className="col-span-3 text-right font-semibold text-[#101827]">{fmt(calc.totalDiscount)}</span>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 font-semibold text-[#334155]">Freight Charges</span>
              <div className="col-span-5">
                <input type="number" min="0" step="any" value={freightCharge} onChange={(e) => { setFreightCharge(e.target.value); setDirty(true); }} className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-right" />
              </div>
              <span className="col-span-3 text-right">{fmt(freightCharge)}</span>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 font-semibold text-[#334155]">Insurance</span>
              <div className="col-span-5">
                <input type="number" min="0" step="any" value={insuranceCharge} onChange={(e) => { setInsuranceCharge(e.target.value); setDirty(true); }} className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-right" />
              </div>
              <span className="col-span-3 text-right">{fmt(insuranceCharge)}</span>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 font-semibold text-[#334155]">Packing &amp; Forwarding</span>
              <div className="col-span-5">
                <input type="number" min="0" step="any" value={packingForwardingCharge} onChange={(e) => { setPackingForwardingCharge(e.target.value); setDirty(true); }} className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-right" />
              </div>
              <span className="col-span-3 text-right">{fmt(packingForwardingCharge)}</span>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 font-semibold text-[#334155]">Other / Charges GST</span>
              <div className="col-span-5 grid grid-cols-2 gap-1">
                <input type="number" min="0" step="any" value={otherCharge} onChange={(e) => { setOtherCharge(e.target.value); setDirty(true); }} placeholder="Other ₹" className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-right" />
                <select disabled={calc.zeroTaxDoc} value={calc.zeroTaxDoc ? 0 : additionalChargesTaxRate} onChange={(e) => { setAdditionalChargesTaxRate(Number(e.target.value)); setDirty(true); }} className="h-8 px-1.5 rounded-lg border border-slate-300 bg-white">
                  {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}% Tax</option>)}
                </select>
              </div>
              <span className="col-span-3 text-right">{fmt(Number(otherCharge || 0) + Number(calc.additionalChargesTaxTotal || 0))}</span>
            </div>

            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 font-semibold text-[#334155]">Adjustment (+/-)</span>
              <div className="col-span-5">
                <input type="number" step="any" value={adjustmentAmount} onChange={(e) => { setAdjustmentAmount(e.target.value); setDirty(true); }} placeholder="0.00" className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-right" />
              </div>
              <span className="col-span-3 text-right">{fmt(adjustmentAmount)}</span>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-1 text-xs">
              <div className="flex justify-between text-[#475569]"><span>Taxable Value</span><span>₹{fmt(calc.taxableTotal)}</span></div>
              {calc.isIntraState ? (
                <>
                  <div className="flex justify-between text-[#475569]"><span>CGST</span><span>₹{fmt(calc.cgstTotal)}</span></div>
                  <div className="flex justify-between text-[#475569]"><span>SGST</span><span>₹{fmt(calc.sgstTotal)}</span></div>
                </>
              ) : (
                <div className="flex justify-between text-[#475569]"><span>IGST</span><span>₹{fmt(calc.igstTotal)}</span></div>
              )}
              {Number(calc.roundOff || 0) !== 0 && (
                <div className="flex justify-between text-[#475569]"><span>Round Off</span><span>₹{fmt(calc.roundOff)}</span></div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-300 flex items-center justify-between text-base font-extrabold text-[#101827]">
              <span>Total ( ₹ )</span>
              <span>{fmt(calc.grandTotal)}</span>
            </div>
            <div className="flex justify-between text-[11px] font-bold text-[#64748B]">
              <span>Balance Due after Payment</span>
              <span className={Number(calc.balanceDue) > 0 ? 'text-amber-700' : 'text-emerald-700'}>₹{fmt(calc.balanceDue)}</span>
            </div>
          </div>
        </div>

        {/* Sticky Zoho-Style Action Footer */}
        <div className="sticky bottom-0 z-20 bg-white border border-slate-200 rounded-2xl shadow-[0_-6px_24px_rgba(16,24,39,0.08)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => submitBill('DRAFT')}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 font-bold text-[#101827] inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save as Draft
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => submitBill('ISSUE')}
              className="px-6 py-2.5 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-extrabold text-sm inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busy ? 'Generating...' : 'Save & Generate Bill'}
            </button>
            <button
              type="button"
              onClick={() => navigate(listPath)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-bold text-[#475569]"
            >
              Cancel
            </button>
          </div>

          <div className="text-right">
            <div className="text-sm font-extrabold text-[#101827]">Total Amount: ₹ {fmt(calc.grandTotal)}</div>
            <div className="text-[11px] text-[#64748B] font-semibold">Total Quantity: {calc.totalQuantity || 0}</div>
          </div>
        </div>

        {/* BELOW-FOLD FULL-WIDTH LIVE INVOICE PREVIEW (Visible cleanly when scrolling down!) */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-extrabold text-sm text-[#101827]">Live Tax Invoice Preview</div>
              <div className="text-[11px] text-[#64748B]">Updates automatically as you fill items above • Scroll down anytime to inspect your printable bill</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['A4', 'COMPACT', 'THERMAL_80', 'THERMAL_58'].map((l) => (
                <button key={l} type="button" onClick={() => setPreviewLayout(l)} className={`px-2.5 py-1 rounded-lg font-bold ${previewLayout === l ? 'bg-[#101827] text-white' : 'bg-[#F7F8FA] text-[#475569]'}`}>
                  {l.replace('THERMAL_', '')}
                </button>
              ))}
              {previewLayout === 'A4' && (
                <select value={pdfOrientation} onChange={(e) => setPdfOrientation(e.target.value)} className="h-7 px-2.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold">
                  <option value="LANDSCAPE">Landscape PDF</option>
                  <option value="PORTRAIT">Portrait PDF</option>
                </select>
              )}
            </div>
          </div>

          <QuickBillingPreview
            business={activeBusiness}
            settings={settings}
            layout={previewLayout}
            orientation={pdfOrientation}
            copyType={copyType}
            invoiceNo={invoiceNo || nextAutoNo || 'AUTO-NEXT'}
            invoiceDate={invoiceDate}
            dueDate={dueDate}
            supplyDate={supplyDate}
            invoiceType={invoiceType}
            placeOfSupply={placeOfSupply}
            placeOfSupplyCode={placeOfSupplyCode}
            reverseCharge={reverseCharge}
            transportMode={transportMode}
            vehicleNumber={vehicleNumber}
            customer={customer}
            consignee={consigneeSameAsBilling ? { sameAsBilling: true } : { sameAsBilling: false, ...consignee }}
            calc={calc}
            paymentMethod={paymentMethod}
            termsAndConditions={termsAndConditions}
          />
        </div>
      </div>

      {shareOpen && savedInvoice && (
        <QuickBillingShareModal businessId={activeBusinessId} invoice={savedInvoice} onClose={() => setShareOpen(false)} />
      )}
    </QuickBillingLayout>
  );
}
