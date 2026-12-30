import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextBranchCodes, nextCompanyCode, nextUserUid } from '../../utils/idGenerator.js';
import { hashToken, issueSessionTokens, rotateRefreshToken } from '../../utils/tokens.js';
import { getIO } from '../../sockets/index.js';

const DEFAULT_EMPLOYEE_PERMISSIONS = [
  'inventory.view',
  'billing.create',
  'billing.history',
  'customer.view',
  'stock_request.create',
  'stock_request.view',
  'stock_receipt.confirm',
  'attendance.view_own',
  'attendance.mark',
  'leave.apply',
  'leave.view_own',
  'salary.view_own'
];

const DEFAULT_WAREHOUSE_PERMISSIONS = [
  'inventory.view',
  'product.create',
  'stock.inward',
  'stock.outward',
  'warehouse.view',
  'warehouse.manage',
  'warehouse.dispatch',
  'warehouse.sale',
  'billing.history',
  'customer.view',
  'discrepancy.manage',
  'attendance.view_own',
  'attendance.mark',
  'leave.apply',
  'leave.view_own',
  'salary.view_own'
];

export function sanitizeUser(user) {
  const { passwordHash: _ph, branchAssignments = [], userPermissions = [], role = null, ...rest } = user;
  const activeAssignments = branchAssignments.filter((a) => a.isCurrent);
  return {
    ...rest,
    role: role
      ? {
          id: role.id,
          key: role.key,
          name: role.name,
          applicableBranchType: role.applicableBranchType,
          isActive: role.isActive
        }
      : null,
    assignedBranch: activeAssignments[0]?.branch || null,
    assignedBranchId: activeAssignments[0]?.branchId || null,
    permissions: userPermissions.filter((p) => p.granted).map((p) => p.permission.key)
  };
}

async function seedCompanyDefaults(tx, companyId) {
  await tx.financialYear.create({
    data: {
      companyId,
      label: '26-27',
      startDate: new Date('2026-04-01T00:00:00.000Z'),
      endDate: new Date('2027-03-31T23:59:59.999Z')
    }
  });

  await tx.taxRate.createMany({
    data: [0, 5, 12, 18, 28].map((rate) => ({
      companyId,
      name: `GST ${rate}%`,
      rate,
      cgstRate: rate / 2,
      sgstRate: rate / 2,
      igstRate: rate
    }))
  });

  await tx.unit.createMany({
    data: [
      { companyId, name: 'Pieces', symbol: 'PCS' },
      { companyId, name: 'Kilograms', symbol: 'KG' },
      { companyId, name: 'Box', symbol: 'BOX' },
      { companyId, name: 'Litres', symbol: 'LTR' }
    ]
  });

  const groupsData = [
    { name: 'Cash-in-Hand', nature: 'ASSET' },
    { name: 'Bank Accounts', nature: 'ASSET' },
    { name: 'Sundry Debtors', nature: 'ASSET' },
    { name: 'Sundry Creditors', nature: 'LIABILITY' },
    { name: 'Duties & Taxes', nature: 'LIABILITY' },
    { name: 'Sales Accounts', nature: 'INCOME' },
    { name: 'Indirect Income', nature: 'INCOME' },
    { name: 'Purchase Accounts', nature: 'EXPENSE' },
    { name: 'Direct Expenses', nature: 'EXPENSE' },
    { name: 'Indirect Expenses', nature: 'EXPENSE' },
    { name: 'Capital Account', nature: 'EQUITY' }
  ];

  const groupMap = {};
  for (const g of groupsData) {
    const created = await tx.ledgerGroup.create({
      data: { companyId, name: g.name, nature: g.nature, isSystem: true }
    });
    groupMap[g.name] = created.id;
  }

  await tx.ledger.createMany({
    data: [
      { companyId, ledgerGroupId: groupMap['Bank Accounts'], name: 'Company Bank Account', nature: 'ASSET', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Sales Accounts'], name: 'Sales Account', nature: 'INCOME', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Purchase Accounts'], name: 'Purchase Account', nature: 'EXPENSE', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Duties & Taxes'], name: 'Output CGST', nature: 'LIABILITY', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Duties & Taxes'], name: 'Output SGST', nature: 'LIABILITY', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Duties & Taxes'], name: 'Output IGST', nature: 'LIABILITY', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Duties & Taxes'], name: 'Input CGST', nature: 'ASSET', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Duties & Taxes'], name: 'Input SGST', nature: 'ASSET', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Duties & Taxes'], name: 'Input IGST', nature: 'ASSET', isSystem: true },
      { companyId, ledgerGroupId: groupMap['Indirect Expenses'], name: 'Round Off', nature: 'EXPENSE', isSystem: true }
    ]
  });
}

