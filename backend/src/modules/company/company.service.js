import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export async function getCompanyProfile(companyId) {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: {
      financialYears: { orderBy: { startDate: 'desc' } },
      _count: {
        select: {
          branches: true,
          users: true,
          products: true
        }
      }
    }
  });
  if (!company) {
    throw new AppError('Company not found', 404, 'NOT_FOUND');
  }
  return company;
}

export async function updateCompanyProfile(user, input, meta) {
  const existing = await prisma.company.findUnique({ where: { id: user.companyId } });
  if (!existing) throw new AppError('Company not found', 404, 'NOT_FOUND');

  const updated = await prisma.$transaction(async (tx) => {
    const nextCompany = await tx.company.update({
      where: { id: user.companyId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.businessType !== undefined ? { businessType: input.businessType } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}),
        ...(input.pan !== undefined ? { pan: input.pan || null } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.stateCode !== undefined ? { stateCode: input.stateCode } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.pinCode !== undefined ? { pinCode: input.pinCode } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
        ...(typeof input.allowNegativeStock === 'boolean' ? { allowNegativeStock: input.allowNegativeStock } : {}),
        ...(typeof input.forceFirstPwdReset === 'boolean' ? { forceFirstPwdReset: input.forceFirstPwdReset } : {}),
        ...(typeof input.requireOwnerApprovalForWarehouseRequests === 'boolean'
          ? { requireOwnerApprovalForWarehouseRequests: input.requireOwnerApprovalForWarehouseRequests }
          : {}),
        ...(typeof input.allowWarehouseDirectSales === 'boolean'
          ? { allowWarehouseDirectSales: input.allowWarehouseDirectSales }
          : {}),
        ...(typeof input.gstApplicableOnInternalTransfers === 'boolean'
          ? { gstApplicableOnInternalTransfers: input.gstApplicableOnInternalTransfers }
          : {}),
        ...(input.inventoryValuationPolicy ? { inventoryValuationPolicy: input.inventoryValuationPolicy } : {}),
        ...(input.thermalPaperWidth === 58 || input.thermalPaperWidth === 80 ? { thermalPaperWidth: input.thermalPaperWidth } : {}),
        ...(input.thermalInvoiceTitle !== undefined ? { thermalInvoiceTitle: input.thermalInvoiceTitle } : {}),
        ...(typeof input.thermalShowCustomerDetails === 'boolean' ? { thermalShowCustomerDetails: input.thermalShowCustomerDetails } : {}),
        ...(typeof input.thermalShowGstBreakdown === 'boolean' ? { thermalShowGstBreakdown: input.thermalShowGstBreakdown } : {}),
        ...(typeof input.thermalShowDiscount === 'boolean' ? { thermalShowDiscount: input.thermalShowDiscount } : {}),
        ...(typeof input.thermalShowPaymentDetails === 'boolean' ? { thermalShowPaymentDetails: input.thermalShowPaymentDetails } : {}),
        ...(typeof input.thermalShowFooter === 'boolean' ? { thermalShowFooter: input.thermalShowFooter } : {}),
        ...(input.thermalFooterMessage !== undefined ? { thermalFooterMessage: input.thermalFooterMessage || null } : {}),
        ...(input.expenseApprovalThreshold !== undefined
          ? { expenseApprovalThreshold: input.expenseApprovalThreshold != null ? Number(input.expenseApprovalThreshold).toFixed(2) : null }
          : {}),
        ...(input.businessCategories !== undefined ? { businessCategories: input.businessCategories } : {}),
        ...(typeof input.manufacturingEnabled === 'boolean' ? { manufacturingEnabled: input.manufacturingEnabled } : {}),
        ...(typeof input.allowFractionalPieceSales === 'boolean' ? { allowFractionalPieceSales: input.allowFractionalPieceSales } : {}),
        ...(typeof input.allowSelfDispatchReceive === 'boolean' ? { allowSelfDispatchReceive: input.allowSelfDispatchReceive } : {}),
        ...(input.manufacturingOverheadPolicy ? { manufacturingOverheadPolicy: input.manufacturingOverheadPolicy } : {})
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'COMPANY',
        action: 'COMPANY_SETTINGS_UPDATED',
        entityId: user.companyId,
        previousValue: {
          name: existing.name,
          gstin: existing.gstin,
          allowNegativeStock: existing.allowNegativeStock,
          forceFirstPwdReset: existing.forceFirstPwdReset
        },
        newValue: input,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return nextCompany;
  });

  return updated;
}

export async function updateCompanyLogo(user, filename, meta) {
  const logoUrl = `/uploads/${filename}`;
  const updated = await prisma.$transaction(async (tx) => {
    const comp = await tx.company.update({
      where: { id: user.companyId },
      data: { logoUrl }
    });
    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'COMPANY',
        action: 'COMPANY_LOGO_UPDATED',
        entityId: user.companyId,
        newValue: { logoUrl },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
    return comp;
  });
  return updated;
}
