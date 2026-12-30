import http from 'http';
import { env } from './config/env.js';
import { checkPostgresHealth, prisma } from './config/prisma.js';
import { ensureDatabaseBootstrap } from './config/bootstrapDb.js';
import { createApp } from './app.js';
import { initSocketServer } from './sockets/index.js';

async function bootstrap() {
  await checkPostgresHealth();
  await ensureDatabaseBootstrap();
  const app = createApp();
  const server = http.createServer(app);
  initSocketServer(server);

  server.listen(env.port, () => {
    console.log(`BillMaster Backend running on http://localhost:${env.port}`);
    console.log(`Swagger Docs available at http://localhost:${env.port}/api/v1/docs`);
  });
}

bootstrap().catch(async (err) => {
  console.error('Failed to start BillMaster Backend:', err);
  await prisma.$disconnect();
  process.exit(1);
});
