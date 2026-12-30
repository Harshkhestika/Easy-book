import { seedProfessionalDemo } from '../scripts/seed-professional-demo.js';

seedProfessionalDemo()
  .then((summary) => {
    console.log('EasyBooks Professional Prisma Demo Seed Complete:', summary);
    process.exit(0);
  })
  .catch((err) => {
    console.error('Prisma demo seed failed:', err);
    process.exit(1);
  });
