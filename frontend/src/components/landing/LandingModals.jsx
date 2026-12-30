import React, { useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { BookOpen, CheckCircle2, Shield, X } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4002/api/v1';

export function DemoRequestModal({ open, onClose }) {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    companyName: '',
    businessType: 'Retail & Wholesale',
    email: '',
    branches: '2-5 Locations',
    notes: ''
  });

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await axios.post(`${API_BASE}/super-admin/public/lead`, {
        leadType: 'DEMO_REQUEST',
        portalInterest: 'ALL',
        name: form.fullName,
        email: form.email,
        companyName: form.companyName,
        businessType: form.businessType,
        message: form.notes,
        sourcePage: window.location.pathname || '/'
      });
    } catch {
      // keep UX non-blocking
    } finally {
      setSubmitting(false);
      setSubmitted(true);
    }
  };

  const resetAndClose = () => {
    setSubmitted(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-[#101827]">Request a Walkthrough or Start Now</h3>
            <p className="text-[#64748B] mt-0.5">Explore BillMaster ERP tailored to your branches, warehouses, or factory.</p>
          </div>
          <button type="button" onClick={resetAndClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
        </div>

        {submitted ? (
          <div className="p-5 rounded-xl bg-[#F7F8FA] border border-[#12B8A6]/40 space-y-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-[#12B8A6] mx-auto" />
            <div className="font-display text-base font-bold text-[#101827]">Demo Details Recorded</div>
            <p className="text-[#64748B]">
              Want to test the live system immediately? Create your company workspace right now or sign in with your Owner/Employee credentials.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Link to="/owner/register" onClick={resetAndClose} className="px-4 py-2.5 rounded-xl bg-[#12B8A6] text-[#101827] font-bold">
                Create Company Account
              </Link>
              <Link to="/owner/login" onClick={resetAndClose} className="px-4 py-2.5 rounded-xl bg-[#101827] text-white font-semibold">
                Owner Login
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <input required placeholder="Your Full Name *" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              <input required placeholder="Company / Shop Name *" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input required type="email" placeholder="Work Email *" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              <select value={form.businessType} onChange={(e) => setForm({ ...form, businessType: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                <option>Retail &amp; Wholesale</option>
                <option>Warehouses &amp; Distribution</option>
                <option>Factory / Manufacturing</option>
                <option>Multi-Branch Enterprise</option>
              </select>
            </div>
            <textarea rows={3} placeholder="Which workflows matter most? (e.g. Bulk inward, thermal billing, BOM manufacturing, payroll)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={resetAndClose} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-bold">Submit Inquiry</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function HelpDocsModal({ open, onClose }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 text-xs max-h-[85vh] overflow-y-auto">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#12B8A6]" />
            <h3 className="font-display text-lg font-bold text-[#101827]">BillMaster Quick Start &amp; Documentation</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
        </div>

        <div className="space-y-3 text-slate-600 leading-relaxed">
          <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
            <strong className="text-[#101827] block mb-1">1. Register Company &amp; Add Branches / Warehouses</strong>
            Register once via <Link to="/owner/register" onClick={onClose} className="text-[#12B8A6] font-semibold underline">Get Started</Link>, configure your GSTIN &amp; Business Categories in Company Settings, and add Regular Retail Branches or Warehouse Hubs.
          </div>
          <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
            <strong className="text-[#101827] block mb-1">2. Configure Products, Unit Conversions &amp; Stock Inward</strong>
            Define base units (PCS, KG) and multi-unit rules (e.g. 1 BOX = 10 PCS). Use Bulk Multi-Product Stock Inward at warehouses to commit inventory and Input GST vouchers atomically.
          </div>
          <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
            <strong className="text-[#101827] block mb-1">3. Dispatch, Billing, Manufacturing &amp; Payroll</strong>
            Approve branch stock requests, dispatch to branches or external customers/sites, bill with A4 PDF or 58mm/80mm thermal receipts, optionally enable Manufacturing (BOM &amp; Production Orders), and run attendance &amp; monthly payroll.
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Link to="/login" onClick={onClose} className="px-4 py-2 rounded-xl border font-semibold">Staff Login</Link>
          <Link to="/owner/register" onClick={onClose} className="px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-bold">Get Started</Link>
        </div>
      </div>
    </div>
  );
}

export function LegalModal({ mode, onClose }) {
  if (!mode) return null;
  const isPrivacy = mode === 'privacy';
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#12B8A6]" />
            <h3 className="font-display text-base font-bold text-[#101827]">{isPrivacy ? 'Privacy Policy' : 'Terms & Conditions'}</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
        </div>
        <p className="text-[#64748B] leading-relaxed">
          {isPrivacy
            ? 'BillMaster stores company, branch, inventory, invoice, and employee records strictly scoped to your Company tenant in PostgreSQL. Access is enforced through JWT authentication and role-based permissions controlled by your Company Owner.'
            : 'By registering an BillMaster workspace, Company Owners are responsible for assigning appropriate branch, warehouse, accounting, and HR permissions to authorized staff and maintaining accurate GST and payroll configurations.'}
        </p>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-[#101827] text-white font-semibold">Close</button>
        </div>
      </div>
    </div>
  );
}