export async function registerCompanyOwner(input, meta) {
  const existingEmail = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingEmail) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
  }
  const existingUsername = await prisma.user.findUnique({ where: { username: input.username } });
  if (existingUsername) {
    throw new AppError('This username is already taken', 409, 'USERNAME_EXISTS');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  const result = await prisma.$transaction(async (tx) => {
    const companyCode = await nextCompanyCode(tx);
    const ownerUid = await nextUserUid(tx, 'OWNER');

    const company = await tx.company.create({
      data: {
        companyCode,
        name: input.companyName,
        businessType: input.businessType,
        gstin: input.gstin || null,
        address: input.address,
        state: input.state,
        stateCode: input.stateCode,
        city: input.city,
        pinCode: input.pinCode,
        email: input.email,
        mobile: input.mobile
      }
    });

    await seedCompanyDefaults(tx, company.id);

    const owner = await tx.user.create({
      data: {
        companyId: company.id,
        userType: 'OWNER',
        uid: ownerUid,
        username: input.username,
        email: input.email,
        mobile: input.mobile,
        fullName: input.ownerFullName,
        passwordHash,
        lastLoginAt: new Date(),
        lastActiveAt: new Date()
      }
    });

    const tokens = await issueSessionTokens(tx, owner, meta);

    await tx.loginHistory.create({
      data: {
        userId: owner.id,
        identifier: owner.uid,
        success: true,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: company.id,
        userId: owner.id,
        userUid: owner.uid,
        userRole: 'OWNER',
        module: 'AUTH',
        action: 'OWNER_COMPANY_REGISTERED',
        entityId: company.id,
        newValue: { companyCode, ownerUid },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { company, owner, tokens };
  });

  return {
    ...result.tokens,
    user: sanitizeUser(result.owner),
    company: result.company,
    branches: []
  };
}

export async function createFirstBranchForOwner(user, input, meta) {
  const result = await prisma.$transaction(async (tx) => {
    const { branchCode, sequenceCode } = await nextBranchCodes(tx, user.companyId);

    const branch = await tx.branch.create({
      data: {
        companyId: user.companyId,
        branchCode,
        sequenceCode,
        name: input.name,
        address: input.address,
        contactNumber: input.contactNumber,
        email: input.email || null,
        managerName: input.managerName || null,
        gstin: input.gstin || null,
        state: input.state,
        stateCode: input.stateCode,
        city: input.city,
        pinCode: input.pinCode,
        openingDate: input.openingDate ? new Date(input.openingDate) : new Date()
      }
    });

    const cashGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId: user.companyId, name: 'Cash-in-Hand' } }
    });
    if (cashGroup) {
      await tx.ledger.create({
        data: {
          companyId: user.companyId,
          branchId: branch.id,
          ledgerGroupId: cashGroup.id,
          name: `Cash-in-Hand (${branch.sequenceCode})`,
          nature: 'ASSET',
          isSystem: true
        }
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        branchId: branch.id,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'BRANCH',
        action: 'FIRST_BRANCH_CREATED',
        entityId: branch.id,
        newValue: { branchCode, name: branch.name },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return branch;
  });

  return result;
}

export async function loginOwner({ identifier, password }, meta) {
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: { equals: identifier, mode: 'insensitive' } },
        { username: { equals: identifier, mode: 'insensitive' } },
        { uid: { equals: identifier, mode: 'insensitive' } }
      ]
    },
    include: { company: true }
  });

  if (!user || user.userType !== 'OWNER') {
    await prisma.loginHistory.create({
      data: {
        userId: user?.id || null,
        identifier,
        success: false,
        reason: user ? 'NON_OWNER_BLOCKED' : 'NOT_FOUND',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
    throw new AppError('Authorized Company Owner credentials required', 401, 'INVALID_OWNER_CREDENTIALS');
  }

  if (!user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
    await prisma.loginHistory.create({
      data: {
        userId: user.id,
        identifier,
        success: false,
        reason: !user.isActive ? 'ACCOUNT_INACTIVE' : 'WRONG_PASSWORD',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
    throw new AppError('Invalid credentials or inactive owner account', 401, 'INVALID_OWNER_CREDENTIALS');
  }

  const tokens = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), lastActiveAt: new Date() }
    });
    await tx.loginHistory.create({
      data: { userId: user.id, identifier, success: true, ipAddress: meta.ipAddress, userAgent: meta.userAgent }
    });
    return issueSessionTokens(tx, user, meta);
  });

  const branches = await prisma.branch.findMany({
    where: { companyId: user.companyId },
    orderBy: { branchCode: 'asc' }
  });

  return {
    ...tokens,
    user: sanitizeUser(user),
    company: user.company,
    branches
  };
}

