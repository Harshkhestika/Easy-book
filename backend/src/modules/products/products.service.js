import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextCompanySeq } from '../../utils/idGenerator.js';

export async function getProductMeta(companyId) {
  const [categories, units, taxRates] = await Promise.all([
    prisma.productCategory.findMany({ where: { companyId }, orderBy: { name: 'asc' } }),
    prisma.unit.findMany({ where: { companyId }, orderBy: { symbol: 'asc' } }),
    prisma.taxRate.findMany({ where: { companyId, isActive: true }, orderBy: { rate: 'asc' } })
  ]);
  return { categories, units, taxRates };
}

export async function createCategory(companyId, name) {
  return prisma.productCategory.upsert({
    where: { companyId_name: { companyId, name } },
    update: {},
    create: { companyId, name }
  });
}

export async function createUnit(companyId, { name, symbol }) {
  const sym = symbol.trim().toUpperCase();
  return prisma.unit.upsert({
    where: { companyId_symbol: { companyId, symbol: sym } },
    update: { name: name.trim() },
    create: { companyId, name: name.trim(), symbol: sym }
  });
}

export async function listProducts(req, { search, categoryId, productClass } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const products = await prisma.product.findMany({
    where: {
      companyId: req.companyId,
      isActive: true,
      ...(categoryId ? { categoryId } : {}),
      ...(productClass && productClass !== 'ALL' ? { productClass } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { sku: { contains: search.trim(), mode: 'insensitive' } },
              { barcode: { contains: search.trim(), mode: 'insensitive' } },
              { hsnCode: { contains: search.trim(), mode: 'insensitive' } }
            ]
          }
        : {})
    },
    include: {
      category: true,
      unit: true,
      unitConversions: { where: { isActive: true }, orderBy: { conversionFactor: 'asc' } },
      branchInventories: {
        where: isOwner
          ? {}
          : { branchId: { in: req.allowedBranchIds }, isAvailable: true },
        include: {
          branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } }
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  if (isOwner) return products;
  return products.filter((p) => p.branchInventories.length > 0);
}

export async function createProduct(req, input, meta) {
  const targetBranchIds = req.user.userType === 'OWNER'
    ? (input.availableBranchIds?.length
        ? input.availableBranchIds
        : req.allowedBranchIds)
    : req.allowedBranchIds;

  return prisma.$transaction(async (tx) => {
    let categoryId = input.categoryId || null;
    if (!categoryId && input.categoryName?.trim()) {
      const cat = await tx.productCategory.upsert({
        where: { companyId_name: { companyId: req.companyId, name: input.categoryName.trim() } },
        update: {},
        create: { companyId: req.companyId, name: input.categoryName.trim() }
      });
      categoryId = cat.id;
    }

    const unit = await tx.unit.findUnique({
      where: { companyId_symbol: { companyId: req.companyId, symbol: input.unitSymbol.toUpperCase() } }
    });

    const sku = input.sku?.trim()
      ? input.sku.trim().toUpperCase()
      : `SKU-${String(await nextCompanySeq(tx, req.companyId, 'PRODUCT')).padStart(4, '0')}`;

    const product = await tx.product.create({
      data: {
        companyId: req.companyId,
        categoryId,
        unitId: unit?.id || null,
        sku,
        barcode: input.barcode || null,
        name: input.name,
        brand: input.brand || null,
        hsnCode: input.hsnCode,
        unitSymbol: input.unitSymbol.toUpperCase(),
        productClass: input.productClass || 'FINISHED_PRODUCT',
        preferredSupplierId: input.preferredSupplierId || null,
        storageLocation: input.storageLocation || null,
        allowFractionalBase: Boolean(input.allowFractionalBase),
        defaultPurchaseUnit: input.defaultPurchaseUnit?.toUpperCase() || input.unitSymbol.toUpperCase(),
        defaultSalesUnit: input.defaultSalesUnit?.toUpperCase() || input.unitSymbol.toUpperCase(),
        defaultDispatchUnit: input.defaultDispatchUnit?.toUpperCase() || input.unitSymbol.toUpperCase(),
        purchasePrice: input.purchasePrice,
        sellingPrice: input.sellingPrice,
        mrp: input.mrp ?? null,
        gstRate: input.gstRate,
        openingStock: input.openingStock || 0,
        minStockLevel: input.minStockLevel ?? 5,
        description: input.description || null
      }
    });

    if (Array.isArray(input.unitConversions) && input.unitConversions.length > 0) {
      const baseSym = product.unitSymbol.toUpperCase();
      for (const uc of input.unitConversions) {
        const sym = uc.unitSymbol.trim().toUpperCase();
        if (sym === baseSym || Number(uc.conversionFactor) <= 0) continue;
        await tx.unit.upsert({
          where: { companyId_symbol: { companyId: req.companyId, symbol: sym } },
          update: {},
          create: { companyId: req.companyId, name: uc.unitName.trim(), symbol: sym }
        });
        await tx.productUnitConversion.create({
          data: {
            companyId: req.companyId,
            productId: product.id,
            unitName: uc.unitName.trim(),
            unitSymbol: sym,
            conversionFactor: Number(uc.conversionFactor).toFixed(6),
            parentUnitSymbol: uc.parentUnitSymbol?.toUpperCase() || baseSym,
            isDefaultPurchase: Boolean(uc.isDefaultPurchase),
            isDefaultSales: Boolean(uc.isDefaultSales),
            isDefaultDispatch: Boolean(uc.isDefaultDispatch),
            isActive: uc.isActive ?? true
          }
        });
      }
    }

    for (const bid of targetBranchIds) {
      const inv = await tx.branchInventory.create({
        data: {
          companyId: req.companyId,
          branchId: bid,
          productId: product.id,
          isAvailable: true,
          quantity: input.openingStock || 0,
          avgCost: input.purchasePrice
        }
      });

      if (Number(input.openingStock) > 0) {
        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: bid,
            productId: product.id,
            branchInventoryId: inv.id,
            type: 'OPENING',
            quantity: input.openingStock,
            unitCost: input.purchasePrice,
            balanceAfter: input.openingStock,
            referenceType: 'PRODUCT_OPENING',
            referenceId: product.id,
            reason: 'Initial opening stock',
            createdByUid: req.user.uid
          }
        });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: targetBranchIds[0] || null,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'PRODUCT',
        action: 'PRODUCT_CREATED',
        entityId: product.id,
        newValue: { sku, name: product.name, sellingPrice: input.sellingPrice },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return tx.product.findUnique({
      where: { id: product.id },
      include: {
        category: true,
        unitConversions: { where: { isActive: true } },
        branchInventories: { include: { branch: true } }
      }
    });
  });
}

