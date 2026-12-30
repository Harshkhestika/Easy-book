import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextCompanySeq } from '../../utils/idGenerator.js';
import { resolveUnitQuantity } from '../../utils/unitConversion.js';

const BOM_INCLUDE = {
  finishedProduct: {
    select: {
      id: true,
      sku: true,
      name: true,
      unitSymbol: true,
      productClass: true,
      sellingPrice: true,
      purchasePrice: true,
      defaultProductionCost: true
    }
  },
  items: {
    include: {
      rawMaterial: {
        select: {
          id: true,
          sku: true,
          name: true,
          unitSymbol: true,
          productClass: true,
          purchasePrice: true,
          minStockLevel: true,
          unitConversions: { where: { isActive: true }, orderBy: { conversionFactor: 'asc' } }
        }
      }
    }
  }
};

export async function ensureManufacturingEnabled(txOrPrisma, companyId) {
  const company = await txOrPrisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new AppError('Company not found', 404, 'COMPANY_NOT_FOUND');
  if (!company.manufacturingEnabled) {
    throw new AppError(
      'Factory / Manufacturing module is not enabled for this company. Enable it in Company Settings.',
      403,
      'MANUFACTURING_DISABLED'
    );
  }
  return company;
}

export async function listRawMaterialsCatalog(req, { warehouseId, productClass, search } = {}) {
  const targetClasses =
    productClass && productClass !== 'ALL'
      ? [productClass]
      : ['RAW_MATERIAL', 'SEMI_FINISHED', 'CONSUMABLE', 'PACKAGING_MATERIAL', 'FINISHED_PRODUCT', 'TRADING_GOOD'];

  const products = await prisma.product.findMany({
    where: {
      companyId: req.companyId,
      isActive: true,
      productClass: { in: targetClasses },
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { sku: { contains: search.trim(), mode: 'insensitive' } },
              { category: { contains: search.trim(), mode: 'insensitive' } }
            ]
          }
        : {})
    },
    include: {
      unitConversions: { where: { isActive: true }, orderBy: { conversionFactor: 'asc' } },
      branchInventories: {
        where: {
          branch: { branchType: 'WAREHOUSE', isActive: true },
          ...(warehouseId && warehouseId !== 'ALL' ? { branchId: warehouseId } : {})
        },
        include: { branch: { select: { id: true, name: true, branchCode: true, warehouseCode: true } } }
      }
    },
    orderBy: { name: 'asc' }
  });

  const supIds = [...new Set(products.map((p) => p.preferredSupplierId).filter(Boolean))];
  const sups = supIds.length
    ? await prisma.supplier.findMany({ where: { id: { in: supIds } }, select: { id: true, name: true, mobile: true } })
    : [];
  const supMap = new Map(sups.map((s) => [s.id, s]));

  return products.map((p) => {
    const totalWarehouseQty = p.branchInventories.reduce((s, bi) => s + Number(bi.quantity || 0), 0);
    const weightedValue = p.branchInventories.reduce((s, bi) => s + Number(bi.quantity || 0) * Number(bi.avgCost || p.purchasePrice || 0), 0);
    return {
      ...p,
      preferredSupplier: p.preferredSupplierId ? supMap.get(p.preferredSupplierId) || null : null,
      totalWarehouseQty: Number(totalWarehouseQty.toFixed(3)),
      stockValuation: Number(weightedValue.toFixed(2)),
      isLowStock: totalWarehouseQty <= Number(p.minStockLevel || 0)
    };
  });
}

export async function listBoms(req, { finishedProductId, activeOnly, search } = {}) {
  const boms = await prisma.billOfMaterials.findMany({
    where: {
      companyId: req.companyId,
      ...(finishedProductId ? { finishedProductId } : {}),
      ...(activeOnly === 'true' ? { isActive: true } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { bomCode: { contains: search.trim(), mode: 'insensitive' } },
              { finishedProduct: { name: { contains: search.trim(), mode: 'insensitive' } } },
              { finishedProduct: { sku: { contains: search.trim(), mode: 'insensitive' } } }
            ]
          }
        : {})
    },
    include: BOM_INCLUDE,
    orderBy: [{ finishedProductId: 'asc' }, { version: 'desc' }]
  });

  return boms.map((b) => {
    const estBatchMaterialCost = b.items.reduce((sum, it) => {
      const effectiveBaseQty = new Decimal(it.baseRequiredQty).mul(new Decimal(1).plus(new Decimal(it.wastagePercent || 0).div(100)));
      return sum.plus(effectiveBaseQty.mul(it.rawMaterial.purchasePrice || 0));
    }, new Decimal(0));
    const estUnitMaterialCost = new Decimal(b.outputQty || 1).gt(0)
      ? estBatchMaterialCost.div(b.outputQty)
      : estBatchMaterialCost;
    return {
      ...b,
      estimatedBatchMaterialCost: Number(estBatchMaterialCost.toFixed(2)),
      estimatedUnitMaterialCost: Number(estUnitMaterialCost.toFixed(2))
    };
  });
}