export async function lookupCompanyForRegistration(companyCode) {
  const company = await prisma.company.findUnique({
    where: { companyCode: companyCode.trim().toUpperCase() },
    select: {
      id: true,
      companyCode: true,
      name: true,
      branches: {
        where: { isActive: true },
        select: { id: true, branchCode: true, name: true, city: true, state: true },
        orderBy: { branchCode: 'asc' }
      }
    }
  });
  if (!company) {
    throw new AppError(`Company ${companyCode} not found`, 404, 'COMPANY_NOT_FOUND');
  }
  return company;
}

export async function registerEmployeeRequest(input) {
  const company = await prisma.company.findUnique({
    where: { companyCode: input.companyCode }
  });
  if (!company || !company.isActive) {
    throw new AppError('Company ID not found or inactive', 404, 'COMPANY_NOT_FOUND');
  }

  const existingUser = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingUser) {
    throw new AppError('An active user account with this email already exists', 409, 'EMAIL_EXISTS');
  }

  const existingPending = await prisma.employeeRegistrationRequest.findFirst({
    where: { companyId: company.id, email: input.email, status: 'PENDING_APPROVAL' }
  });
  if (existingPending) {
    throw new AppError('A registration request for this email is already pending Owner approval', 409, 'REQUEST_PENDING');
  }

  if (input.requestedBranchId) {
    const branch = await prisma.branch.findFirst({
      where: { id: input.requestedBranchId, companyId: company.id, isActive: true }
    });
    if (!branch) {
      throw new AppError('Requested branch does not belong to this company', 400, 'INVALID_BRANCH');
    }
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  const request = await prisma.$transaction(async (tx) => {
    const created = await tx.employeeRegistrationRequest.create({
      data: {
        companyId: company.id,
        requestedBranchId: input.requestedBranchId || null,
        fullName: input.fullName,
        mobile: input.mobile,
        email: input.email,
        details: input.details || null,
        passwordHash,
        status: 'PENDING_APPROVAL'
      },
      include: {
        requestedBranch: { select: { id: true, branchCode: true, name: true } }
      }
    });

    const owner = await tx.user.findFirst({
      where: { companyId: company.id, userType: 'OWNER' }
    });

    if (owner) {
      await tx.notification.create({
        data: {
          companyId: company.id,
          recipientUserId: owner.id,
          type: 'STAFF_REGISTRATION_REQUEST',
          title: 'New Employee Registration Request',
          message: `${input.fullName} (${input.email}) requested access${created.requestedBranch ? ` for ${created.requestedBranch.name}` : ''}.`,
          metadata: { requestId: created.id }
        }
      });
    }

    return created;
  });

  const io = getIO();
  if (io) {
    io.to(`company:${company.id}:owners`).emit('staff:registration-requested', {
      requestId: request.id,
      fullName: request.fullName,
      email: request.email,
      requestedBranch: request.requestedBranch
    });
  }

  return {
    id: request.id,
    status: request.status,
    companyCode: company.companyCode,
    companyName: company.name,
    message: 'Registration submitted. Your account is pending approval by the Company Owner.'
  };
}

