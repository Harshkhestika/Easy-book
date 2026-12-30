import React, { useEffect, useRef, useState } from 'react';
import { Eye, FileDown, Printer, X } from 'lucide-react';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function ThermalReceiptModal({ invoice, onClose }) {
  const { company } = useAuth();
  const [paperWidth, setPaperWidth] = useState(company?.thermalPaperWidth === 58 ? 58 : 80);
  const [pdfUrl, setPdfUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const iframeRef = useRef(null);

  useEffect(() => {
    if (!invoice?.id) return undefined;
    let active = true;
    let objectUrl = '';
    setLoading(true);
    setError('');

    api
      .get(`/billing/invoices/${invoice.id}/pdf`, {
        params: { format: 'thermal', paperWidth, disposition: 'inline' },
        responseType: 'blob'
      })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setPdfUrl(objectUrl);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error?.message || 'Failed to generate thermal receipt PDF');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [invoice?.id, paperWidth]);

  if (!invoice) return null;

  const handleDownload = async () => {
    try {
      const res = await api.get(`/billing/invoices/${invoice.id}/pdf`, {
        params: { format: 'thermal', paperWidth, disposition: 'attachment' },
        responseType: 'blob'
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invoice.invoiceNo.replace(/\//g, '-')}-thermal-${paperWidth}mm.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to download thermal PDF');
    }
  };

  const handlePrint = () => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.focus();
      iframeRef.current.contentWindow.print();
    } else if (pdfUrl) {
      const win = window.open(pdfUrl, '_blank');
      win?.print?.();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#101827]/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl erp-card shadow-2xl overflow-hidden text-xs">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-[#12B8A6]" />
            <div>
              <h2 className="font-display font-bold text-sm text-[#101827] dark:text-white">Thermal Receipt Preview — {invoice.invoiceNo}</h2>
              <p className="text-[11px] text-[#64748B]">Exact PDF used for thermal printing and download</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-[#F7F8FA] dark:bg-slate-800">
              {[80, 58].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setPaperWidth(w)}
                  className={`px-3 py-1 rounded-lg font-semibold transition ${
                    paperWidth === w ? 'bg-[#101827] text-white' : 'text-[#64748B] dark:text-slate-300'
                  }`}
                >
                  {w}mm
                </button>
              ))}
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 bg-slate-100 dark:bg-slate-950 flex justify-center min-h-[460px]">
          {error ? (
            <div className="m-auto p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>
          ) : loading ? (
            <div className="m-auto text-slate-500 font-medium">Rendering {paperWidth}mm thermal PDF...</div>
          ) : (
            <iframe
              ref={iframeRef}
              title="Thermal Receipt PDF Preview"
              src={`${pdfUrl}#toolbar=0&navpanes=0`}
              className="w-full max-w-md h-[480px] bg-white rounded-xl border border-slate-300 shadow-sm"
            />
          )}
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="erp-btn-secondary">
            Close
          </button>
          <button
            type="button"
            disabled={loading || !pdfUrl}
            onClick={handlePrint}
            className="erp-btn-navy disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" /> Print Thermal Receipt
          </button>
          <button
            type="button"
            disabled={loading || !pdfUrl}
            onClick={handleDownload}
            className="erp-btn-primary disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" /> Download Thermal PDF
          </button>
        </div>
      </div>
    </div>
  );
}
