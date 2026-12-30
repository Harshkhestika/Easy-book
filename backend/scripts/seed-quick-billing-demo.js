import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/prisma.js';
import { computePaymentAndInvoiceStatus, computeQuickBillingInvoice, resolveFinancialYear } from '../src/modules/quickBilling/quickBillingEngine.js';

const DEMO_EMAIL = 'quickbilling.demo@easybooks.demo';
const DEMO_PW = process.env.DEMO_PORTAL_PASSWORD || 'Demo@12345';

export async function seedQuickBillingDemo({ disconnectOnFinish = false } = {}) {
  console.log('=== Seeding EasyBooks Quick Billing Demo Environment ===');
  const passwordHash = await bcrypt.hash(DEMO_PW, 10);

  let profile = await prisma.quickBillingProfile.findUnique({ where: { email: DEMO_EMAIL } });
  if (!profile) {
    profile = await prisma.quickBillingProfile.create({
      data: {
        fullName: 'Rajesh Sharma (QB Demo)',
        email: DEMO_EMAIL,
        mobile: '9815012345',
        passwordHash,
        sourcePortal: 'QUICK_BILLING',
        emailVerified: true
      }
    });
  }

  const businessDefs = [
    {
      businessCode: 'QB-DEMO-SHARMA',
      businessName: 'Sharma Electronics (DEMO)',
      ownerName: 'Rajesh Sharma',
      businessType: 'RETAIL_SHOP',
      address: '[DEMO] 14 Chaura Bazar Main Road',
      city: 'Ludhiana',
      state: 'Punjab',
      stateCode: '03',
      pinCode: '141001',
      mobile: '9815012345',
      email: DEMO_EMAIL,
      gstStatus: 'REGULAR',
      gstin: '03DEMOSH1234E1Z5',
      invoicePrefix: 'SE',
      upiId: 'sharmaelectronics@okicici',
      customers: [
        { name: 'Ludhiana Tech Hub', mobile: '9815099001', city: 'Ludhiana', state: 'Punjab', stateCode: '03', gstStatus: 'REGULAR', gstin: '03DEMOLT9999A1Z1' },
        { name: 'Connaught Retailers', mobile: '9811099002', city: 'New Delhi', state: 'Delhi', stateCode: '07', gstStatus: 'REGULAR', gstin: '07DEMOCR8888B1Z2' }
      ]
    },
    {
      businessCode: 'QB-DEMO-GUPTA',
      businessName: 'Gupta Traders (DEMO)',
      ownerName: 'Rajesh Sharma',
      businessType: 'WHOLESALE_BUSINESS',
      address: '[DEMO] 88 Chawri Bazar',
      city: 'New Delhi',
      state: 'Delhi',
      stateCode: '07',
      pinCode: '110006',
      mobile: '9811122233',
      email: DEMO_EMAIL,
      gstStatus: 'REGULAR',
      gstin: '07DEMOGU1234T1Z2',
      invoicePrefix: 'GT',
      upiId: 'guptatraders@hdfcbank',
      customers: [
        { name: 'NCR Hardware Store', mobile: '9811223344', city: 'New Delhi', state: 'Delhi', stateCode: '07', gstStatus: 'UNREGISTERED' }
      ]
    },
    {
      businessCode: 'QB-DEMO-VERMA',
      businessName: 'Verma Services (DEMO)',
      ownerName: 'Rajesh Sharma',
      businessType: 'SERVICE_PROVIDER',
      address: '[DEMO] 22 FC Road',
      city: 'Pune',
      state: 'Maharashtra',
      stateCode: '27',
      pinCode: '411004',
      mobile: '9822033445',
      email: DEMO_EMAIL,
      gstStatus: 'UNREGISTERED',
      gstin: null,
      invoicePrefix: 'VS',
      upiId: 'vermaservices@sbi',
      customers: [
        { name: 'Pune Design Studio', mobile: '9822011122', city: 'Pune', state: 'Maharashtra', stateCode: '27', gstStatus: 'UNREGISTERED' }
      ]
    }
  ];

  for (const def of businessDefs) {
    let biz = await prisma.billingBusiness.findUnique({ where: { businessCode: def.businessCode }, include: { settings: true } });
    if (!biz) {
      biz = await prisma.billingBusiness.create({
        data: {
          ownerProfileId: profile.id,
          businessCode: def.businessCode,
          businessName: def.businessName,
          ownerName: def.ownerName,
          businessType: def.businessType,
          address: def.address,
          city: def.city,
          state: def.state,
          stateCode: def.stateCode,
          pinCode: def.pinCode,
          mobile: def.mobile,
          email: def.email,
          gstStatus: def.gstStatus,
          gstin: def.gstin,
          invoicePrefix: def.invoicePrefix,
          financialYear: '2026-27',
          defaultCurrency: 'INR',
          defaultTerms: 'Goods once sold will not be taken back.',
          profileCompleted: true
        }
      });

      await prisma.billingMembership.create({
        data: { businessId: biz.id, profileId: profile.id, role: 'OWNER', permissions: ['*'] }
      });

      const settings = await prisma.billingSettings.create({
        data: {
          businessId: biz.id,
          defaultGstRate: def.gstStatus === 'REGULAR' ? 18 : 0,
          upiId: def.upiId,
          financialYear: '2026-27',
          termsAndConditions: 'Subject to local jurisdiction.'
        }
      });
      biz.settings = settings;
    }

    const existingCusts = await prisma.billingCustomer.findMany({ where: { businessId: biz.id } });
    if (existingCusts.length === 0) {
      for (const c of def.customers) {
        const cust = await prisma.billingCustomer.create({
          data: {
            businessId: biz.id,
            name: c.name,
            mobile: c.mobile,
            city: c.city,
            state: c.state,
            stateCode: c.stateCode,
            gstStatus: c.gstStatus,
            gstin: c.gstin || null
          }
        });

        const fy = resolveFinancialYear(new Date(), biz.financialYear);
        const seqRow = await prisma.billingNumberSequence.upsert({
          where: { businessId_financialYear: { businessId: biz.id, financialYear: fy } },
          update: { lastSeq: { increment: 1 } },
          create: { businessId: biz.id, financialYear: fy, lastSeq: 1 }
        });
        const invNo = `${biz.invoicePrefix}-2026-${String(seqRow.lastSeq).padStart(4, '0')}`;
        const items = def.gstStatus === 'REGULAR'
          ? [{ productName: 'LED Monitor 24 Inch', hsnSac: '8528', quantity: 2, unit: 'PCS', unitPrice: 8500, discountType: 'FIXED', discountValue: 500, gstRate: 18 }]
          : [{ productName: 'Monthly IT Maintenance Fee', hsnSac: '9983', quantity: 1, unit: 'SET', unitPrice: 6500, discountType: 'FIXED', discountValue: 0, gstRate: 0 }];

        const calc = computeQuickBillingInvoice({
          business: biz,
          settings: biz.settings,
          invoiceType: def.gstStatus === 'REGULAR' ? 'TAX_INVOICE' : 'BILL_OF_SUPPLY',
          placeOfSupply: cust.state,
          placeOfSupplyCode: cust.stateCode,
          items
        });

        const paid = seqRow.lastSeq === 1 ? calc.grandTotal : '5000.00';
        const st = computePaymentAndInvoiceStatus({ currentStatus: 'ISSUED', grandTotal: calc.grandTotal, paidAmount: paid });

        const inv = await prisma.billingInvoice.create({
          data: {
            businessId: biz.id,
            customerId: cust.id,
            financialYear: fy,
            invoiceNo: invNo,
            sequenceNo: seqRow.lastSeq,
            invoiceType: calc.invoiceType,
            invoiceStatus: st.invoiceStatus,
            paymentStatus: st.paymentStatus,
            invoiceDate: new Date(),
            placeOfSupply: calc.placeOfSupply,
            placeOfSupplyCode: calc.placeOfSupplyCode,
            isIntraState: calc.isIntraState,
            supplierSnapshotJson: {
              businessName: biz.businessName, ownerName: biz.ownerName, address: biz.address, city: biz.city,
              state: biz.state, stateCode: biz.stateCode, pinCode: biz.pinCode, mobile: biz.mobile, email: biz.email,
              gstStatus: biz.gstStatus, gstin: biz.gstin, bankDetails: { upiId: def.upiId }
            },
            customerSnapshotJson: { name: cust.name, mobile: cust.mobile, city: cust.city, state: cust.state, stateCode: cust.stateCode, gstin: cust.gstin || '' },
            subtotalGross: calc.subtotalGross,
            itemDiscountTotal: calc.itemDiscountTotal,
            invoiceDiscountType: 'FIXED',
            invoiceDiscountValue: '0.00',
            invoiceDiscountAmount: '0.00',
            totalDiscount: calc.totalDiscount,
            taxableTotal: calc.taxableTotal,
            cgstTotal: calc.cgstTotal,
            sgstTotal: calc.sgstTotal,
            igstTotal: calc.igstTotal,
            taxTotal: calc.taxTotal,
            roundOff: calc.roundOff,
            grandTotal: calc.grandTotal,
            paidAmount: paid,
            balanceDue: st.balanceDue,
            paymentMethod: 'UPI',
            issuedAt: new Date(),
            createdByProfileId: profile.id,
            items: { create: calc.items }
          }
        });

        await prisma.billingPayment.create({
          data: {
            invoiceId: inv.id,
            businessId: biz.id,
            amount: paid,
            method: 'UPI',
            referenceNo: `DEMO-UTR-${seqRow.lastSeq}`,
            recordedByProfileId: profile.id
          }
        });
      }
    }
  }

  console.log(`Seeded Quick Billing demo user: ${DEMO_EMAIL} / ${DEMO_PW}`);
  console.log('Businesses: Sharma Electronics (Punjab Regular GST), Gupta Traders (Delhi Regular GST), Verma Services (Unregistered)');
  if (disconnectOnFinish) {
    await prisma.$disconnect();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedQuickBillingDemo({ disconnectOnFinish: true }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