export async function createBom(req, input, meta) {
  const company = await ensureManufacturingEnabled(prisma, req.companyId);

  const finishedProd = await prisma.product.findFirst({
    where: { id: input.finishedProductId, companyId: req.companyId, isActive: true }
  });
  if (!finishedProd) throw new AppError('Finished product not found or inactive', 404, 'PRODUCT_NOT_FOUND');

  if (input.items.some((i) => i.rawMaterialId === finishedProd.id)) {
    throw new AppError('Finished product cannot reference itself as a raw material in the same BOM', 400, 'SELF_REFERENCING_BOM');
  }

  return prisma.$transaction(async (tx) => {
    const maxVer = await tx.billOfMaterials.aggregate({
      where: { companyId: req.companyId, finishedProductId: finishedProd.id },
      _max: { version: true }
    });
    const nextVersion = (maxVer._max.version || 0) + 1;
    const seq = await nextCompanySeq(tx, req.companyId, 'BOM');
    const bomCode = `BOM-${String(seq).padStart(5, '0')}`;

    if (input.isDefault) {
      await tx.billOfMaterials.updateMany({
        where: { companyId: req.companyId, finishedProductId: finishedProd.id, isDefault: true },
        data: { isDefault: false }
      });
    }

    const preparedItems = [];
    for (const row of input.items) {
      const rm = await tx.product.findFirst({ where: { id: row.rawMaterialId, companyId: req.companyId, isActive: true } });
      if (!rm) throw new AppError(`Raw material product ${row.rawMaterialId} not found`, 404, 'RAW_MATERIAL_NOT_FOUND');

      const conv = await resolveUnitQuantity(tx, {
        company,
        product: rm,
        quantity: row.requiredQty,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });

      preparedItems.push({
        rawMaterialId: rm.id,
        requiredQty: conv.transQuantity.toFixed(4),
        unitSymbol: conv.unitSymbol,
        conversionFactor: conv.conversionFactor.toFixed(6),
        baseRequiredQty: conv.baseQuantity.toFixed(4),
        wastagePercent: new Decimal(row.wastagePercent || 0).toFixed(2),
        isOptional: Boolean(row.isOptional),
        itemRole: row.itemRole || 'RAW_MATERIAL',
        remarks: row.remarks || null
      });
    }

    const created = await tx.billOfMaterials.create({
      data: {
        companyId: req.companyId,
        finishedProductId: finishedProd.id,
        version: nextVersion,
        bomCode,
        name: input.name,
        outputQty: new Decimal(input.outputQty || 1).toFixed(3),
        instructions: input.instructions || null,
        isDefault: Boolean(input.isDefault),
        isActive: input.isActive !== false,
        createdByUid: req.user.uid,
        items: { create: preparedItems }
      },
      include: BOM_INCLUDE
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'MANUFACTURING',
        action: 'BOM_CREATED',
        entityId: created.id,
        newValue: { bomCode, version: nextVersion, finishedProduct: finishedProd.name, itemCount: preparedItems.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return created;
  });
}

export async function updateBom(req, id, input, meta) {
  const company = await ensureManufacturingEnabled(prisma, req.companyId);
  const existing = await prisma.billOfMaterials.findFirst({ where: { id, companyId: req.companyId } });
  if (!existing) throw new AppError('BOM not found', 404, 'BOM_NOT_FOUND');

  return prisma.$transaction(async (tx) => {
    if (input.isDefault === true) {
      await tx.billOfMaterials.updateMany({
        where: { companyId: req.companyId, finishedProductId: existing.finishedProductId, isDefault: true, id: { not: id } },
        data: { isDefault: false }
      });
    }

    if (Array.isArray(input.items)) {
      if (input.items.some((i) => i.rawMaterialId === existing.finishedProductId)) {
        throw new AppError('Finished product cannot reference itself as a raw material in the same BOM', 400, 'SELF_REFERENCING_BOM');
      }
      await tx.bOMItem.deleteMany({ where: { bomId: id } });
      for (const row of input.items) {
        const rm = await tx.product.findFirst({ where: { id: row.rawMaterialId, companyId: req.companyId, isActive: true } });
        if (!rm) throw new AppError(`Raw material product ${row.rawMaterialId} not found`, 404, 'RAW_MATERIAL_NOT_FOUND');
        const conv = await resolveUnitQuantity(tx, {
          company,
          product: rm,
          quantity: row.requiredQty,
          unitSymbol: row.unitSymbol,
          enforceWholeBase: false
        });
        await tx.bOMItem.create({
          data: {
            bomId: id,
            rawMaterialId: rm.id,
            requiredQty: conv.transQuantity.toFixed(4),
            unitSymbol: conv.unitSymbol,
            conversionFactor: conv.conversionFactor.toFixed(6),
            baseRequiredQty: conv.baseQuantity.toFixed(4),
            wastagePercent: new Decimal(row.wastagePercent || 0).toFixed(2),
            isOptional: Boolean(row.isOptional),
            itemRole: row.itemRole || 'RAW_MATERIAL',
            remarks: row.remarks || null
          }
        });
      }
    }

    const updated = await tx.billOfMaterials.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.outputQty !== undefined ? { outputQty: new Decimal(input.outputQty).toFixed(3) } : {}),
        ...(input.instructions !== undefined ? { instructions: input.instructions || null } : {}),
        ...(input.isDefault !== undefined ? { isDefault: Boolean(input.isDefault) } : {}),
        ...(input.isActive !== undefined ? { isActive: Boolean(input.isActive) } : {})
      },
      include: BOM_INCLUDE
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'MANUFACTURING',
        action: 'BOM_UPDATED',
        entityId: id,
        newValue: { bomCode: updated.bomCode, version: updated.version, isDefault: updated.isDefault, isActive: updated.isActive },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return updated;
  });
}
