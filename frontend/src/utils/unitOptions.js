export function getProductUnitOptions(product) {
  if (!product) return [];
  const baseSymbol = product.unitSymbol || 'PCS';
  const baseOption = {
    unitSymbol: baseSymbol,
    unitName: baseSymbol,
    conversionFactor: 1,
    isBase: true,
    isDefaultPurchase: !product.defaultPurchaseUnit || product.defaultPurchaseUnit === baseSymbol,
    isDefaultSales: !product.defaultSalesUnit || product.defaultSalesUnit === baseSymbol,
    isDefaultDispatch: !product.defaultDispatchUnit || product.defaultDispatchUnit === baseSymbol
  };

  const convs = Array.isArray(product.unitConversions)
    ? product.unitConversions
        .filter((c) => c.isActive !== false && c.unitSymbol && c.unitSymbol !== baseSymbol)
        .map((c) => ({
          unitSymbol: c.unitSymbol,
          unitName: c.unitName || c.unitSymbol,
          conversionFactor: Number(c.conversionFactor || 1),
          isBase: false,
          isDefaultPurchase: Boolean(c.isDefaultPurchase),
          isDefaultSales: Boolean(c.isDefaultSales),
          isDefaultDispatch: Boolean(c.isDefaultDispatch)
        }))
    : [];

  return [baseOption, ...convs];
}

export function getDefaultUnitForMode(product, mode = 'SALES') {
  const opts = getProductUnitOptions(product);
  if (!opts.length) return product?.unitSymbol || 'PCS';
  if (mode === 'PURCHASE') {
    const def = opts.find((o) => o.isDefaultPurchase) || opts.find((o) => o.unitSymbol === product?.defaultPurchaseUnit);
    if (def) return def.unitSymbol;
  }
  if (mode === 'DISPATCH') {
    const def = opts.find((o) => o.isDefaultDispatch) || opts.find((o) => o.unitSymbol === product?.defaultDispatchUnit);
    if (def) return def.unitSymbol;
  }
  if (mode === 'SALES') {
    const def = opts.find((o) => o.isDefaultSales) || opts.find((o) => o.unitSymbol === product?.defaultSalesUnit);
    if (def) return def.unitSymbol;
  }
  return product?.unitSymbol || 'PCS';
}

export function getConversionFactor(product, unitSymbol) {
  if (!product || !unitSymbol || unitSymbol === product.unitSymbol) return 1;
  const match = (product.unitConversions || []).find((c) => c.unitSymbol === unitSymbol && c.isActive !== false);
  return match ? Number(match.conversionFactor || 1) : 1;
}

export function formatBaseConversionPreview(product, qty, unitSymbol) {
  if (!product) return '';
  const n = Number(qty || 0);
  const sym = unitSymbol || product.unitSymbol || 'PCS';
  const factor = getConversionFactor(product, sym);
  const baseQty = Number((n * factor).toFixed(3));
  if (sym === (product.unitSymbol || 'PCS') || factor === 1) {
    return `${baseQty} ${product.unitSymbol || 'PCS'}`;
  }
  return `${n} ${sym} = ${baseQty} ${product.unitSymbol || 'PCS'} (1 ${sym} = ${factor} ${product.unitSymbol || 'PCS'})`;
}
