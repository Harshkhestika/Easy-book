import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, LayoutDashboard, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { PRODUCT_MENU_ITEMS, RESOURCES_MENU_ITEMS, SOLUTIONS_MENU_ITEMS } from './landingData.js';

export function EasyBooksEnterpriseMark({ className = 'w-9 h-9' }) {
  return (
    <svg viewBox="0 0 44 44" className={className} fill="none" aria-hidden="true">
      <rect width="44" height="44" rx="11" fill="#17243A" />
      <rect x="0.75" y="0.75" width="42.5" height="42.5" rx="10.25" stroke="#D6B46A" strokeOpacity="0.35" strokeWidth="1.5" />
      <rect x="9" y="25" width="6" height="10" rx="1.5" fill="#12B8A6" />
      <rect x="19" y="19" width="6" height="16" rx="1.5" fill="#2DD4BF" />
      <rect x="29" y="13" width="6" height="22" rx="1.5" fill="#D6B46A" />
      <path d="M9 21L18 14L24 17L35 9" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Navbar({ onOpenDemo, onOpenHelp }) {
  const { user } = useAuth();
  const [openMenu, setOpenMenu] = useState(null); // 'product' | 'solutions' | 'resources' | null
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    const onClickOutside = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const scrollToSection = (id) => {
    setOpenMenu(null);
    setMobileOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const dashboardRoute =
    user?.userType === 'OWNER'
      ? '/owner/dashboard'
      : user?.assignedBranch?.branchType === 'WAREHOUSE'
        ? '/warehouse/dashboard'
        : '/employee/dashboard';

  return (
    <header
      ref={navRef}
      className={`sticky top-0 z-50 transition-all duration-200 ${
        scrolled
          ? 'bg-[#101827]/95 backdrop-blur-md border-b border-white/10 shadow-[0_12px_36px_rgba(16,24,39,0.35)]'
          : 'bg-[#101827] border-b border-white/10'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <Link to="/" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex items-center gap-2.5 shrink-0">
          <EasyBooksEnterpriseMark className="w-9 h-9" />
          <div className="flex items-center">
            <span className="font-display text-lg font-extrabold tracking-tight text-white">
              Bill<span className="text-[#12B8A6]">Master</span>
            </span>
            <span className="hidden sm:inline-block ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold tracking-widest uppercase bg-[#17243A] text-[#D6B46A] border border-[#D6B46A]/35">
              ERP
            </span>
          </div>
        </Link>

        {/* Desktop Mega Menu Triggers */}
        <nav className="hidden lg:flex items-center gap-1 text-sm font-medium text-slate-200" aria-label="Main navigation">
          <button
            type="button"
            aria-expanded={openMenu === 'product'}
            onClick={() => setOpenMenu(openMenu === 'product' ? null : 'product')}
            onMouseEnter={() => setOpenMenu('product')}
            className={`px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 transition ${
              openMenu === 'product' ? 'bg-[#17243A] text-[#12B8A6]' : 'hover:text-white hover:bg-white/5'
            }`}
          >
            Product <ChevronDown className={`w-4 h-4 transition-transform ${openMenu === 'product' ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            aria-expanded={openMenu === 'solutions'}
            onClick={() => setOpenMenu(openMenu === 'solutions' ? null : 'solutions')}
            onMouseEnter={() => setOpenMenu('solutions')}
            className={`px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 transition ${
              openMenu === 'solutions' ? 'bg-[#17243A] text-[#12B8A6]' : 'hover:text-white hover:bg-white/5'
            }`}
          >
            Solutions <ChevronDown className={`w-4 h-4 transition-transform ${openMenu === 'solutions' ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            aria-expanded={openMenu === 'resources'}
            onClick={() => setOpenMenu(openMenu === 'resources' ? null : 'resources')}
            onMouseEnter={() => setOpenMenu('resources')}
            className={`px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 transition ${
              openMenu === 'resources' ? 'bg-[#17243A] text-[#12B8A6]' : 'hover:text-white hover:bg-white/5'
            }`}
          >
            Resources <ChevronDown className={`w-4 h-4 transition-transform ${openMenu === 'resources' ? 'rotate-180' : ''}`} />
          </button>

          <Link
            to="/quick-billing"
            className="px-3.5 py-2 rounded-lg text-[#12B8A6] hover:bg-white/5 inline-flex items-center gap-1.5 font-semibold transition"
          >
            Quick Billing
          </Link>

          <Link
            to="/professional"
            className="px-3.5 py-2 rounded-lg text-[#D6B46A] hover:bg-white/5 inline-flex items-center gap-1.5 font-semibold transition"
          >
            CA &amp; Audit Portal
          </Link>
        </nav>

        {/* Right Actions */}
        <div className="hidden lg:flex items-center gap-2.5 text-xs font-semibold">
          {user ? (
            <Link
              to={dashboardRoute}
              className="px-4 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold inline-flex items-center gap-1.5 transition"
            >
              <LayoutDashboard className="w-4 h-4" /> Open Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="px-3.5 py-2 rounded-xl text-slate-200 hover:text-white hover:bg-white/5 transition"
              >
                Login
              </Link>
              <button
                type="button"
                onClick={onOpenDemo}
                className="px-3.5 py-2 rounded-xl border border-white/20 text-slate-100 hover:border-[#D6B46A]/60 hover:text-[#D6B46A] transition"
              >
                Request a Demo
              </button>
              <Link
                to="/owner/register"
                className="px-4 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold inline-flex items-center gap-1.5 shadow-lg shadow-[#12B8A6]/20 transition"
              >
                Get Started <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </>
          )}
        </div>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-200 hover:bg-white/10"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Desktop MegaMenu Dropdowns */}
      <AnimatePresence>
        {openMenu && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            onMouseLeave={() => setOpenMenu(null)}
            className="hidden lg:block absolute left-0 right-0 bg-white border-b border-slate-200 shadow-2xl"
          >
            <div className="max-w-7xl mx-auto px-6 py-6">
              {openMenu === 'product' && (
                <div>
                  <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">BillMaster Connected Modules</span>
                    <button type="button" onClick={() => scrollToSection('features-showcase')} className="text-xs font-semibold text-[#12B8A6] hover:underline">
                      View All Modules →
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-3">
                    {PRODUCT_MENU_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => scrollToSection(item.id)}
                          className="p-3 rounded-xl hover:bg-[#F7F8FA] text-left flex items-start gap-3 transition group"
                        >
                          <div className="w-9 h-9 rounded-lg bg-[#101827] text-[#12B8A6] flex items-center justify-center shrink-0 group-hover:bg-[#12B8A6] group-hover:text-[#101827] transition">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#101827]">{item.label}</div>
                            <p className="text-[11px] text-[#64748B] mt-0.5 leading-snug">{item.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {openMenu === 'solutions' && (
                <div>
                  <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Built For Every Business Model</span>
                    <button type="button" onClick={() => scrollToSection('solutions-section')} className="text-xs font-semibold text-[#12B8A6] hover:underline">
                      Explore Solutions →
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    {SOLUTIONS_MENU_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => scrollToSection(item.id)}
                          className="p-3 rounded-xl hover:bg-[#F7F8FA] text-left flex items-start gap-3 transition group"
                        >
                          <div className="w-9 h-9 rounded-lg bg-[#17243A] text-[#D6B46A] flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#101827]">{item.label}</div>
                            <p className="text-[11px] text-[#64748B] mt-0.5 leading-snug">{item.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {openMenu === 'resources' && (
                <div className="grid grid-cols-4 gap-4">
                  {RESOURCES_MENU_ITEMS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        if (item.type === 'modal') onOpenHelp?.();
                        else scrollToSection(item.id);
                      }}
                      className="p-3.5 rounded-xl bg-[#F7F8FA] hover:bg-slate-100 text-left transition"
                    >
                      <div className="text-xs font-bold text-[#101827]">{item.label}</div>
                      <p className="text-[11px] text-[#64748B] mt-1">{item.desc}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="lg:hidden bg-[#17243A] border-t border-white/10 overflow-hidden"
          >
            <div className="px-4 py-4 space-y-4 text-xs text-slate-200 max-h-[80vh] overflow-y-auto">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#D6B46A] mb-2">Product Modules</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {PRODUCT_MENU_ITEMS.map((m) => (
                    <button key={m.id} type="button" onClick={() => scrollToSection(m.id)} className="text-left px-2.5 py-2 rounded-lg bg-[#101827]/60 hover:bg-[#101827] font-medium">
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#D6B46A] mb-2">Solutions &amp; Resources</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" onClick={() => scrollToSection('solutions-section')} className="text-left px-2.5 py-2 rounded-lg bg-[#101827]/60 font-medium">Industry Solutions</button>
                  <button type="button" onClick={() => scrollToSection('analytics-section')} className="text-left px-2.5 py-2 rounded-lg bg-[#101827]/60 font-medium">Reports &amp; Analytics</button>
                  <button type="button" onClick={() => { setMobileOpen(false); onOpenHelp?.(); }} className="text-left px-2.5 py-2 rounded-lg bg-[#101827]/60 font-medium">Help Center</button>
                  <button type="button" onClick={() => scrollToSection('faqs-section')} className="text-left px-2.5 py-2 rounded-lg bg-[#101827]/60 font-medium">FAQs</button>
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex flex-col gap-2">
                {user ? (
                  <Link to={dashboardRoute} className="w-full py-2.5 rounded-xl bg-[#12B8A6] text-[#101827] font-bold text-center">
                    Open Dashboard
                  </Link>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Link to="/login" className="py-2.5 rounded-xl border border-white/20 text-center font-semibold">
                        Staff / Employee Login
                      </Link>
                      <Link to="/owner/login" className="py-2.5 rounded-xl border border-[#D6B46A]/40 text-[#D6B46A] text-center font-semibold inline-flex items-center justify-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> Owner Login
                      </Link>
                    </div>
                    <button type="button" onClick={() => { setMobileOpen(false); onOpenDemo?.(); }} className="w-full py-2.5 rounded-xl bg-white/10 text-white font-semibold">
                      Request a Demo
                    </button>
                    <Link to="/owner/register" className="w-full py-2.5 rounded-xl bg-[#12B8A6] text-[#101827] font-bold text-center">
                      Get Started — Register Company
                    </Link>
                    <div className="pt-2 border-t border-white/10 grid grid-cols-3 gap-2">
                      <Link to="/quick-billing" onClick={() => setMobileOpen(false)} className="py-2 rounded-xl border border-[#12B8A6]/50 text-[#12B8A6] text-center font-semibold">
                        Quick Billing
                      </Link>
                      <Link to="/professional" onClick={() => setMobileOpen(false)} className="py-2 rounded-xl border border-[#D6B46A]/40 text-[#D6B46A] text-center font-semibold">
                        CA Portal
                      </Link>
                      <Link to="/client-portal/login" onClick={() => setMobileOpen(false)} className="py-2 rounded-xl border border-white/20 text-slate-200 text-center font-semibold">
                        Client Portal
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
