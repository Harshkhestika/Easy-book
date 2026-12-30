import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function PaginationBar({ page, totalPages, totalItems, onPageChange }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
      <span>
        Page <strong className="text-[#101827] dark:text-white">{page}</strong> of {totalPages} ({totalItems} records)
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-[#F7F8FA] dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 font-semibold"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-[#F7F8FA] dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 font-semibold"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
