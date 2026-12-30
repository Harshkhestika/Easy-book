import Decimal from 'decimal.js';
import { AppError } from '../../middleware/errorHandler.js';
import { STANDARD_GST_RATES, resolveStateAndCode } from './indianStates.js';

export function resolveFinancialYear(dateInput = new Date(), configuredFy = null) {
  if (configuredFy && /^\d{4}-\d{2}$/.test(String(configuredFy).trim())) {
    return String(configuredFy).trim();
  }
  const dt = new Date(dateInput);
  const year = dt.getUTCFullYear();
  const month = dt.getUTCMonth(); // 0=Jan..3=Apr
  const startYear = month >= 3 ? year : year - 1;
  const endTwo = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endTwo}`;
}

export function validateBusinessInvoiceRules({ business, invoiceType, items, placeOfSupply, placeOfSupplyCode, allowCustomGstRate = true }) {
  const gstStatus = business?.gstStatus || 'UNREGISTERED';
  const type = invoiceType || (gstStatus === 'REGULAR' || gstStatus === 'SEZ_EXPORT' ? 'TAX_INVOICE' : 'BILL_OF_SUPPLY');

  // Unregistered & Composition businesses cannot issue Tax Invoices collecting ordinary GST
  if ((gstStatus === 'UNREGISTERED' || gstStatus === 'COMPOSITION') && type === 'TAX_INVOICE') {
    throw new AppError(
      `${gstStatus === 'COMPOSITION' ? 'Composition Scheme' : 'Unregistered'} businesses cannot issue a GST Tax Invoice. Choose Bill of Supply, Estimate, or Proforma.`,
      400,
      'QB_TAX_INVOICE_NOT_ALLOWED'
    );
  }

  const supplierState = resolveStateAndCode(business?.stateCode || business?.state || 'Delhi', 'Delhi', '07');
  const posResolved = resolveStateAndCode(placeOfSupplyCode || placeOfSupply || supplierState.code, supplierState.name, supplierState.code);
  const isIntraState = supplierState.code === posResolved.code;
  const zeroTaxDocument = gstStatus === 'UNREGISTERED' || gstStatus === 'COMPOSITION' || type === 'BILL_OF_SUPPLY';

  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('At least one line item is required', 400, 'QB_NO_ITEMS');
  }

  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (!it.productName || !String(it.productName).trim()) {
      throw new AppError(`Item #${i + 1}: product name is required`, 400, 'QB_ITEM_NAME_REQUIRED');
    }
    const qty = Number(it.quantity);
    const price = Number(it.unitPrice);
    const rate = Number(it.gstRate || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new AppError(`Item #${i + 1}: quantity must be greater than 0`, 400, 'QB_INVALID_QTY');
    }
    if (!Number.isFinite(price) || price < 0) {
      throw new AppError(`Item #${i + 1}: price cannot be negative`, 400, 'QB_INVALID_PRICE');
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      throw new AppError(`Item #${i + 1}: GST rate must be between 0 and 100`, 400, 'QB_INVALID_GST_RATE');
    }
    if (!zeroTaxDocument && rate > 0 && !STANDARD_GST_RATES.includes(rate) && !allowCustomGstRate) {
      throw new AppError(`Item #${i + 1}: custom GST rate ${rate}% is disabled in billing settings`, 403, 'QB_CUSTOM_RATE_DISABLED');
    }
    if (zeroTaxDocument && rate > 0) {
      throw new AppError(
        `Item #${i + 1}: GST rate must be 0% for ${type === 'BILL_OF_SUPPLY' ? 'Bill of Supply' : `${gstStatus} business`}`,
        400,
        'QB_GST_NOT_APPLICABLE'
      );
    }

    const reqTreatment = it.taxTreatment ? String(it.taxTreatment).toUpperCase() : null;
    if (!zeroTaxDocument && reqTreatment && !['EXEMPT', 'NIL_RATED', 'NON_GST'].includes(reqTreatment)) {
      if (isIntraState && reqTreatment === 'IGST') {
        throw new AppError(
          `Item #${i + 1}: IGST cannot be charged on intra-state supply (${supplierState.name} -> ${posResolved.name}); use CGST + SGST.`,
          400,
          'QB_INVALID_TAX_TREATMENT'
        );
      }
      if (!isIntraState && reqTreatment === 'CGST_SGST') {
        throw new AppError(
          `Item #${i + 1}: CGST + SGST cannot be charged on inter-state supply (${supplierState.name} -> ${posResolved.name}); use IGST.`,
          400,
          'QB_INVALID_TAX_TREATMENT'
        );
      }
    }
  }

  return { type, supplierState, posResolved, isIntraState, zeroTaxDocument };
}