export async function listRegistrationRequests(companyId) {
  return prisma.employeeRegistrationRequest.findMany({
    where: { companyId },
    include: {
      requestedBranch: { select: { id: true, branchCode: true, name: true, city: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
}

export async function approveRegistrationRequest(ownerUser, requestId, input, meta) {
  const reqRecord = await prisma.employeeRegistrationRequest.findFirst({
    where: { id: requestId, companyId: ownerUser.companyId }
  });
  if (!reqRecord) {
    throw new AppError('Registration request not found', 404, 'NOT_FOUND');
  }
  if (reqRecord.status !== 'PENDING_APPROVAL') {
    throw new AppError(`Request has already been ${reqRecord.status}`, 400, 'ALREADY_REVIEWED');
  }

  const branch = await prisma.branch.findFirst({
    where: { id: input.branchId, companyId: ownerUser.companyId, isActive: true }
  });
  if (!branch) {
    throw new AppError('Assigned branch not found or inactive', 400, 'INVALID_BRANCH');
  }

  const company = await prisma.company.findUnique({ where: { id: ownerUser.companyId } });
  const chosenPermKeys = input.permissionKeys?.length
    ? input.permissionKeys
    : (branch.branchType === 'WAREHOUSE' ? DEFAULT_WAREHOUSE_PERMISSIONS : DEFAULT_EMPLOYEE_PERMISSIONS);

  const result = await prisma.$transaction(async (tx) => {
    const uid = await nextUserUid(tx, 'EMPLOYEE');

    const employee = await tx.user.create({
      data: {
        companyId: ownerUser.companyId,
        userType: 'EMPLOYEE',
        uid,
        email: reqRecord.email,
        mobile: reqRecord.mobile,
        fullName: reqRecord.fullName,
        passwordHash: reqRecord.passwordHash,
        isActive: true,
        mustChangePassword: input.forcePasswordChange ?? company.forceFirstPwdReset ?? false
      }
    });

    await tx.employeeProfile.create({
      data: {
        userId: employee.id,
        designation: input.designation || 'Branch Staff',
        department: input.department || 'Operations',
        notes: reqRecord.details || null
      }
    });

    await tx.userBranchAssignment.create({
      data: {
        userId: employee.id,
        branchId: branch.id,
        isCurrent: true,
        assignedBy: ownerUser.uid
      }
    });

    const perms = await tx.permission.findMany({
      where: { key: { in: chosenPermKeys } }
    });

    if (perms.length) {
      await tx.userPermission.createMany({
        data: perms.map((p) => ({
          userId: employee.id,
          permissionId: p.id,
          granted: true
        }))
      });
    }

    await tx.employeeRegistrationRequest.update({
      where: { id: reqRecord.id },
      data: {
        status: 'APPROVED',
        reviewedById: ownerUser.id,
        reviewedAt: new Date(),
        approvedUserId: employee.id
      }
    });

    await tx.notification.create({
      data: {
        companyId: ownerUser.companyId,
        recipientUserId: employee.id,
        type: 'EMPLOYEE_APPROVED',
        title: 'Account Activated',
        message: `Welcome to ${company.name}. Your official Employee UID is ${uid} for branch ${branch.name} (${branch.branchCode}).`,
        metadata: { uid, branchId: branch.id, branchCode: branch.branchCode }
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        branchId: branch.id,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'STAFF',
        action: 'EMPLOYEE_APPROVED',
        entityId: employee.id,
        newValue: { uid, branchCode: branch.branchCode, email: employee.email },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { employee, branch, uid };
  });

  const io = getIO();
  if (io) {
    io.to(`company:${ownerUser.companyId}:owners`).emit('staff:approved', {
      uid: result.uid,
      fullName: result.employee.fullName,
      branchCode: result.branch.branchCode
    });
  }

  return {
    uid: result.uid,
    fullName: result.employee.fullName,
    email: result.employee.email,
    branch: result.branch,
    activationInstructions: `Employee ${result.employee.fullName} can now log in at /login using UID ${result.uid} and their registered password.`
  };
}

export async function rejectRegistrationRequest(ownerUser, requestId, reason, meta) {
  const reqRecord = await prisma.employeeRegistrationRequest.findFirst({
    where: { id: requestId, companyId: ownerUser.companyId }
  });
  if (!reqRecord) {
    throw new AppError('Registration request not found', 404, 'NOT_FOUND');
  }
  if (reqRecord.status !== 'PENDING_APPROVAL') {
    throw new AppError(`Request has already been ${reqRecord.status}`, 400, 'ALREADY_REVIEWED');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const reqUpdated = await tx.employeeRegistrationRequest.update({
      where: { id: reqRecord.id },
      data: {
        status: 'REJECTED',
        reviewedById: ownerUser.id,
        reviewedAt: new Date(),
        rejectionReason: reason
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'STAFF',
        action: 'EMPLOYEE_REJECTED',
        entityId: reqRecord.id,
        newValue: { email: reqRecord.email, reason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return reqUpdated;
  });

  return updated;
}

export async function loginEmployee({ uid, password }, meta) {
  const user = await prisma.user.findUnique({
    where: { uid },
    include: {
      company: true,
      branchAssignments: {
        where: { isCurrent: true },
        include: { branch: true }
      },
      userPermissions: {
        where: { granted: true },
        include: { permission: true }
      },
      role: true
    }
  });

  if (!user) {
    const reqByEmail = await prisma.employeeRegistrationRequest.findFirst({
      where: { email: { equals: uid, mode: 'insensitive' } },
      orderBy: { createdAt: 'desc' }
    });
    if (reqByEmail?.status === 'PENDING_APPROVAL') {
      throw new AppError('Your registration is still pending Owner approval.', 403, 'PENDING_APPROVAL');
    }
    if (reqByEmail?.status === 'REJECTED') {
      throw new AppError(`Your registration request was rejected${reqByEmail.rejectionReason ? `: ${reqByEmail.rejectionReason}` : '.'}`, 403, 'REGISTRATION_REJECTED');
    }

    await prisma.loginHistory.create({
      data: { identifier: uid, success: false, reason: 'UID_NOT_FOUND', ipAddress: meta.ipAddress, userAgent: meta.userAgent }
    });
    throw new AppError('Invalid Employee UID or password', 401, 'INVALID_CREDENTIALS');
  }

  if (user.userType !== 'EMPLOYEE') {
    throw new AppError('Please use the Owner Login portal for Company Owner accounts', 403, 'USE_OWNER_LOGIN');
  }

  if (user.isDeleted || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
    await prisma.loginHistory.create({
      data: {
        userId: user.id,
        identifier: uid,
        success: false,
        reason: user.isDeleted ? 'ACCOUNT_DELETED' : !user.isActive ? 'ACCOUNT_DEACTIVATED' : 'WRONG_PASSWORD',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
    throw new AppError(
      user.isDeleted || !user.isActive
        ? 'This employee account is deactivated or deleted. Contact your Company Owner.'
        : 'Invalid Employee UID or password',
      user.isDeleted || !user.isActive ? 403 : 401,
      user.isDeleted || !user.isActive ? 'ACCOUNT_INACTIVE' : 'INVALID_CREDENTIALS'
    );
  }

  const assignment = user.branchAssignments[0];
  if (!assignment || !assignment.branch?.isActive) {
    throw new AppError('No active branch is assigned to your UID. Contact your Company Owner.', 403, 'NO_ASSIGNED_BRANCH');
  }

  const tokens = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), lastActiveAt: new Date() }
    });
    await tx.loginHistory.create({
      data: { userId: user.id, identifier: uid, success: true, ipAddress: meta.ipAddress, userAgent: meta.userAgent }
    });
    return issueSessionTokens(tx, user, meta);
  });

  return {
    ...tokens,
    user: sanitizeUser(user),
    company: user.company,
    assignedBranch: assignment.branch
  };
}

export async function refreshAuthSession(rawRefreshToken, meta) {
  const result = await rotateRefreshToken(rawRefreshToken, meta);
  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken
  };
}

export async function logoutSession(userId, rawRefreshToken) {
  if (rawRefreshToken) {
    await prisma.userSession.updateMany({
      where: { userId, refreshTokenHash: hashToken(rawRefreshToken), loggedOutAt: null },
      data: { loggedOutAt: new Date(), revokedAt: new Date() }
    });
  } else {
    await prisma.userSession.updateMany({
      where: { userId, loggedOutAt: null },
      data: { loggedOutAt: new Date(), revokedAt: new Date() }
    });
  }
  return { loggedOut: true };
}

export async function requestPasswordReset(identifier) {
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: { equals: identifier, mode: 'insensitive' } },
        { username: { equals: identifier, mode: 'insensitive' } },
        { uid: { equals: identifier, mode: 'insensitive' } }
      ]
    }
  });

  if (!user || !user.isActive) {
    return {
      message: 'If a matching active account exists, password reset instructions have been generated.'
    };
  }

  const resetCode = String(crypto.randomInt(100000, 999999));
  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(resetCode),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000)
    }
  });

  console.info(`[BillMaster Password Reset] UID=${user.uid} Code=${resetCode} (No SMTP configured; configure SMTP/SMS provider for live delivery)`);

  return {
    message: 'Password reset code generated. Configure SMTP/SMS in backend .env for automated external delivery.',
    ...(env.nodeEnv === 'development' ? { devResetCode: resetCode, deliveryConfigured: false } : {})
  };
}

