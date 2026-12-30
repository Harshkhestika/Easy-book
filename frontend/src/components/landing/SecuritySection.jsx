import React from 'react';
import { motion } from 'framer-motion';
import { Activity, Building2, CheckCircle2, FileCheck2, History, KeyRound, Lock, ShieldCheck } from 'lucide-react';

const SECURITY_ITEMS = [
  {
    icon: ShieldCheck,
    title: 'Role-Based Access Control',
    desc: '133 granular permission keys enforced on API routes for Owners, Managers, Warehouse Staff, Accountants, and Cashiers.'
  },
  {
    icon: Building2,
    title: 'Company & Branch Data Isolation',
    desc: 'Every query is strictly scoped to your authenticated Company ID and authorized Branch or Warehouse assignments.'
  },
  {
    icon: KeyRound,
    title: 'Secure Authentication & Sessions',
    desc: 'Bcrypt password hashing, short-lived JWT access tokens, rotating refresh tokens, and optional first-login password reset.'
  },
  {
    icon: Activity,
    title: 'Activity Audit Trails',
    desc: 'Every stock inward, transfer, dispatch, receipt reversal, production output, expense, and role change records actor UID, IP, and values.'
  },
  {
    icon: History,
    title: 'Immutable Transaction History',
    desc: 'Stock movements, historical unit conversion factors, BOM snapshots, and double-entry vouchers preserve historical accuracy.'
  },
  {
    icon: CheckCircle2,
    title: 'Controlled Approvals',
    desc: 'Owner-only external receipt controls, self-approval guards on attendance & receipts, and configurable expense approval thresholds.'
  },
  {
    icon: Lock,
    title: 'Atomic Stock Consistency',
    desc: 'PostgreSQL row-level locking and idempotency keys prevent duplicate submissions, overselling, and partial multi-item commits.'
  },
  {
    icon: FileCheck2,
    title: 'Document & Attachment Storage',
    desc: 'Upload supplier invoices, challans, LR slips, expense receipts, and POD confirmations linked directly to ERP records.'
  }
];

export default function SecuritySection() {
  return (
    <section className="bg-white py-20 border-b border-slate-200/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <span className="text-xs font-bold uppercase tracking-widest text-[#12B8A6]">Governance &amp; Auditability</span>
          <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-[#101827] tracking-tight">
            Built for Business Control and Accountability.
          </h2>
          <p className="text-sm sm:text-base text-[#64748B]">
            Engineered around strict permission verification, transaction atomicity, and audit logging across every BillMaster module.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SECURITY_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.04 }}
                className="p-5 rounded-2xl bg-[#F7F8FA] border border-slate-200/80 hover:border-[#12B8A6]/40 transition"
              >
                <div className="w-9 h-9 rounded-xl bg-[#101827] text-[#D6B46A] flex items-center justify-center mb-3.5">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="font-display text-sm font-bold text-[#101827]">{item.title}</h3>
                <p className="text-xs text-[#64748B] leading-relaxed mt-1.5">{item.desc}</p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
