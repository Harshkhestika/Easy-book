import { useCallback, useEffect, useState } from 'react';

/**
 * Persist desktop sidebar collapse state in localStorage and default to compact icon mode on tablets.
 */
export function useSidebarCollapse(storageKey) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === 'true' || saved === 'false') return saved === 'true';
    } catch {
      // ignore storage errors
    }
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 768 && window.innerWidth < 1024;
    }
    return false;
  });

  useEffect(() => {
    const onResize = () => {
      try {
        if (localStorage.getItem(storageKey) != null) return;
      } catch {
        // ignore
      }
      if (window.innerWidth >= 768 && window.innerWidth < 1024) {
        setCollapsed(true);
      } else if (window.innerWidth >= 1024) {
        setCollapsed(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [storageKey]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [storageKey]);

  return [collapsed, toggleCollapsed];
}
