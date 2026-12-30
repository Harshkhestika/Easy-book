import Decimal from 'decimal.js';

/**
 * Indian GST calculation engine using Decimal.js (ROUND_HALF_UP).
 * Intra-state (seller stateCode === placeOfSupplyCode) -> CGST + SGST.
 * Inter-state -> IGST.
 */
export function calculateGstLines({ items, branchStateCode, placeOfSupplyCode, isTaxInclusive = false }) {
  const isIntraState = String(branchStateCode) === String(placeOfSupplyCode);

  let taxableTotal = new Decimal(0);
  let discountTotal = new Decimal(0);
  let cgstTotal = new Decimal(0);
  let sgstTotal = new Decimal(0);
  let igstTotal = new Decimal(0);

  const computedItems = items.map((item) => {
    const qty = new Decimal(item.quantity);
    const rate = new Decimal(item.rate);
    const discount = new Decimal(item.discount || 0);
    const gstRate = new Decimal(item.gstRate);

    const gross = qty.mul(rate);
    const afterDiscount = Decimal.max(0, gross.minus(discount));
    discountTotal = discountTotal.plus(discount);

    let taxable;
    let taxAmount;
    if (isTaxInclusive) {
      taxable = afterDiscount
        .mul(100)
        .div(new Decimal(100).plus(gstRate))
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      taxAmount = afterDiscount.minus(taxable).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else {
      taxable = afterDiscount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      taxAmount = taxable.mul(gstRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }

    let cgst = new Decimal(0);
    let sgst = new Decimal(0);
    let igst = new Decimal(0);

    if (isIntraState) {
      cgst = taxAmount.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      sgst = taxAmount.minus(cgst);
    } else {
      igst = taxAmount;
    }

    const lineTotal = taxable.plus(cgst).plus(sgst).plus(igst);
    taxableTotal = taxableTotal.plus(taxable);
    cgstTotal = cgstTotal.plus(cgst);
    sgstTotal = sgstTotal.plus(sgst);
    igstTotal = igstTotal.plus(igst);

    return {
      ...item,
      quantity: qty.toFixed(3),
      rate: rate.toFixed(2),
      discount: discount.toFixed(2),
      taxable: taxable.toFixed(2),
      gstRate: gstRate.toFixed(2),
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: igst.toFixed(2),
      lineTotal: lineTotal.toFixed(2)
    };
  });

  const exactGrand = taxableTotal.plus(cgstTotal).plus(sgstTotal).plus(igstTotal);
  const roundedGrand = exactGrand.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const roundOff = roundedGrand.minus(exactGrand).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    isIntraState,
    items: computedItems,
    taxableTotal: taxableTotal.toFixed(2),
    discountTotal: discountTotal.toFixed(2),
    cgstTotal: cgstTotal.toFixed(2),
    sgstTotal: sgstTotal.toFixed(2),
    igstTotal: igstTotal.toFixed(2),
    roundOff: roundOff.toFixed(2),
    grandTotal: roundedGrand.toFixed(2)
  };
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigits(n) {
  if (n < 100) return twoDigits(n);
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigits(n % 100)}` : ''}`;
}

export function numberToIndianWords(amount) {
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
