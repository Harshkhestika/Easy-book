import { prisma } from '../../config/prisma.js';

export const PRO_PERMISSION_CATALOG = [
  { group: 'Clients & Workspace', key: 'pro.client.view', label: 'View assigned clients' },
  { group: 'Clients & Workspace', key: 'pro.client.create', label: 'Create new client companies' },
  { group: 'Clients & Workspace', key: 'pro.client.edit', label: 'Edit client profile & registrations' },
  { group: 'Clients & Workspace', key: 'pro.client.sensitive', label: 'View unmasked PAN/TAN/GSTIN/CIN' },
  { group: 'Documents & Folders', key: 'pro.doc.view', label: 'View & preview client documents' },
  { group: 'Documents & Folders', key: 'pro.doc.upload', label: 'Upload documents & create folders' },
  { group: 'Documents & Folders', key: 'pro.doc.delete', label: 'Soft-delete or archive documents' },
  { group: 'Documents & Folders', key: 'pro.doc.download', label: 'Download documents & ZIP archives' },
  { group: 'Documents & Folders', key: 'pro.doc_request.manage', label: 'Manage client document requests' },
  { group: 'Financials & Tax', key: 'pro.finance.view', label: 'View financial records & statements' },
  { group: 'Financials & Tax', key: 'pro.finance.edit', label: 'Enter & import financial records' },
  { group: 'Financials & Tax', key: 'pro.bank.reconcile', label: 'Upload statements & reconcile bank' },
  { group: 'Financials & Tax', key: 'pro.tax.manage', label: 'Manage GST, TDS & compliance calendar' },
  { group: 'Audit & Assurance', key: 'pro.audit.view', label: 'View audit engagements & checklists' },
  { group: 'Audit & Assurance', key: 'pro.audit.manage', label: 'Create & execute audit engagements' },
  { group: 'Audit & Assurance', key: 'pro.wp.view', label: 'View audit working papers' },
  { group: 'Audit & Assurance', key: 'pro.wp.edit', label: 'Prepare & update working papers' },
  { group: 'Audit & Assurance', key: 'pro.audit.review', label: 'Review workpapers, checklists & risk alerts' },
  { group: 'Audit & Assurance', key: 'pro.audit.approve', label: 'Sign off & approve audit work' },
  { group: 'Reports & Publishing', key: 'pro.report.prepare', label: 'Prepare financial & audit reports' },
  { group: 'Reports & Publishing', key: 'pro.report.review', label: 'Review draft reports' },
  { group: 'Reports & Publishing', key: 'pro.report.approve', label: 'Approve & finalize reports' },
  { group: 'Reports & Publishing', key: 'pro.report.publish', label: 'Publish reports to Client Portal' },
  { group: 'Reports & Publishing', key: 'pro.report.download', label: 'Export PDF/Excel/CSV reports' },
  { group: 'Team & Firm Operations', key: 'pro.employee.manage', label: 'Invite, manage employees & client assignments' },
  { group: 'Team & Firm Operations', key: 'pro.role.manage', label: 'Create & edit workspace roles' },
  { group: 'Team & Firm Operations', key: 'pro.portal.manage', label: 'Configure Client Portal access & sharing' },
  { group: 'Team & Firm Operations', key: 'pro.fees.manage', label: 'Manage professional fee invoices & payments' },
  { group: 'Team & Firm Operations', key: 'pro.activity.view', label: 'View tamper-evident activity logs' },
  { group: 'Team & Firm Operations', key: 'pro.settings.manage', label: 'Manage workspace branding & settings' }
];

export const ALL_PRO_PERMISSION_KEYS = PRO_PERMISSION_CATALOG.map((p) => p.key);

