import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Building2, KeyRound, Mail, Phone, ShieldCheck } from 'lucide-react';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function EmployeeProfilePage() {
  const { user, company } = useAuth();
  const Layout = user?.assignedBranch?.branchType === 'WAREHOUSE' ? WarehouseLayout : EmployeeLayout;
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    api.get('/staff/me/profile').then(({ data }) => setProfile(data)).catch(() => {});
  }, []);

  const staff = profile?.staff;

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-5">
        {!staff ? (
          <div className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : (
          <div className="erp-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h1 className="font-display text-xl font-extrabold text-[#101827] dark:text-white">{staff.fullName}</h1>
                <p className="text-xs text-[#64748B]">{company?.name} • {staff.employeeProfile?.designation || 'Branch Staff'}</p>
              </div>
              <span className="font-mono text-sm font-bold px-3.5 py-1.5 rounded-xl bg-[#101827] text-[#12B8A6] inline-flex items-center gap-1.5">
                <BadgeCheck className="w-4 h-4" /> {staff.uid}
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-[#F7F8FA] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="font-semibold text-[#64748B]">Contact Information</div>
                <div className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-[#64748B]" /> {staff.email}</div>
                <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-[#64748B]" /> {staff.mobile}</div>
              </div>
              <div className="p-4 rounded-xl bg-[#F7F8FA] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="font-semibold text-[#64748B] flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#12B8A6]" /> Assigned Branch (Locked)
                </div>
                <div className="font-bold">{staff.assignedBranch?.branchCode} — {staff.assignedBranch?.name}</div>
                <div className="text-[#64748B]">{staff.assignedBranch?.city}, {staff.assignedBranch?.state}</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#101827] dark:text-slate-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#12B8A6]" /> Owner-Granted Permissions
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(staff.permissions || []).map((p) => (
                  <span key={p} className="px-2.5 py-1 rounded-lg bg-[#F7F8FA] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px]">{p}</span>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <Link to="/change-password" className="erp-btn-primary">
                <KeyRound className="w-3.5 h-3.5" /> Change Password
              </Link>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
