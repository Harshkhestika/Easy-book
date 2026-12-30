import Decimal from 'decimal.js';
import { AppError } from '../middleware/errorHandler.js';

const INDIVISIBLE_BASE_SYMBOLS = new Set(['PCS', 'PC', 'PIECE', 'PIECES', 'NOS', 'UNIT', 'BAG', 'BAGS', 'SET', 'SETS', 'BOTTLE', 'BOTTLES']);

/**
 * Resolve conversion factor for a selected transaction unit into product base units.
 * Throws cleanly on unknown units, <= 0 conversion factors, or disallowed fractional indivisible units.
 */
export async function resolveUnitQuantity(tx, {
  company,
  product,
  quantity,
  unitSymbol,
  enforceWholeBase = false
}) {
  const qtyDec = new Decimal(quantity || 0);
  if (qtyDec.lte(0)) {
    throw new AppError(`Quantity must be greater than zero for ${product.name}`, 400, 'INVALID_QUANTITY');
  }

  const baseSymbol = (product.unitSymbol || 'PCS').toUpperCase();
  const reqSymbol = (unitSymbol || baseSymbol).trim().toUpperCase();

  if (reqSymbol === baseSymbol) {
    const isIndivisible = INDIVISIBLE_BASE_SYMBOLS.has(baseSymbol) && !product.allowFractionalBase;
    if (enforceWholeBase && isIndivisible && !company?.allowFractionalPieceSales && !qtyDec.isInteger()) {
      throw new AppError(
        `Fractional base quantity (${qtyDec.toFixed(3)} ${baseSymbol}) is not allowed for ${product.name}. Enable fractional quantities or transact in whole units.`,
        400,
        'FRACTIONAL_BASE_UNIT_FORBIDDEN'
      );
    }
    return {
      unitSymbol: baseSymbol,
      conversionFactor: new Decimal(1),
      transQuantity: qtyDec,
      baseQuantity: qtyDec
    };
  }

  const conv = await tx.productUnitConversion.findFirst({
    where: {
      companyId: product.companyId,
      productId: product.id,
      unitSymbol: reqSymbol,
      isActive: true
    }
  });

  if (!conv) {
    throw new AppError(
      `Unit "${reqSymbol}" is not configured for product "${product.name}" (base unit: ${baseSymbol})`,
      400,
      'INVALID_PRODUCT_UNIT'
    );
  }

  const factor = new Decimal(conv.conversionFactor);
  if (factor.lte(0)) {
    throw new AppError(`Invalid conversion factor for ${reqSymbol} on ${product.name}`, 400, 'INVALID_CONVERSION_FACTOR');
  }

  const baseQty = qtyDec.mul(factor);
  const isIndivisible = INDIVISIBLE_BASE_SYMBOLS.has(baseSymbol) && !product.allowFractionalBase;
  if (enforceWholeBase && isIndivisible && !company?.allowFractionalPieceSales && !baseQty.isInteger()) {
    throw new AppError(
      `Converted base quantity (${baseQty.toFixed(3)} ${baseSymbol}) must be a whole number for ${product.name}.`,
      400,
      'FRACTIONAL_BASE_UNIT_FORBIDDEN'
    );
  }

  return {
    unitSymbol: reqSymbol,
    conversionFactor: factor,
    transQuantity: qtyDec,
    baseQuantity: baseQty
  };
}
