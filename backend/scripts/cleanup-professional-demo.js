import fs from 'fs';
import path from 'path';
import { prisma } from '../src/config/prisma.js';
import { PRO_VAULT_ROOT } from '../src/utils/proVault.js';

export const DEMO_WORKSPACE_CODES = ['PRO-DEMO-CA-01', 'PRO-DEMO-DIR-02', 'PRO-DEMO-CON-03'];

export async function cleanupProfessionalDemo() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_CLEANUP_IN_PROD !== 'true') {
    throw new Error('Refusing to run demo cleanup in production environment');
  }

  const demoWorkspaces = await prisma.proWorkspace.findMany({
    where: {
      workspaceCode: { in: DEMO_WORKSPACE_CODES }
    },
    select: { id: true, workspaceCode: true, firmName: true }
  });

  if (!demoWorkspaces.length) {
    return { deletedWorkspaces: 0, workspaceCodes: [] };
  }

  // Delete vault files strictly belonging to demo workspace IDs
  for (const ws of demoWorkspaces) {
    const wsVaultDir = path.join(PRO_VAULT_ROOT, ws.id);
    if (fs.existsSync(wsVaultDir)) {
      fs.rmSync(wsVaultDir, { recursive: true, force: true });
    }
  }

  // Cascade delete strictly for matched PRO-DEMO-* workspaces
  const res = await prisma.proWorkspace.deleteMany({
    where: { id: { in: demoWorkspaces.map((w) => w.id) } }
  });

  return {
    deletedWorkspaces: res.count,
    workspaceCodes: demoWorkspaces.map((w) => w.workspaceCode)
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  cleanupProfessionalDemo()
    .then((r) => {
      console.log('EasyBooks Professional Demo cleanup complete:', r);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Demo cleanup failed:', err);
      process.exit(1);
    });
}
