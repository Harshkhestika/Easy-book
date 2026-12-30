const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seven', 'Eighty', 'Ninety'];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}
function threeDigits(n) {
  if (n < 100) return twoDigits(n);
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigits(n % 100)}` : ''}`;
}

export function numberToIndianWordsClient(amount) {
  const num = Math.round(Number(amount) || 0);
  if (num === 0) return 'Rupees Zero Only';
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;
  const parts = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return `Rupees ${parts.join(' ')} Only`;
}

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function calculateQuickBillPreview({
  business,
  settings,
  invoiceType,
  placeOfSupplyCode,
  items = [],
  invoiceDiscountType = 'FIXED',
  invoiceDiscountValue = 0,
  freightCharge = 0,
  insuranceCharge = 0,
  packingForwardingCharge = 0,
  deliveryCharge = 0,
  packagingCharge = 0,
  transportCharge = 0,
  otherCharge = 0,
  additionalChargesTaxRate = 0,
  adjustmentAmount = 0,
  paidAmount = 0
}) {
  const gstStatus = business?.gstStatus || 'UNREGISTERED';
  const zeroTaxDoc = gstStatus === 'UNREGISTERED' || gstStatus === 'COMPOSITION' || invoiceType === 'BILL_OF_SUPPLY';
  const supCode = String(business?.stateCode || '07').padStart(2, '0');
  const posCode = String(placeOfSupplyCode || supCode).padStart(2, '0');
  const isIntraState = supCode === posCode;

  let subtotalGross = 0;
  let itemDiscountTotal = 0;
  let netAfterItem = 0;
  let totalQuantity = 0;

  const s1 = items.map((it) => {
    const qty = Math.max(0, Number(it.quantity) || 0);
    const price = Math.max(0, Number(it.unitPrice) || 0);
    const gross = r2(qty * price);
    const dVal = Math.max(0, Number(it.discountValue) || 0);
    const dType = it.discountType === 'PERCENT' ? 'PERCENT' : 'FIXED';
    const itemDisc = dType === 'PERCENT' ? r2((gross * Math.min(100, dVal)) / 100) : r2(Math.min(gross, dVal));
    const afterItem = Math.max(0, r2(gross - itemDisc));

    totalQuantity = r2(totalQuantity + qty);
    subtotalGross = r2(subtotalGross + gross);
    itemDiscountTotal = r2(itemDiscountTotal + itemDisc);
    netAfterItem = r2(netAfterItem + afterItem);
    return { ...it, gross, itemDisc, afterItem };
  });

  const invDVal = Math.max(0, Number(invoiceDiscountValue) || 0);
  const invDiscAmt = invoiceDiscountType === 'PERCENT'
    ? r2((netAfterItem * Math.min(100, invDVal)) / 100)
    : r2(Math.min(netAfterItem, invDVal));

  let remInv = invDiscAmt;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  const computedItems = s1.map((it, idx) => {
    let allocInv = 0;
    if (invDiscAmt > 0 && netAfterItem > 0) {
      if (idx === s1.length - 1) allocInv = Math.min(it.afterItem, remInv);
      else allocInv = Math.min(it.afterItem, remInv, r2((invDiscAmt * it.afterItem) / netAfterItem));
      remInv = Math.max(0, r2(remInv - allocInv));
    }
    const taxableAmount = Math.max(0, r2(it.afterItem - allocInv));

    let treatment = it.taxTreatment;
    let rate = zeroTaxDoc ? 0 : Math.max(0, Number(it.gstRate) || 0);
    if (zeroTaxDoc || ['EXEMPT', 'NIL_RATED', 'NON_GST'].includes(treatment) || rate === 0) {
      rate = 0;
      treatment = ['EXEMPT', 'NIL_RATED', 'NON_GST'].includes(treatment) ? treatment : 'EXEMPT';
    } else {
      treatment = isIntraState ? 'CGST_SGST' : 'IGST';
    }

    const taxAmt = r2((taxableAmount * rate) / 100);
    let cgst = 0; let sgst = 0; let igst = 0;
    let cgstRate = 0; let sgstRate = 0; let igstRate = 0;
    if (treatment === 'CGST_SGST') {
      cgstRate = r2(rate / 2);
      sgstRate = r2(rate / 2);
      cgst = r2(taxAmt / 2);
      sgst = r2(taxAmt - cgst);
    } else if (treatment === 'IGST') {
      igstRate = rate;
      igst = taxAmt;
    }

    taxableTotal = r2(taxableTotal + taxableAmount);
    cgstTotal = r2(cgstTotal + cgst);
    sgstTotal = r2(sgstTotal + sgst);
    igstTotal = r2(igstTotal + igst);

    return {
      ...it,
      grossAmount: it.gross,
      taxableAmount,
      gstRate: rate,
      taxTreatment: treatment,
      cgstRate,
      sgstRate,
      igstRate,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      taxAmount: taxAmt,
      lineTotal: r2(taxableAmount + cgst + sgst + igst)
    };
  });

  const fr = Math.max(0, r2(Number(freightCharge) || 0));
  const ins = Math.max(0, r2(Number(insuranceCharge) || 0));
  const pf = Math.max(0, r2(Number(packingForwardingCharge) || 0));
  const del = Math.max(0, r2(Number(deliveryCharge) || 0));
  const pkg = Math.max(0, r2(Number(packagingCharge) || 0));
  const trn = Math.max(0, r2(Number(transportCharge) || 0));
  const oth = Math.max(0, r2(Number(otherCharge) || 0));
  const otherChargesTotal = r2(fr + ins + pf + del + pkg + trn + oth);

  const effChgRate = zeroTaxDoc ? 0 : Math.max(0, Math.min(100, Number(additionalChargesTaxRate) || 0));
  const additionalChargesTaxTotal = otherChargesTotal > 0 && effChgRate > 0 ? r2((otherChargesTotal * effChgRate) / 100) : 0;
  if (additionalChargesTaxTotal > 0) {
    if (isIntraState) {
      const c = r2(additionalChargesTaxTotal / 2);
      const s = r2(additionalChargesTaxTotal - c);
      cgstTotal = r2(cgstTotal + c);
      sgstTotal = r2(sgstTotal + s);
    } else {
      igstTotal = r2(igstTotal + additionalChargesTaxTotal);
    }
  }

  const taxTotal = r2(cgstTotal + sgstTotal + igstTotal);
  const totalDiscount = r2(itemDiscountTotal + invDiscAmt);
  const totalTaxableWithCharges = r2(taxableTotal + otherChargesTotal);
  const adjAmt = r2(Number(adjustmentAmount) || 0);
  const exactGrand = r2(totalTaxableWithCharges + taxTotal + adjAmt);
  const doRound = settings?.roundOffEnabled ?? true;
  const grandTotal = doRound ? Math.round(exactGrand) : exactGrand;
  const roundOff = r2(grandTotal - exactGrand);
  const paid = Math.max(0, Math.min(grandTotal, Number(paidAmount) || 0));
  const balanceDue = Math.max(0, r2(grandTotal - paid));

  return {
    isIntraState,
    zeroTaxDoc,
    totalQuantity,
    items: computedItems,
    subtotalGross,
    itemDiscountTotal,
    invoiceDiscountAmount: invDiscAmt,
    totalDiscount,
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    freightCharge: fr,
    insuranceCharge: ins,
    packingForwardingCharge: pf,
    deliveryCharge: del,
    packagingCharge: pkg,
    transportCharge: trn,
    otherCharge: oth,
    otherChargesTotal,
    additionalChargesTaxRate: effChgRate,
    additionalChargesTaxTotal,
    adjustmentAmount: adjAmt,
    roundOff,
    grandTotal,
    paidAmount: paid,
    balanceDue
  };
}