export const DEFAULT_PRO_ROLE_TEMPLATES = [
  {
    name: 'Workspace Owner / Primary Administrator',
    roleKey: 'WORKSPACE_OWNER',
    description: 'Complete administrative, financial, audit, and client portal control across the workspace.',
    isSystem: true,
    permissionKeys: ALL_PRO_PERMISSION_KEYS
  },
  {
    name: 'Senior CA / Audit Manager',
    roleKey: 'AUDIT_MANAGER',
    description: 'Manage assigned clients, review working papers & checklists, prepare statements, and approve internal reviews.',
    isSystem: true,
    permissionKeys: [
      'pro.client.view', 'pro.client.edit', 'pro.client.sensitive',
      'pro.doc.view', 'pro.doc.upload', 'pro.doc.download', 'pro.doc_request.manage',
      'pro.finance.view', 'pro.finance.edit', 'pro.bank.reconcile', 'pro.tax.manage',
      'pro.audit.view', 'pro.audit.manage', 'pro.wp.view', 'pro.wp.edit',
      'pro.audit.review', 'pro.audit.approve',
      'pro.report.prepare', 'pro.report.review', 'pro.report.download'
    ]
  },
  {
    name: 'Audit Employee / Junior Accountant',
    roleKey: 'AUDIT_EMPLOYEE',
    description: 'Execute audit checklists, upload documents, enter financial records, and prepare working papers for assigned clients.',
    isSystem: true,
    permissionKeys: [
      'pro.client.view',
      'pro.doc.view', 'pro.doc.upload', 'pro.doc.download',
      'pro.finance.view', 'pro.finance.edit', 'pro.bank.reconcile', 'pro.tax.manage',
      'pro.audit.view', 'pro.wp.view', 'pro.wp.edit', 'pro.report.prepare', 'pro.report.download'
    ]
  },
  {
    name: 'Reviewer / External Professional',
    roleKey: 'EXTERNAL_REVIEWER',
    description: 'Read-only and review-comment access to specific assigned clients, working papers, and draft reports.',
    isSystem: true,
    permissionKeys: [
      'pro.client.view', 'pro.doc.view', 'pro.doc.download',
      'pro.finance.view', 'pro.audit.view', 'pro.wp.view', 'pro.audit.review', 'pro.report.review', 'pro.report.download'
    ]
  }
];

/**
 * Generates a globally unique 7-digit numeric ID for CA/Workspace Owners (1000001..9999999)
 * or 6-digit numeric ID for Employees/Staff (100001..999999).
 */
export async function generateNextProMemberId(txOrPrisma, isOwner = false) {
  const digits = isOwner ? 7 : 6;
  const minVal = isOwner ? 1000001 : 100001;
  const maxVal = isOwner ? 9999999 : 999999;
  const pattern = new RegExp(`^\\d{${digits}}$`);

  const existing = await txOrPrisma.proUser.findMany({
    select: { employeeId: true }
  });
  const used = new Set(existing.map((u) => u.employeeId));

  let maxNum = minVal - 1;
  for (const id of used) {
    if (pattern.test(id)) {
      const n = Number(id);
      if (n > maxNum && n < maxVal) maxNum = n;
    }
  }

  let candidate = maxNum + 1;
  while (used.has(String(candidate)) && candidate <= maxVal) {
    candidate += 1;
  }
  if (candidate > maxVal) {
    candidate = minVal;
    while (used.has(String(candidate)) && candidate <= maxVal) {
      candidate += 1;
    }
  }
  return String(candidate);
}

export async function seedDefaultProRoles(tx, workspaceId) {
  const created = [];
  for (const tpl of DEFAULT_PRO_ROLE_TEMPLATES) {
    const row = await tx.proRole.create({
      data: {
        workspaceId,
        name: tpl.name,
        description: tpl.description,
        roleKey: tpl.roleKey,
        permissionKeys: tpl.permissionKeys,
        isSystem: tpl.isSystem
      }
    });
    created.push(row);
  }
  return created;
}

export async function logProActivity(txOrPrisma, {
  workspaceId,
  actorUserId = null,
  actorPortalId = null,
  actorName,
  actorRole,
  clientId = null,
  action,
  entityType,
  entityId = null,
  summary,
  detailsJson = null,
  req = null
}) {
  return txOrPrisma.proActivityLog.create({
    data: {
      workspaceId,
      actorUserId,
      actorPortalId,
      actorName,
      actorRole,
      clientId,
      action,
      entityType,
      entityId,
      summary,
      detailsJson,
      ipAddress: req?.ip || null,
      userAgent: req?.headers?.['user-agent']?.slice(0, 220) || null
    }
  });
}

export async function notifyProWorkspace(txOrPrisma, {
  workspaceId,
  userId = null,
  clientId = null,
  type,
  title,
  message,
  linkRoute = null
}) {
  return txOrPrisma.proNotification.create({
    data: { workspaceId, userId, clientId, type, title, message, linkRoute }
  });
}
