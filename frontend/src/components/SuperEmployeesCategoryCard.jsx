import React from 'react';
import { Calendar, Eye, Lock, ShieldCheck, UserCheck } from 'lucide-react';

export default function SuperEmployeesCategoryCard({
  superEmployees = [],
  portalLabel = 'This Portal'
}) {
  return (
    <div className="mt-6 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 bg-[#101827] text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#12B8A6]/20 border border-[#12B8A6]/40 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-[#12B8A6]" />
          </div>
          <div>
            <div className="text-sm font-extrabold tracking-tight flex items-center gap-2">
              <span>Super Employees</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#12B8A6] text-[#101827]">
                {superEmployees.length} Active
              </span>
            </div>
            <p className="text-[11px] text-slate-300">
              Central Platform Employees granted authorized access to {portalLabel} (single central identity • zero duplicate accounts)
            </p>
          </div>
        </div>
        <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-lg bg-white/10 text-[#D6B46A]">
          Managed by Super Admin
        </span>
      </div>

      {superEmployees.length === 0 ? (
        <div className="px-5 py-6 text-xs text-[#64748B] text-center">
          No active Super Employees are currently assigned to {portalLabel}.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b text-[10px] uppercase text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">EMP ID</th>
                <th className="px-4 py-2.5">Name / Contact</th>
                <th className="px-4 py-2.5">Designation / Dept</th>
                <th className="px-4 py-2.5">Access Mode &amp; Expiry</th>
                <th className="px-4 py-2.5">Assigned Modules</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {superEmployees.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-bold text-[#101827]">
                    {emp.employeeCode}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-[#101827]">{emp.fullName}</div>
                    <div className="text-[11px] text-[#64748B]">{emp.email}</div>
                    {emp.mobile && <div className="text-[10px] text-slate-400">{emp.mobile}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#101827]">{emp.designation || 'Super Employee'}</div>
                    <div className="text-[11px] text-[#64748B]">{emp.department || 'Operations'}</div>
                  </td>
                  <td className="px-4 py-3 space-y-1">
                    <div className="flex flex-wrap items-center gap-1">
                      {emp.readOnly ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold text-[10px]">
                          <Eye className="w-3 h-3" /> Read-Only
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                          <Lock className="w-3 h-3" /> Permitted Actions
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10px]">
                        {emp.accessType || 'PERMANENT'}
                      </span>
                    </div>
                    {emp.accessType === 'TEMPORARY' && emp.validUntil && (
                      <div className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                        <Calendar className="w-3 h-3" /> Until {new Date(emp.validUntil).toLocaleDateString()}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1 max-w-xs">
                      {(emp.allowedModules && emp.allowedModules.length > 0
                        ? emp.allowedModules
                        : emp.grantedFeatures || ['Assigned Modules']
                      ).slice(0, 6).map((m) => (
                        <span key={m} className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-700">
                          {m}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                      <UserCheck className="w-3 h-3" /> {emp.status || 'ACTIVE'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