export async function getProductUnits(companyId, productId) {
  const product = await prisma.product.findFirst({
    where: { id: productId, companyId },
    include: { unitConversions: { orderBy: { conversionFactor: 'asc' } } }
  });
  if (!product) throw new AppError('Product not found', 404, 'NOT_FOUND');
  return {
    productId: product.id,
    baseUnit: product.unitSymbol,
    defaultPurchaseUnit: product.defaultPurchaseUnit || product.unitSymbol,
    defaultSalesUnit: product.defaultSalesUnit || product.unitSymbol,
    defaultDispatchUnit: product.defaultDispatchUnit || product.unitSymbol,
    allowFractionalBase: product.allowFractionalBase,
    conversions: product.unitConversions
  };
}

export async function saveProductUnits(req, productId, input, meta) {
  const product = await prisma.product.findFirst({
    where: { id: productId, companyId: req.companyId }
  });
  if (!product) throw new AppError('Product not found', 404, 'NOT_FOUND');

  const baseSym = product.unitSymbol.toUpperCase();
  for (const uc of input.conversions || []) {
    if (uc.unitSymbol.trim().toUpperCase() === baseSym) {
      throw new AppError(`Conversion unit symbol cannot match base unit (${baseSym})`, 400, 'DUPLICATE_BASE_UNIT');
    }
    if (Number(uc.conversionFactor) <= 0) {
      throw new AppError('Conversion factor must be greater than zero', 400, 'INVALID_CONVERSION_FACTOR');
    }
  }

  return prisma.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: product.id },
      data: {
        ...(input.defaultPurchaseUnit !== undefined ? { defaultPurchaseUnit: input.defaultPurchaseUnit?.toUpperCase() || baseSym } : {}),
        ...(input.defaultSalesUnit !== undefined ? { defaultSalesUnit: input.defaultSalesUnit?.toUpperCase() || baseSym } : {}),
        ...(input.defaultDispatchUnit !== undefined ? { defaultDispatchUnit: input.defaultDispatchUnit?.toUpperCase() || baseSym } : {}),
        ...(typeof input.allowFractionalBase === 'boolean' ? { allowFractionalBase: input.allowFractionalBase } : {})
      }
    });

    await tx.productUnitConversion.deleteMany({ where: { productId: product.id } });
    for (const uc of input.conversions || []) {
      const sym = uc.unitSymbol.trim().toUpperCase();
      await tx.unit.upsert({
        where: { companyId_symbol: { companyId: req.companyId, symbol: sym } },
        update: {},
        create: { companyId: req.companyId, name: uc.unitName.trim(), symbol: sym }
      });
      await tx.productUnitConversion.create({
        data: {
          companyId: req.companyId,
          productId: product.id,
          unitName: uc.unitName.trim(),
          unitSymbol: sym,
          conversionFactor: Number(uc.conversionFactor).toFixed(6),
          parentUnitSymbol: uc.parentUnitSymbol?.toUpperCase() || baseSym,
          isDefaultPurchase: Boolean(uc.isDefaultPurchase),
          isDefaultSales: Boolean(uc.isDefaultSales),
          isDefaultDispatch: Boolean(uc.isDefaultDispatch),
          isActive: uc.isActive ?? true
        }
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'PRODUCT_UNITS',
        action: 'PRODUCT_UNITS_UPDATED',
        entityId: product.id,
        newValue: input,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return getProductUnits(req.companyId, product.id);
  });
}

