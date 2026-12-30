import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { MotionConfig } from 'framer-motion';
import Navbar from '../../components/landing/Navbar.jsx';
import HeroSection from '../../components/landing/HeroSection.jsx';
import BusinessValueSection from '../../components/landing/BusinessValueSection.jsx';
import QuickBillingShowcaseSection from '../../components/landing/QuickBillingShowcaseSection.jsx';
import ProfessionalShowcaseSection from '../../components/landing/ProfessionalShowcaseSection.jsx';
import FeatureShowcase from '../../components/landing/FeatureShowcase.jsx';
import WorkflowSection from '../../components/landing/WorkflowSection.jsx';
import BusinessSolutionsSection from '../../components/landing/BusinessSolutionsSection.jsx';
import RoleManagementSection from '../../components/landing/RoleManagementSection.jsx';
import AnalyticsSection from '../../components/landing/AnalyticsSection.jsx';
import SecuritySection from '../../components/landing/SecuritySection.jsx';
import FAQSection from '../../components/landing/FAQSection.jsx';
import CTASection from '../../components/landing/CTASection.jsx';
import Footer from '../../components/landing/Footer.jsx';
import { DemoRequestModal, HelpDocsModal, LegalModal } from '../../components/landing/LandingModals.jsx';
import PortalAdSlot from '../../components/PortalAdSlot.jsx';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4002/api/v1';

export default function LandingPage() {
  const [demoOpen, setDemoOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [legalMode, setLegalMode] = useState(null); // 'privacy' | 'terms' | null
  const [platformCfg, setPlatformCfg] = useState(null);

  useEffect(() => {
    axios.get(`${API_BASE}/super-admin/public/platform-config`)
      .then((r) => setPlatformCfg(r.data))
      .catch(() => {});

    let sid = sessionStorage.getItem('bm_visit_sid');
    if (!sid) {
      sid = `vis_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem('bm_visit_sid', sid);
    }
    axios.post(`${API_BASE}/super-admin/public/track`, {
      visitorSessionId: sid,
      pagePath: window.location.pathname || '/',
      referrer: document.referrer || null
    }).catch(() => {});
  }, []);

  const portalMap = Object.fromEntries((platformCfg?.portals || []).map((p) => [p.key, p]));
  const maintenance = platformCfg?.settings?.maintenance;
  const showBillNiti = portalMap.BILLNITI ? portalMap.BILLNITI.showOnHomepage && portalMap.BILLNITI.isEnabled : true;
  const showCaAudit = portalMap.CA_AUDIT ? portalMap.CA_AUDIT.showOnHomepage && portalMap.CA_AUDIT.isEnabled : true;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#101827] font-sans">
        {maintenance?.maintenanceMode && (
          <div className="bg-amber-500 text-[#101827] text-xs font-extrabold text-center py-2 px-4">
            {maintenance.bannerMessage || 'Scheduled platform maintenance is active.'}
          </div>
        )}
        <Navbar onOpenDemo={() => setDemoOpen(true)} onOpenHelp={() => setHelpOpen(true)} />

        <main className="flex-1">
          <HeroSection />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
            <PortalAdSlot portalKey="PUBLIC_WEBSITE" placement="HOMEPAGE" />
          </div>
          <BusinessValueSection />
          {showBillNiti && <QuickBillingShowcaseSection />}
          {showCaAudit && <ProfessionalShowcaseSection />}
          <FeatureShowcase />
          <WorkflowSection />
          <BusinessSolutionsSection />
          <RoleManagementSection />
          <AnalyticsSection />
          <SecuritySection />
          <FAQSection />
          <CTASection onOpenDemo={() => setDemoOpen(true)} />
        </main>

        <Footer
          onOpenDemo={() => setDemoOpen(true)}
          onOpenHelp={() => setHelpOpen(true)}
          onOpenLegal={(m) => setLegalMode(m)}
        />

        <DemoRequestModal open={demoOpen} onClose={() => setDemoOpen(false)} />
        <HelpDocsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
        <LegalModal mode={legalMode} onClose={() => setLegalMode(null)} />
      </div>
    </MotionConfig>
  );
}
