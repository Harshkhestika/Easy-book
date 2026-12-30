import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Slide-in mobile sidebar drawer with backdrop overlay, Escape handling, and scroll lock.
 */
export default function MobileSidebarDrawer({ open, onClose, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 md:hidden flex"
      role="dialog"
      aria-modal="true"
      aria-label="Sidebar navigation drawer"
    >
      <div
        className="fixed inset-0 bg-[#101827]/60 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-[272px] max-w-[85vw] h-full bg-[#101827] shadow-2xl border-r border-slate-800/80 flex flex-col">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:right-3 z-20 p-1.5 rounded-lg bg-[#17243A] text-white"
        >
          <X className="w-4 h-4" />
        </button>
        {children}
      </div>
    </div>
  );
}
