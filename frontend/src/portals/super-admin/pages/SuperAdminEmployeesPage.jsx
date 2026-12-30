import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity, Award, Ban, Calendar, CheckCircle2, Edit3, Eye, History,
  Plus, Search, Shield, ShieldAlert, ShieldOff, UserCheck, Users, X
} from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { FOUR_PORTALS, hasSaUiPerm, PORTAL_META } from '../components/SuperAdminPortalTabs.jsx';
import { useSuperAdminAuth } from '../context/SuperAdminAuthContext.jsx';
import { saApi } from '../services/superAdminApi.js';
import SuperEmployeesCategoryCard from '../../../components/SuperEmployeesCategoryCard.jsx';

const ACTIONS = ['view', 'create', 'edit', 'delete', 'export', 'approve'];

const FEATURE_LABELS = {
  Dashboard: 'Dashboard (Overview)',
  Employees: 'Employee Management',
  Database: 'Database Control',
  Revenue: 'Revenue (Aggregate Income)',
  Ads: 'Advertisements & Offers',
  Reports: 'Reports & Exports',
  Activity: 'Activity & Audit Logs',
  Control: 'Portal Management & Settings',
  Support: 'Customer Support',
  Updates: 'Updates & Releases',
  Storage: 'Storage Management',
  Offers: 'Offers & Subscriptions',
  Users: 'Portal Users',
  Security: 'Security Center',
  Integrations: 'Integrations',
  Backup: 'Backup & Recovery',
  SoftwareInfo: 'Software Information'
};

function buildEmptyAssignments(defaultPortals = FOUR_PORTALS) {
  return defaultPortals.map((pk) => ({
    portalKey: pk,
    modules: [],
    readOnly: false,
    accessType: 'PERMANENT',
    validFrom: '',
    validUntil: ''
  }));
}