export async function updateProduct(req, productId, input, meta) {
  const existing = await prisma.product.findFirst({ where: { id: productId, companyId: req.companyId } });
  if (!existing) throw new AppError('Product not found', 404, 'NOT_FOUND');

  return prisma.$transaction(async (tx) => {
    let categoryId = input.categoryId ?? existing.categoryId;
    if (input.categoryName?.trim()) {
      const cat = await tx.productCategory.upsert({
        where: { companyId_name: { companyId: req.companyId, name: input.categoryName.trim() } },
        update: {},
        create: { companyId: req.companyId, name: input.categoryName.trim() }
      });
      categoryId = cat.id;
    }

    const updated = await tx.product.update({
      where: { id: existing.id },
      data: {
        categoryId,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.barcode !== undefined ? { barcode: input.barcode || null } : {}),
        ...(input.brand !== undefined ? { brand: input.brand || null } : {}),
        ...(input.hsnCode !== undefined ? { hsnCode: input.hsnCode } : {}),
        ...(input.unitSymbol !== undefined ? { unitSymbol: input.unitSymbol.toUpperCase() } : {}),
        ...(input.productClass !== undefined ? { productClass: input.productClass } : {}),
        ...(input.preferredSupplierId !== undefined ? { preferredSupplierId: input.preferredSupplierId || null } : {}),
        ...(input.storageLocation !== undefined ? { storageLocation: input.storageLocation || null } : {}),
        ...(typeof input.allowFractionalBase === 'boolean' ? { allowFractionalBase: input.allowFractionalBase } : {}),
        ...(input.defaultPurchaseUnit !== undefined ? { defaultPurchaseUnit: input.defaultPurchaseUnit?.toUpperCase() || null } : {}),
        ...(input.defaultSalesUnit !== undefined ? { defaultSalesUnit: input.defaultSalesUnit?.toUpperCase() || null } : {}),
        ...(input.defaultDispatchUnit !== undefined ? { defaultDispatchUnit: input.defaultDispatchUnit?.toUpperCase() || null } : {}),
        ...(input.purchasePrice !== undefined ? { purchasePrice: input.purchasePrice } : {}),
        ...(input.sellingPrice !== undefined ? { sellingPrice: input.sellingPrice } : {}),
        ...(input.mrp !== undefined ? { mrp: input.mrp ?? null } : {}),
        ...(input.gstRate !== undefined ? { gstRate: input.gstRate } : {}),
        ...(input.minStockLevel !== undefined ? { minStockLevel: input.minStockLevel } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {})
      },
      include: { category: true, branchInventories: { include: { branch: true } } }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'PRODUCT',
        action: 'PRODUCT_UPDATED',
        entityId: updated.id,
        previousValue: { name: existing.name, sellingPrice: existing.sellingPrice },
        newValue: input,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return updated;
  });
}

export async function setBranchAvailability(ownerUser, productId, branchIds, meta) {
  const product = await prisma.product.findFirst({ where: { id: productId, companyId: ownerUser.companyId } });
  if (!product) throw new AppError('Product not found', 404, 'NOT_FOUND');

  const allBranches = await prisma.branch.findMany({
    where: { companyId: ownerUser.companyId },
    select: { id: true }
  });

  await prisma.$transaction(async (tx) => {
    for (const br of allBranches) {
      const enabled = branchIds.includes(br.id);
      await tx.branchInventory.upsert({
        where: { branchId_productId: { branchId: br.id, productId: product.id } },
        update: { isAvailable: enabled },
        create: {
          companyId: ownerUser.companyId,
          branchId: br.id,
          productId: product.id,
          isAvailable: enabled,
          quantity: 0,
          avgCost: product.purchasePrice
        }
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'PRODUCT',
        action: 'PRODUCT_BRANCH_AVAILABILITY_UPDATED',
        entityId: product.id,
        newValue: { branchIds },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
  });

  return prisma.branchInventory.findMany({
    where: { companyId: ownerUser.companyId, productId: product.id },
    include: { branch: { select: { id: true, branchCode: true, name: true } } }
  });
}
