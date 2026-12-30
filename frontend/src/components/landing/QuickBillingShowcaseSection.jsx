import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Download,
  FileText,
  Printer,
  Share2,
  Store,
  Zap
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useProAuth } from '../../context/ProAuthContext.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';

const QUICK_FEATURES = [
  { icon: Zap, title: 'Zero Inventory Setup Needed', desc: 'Type items, HSN, units & prices directly on the bill.' },
  { icon: Calculator, title: 'Auto CGST / SGST / IGST', desc: 'Automatic same-state & inter-state GST + 2-level discounts.' },
  { icon: Printer, title: 'A4, Compact & 58/80mm Print', desc: 'Live invoice preview with thermal receipt & A4 PDF downloads.' },
  { icon: Share2, title: 'Share via WhatsApp & Link', desc: 'Send secure unguessable customer bill links in one click.' }
];

export default function QuickBillingShowcaseSection() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { proUser } = useProAuth();
  const { qbProfile, activeBusiness, ssoFromExistingPortal } = useQuickBilling();
  const [busy, setBusy] = useState(false);

  const handleStartFreeBilling = async () => {
    if (qbProfile) {
      navigate(activeBusiness ? '/quick-billing/dashboard' : '/quick-billing/setup');
      return;
    }
    if (user || proUser) {
      setBusy(true);
      try {
        const res = await ssoFromExistingPortal();
        if (res?.businesses?.length > 0) {
          navigate('/quick-billing/dashboard');
        } else {
          navigate('/quick-billing/setup');
        }
        return;
      } catch {
        // fallback to Quick Billing login page
      } finally {
        setBusy(false);
      }
    }
    navigate('/quick-billing/auth');
  };

  return (
    <section
      id="quick-billing-section"
      className="py-20 bg-white border-y border-slate-200 relative overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl bg-gradient-to-br from-[#F7F8FA] via-white to-[#ECFDF5] border border-slate-200 p-6 sm:p-10 lg:p-12 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center gap-10">
            {/* Left Copy */}
            <div className="lg:w-7/12 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#12B8A6]/15 border border-[#12B8A6]/30 text-[#0F766E] text-xs font-bold tracking-wide">
                <Store className="w-3.5 h-3.5" />
                INDEPENDENT LIGHTWEIGHT GST BILL GENERATOR
              </div>

              <div>
                <h2 className="text-3xl sm:text-4xl font-extrabold text-[#101827] tracking-tight">
                  BillMaster Quick Billing
                </h2>
                <p className="text-lg sm:text-xl font-bold text-[#12B8A6] mt-1.5">
                  Create GST Bills in Seconds. Simple, Fast and Professional.
                </p>
              </div>

              <p className="text-sm sm:text-base text-[#475569] max-w-2xl leading-relaxed">
                Generate GST invoices, calculate CGST, SGST and IGST automatically, manage your bills and
                share professional invoices with customers. Built for shopkeepers, retailers, wholesalers,
                traders, and service providers — without needing complex ERP or accounting setup.
              </p>

              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                {QUICK_FEATURES.map((f) => {
                  const Icon = f.icon;
                  return (
                    <div key={f.title} className="flex items-start gap-2.5 p-3 rounded-xl bg-white border border-slate-200">
                      <div className="w-8 h-8 rounded-lg bg-[#101827] text-[#12B8A6] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-[#101827]">{f.title}</div>
                        <p className="text-[11px] text-[#64748B] mt-0.5 leading-snug">{f.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleStartFreeBilling}
                  disabled={busy}
                  className="px-6 py-3.5 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-extrabold text-sm inline-flex items-center gap-2 shadow-lg shadow-[#12B8A6]/25 transition disabled:opacity-60"
                >
                  {busy ? 'Opening Quick Billing...' : 'Start Free Billing'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <Link
                  to="/quick-billing/auth?mode=register"
                  className="px-5 py-3.5 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white font-bold text-sm transition"
                >
                  Register Shop / Business
                </Link>
              </div>
            </div>

            {/* Right Live Billing Mockup Card */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.45 }}
              className="lg:w-5/12"
            >
              <div className="rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
                <div className="bg-[#101827] px-5 py-3.5 flex items-center justify-between text-white">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#12B8A6]" />
                    <span className="text-xs font-bold">Quick Billing Live Invoice Preview</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#12B8A6]/20 text-[#12B8A6] text-[10px] font-bold">
                    A4 • 80mm • 58mm
                  </span>
                </div>

                <div className="p-5 space-y-3 text-xs">
                  <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                    <div>
                      <div className="font-extrabold text-sm text-[#101827]">Sharma Electronics</div>
                      <div className="text-[11px] text-[#64748B]">GSTIN: 03DEMO1234A1Z5 • Punjab (03)</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-[#12B8A6]">EB-2026-0042</div>
                      <div className="text-[10px] text-[#64748B]">TAX INVOICE</div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F7F8FA] p-3 space-y-1.5">
                    <div className="flex justify-between font-semibold text-[#101827]">
                      <span>LED Smart TV 43&quot; (1 PCS)</span>
                      <span>₹28,000.00</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-[#64748B]">
                      <span>Taxable ₹28,000 • CGST 9% + SGST 9%</span>
                      <span className="text-emerald-700 font-semibold">+ ₹5,040.00</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="font-bold text-[#101827]">Grand Total</span>
                    <span className="text-lg font-extrabold text-[#101827]">₹33,040.00</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2">
                    <div className="px-2.5 py-2 rounded-lg bg-[#F7F8FA] text-center font-semibold text-[11px] text-[#101827] flex items-center justify-center gap-1">
                      <Download className="w-3 h-3 text-[#12B8A6]" /> PDF
                    </div>
                    <div className="px-2.5 py-2 rounded-lg bg-[#F7F8FA] text-center font-semibold text-[11px] text-[#101827] flex items-center justify-center gap-1">
                      <Printer className="w-3 h-3 text-[#12B8A6]" /> Thermal
                    </div>
                    <div className="px-2.5 py-2 rounded-lg bg-[#F7F8FA] text-center font-semibold text-[11px] text-[#101827] flex items-center justify-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" /> WhatsApp
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
