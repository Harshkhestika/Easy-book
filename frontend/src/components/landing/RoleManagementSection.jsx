import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, Check, Lock, ShieldCheck, UserCheck } from 'lucide-react';

const SAMPLE_ROLES = {
  WAREHOUSE_MGR: {
    label: 'Warehouse Manager',
    scope: 'Assigned Warehouse Only',
    perms: [
      { key: 'stock.inward / inward.bulk_create', allowed: true },
      { key: 'warehouse.dispatch / dispatch.external_create', allowed: true },
      { key: 'dispatch.receive_manual (Owner Controlled)', allowed: false },
      { key: 'company.settings / roles.manage', allowed: false },
      { key: 'attendance.approve (Assigned Team)', allowed: true }
    ]
  },
  BRANCH_MGR: {
    label: 'Branch Manager',
    scope: 'Assigned Retail Branch Only',
    perms: [
      { key: 'billing.create & sales.return', allowed: true },
      { key: 'stock_request.create & stock_receipt.confirm', allowed: true },
      { key: 'inventory.manual_adjust_add (Blocked at Branch)', allowed: false },
      { key: 'expenses.create & attendance.approve', allowed: true },
      { key: 'payroll.approve (Owner Only)', allowed: false }
    ]
  },
  PRODUCTION_LEAD: {
    label: 'Production Supervisor',
    scope: 'Factory Warehouse Only',
    perms: [
      { key: 'manufacturing.bom_create & order_create', allowed: true },
      { key: 'manufacturing.consume_materials', allowed: true },
      { key: 'manufacturing.complete_production', allowed: true },
      { key: 'manufacturing.view_profit', allowed: false },
      { key: 'accounting.vouchers', allowed: false }
    ]
  }
};

export default function RoleManagementSection() {
  const [selectedRole, setSelectedRole] = useState('WAREHOUSE_MGR');
  const activeRole = SAMPLE_ROLES[selectedRole];

  return (
    <section className="bg-white py-20 border-b border-slate-200/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
        {/* Left: Hierarchy & Highlights */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.4 }}
          className="lg:col-span-6 space-y-6"
        >
          <div className="space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#12B8A6]">Owner-Governed Access Control</span>
            <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-[#101827] tracking-tight">
              The Right Access for Every Person.
            </h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Every API endpoint and dashboard menu checks Company Owner ownership, branch/warehouse scope, and custom role permissions enforced securely on the backend.
            </p>
          </div>

          {/* Visual Hierarchy Ladder */}
          <div className="p-5 rounded-2xl bg-[#F7F8FA] border border-slate-200 space-y-2.5 text-xs">
            {[
              { title: 'Owner / Super Admin', desc: 'Full company governance, branch setup, role creation & financial approvals', tone: 'bg-[#101827] text-white' },
              { title: 'Branch Managers / Warehouse Managers', desc: 'Scoped branch operations, staff oversight & attendance approvals', tone: 'bg-[#17243A] text-white' },
              { title: 'Supervisors', desc: 'Production floor, stock request review & daily expense submission', tone: 'bg-white text-[#101827] border border-slate-200' },
              { title: 'Employees', desc: 'Assigned counter billing, warehouse packing, or self attendance & leaves', tone: 'bg-white text-[#101827] border border-slate-200' }
            ].map((tier, idx, arr) => (
              <React.Fragment key={tier.title}>
                <div className={`p-3 rounded-xl flex items-center justify-between gap-2 ${tier.tone}`}>
                  <div>
                    <div className="font-bold">{tier.title}</div>
                    <div className={`text-[11px] ${idx < 2 ? 'text-slate-300' : 'text-[#64748B]'}`}>{tier.desc}</div>
                  </div>
                  <ShieldCheck className="w-4 h-4 text-[#12B8A6] shrink-0" />
                </div>
                {idx < arr.length - 1 && (
                  <div className="flex justify-center"><ArrowDown className="w-3.5 h-3.5 text-[#12B8A6]" /></div>
                )}
              </React.Fragment>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-[#101827]">
            {['Custom Roles', '133 Granular Permissions', 'Branch-Level Access', 'Warehouse-Level Access', 'Attendance Approvals', 'Staff Management', 'Audit Trails'].map((tag) => (
              <span key={tag} className="px-3 py-1 rounded-full bg-[#F7F8FA] border border-slate-200">{tag}</span>
            ))}
          </div>
        </motion.div>

        {/* Right: Interactive Sample Permission Matrix */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45 }}
          className="lg:col-span-6 bg-[#101827] text-white rounded-2xl border border-white/10 p-6 shadow-2xl space-y-5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <div className="font-bold text-sm flex items-center gap-2"><UserCheck className="w-4 h-4 text-[#12B8A6]" /> Sample Role &amp; Permission Preview</div>
              <div className="text-[11px] text-slate-400">Select a preset role to inspect backend-enforced permissions</div>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#D6B46A]/15 text-[#D6B46A] font-semibold text-[10px]">Owner Controlled</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {Object.entries(SAMPLE_ROLES).map(([key, val]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedRole(key)}
                className={`px-3 py-1.5 rounded-xl font-semibold transition ${
                  selectedRole === key ? 'bg-[#12B8A6] text-[#101827]' : 'bg-[#17243A] text-slate-300 hover:text-white'
                }`}
              >
                {val.label}
              </button>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-[#17243A] border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] pb-2 border-b border-white/10">
              <span className="font-bold text-white">{activeRole.label}</span>
              <span className="text-[#12B8A6] font-mono">{activeRole.scope}</span>
            </div>
            {activeRole.perms.map((p) => (
              <div key={p.key} className="flex items-center justify-between py-1">
                <span className="font-mono text-[11px] text-slate-200">{p.key}</span>
                {p.allowed ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#12B8A6]/20 text-[#12B8A6] font-bold text-[10px]">
                    <Check className="w-3 h-3" /> GRANTED
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[10px]">
                    <Lock className="w-3 h-3" /> RESTRICTED
                  </span>
                )}
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-400">
            Branch Managers cannot escalate privileges beyond their own permissions or modify Owner-only controls (`roles.manage`, `payroll.approve`, `dispatch.receive_manual`).
          </p>
        </motion.div>
      </div>
    </section>
  );
}