export default function SuperAdminEmployeesPage() {
  const { portalKey: paramPortal } = useParams();
  const navigate = useNavigate();
  const { saAdmin } = useSuperAdminAuth();
  const portalKey = (paramPortal || 'ALL').toUpperCase();
  const isDesigTab = portalKey === 'DESIGNATIONS';
  const isAllTab = portalKey === 'ALL';

  const [employees, setEmployees] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [features, setFeatures] = useState([]);
  const [modulesCatalog, setModulesCatalog] = useState({});
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, portalCounts: {} });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [banner, setBanner] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Add Super Employee modal
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    department: 'Operations',
    designationId: '',
    portalAssignments: buildEmptyAssignments(isAllTab || isDesigTab ? FOUR_PORTALS : [portalKey]),
    permissionsMatrix: {}
  });

  // Edit / Permissions modal
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editTab, setEditTab] = useState('profile'); // profile | portals | matrix

  // Activity Drawer
  const [activityTarget, setActivityTarget] = useState(null);
  const [activityLogs, setActivityLogs] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const canCreate = hasSaUiPerm(saAdmin, 'Employees', 'create');
  const canEdit = hasSaUiPerm(saAdmin, 'Employees', 'edit');

  const load = () => {
    saApi.get('/employees', {
      params: {
        portal: isDesigTab ? 'ALL' : portalKey,
        status: statusFilter,
        search
      }
    }).then((r) => {
      setEmployees(r.data.employees || []);
      setDesignations(r.data.designations || []);
      setFeatures(r.data.features || []);
      setModulesCatalog(r.data.portalModulesCatalog || {});
      setStats(r.data.stats || { total: 0, active: 0, inactive: 0, portalCounts: {} });
    }).catch((err) => {
      setErrMsg(err.response?.data?.error?.message || 'Failed to load Super Employees');
    });
  };

  useEffect(() => {
    load();
  }, [portalKey, statusFilter]);

  const portalSectionPreview = useMemo(() => {
    if (isAllTab || isDesigTab) return [];
    return employees
      .filter((e) => e.status === 'ACTIVE' && (e.assignedPortals || []).includes(portalKey))
      .map((e) => {
        const g = e.activePortalMap?.[portalKey] || {};
        return {
          ...e,
          designation: e.designation?.name || 'Super Employee',
          readOnly: Boolean(g.readOnly),
          accessType: g.accessType || 'PERMANENT',
          validUntil: g.validUntil,
          allowedModules: g.modules || []
        };
      });
  }, [employees, portalKey, isAllTab, isDesigTab]);

  const togglePortalAssignment = (list, setList, pk) => {
    const exists = list.some((a) => a.portalKey === pk);
    const next = exists
      ? list.filter((a) => a.portalKey !== pk)
      : [...list, { portalKey: pk, modules: [], readOnly: false, accessType: 'PERMANENT', validFrom: '', validUntil: '' }];
    setList(next);
  };

  const updatePortalAssignmentField = (list, setList, pk, patch) => {
    setList(list.map((a) => (a.portalKey === pk ? { ...a, ...patch } : a)));
  };

  const toggleModuleInAssignment = (list, setList, pk, modKey) => {
    setList(list.map((a) => {
      if (a.portalKey !== pk) return a;
      const cur = Array.isArray(a.modules) ? a.modules : [];
      return {
        ...a,
        modules: cur.includes(modKey) ? cur.filter((m) => m !== modKey) : [...cur, modKey]
      };
    }));
  };

  const handleDesignationSelect = (desId, setter) => {
    const des = designations.find((d) => d.id === desId);
    setter((prev) => ({
      ...prev,
      designationId: desId,
      permissionsMatrix: des?.defaultPermissionsJson
        ? JSON.parse(JSON.stringify(des.defaultPermissionsJson))
        : prev.permissionsMatrix
    }));
  };

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    setErrMsg('');
    setBanner('');
    try {
      const payload = {
        fullName: form.fullName,
        email: form.email,
        mobile: form.mobile || null,
        password: form.password,
        department: form.department,
        designationId: form.designationId || null,
        permissionsMatrix: form.permissionsMatrix,
        portalAssignments: form.portalAssignments.map((a) => ({
          ...a,
          validFrom: a.validFrom || null,
          validUntil: a.validUntil || null
        }))
      };
      const res = await saApi.post('/employees', payload);
      setShowAdd(false);
      setForm({
        fullName: '',
        email: '',
        mobile: '',
        password: '',
        department: 'Operations',
        designationId: '',
        portalAssignments: buildEmptyAssignments(isAllTab || isDesigTab ? FOUR_PORTALS : [portalKey]),
        permissionsMatrix: {}
      });
      setBanner(`Super Employee ${res.data.employeeCode} (${res.data.fullName}) created and integrated into assigned portals.`);
      load();
    } catch (err) {
      setErrMsg(err.response?.data?.error?.message || 'Failed to create Super Employee');
    }
  };

  const openEditor = (emp, startTab = 'profile') => {
    setEditTarget(emp);
    setEditTab(startTab);
    const activeRows = (emp.portalAccesses || [])
      .filter((a) => a.status === 'ACTIVE')
      .map((a) => ({
        portalKey: a.portalKey,
        modules: Array.isArray(a.modules) ? a.modules : [],
        readOnly: Boolean(a.readOnly),
        accessType: a.accessType || 'PERMANENT',
        validFrom: a.validFrom ? String(a.validFrom).slice(0, 10) : '',
        validUntil: a.validUntil ? String(a.validUntil).slice(0, 10) : ''
      }));
    setEditForm({
      fullName: emp.fullName || '',
      mobile: emp.mobile || '',
      department: emp.department || 'Operations',
      designationId: emp.designationId || '',
      newPassword: '',
      portalAssignments: activeRows.length ? activeRows : buildEmptyAssignments(emp.assignedPortals || []),
      permissionsMatrix: JSON.parse(JSON.stringify(emp.permissionsMatrixJson || {}))
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget || !editForm) return;
    setErrMsg('');
    setBanner('');
    try {
      const payload = {
        fullName: editForm.fullName,
        mobile: editForm.mobile || null,
        department: editForm.department,
        designationId: editForm.designationId || null,
        portalAssignments: editForm.portalAssignments.map((a) => ({
          ...a,
          validFrom: a.validFrom || null,
          validUntil: a.validUntil || null
        })),
        permissionsMatrix: editForm.permissionsMatrix,
        ...(editForm.newPassword?.trim() ? { newPassword: editForm.newPassword.trim() } : {})
      };
      await saApi.patch(`/employees/${editTarget.id}`, payload);
      setEditTarget(null);
      setBanner(`Updated central profile, portal assignments & permissions for ${editTarget.employeeCode}.`);
      load();
    } catch (err) {
      setErrMsg(err.response?.data?.error?.message || 'Failed to save changes');
    }
  };

  const toggleEmployeeStatus = async (emp) => {
    setErrMsg('');
    try {
      const next = emp.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
      await saApi.patch(`/employees/${emp.id}`, { status: next });
      setBanner(`${emp.employeeCode} status changed to ${next}.`);
      load();
    } catch (err) {
      setErrMsg(err.response?.data?.error?.message || 'Action failed');
    }
  };

  const revokePortal = async (emp, pk) => {
    setErrMsg('');
    try {
      await saApi.post(`/employees/${emp.id}/revoke-portal`, { portalKey: pk });
      setBanner(`Revoked ${PORTAL_META[pk]?.label || pk} access for ${emp.employeeCode}. Historical activity retained.`);
      load();
    } catch (err) {
      setErrMsg(err.response?.data?.error?.message || 'Failed to revoke portal access');
    }
  };

  const openActivityHistory = async (emp) => {
    setActivityTarget(emp);
    setActivityLoading(true);
    try {
      const r = await saApi.get(`/employees/${emp.id}/activity`);
      setActivityLogs(r.data.logs || []);
    } finally {
      setActivityLoading(false);
    }
  };

  const toggleMatrixCell = (setter, feat, act) => {
    setter((prev) => ({
      ...prev,
      permissionsMatrix: {
        ...(prev.permissionsMatrix || {}),
        [feat]: {
          ...(prev.permissionsMatrix?.[feat] || {}),
          [act]: !prev.permissionsMatrix?.[feat]?.[act]
        }
      }
    }));
  };

  const renderPortalAssignmentsEditor = (assignments, setAssignments) => (
    <div className="space-y-2.5">
      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F766E]">
        Portal-Wise Access, Read-Only &amp; Temporary Controls
      </div>
      <div className="grid gap-2.5">
        {FOUR_PORTALS.map((pk) => {
          const item = assignments.find((a) => a.portalKey === pk);
          const enabled = Boolean(item);
          const mods = modulesCatalog[pk] || [];
          return (
            <div key={pk} className={`rounded-xl border p-3 transition ${enabled ? 'border-[#12B8A6] bg-teal-50/30' : 'border-slate-200 bg-slate-50/50'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 font-extrabold text-xs text-[#101827] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={() => togglePortalAssignment(assignments, setAssignments, pk)}
                  />
                  <span>{PORTAL_META[pk]?.label || pk}</span>
                </label>

                {enabled && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <label className="inline-flex items-center gap-1 font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(item.readOnly)}
                        onChange={(e) => updatePortalAssignmentField(assignments, setAssignments, pk, { readOnly: e.target.checked })}
                      />
                      <span>Read-Only</span>
                    </label>
                    <select
                      value={item.accessType || 'PERMANENT'}
                      onChange={(e) => updatePortalAssignmentField(assignments, setAssignments, pk, { accessType: e.target.value })}
                      className="h-7 px-2 rounded-lg border border-slate-300 bg-white font-bold"
                    >
                      <option value="PERMANENT">Permanent Access</option>
                      <option value="TEMPORARY">Temporary Access</option>
                    </select>
                  </div>
                )}
              </div>

              {enabled && item.accessType === 'TEMPORARY' && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-bold text-slate-600">Valid From:</span>
                  <input
                    type="date"
                    value={item.validFrom || ''}
                    onChange={(e) => updatePortalAssignmentField(assignments, setAssignments, pk, { validFrom: e.target.value })}
                    className="h-7 px-2 rounded-lg border border-slate-300 bg-white"
                  />
                  <span className="font-bold text-slate-600">Expires On:</span>
                  <input
                    type="date"
                    required
                    value={item.validUntil || ''}
                    onChange={(e) => updatePortalAssignmentField(assignments, setAssignments, pk, { validUntil: e.target.value })}
                    className="h-7 px-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
              )}

              {enabled && mods.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200/70">
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">Allowed Modules in {PORTAL_META[pk]?.short} (leave unchecked for all permitted features):</div>
                  <div className="flex flex-wrap gap-1.5">
                    {mods.map((m) => {
                      const mOn = (item.modules || []).includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => toggleModuleInAssignment(assignments, setAssignments, pk, m)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                            mOn ? 'bg-[#101827] text-white border-[#101827]' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderPermissionMatrixEditor = (matrixObj, setter) => (
    <div className="space-y-3">
      <table className="w-full text-xs border rounded-xl overflow-hidden">
        <thead className="bg-slate-100 border-b text-[10px] uppercase">
          <tr>
            <th className="p-2.5 text-left">Module / Feature</th>
            {ACTIONS.map((a) => <th key={a} className="p-2.5 text-center">{a}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y">
          {features.map((feat) => (
            <tr key={feat} className="hover:bg-slate-50/70">
              <td className="p-2.5 font-bold">{FEATURE_LABELS[feat] || feat}</td>
              {ACTIONS.map((act) => (
                <td key={act} className="p-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={Boolean(matrixObj?.[feat]?.[act])}
                    onChange={() => toggleMatrixCell(setter, feat, act)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="p-3 rounded-xl bg-slate-50 border space-y-2">
          <div className="font-extrabold text-[11px] uppercase text-[#0F766E]">Granular Database Controls</div>
          <div className="flex flex-wrap gap-3">
            {['viewSensitive', 'deactivate', 'import', 'backup', 'restore', 'viewSchema'].map((dbAct) => (
              <label key={dbAct} className="inline-flex items-center gap-1.5 font-bold">
                <input
                  type="checkbox"
                  checked={Boolean(matrixObj?.Database?.[dbAct])}
                  onChange={() => toggleMatrixCell(setter, 'Database', dbAct)}
                />
                <span>{dbAct}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 border space-y-2">
          <div className="font-extrabold text-[11px] uppercase text-[#0F766E]">Granular Ad Controls</div>
          <div className="flex flex-wrap gap-3">
            {['uploadMedia', 'manageOffers', 'manageCampaigns', 'publish', 'pause', 'viewAnalytics'].map((adAct) => (
              <label key={adAct} className="inline-flex items-center gap-1.5 font-bold">
                <input
                  type="checkbox"
                  checked={Boolean(matrixObj?.Ads?.[adAct])}
                  onChange={() => toggleMatrixCell(setter, 'Ads', adAct)}
                />
                <span>{adAct}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <SuperAdminLayout
      title={isDesigTab ? 'Designations & Permission Templates' : isAllTab ? 'Super Employee Central Control' : `${PORTAL_META[portalKey]?.label || portalKey} — Super Employees`}
      subtitle="Single central Super Employee identity synced automatically across CA Audit, Warehouse ERP, BillNiti & Public Website"
      breadcrumb={['Super Employees', portalKey]}
      actions={!isDesigTab && canCreate && (
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
        >
          <Plus className="w-4 h-4" /> Add Super Employee
        </button>
      )}
    >
      {banner && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {errMsg && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-between">
          <span>{errMsg}</span>
          <button type="button" onClick={() => setErrMsg('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3 mb-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Total Super Employees</div>
          <div className="text-xl font-extrabold text-[#101827] mt-1">{stats.total ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Active</div>
          <div className="text-xl font-extrabold text-emerald-700 mt-1">{stats.active ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Inactive / Suspended</div>
          <div className="text-xl font-extrabold text-rose-700 mt-1">{stats.inactive ?? 0}</div>
        </div>
        {FOUR_PORTALS.map((pk) => (
          <div key={pk} className="bg-white rounded-2xl border border-slate-200 p-3.5">
            <div className="text-[10px] font-bold uppercase text-[#64748B] truncate">{PORTAL_META[pk]?.short}</div>
            <div className="text-xl font-extrabold text-[#101827] mt-1">{stats.portalCounts?.[pk] ?? 0}</div>
          </div>
        ))}
      </div>

      {/* Portal Tabs */}
      <div className="mb-4 flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
        <button
          type="button"
          onClick={() => navigate('/super-admin/sa-employees/ALL')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
            isAllTab ? 'bg-[#101827] text-white' : 'text-[#475569] hover:bg-slate-100'
          }`}
        >
          <Users className="w-3.5 h-3.5" /> All Super Employees
        </button>
        {FOUR_PORTALS.map((pk) => (
          <button
            key={pk}
            type="button"
            onClick={() => navigate(`/super-admin/sa-employees/${pk}`)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              portalKey === pk ? 'bg-[#101827] text-white' : 'text-[#475569] hover:bg-slate-100'
            }`}
          >
            {PORTAL_META[pk].short} Access
          </button>
        ))}
        <button
          type="button"
          onClick={() => navigate('/super-admin/sa-employees/DESIGNATIONS')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
            isDesigTab ? 'bg-[#12B8A6] text-[#101827]' : 'text-[#475569] hover:bg-slate-100'
          }`}
        >
          <Award className="w-3.5 h-3.5" /> Designations ({designations.length})
        </button>
      </div>

      {!isDesigTab && (
        <div className="mb-4 bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center gap-2 text-xs">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="Search by EMP ID, name, email, department..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-white font-bold">
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          <button type="button" onClick={load} className="h-9 px-4 rounded-xl bg-[#101827] text-white font-bold">
            Apply Filters
          </button>
        </div>
      )}

      {isDesigTab ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {designations.map((d) => (
            <div key={d.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100">{d.code}</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                  {d._count?.employees || 0} employees
                </span>
              </div>
              <h3 className="text-sm font-extrabold text-[#101827]">{d.name}</h3>
              <p className="text-[#64748B]">{d.description}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
              <tr>
                <th className="px-4 py-2.5">EMP ID</th>
                <th className="px-4 py-2.5">Super Employee</th>
                <th className="px-4 py-2.5">Designation &amp; Dept</th>
                <th className="px-4 py-2.5">Portal Assignments</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {employees.map((emp) => {
                const isSelf = saAdmin?.accountType === 'EMPLOYEE' && saAdmin?.id === emp.id;
                return (
                  <tr key={emp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-[#101827]">{emp.employeeCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#101827]">{emp.fullName}</div>
                      <div className="text-[11px] text-[#64748B]">{emp.email}</div>
                      {emp.mobile && <div className="text-[10px] text-slate-400">{emp.mobile}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{emp.designation?.name || 'Custom Role'}</div>
                      <div className="text-[11px] text-[#64748B]">{emp.department}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {(emp.assignedPortals || []).length === 0 ? (
                          <span className="text-[11px] text-slate-400">No active portals</span>
                        ) : (
                          (emp.assignedPortals || []).map((pk) => {
                            const g = emp.activePortalMap?.[pk] || {};
                            return (
                              <span key={pk} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-bold">
                                <span>{PORTAL_META[pk]?.short || pk}</span>
                                {g.readOnly && <Eye className="w-2.5 h-2.5 text-amber-600" title="Read-Only" />}
                                {g.accessType === 'TEMPORARY' && <Calendar className="w-2.5 h-2.5 text-cyan-600" title="Temporary" />}
                                {canEdit && !isSelf && (
                                  <button
                                    type="button"
                                    title={`Revoke ${pk} access immediately`}
                                    onClick={() => revokePortal(emp, pk)}
                                    className="ml-0.5 text-rose-500 hover:text-rose-700"
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${emp.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                        {emp.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openActivityHistory(emp)}
                        className="px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 hover:bg-slate-100"
                      >
                        <History className="w-3 h-3 text-slate-600" /> Activity
                      </button>
                      {canEdit && !isSelf ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditor(emp, 'profile')}
                            className="px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditor(emp, 'matrix')}
                            className="px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 hover:bg-[#101827] hover:text-white"
                          >
                            <Shield className="w-3 h-3" /> Permissions
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleEmployeeStatus(emp)}
                            className="px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1"
                          >
                            {emp.status === 'ACTIVE'
                              ? <><ShieldOff className="w-3 h-3 text-rose-600" /> Suspend</>
                              : <><UserCheck className="w-3 h-3 text-emerald-600" /> Reactivate</>}
                          </button>
                        </>
                      ) : isSelf && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-bold">
                          <ShieldAlert className="w-3 h-3" /> Self-Protected
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {employees.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-[#64748B]">No Super Employees found for the selected filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {!isDesigTab && !isAllTab && (
        <SuperEmployeesCategoryCard
          superEmployees={portalSectionPreview}
          portalLabel={PORTAL_META[portalKey]?.label || portalKey}
        />
      )}

      {/* ADD SUPER EMPLOYEE MODAL */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateEmployee} className="w-full max-w-4xl bg-white rounded-2xl p-6 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#101827]">Create Central Super Employee</h3>
                <p className="text-[#64748B]">Auto-generates unique EMP ID and syncs into selected portals under "Super Employees".</p>
              </div>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <input required placeholder="Full Name *" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <input required type="email" placeholder="Work Email *" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <input placeholder="Mobile Number" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <input required type="password" minLength={6} placeholder="Login Password (min 6 chars) *" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <select value={form.designationId} onChange={(e) => handleDesignationSelect(e.target.value, setForm)} className="h-10 px-3 rounded-xl border">
                <option value="">Select Role / Designation (Optional)</option>
                {designations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input placeholder="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="h-10 px-3 rounded-xl border" />
            </div>

            {renderPortalAssignmentsEditor(
              form.portalAssignments,
              (next) => setForm((prev) => ({ ...prev, portalAssignments: next }))
            )}

            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F766E] mb-2">
                Custom Granular Permission Matrix (Never defaults to Full Super Admin)
              </div>
              {renderPermissionMatrixEditor(form.permissionsMatrix, setForm)}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Create Super Employee</button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT SUPER EMPLOYEE & PERMISSIONS MODAL */}
      {editTarget && editForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEdit} className="w-full max-w-4xl bg-white rounded-2xl p-6 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-extrabold">{editTarget.fullName} ({editTarget.employeeCode})</h3>
                <p className="text-[#64748B]">Edit profile, portal-wise access scope &amp; backend-enforced permissions</p>
              </div>
              <button type="button" onClick={() => setEditTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <div className="flex gap-2 border-b pb-2">
              {[
                { key: 'profile', label: '1. Profile & Role' },
                { key: 'portals', label: '2. Portal Access & Modules' },
                { key: 'matrix', label: '3. Permission Matrix' }
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setEditTab(t.key)}
                  className={`px-3 py-1.5 rounded-xl font-bold ${editTab === t.key ? 'bg-[#101827] text-white' : 'bg-slate-100 text-slate-700'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {editTab === 'profile' && (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Full Name</label>
                  <input required value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Mobile Number</label>
                  <input value={editForm.mobile} onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Designation</label>
                  <select value={editForm.designationId} onChange={(e) => setEditForm({ ...editForm, designationId: e.target.value })} className="w-full h-10 px-3 rounded-xl border">
                    <option value="">Custom Role</option>
                    {designations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Department</label>
                  <input value={editForm.department} onChange={(e) => setEditForm({ ...editForm, department: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold mb-1">Reset Password (Optional — leave blank to keep current password)</label>
                  <input type="password" minLength={6} value={editForm.newPassword} onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })} placeholder="New password..." className="w-full h-10 px-3 rounded-xl border" />
                </div>
              </div>
            )}

            {editTab === 'portals' && renderPortalAssignmentsEditor(
              editForm.portalAssignments,
              (next) => setEditForm((prev) => ({ ...prev, portalAssignments: next }))
            )}

            {editTab === 'matrix' && renderPermissionMatrixEditor(editForm.permissionsMatrix, setEditForm)}

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* EMPLOYEE ACTIVITY HISTORY MODAL */}
      {activityTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-white rounded-2xl p-6 space-y-4 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-extrabold">{activityTarget.fullName} ({activityTarget.employeeCode}) — Activity History</h3>
                <p className="text-[#64748B]">Logins, portal access events, permission audits &amp; admin changes</p>
              </div>
              <button type="button" onClick={() => setActivityTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            {activityLoading ? (
              <div className="py-8 text-center text-[#64748B]">Loading activity trail...</div>
            ) : activityLogs.length === 0 ? (
              <div className="py-8 text-center text-[#64748B]">No activity events recorded yet for this employee.</div>
            ) : (
              <table className="w-full text-left border rounded-xl overflow-hidden">
                <thead className="bg-slate-50 border-b text-[10px] uppercase text-[#64748B]">
                  <tr>
                    <th className="p-2.5">Timestamp</th>
                    <th className="p-2.5">Portal</th>
                    <th className="p-2.5">Action</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {activityLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="p-2.5 text-[11px] text-slate-600">{new Date(log.createdAt).toLocaleString()}</td>
                      <td className="p-2.5 font-mono font-bold text-[10px]">{log.portalKey || 'SUPER_ADMIN'}</td>
                      <td className="p-2.5 font-bold">{log.action}</td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${log.status === 'DENIED' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {log.status}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono text-[10px] text-slate-500">{log.ipAddress || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </SuperAdminLayout>
  );
}