export function computeQuickBillingInvoice({
  business,
  settings,
  invoiceType,
  placeOfSupply,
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
  roundOffEnabled = true
}) {
  const { type, supplierState, posResolved, isIntraState, zeroTaxDocument } = validateBusinessInvoiceRules({
    business,
    invoiceType,
    items,
    placeOfSupply,
    placeOfSupplyCode,
    allowCustomGstRate: settings?.allowCustomGstRate ?? true
  });

  // Step 1 & 2: Compute line gross and item-level discount first
  let subtotalGross = new Decimal(0);
  let itemDiscountTotal = new Decimal(0);
  let netAfterItemDiscounts = new Decimal(0);

  const stageOneLines = items.map((item, idx) => {
    const qty = new Decimal(item.quantity);
    const price = new Decimal(item.unitPrice);
    const gross = qty.mul(price).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const dType = String(item.discountType || 'FIXED').toUpperCase() === 'PERCENT' ? 'PERCENT' : 'FIXED';
    const rawDVal = Decimal.max(0, new Decimal(item.discountValue || 0));
    let itemDisc = new Decimal(0);
    if (dType === 'PERCENT') {
      const clampedPct = Decimal.min(100, rawDVal);
      itemDisc = gross.mul(clampedPct).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else {
      itemDisc = Decimal.min(gross, rawDVal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }

    const afterItem = Decimal.max(0, gross.minus(itemDisc));
    subtotalGross = subtotalGross.plus(gross);
    itemDiscountTotal = itemDiscountTotal.plus(itemDisc);
    netAfterItemDiscounts = netAfterItemDiscounts.plus(afterItem);

    return {
      sortOrder: idx,
      productName: String(item.productName).trim(),
      hsnSac: item.hsnSac ? String(item.hsnSac).trim() : null,
      quantity: qty,
      unit: String(item.unit || 'PCS').trim(),
      unitPrice: price,
      grossAmount: gross,
      discountType: dType,
      discountValue: rawDVal,
      discountAmount: itemDisc,
      afterItem,
      requestedTreatment: item.taxTreatment ? String(item.taxTreatment).toUpperCase() : null,
      rawGstRate: zeroTaxDocument ? new Decimal(0) : new Decimal(item.gstRate || 0)
    };
  });

  // Step 3: Compute invoice-level discount AFTER item discounts & BEFORE GST
  const invDType = String(invoiceDiscountType || 'FIXED').toUpperCase() === 'PERCENT' ? 'PERCENT' : 'FIXED';
  const rawInvDVal = Decimal.max(0, new Decimal(invoiceDiscountValue || 0));
  let invoiceDiscountAmount = new Decimal(0);
  if (invDType === 'PERCENT') {
    const pct = Decimal.min(100, rawInvDVal);
    invoiceDiscountAmount = netAfterItemDiscounts.mul(pct).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else {
    invoiceDiscountAmount = Decimal.min(netAfterItemDiscounts, rawInvDVal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  // Step 4: Proportionally allocate invoice discount across lines before GST (exact penny conservation)
  let remainingInvDisc = invoiceDiscountAmount;
  let taxableTotal = new Decimal(0);
  let cgstTotal = new Decimal(0);
  let sgstTotal = new Decimal(0);
  let igstTotal = new Decimal(0);

  const computedItems = stageOneLines.map((line, idx) => {
    let allocInvDisc = new Decimal(0);
    if (invoiceDiscountAmount.gt(0) && netAfterItemDiscounts.gt(0)) {
      if (idx === stageOneLines.length - 1) {
        allocInvDisc = Decimal.min(line.afterItem, remainingInvDisc);
      } else {
        allocInvDisc = invoiceDiscountAmount
          .mul(line.afterItem)
          .div(netAfterItemDiscounts)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        allocInvDisc = Decimal.min(line.afterItem, Decimal.min(allocInvDisc, remainingInvDisc));
      }
      remainingInvDisc = Decimal.max(0, remainingInvDisc.minus(allocInvDisc));
    }

    const taxableAmount = Decimal.max(0, line.afterItem.minus(allocInvDisc)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    // Determine effective tax treatment
    let taxTreatment = 'EXEMPT';
    let effectiveGstRate = line.rawGstRate;
    if (zeroTaxDocument) {
      taxTreatment = line.requestedTreatment && ['NIL_RATED', 'NON_GST'].includes(line.requestedTreatment)
        ? line.requestedTreatment
        : 'EXEMPT';
      effectiveGstRate = new Decimal(0);
    } else if (line.requestedTreatment && ['EXEMPT', 'NIL_RATED', 'NON_GST'].includes(line.requestedTreatment)) {
      taxTreatment = line.requestedTreatment;
      effectiveGstRate = new Decimal(0);
    } else if (effectiveGstRate.eq(0)) {
      taxTreatment = line.requestedTreatment || 'NIL_RATED';
    } else {
      taxTreatment = isIntraState ? 'CGST_SGST' : 'IGST';
    }

    const taxAmount = taxableAmount.mul(effectiveGstRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    let cgstRate = new Decimal(0);
    let sgstRate = new Decimal(0);
    let igstRate = new Decimal(0);
    let cgstAmount = new Decimal(0);
    let sgstAmount = new Decimal(0);
    let igstAmount = new Decimal(0);

    if (taxAmount.gt(0) || effectiveGstRate.gt(0)) {
      if (taxTreatment === 'CGST_SGST') {
        cgstRate = effectiveGstRate.div(2);
        sgstRate = effectiveGstRate.div(2);
        cgstAmount = taxAmount.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        sgstAmount = taxAmount.minus(cgstAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      } else if (taxTreatment === 'IGST') {
        igstRate = effectiveGstRate;
        igstAmount = taxAmount;
      }
    }

    const lineTotal = taxableAmount.plus(cgstAmount).plus(sgstAmount).plus(igstAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    taxableTotal = taxableTotal.plus(taxableAmount);
    cgstTotal = cgstTotal.plus(cgstAmount);
    sgstTotal = sgstTotal.plus(sgstAmount);
    igstTotal = igstTotal.plus(igstAmount);

    const rateNum = Number(effectiveGstRate.toFixed(2));
    return {
      sortOrder: line.sortOrder,
      productName: line.productName,
      hsnSac: line.hsnSac,
      quantity: line.quantity.toFixed(3),
      unit: line.unit,
      unitPrice: line.unitPrice.toFixed(2),
      grossAmount: line.grossAmount.toFixed(2),
      discountType: line.discountType,
      discountValue: line.discountValue.toFixed(2),
      discountAmount: line.discountAmount.toFixed(2),
      allocatedInvDiscount: allocInvDisc.toFixed(2),
      taxableAmount: taxableAmount.toFixed(2),
      gstRate: effectiveGstRate.toFixed(2),
      isCustomRate: rateNum > 0 && !STANDARD_GST_RATES.includes(rateNum),
      taxTreatment,
      cgstRate: cgstRate.toFixed(2),
      cgstAmount: cgstAmount.toFixed(2),
      sgstRate: sgstRate.toFixed(2),
      sgstAmount: sgstAmount.toFixed(2),
      igstRate: igstRate.toFixed(2),
      igstAmount: igstAmount.toFixed(2),
      taxAmount: taxAmount.toFixed(2),
      lineTotal: lineTotal.toFixed(2)
    };
  });

  const frCharge = Decimal.max(0, new Decimal(freightCharge || 0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const insCharge = Decimal.max(0, new Decimal(insuranceCharge || 0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const pfCharge = Decimal.max(0, new Decimal(packingForwardingCharge || 0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const dCharge = Decimal.max(0, new Decimal(deliveryCharge || 0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const pCharge = Decimal.max(0, new Decimal(packagingCharge || 0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const tCharge = Decimal.max(0, new Decimal(transportCharge || 0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const oCharge = Decimal.max(0, new Decimal(otherCharge || 0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const otherChargesTotal = frCharge.plus(insCharge).plus(pfCharge).plus(dCharge).plus(pCharge).plus(tCharge).plus(oCharge).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  // Additional charges GST (if applicable & configured > 0 on taxable invoice)
  const effChargesTaxRate = zeroTaxDocument ? new Decimal(0) : Decimal.max(0, Decimal.min(100, new Decimal(additionalChargesTaxRate || 0)));
  const additionalChargesTaxTotal = otherChargesTotal.gt(0) && effChargesTaxRate.gt(0)
    ? otherChargesTotal.mul(effChargesTaxRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    : new Decimal(0);

  if (additionalChargesTaxTotal.gt(0)) {
    if (isIntraState) {
      const c = additionalChargesTaxTotal.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const s = additionalChargesTaxTotal.minus(c).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      cgstTotal = cgstTotal.plus(c);
      sgstTotal = sgstTotal.plus(s);
    } else {
      igstTotal = igstTotal.plus(additionalChargesTaxTotal);
    }
  }

  const taxTotal = cgstTotal.plus(sgstTotal).plus(igstTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const totalDiscount = itemDiscountTotal.plus(invoiceDiscountAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  // Include taxable charges into total taxable base when charges carry tax, or add after taxable lines cleanly
  const totalTaxableWithCharges = taxableTotal.plus(otherChargesTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const adjAmt = new Decimal(adjustmentAmount || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const exactGrand = totalTaxableWithCharges.plus(taxTotal).plus(adjAmt);

  const doRound = settings?.roundOffEnabled ?? roundOffEnabled ?? true;
  const grandTotal = doRound ? exactGrand.toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : exactGrand.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const roundOff = grandTotal.minus(exactGrand).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    invoiceType: type,
    placeOfSupply: posResolved.name,
    placeOfSupplyCode: posResolved.code,
    supplierStateName: supplierState.name,
    supplierStateCode: supplierState.code,
    isIntraState,
    items: computedItems,
    subtotalGross: subtotalGross.toFixed(2),
    itemDiscountTotal: itemDiscountTotal.toFixed(2),
    invoiceDiscountType: invDType,
    invoiceDiscountValue: rawInvDVal.toFixed(2),
    invoiceDiscountAmount: invoiceDiscountAmount.toFixed(2),
    totalDiscount: totalDiscount.toFixed(2),
    taxableTotal: taxableTotal.toFixed(2),
    cgstTotal: cgstTotal.toFixed(2),
    sgstTotal: sgstTotal.toFixed(2),
    igstTotal: igstTotal.toFixed(2),
    taxTotal: taxTotal.toFixed(2),
    freightCharge: frCharge.toFixed(2),
    insuranceCharge: insCharge.toFixed(2),
    packingForwardingCharge: pfCharge.toFixed(2),
    deliveryCharge: dCharge.toFixed(2),
    packagingCharge: pCharge.toFixed(2),
    transportCharge: tCharge.toFixed(2),
    otherCharge: oCharge.toFixed(2),
    otherChargesTotal: otherChargesTotal.toFixed(2),
    additionalChargesTaxRate: effChargesTaxRate.toFixed(2),
    additionalChargesTaxTotal: additionalChargesTaxTotal.toFixed(2),
    adjustmentAmount: adjAmt.toFixed(2),
    roundOff: roundOff.toFixed(2),
    grandTotal: grandTotal.toFixed(2)
  };
}

export function computePaymentAndInvoiceStatus({ currentStatus, grandTotal, paidAmount, dueDate }) {
  const g = new Decimal(grandTotal || 0);
  const p = Decimal.max(0, new Decimal(paidAmount || 0));
  const balance = Decimal.max(0, g.minus(p)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  let paymentStatus = 'UNPAID';
  if (g.eq(0) || p.gte(g)) paymentStatus = 'PAID';
  else if (p.gt(0)) paymentStatus = 'PARTIAL';

  if (currentStatus === 'CANCELLED') {
    return { paymentStatus: 'NA', invoiceStatus: 'CANCELLED', balanceDue: '0.00' };
  }
  if (currentStatus === 'DRAFT') {
    return { paymentStatus, invoiceStatus: 'DRAFT', balanceDue: balance.toFixed(2) };
  }

  let invoiceStatus = 'ISSUED';
  if (paymentStatus === 'PAID') {
    invoiceStatus = 'PAID';
  } else if (paymentStatus === 'PARTIAL') {
    invoiceStatus = 'PARTIALLY_PAID';
  } else if (dueDate && new Date(dueDate) < new Date() && balance.gt(0)) {
    invoiceStatus = 'OVERDUE';
  }

  return { paymentStatus, invoiceStatus, balanceDue: balance.toFixed(2) };
}