export async function completePasswordReset({ identifier, resetToken, newPassword }, meta) {
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: { equals: identifier, mode: 'insensitive' } },
        { username: { equals: identifier, mode: 'insensitive' } },
        { uid: { equals: identifier, mode: 'insensitive' } }
      ]
    }
  });

  if (!user) {
    throw new AppError('Invalid reset request', 400, 'INVALID_RESET_TOKEN');
  }

  const record = await prisma.passwordResetToken.findFirst({
    where: {
      userId: user.id,
      tokenHash: hashToken(resetToken),
      usedAt: null,
      expiresAt: { gt: new Date() }
    }
  });

  if (!record) {
    throw new AppError('Invalid or expired password reset code', 400, 'INVALID_RESET_TOKEN');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);

  await prisma.$transaction([
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 } }
    }),
    prisma.userSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() }
    }),
    prisma.auditLog.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'AUTH',
        action: 'PASSWORD_RESET_COMPLETED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    })
  ]);

  return { message: 'Password reset successfully. You can now log in with your new password.' };
}

export async function changeUserPassword(user, { currentPassword, newPassword }, meta) {
  const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
  if (!dbUser || !(await bcrypt.compare(currentPassword, dbUser.passwordHash))) {
    throw new AppError('Current password is incorrect', 400, 'WRONG_CURRENT_PASSWORD');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);

  const tokens = await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.update({
      where: { id: dbUser.id },
      data: { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 } }
    });

    await tx.userSession.updateMany({
      where: { userId: dbUser.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });

    await tx.auditLog.create({
      data: {
        companyId: dbUser.companyId,
        userId: dbUser.id,
        userUid: dbUser.uid,
        userRole: dbUser.userType,
        module: 'AUTH',
        action: 'PASSWORD_CHANGED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return issueSessionTokens(tx, updatedUser, meta);
  });

  return {
    message: 'Password changed successfully.',
    ...tokens
  };
}
