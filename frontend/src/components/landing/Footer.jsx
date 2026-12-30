import React from 'react';
import { Link } from 'react-router-dom';
import { EasyBooksEnterpriseMark } from './Navbar.jsx';

export default function Footer({ onOpenDemo, onOpenHelp, onOpenLegal }) {
  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <footer className="bg-[#101827] text-slate-300 pt-14 pb-8 text-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-8 pb-12 border-b border-white/10">
          {/* Brand Summary */}
          <div className="col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <EasyBooksEnterpriseMark className="w-8 h-8" />
              <span className="font-display text-lg font-extrabold tracking-tight text-white">
                Bill<span className="text-[#12B8A6]">Master</span>
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed max-w-xs">
              Enterprise-ready ERP software uniting multi-branch inventory, warehouse dispatch, GST billing, bulk inward, manufacturing, accounting, and HR &amp; payroll.
            </p>
          </div>

          {/* Product */}
          <div className="space-y-2.5">
            <h4 className="font-bold text-white uppercase tracking-wider text-[11px]">Product</h4>
            <ul className="space-y-2 text-slate-400">
              {[
                { label: 'Inventory', id: 'inventory-management' },
                { label: 'Warehouse', id: 'warehouse-management' },
                { label: 'Purchases', id: 'purchase-management' },
                { label: 'Sales & Billing', id: 'sales-billing' },
                { label: 'Manufacturing', id: 'manufacturing' },
                { label: 'HR & Payroll', id: 'hr-payroll' },
                { label: 'Finance', id: 'finance-accounting' },
                { label: 'Analytics', id: 'business-analytics' }
              ].map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => scrollTo(item.id)} className="hover:text-[#12B8A6] transition">
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Solutions */}
          <div className="space-y-2.5">
            <h4 className="font-bold text-white uppercase tracking-wider text-[11px]">Solutions</h4>
            <ul className="space-y-2 text-slate-400">
              {['Retail', 'Wholesale', 'Distribution', 'Manufacturing', 'Multi-Branch Businesses'].map((label) => (
                <li key={label}>
                  <button type="button" onClick={() => scrollTo('solutions-section')} className="hover:text-[#12B8A6] transition">
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Resources */}
          <div className="space-y-2.5">
            <h4 className="font-bold text-white uppercase tracking-wider text-[11px]">Resources</h4>
            <ul className="space-y-2 text-slate-400">
              <li><button type="button" onClick={onOpenHelp} className="hover:text-[#12B8A6] transition">Help Center</button></li>
              <li><button type="button" onClick={() => scrollTo('faqs-section')} className="hover:text-[#12B8A6] transition">FAQs</button></li>
              <li><button type="button" onClick={onOpenDemo} className="hover:text-[#12B8A6] transition">Contact / Demo</button></li>
              <li><button type="button" onClick={onOpenHelp} className="hover:text-[#12B8A6] transition">Documentation</button></li>
            </ul>
          </div>

          {/* Account */}
          <div className="space-y-2.5">
            <h4 className="font-bold text-white uppercase tracking-wider text-[11px]">Account</h4>
            <ul className="space-y-2 text-slate-400">
              <li><Link to="/login" className="hover:text-[#12B8A6] transition">Staff Login</Link></li>
              <li><Link to="/owner/login" className="hover:text-[#12B8A6] transition">Owner Login</Link></li>
              <li><Link to="/quick-billing/auth" className="hover:text-[#12B8A6] transition">BillNiti Quick Billing</Link></li>
              <li><Link to="/professional/login" className="hover:text-[#12B8A6] transition">CA Professional Portal</Link></li>
              <li><Link to="/super-admin/login" className="hover:text-[#D6B46A] transition font-semibold">Super Admin</Link></li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-wrap items-center justify-between gap-4 text-[11px] text-slate-400">
          <div>© {new Date().getFullYear()} BillMaster ERP. All rights reserved.</div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => onOpenLegal('privacy')} className="hover:text-white transition">
              Privacy Policy
            </button>
            <button type="button" onClick={() => onOpenLegal('terms')} className="hover:text-white transition">
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
