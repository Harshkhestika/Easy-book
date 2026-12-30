import React from 'react';
import {
  AlertTriangle, ArrowRight, BarChart3, Calculator, CheckCircle2, ClipboardCheck,
  Factory, FileSpreadsheet, Package, Receipt, ShoppingCart, Truck, Users, Warehouse
} from 'lucide-react';
import ModuleFeatureSection from './ModuleFeatureSection.jsx';

export default function FeatureShowcase() {
  return (
    <div id="features-showcase">
      {/* A. Inventory Management */}
      <ModuleFeatureSection
        id="inventory-management"
        eyebrow="A · Inventory Management"
        heading="Know Every Product. Control Every Movement."
        description="Track every SKU across warehouses and retail branches in base units while transacting seamlessly in boxes, cartons, bags, kilograms, or custom packs."
        theme="white"
        reversed={false}
        features={[
          'Product & SKU Catalogue',
          'HSN & GST Slab Rules',
          'Categories & Brands',
          'Barcode Support',
          'Batch & Expiry Tracking',
          'Single & Bulk Stock Inward',
          'Controlled Stock Adjustments',
          'Full Stock Movement History',
          'Low Stock Alerts',
          'Multi-Unit Inventory',
          'PCS, BOX, CTN, KG & Custom Units',
          'Weighted Average & FIFO Valuation'
        ]}
        visual={
          <div className="bg-[#F7F8FA] rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-lg space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2 font-bold text-[#101827]">
                <Package className="w-4 h-4 text-[#12B8A6]" /> Inventory &amp; Unit Conversion Console (Sample)
              </div>
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold text-[10px]">
                2 Low-Stock Alerts
              </span>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-[#101827] text-slate-200">
                  <tr>
                    <th className="p-2.5 text-left">Product / SKU</th>
                    <th className="p-2.5 text-left">Unit Rule</th>
                    <th className="p-2.5 text-right">Base Qty</th>
                    <th className="p-2.5 text-right">Value (₹)</th>
                    <th className="p-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="p-2.5 font-semibold text-[#101827]">Ceramic Mug Set <span className="font-mono text-slate-400">MUG-104</span></td>
                    <td className="p-2.5 font-mono text-[#12B8A6]">1 BOX = 12 PCS</td>
                    <td className="p-2.5 text-right font-mono font-bold">950 PCS</td>
                    <td className="p-2.5 text-right font-mono">₹76,000</td>
                    <td className="p-2.5 text-center"><span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">Healthy</span></td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-semibold text-[#101827]">Refined Flour Bag <span className="font-mono text-slate-400">RM-FLR01</span></td>
                    <td className="p-2.5 font-mono text-[#12B8A6]">1 BAG = 25 KG</td>
                    <td className="p-2.5 text-right font-mono font-bold">1,250 KG</td>
                    <td className="p-2.5 text-right font-mono">₹52,500</td>
                    <td className="p-2.5 text-center"><span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">Healthy</span></td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-semibold text-[#101827]">Barcode Thermal Roll <span className="font-mono text-slate-400">CON-08</span></td>
                    <td className="p-2.5 font-mono text-slate-500">Base: PCS</td>
                    <td className="p-2.5 text-right font-mono font-bold text-rose-600">18 PCS</td>
                    <td className="p-2.5 text-right font-mono">₹1,620</td>
                    <td className="p-2.5 text-center"><span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold">Low Stock</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#17243A] text-white rounded-xl px-3.5 py-2.5 text-[11px]">
              <span>Last Conversion Sale: <strong>5 BOX</strong> deducted <strong className="text-[#12B8A6]">50 PCS</strong> cleanly</span>
              <span className="text-[#D6B46A] font-mono">Balance: 950 PCS</span>
            </div>
          </div>
        }
      />

      {/* B. Warehouse Management */}
      <ModuleFeatureSection
        id="warehouse-management"
        eyebrow="B · Warehouse & Dispatch"
        heading="Move Inventory. Not Just Boxes."
        description="Coordinate multiple warehouses, branch replenishment requests, inter-branch transfers, manual external dispatches to customers or project sites, and owner-controlled delivery verification."
        theme="ivory"
        reversed={true}
        features={[
          'Multiple Warehouses',
          'Warehouse Staff Permissions',
          'Real-Time Warehouse Stock',
          'Branch Stock Requests',
          'Branch Dispatch & Transfers',
          'Manual / External Dispatch',
          'Vehicle, Driver & LR Tracking',
          'In-Transit Monitoring',
          'GRN Receiving Confirmation',
          'Partial Delivery Receipts',
          'Shortage & Damage Claims',
          'Supplier Inward History'
        ]}
        visual={
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-lg space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 font-bold text-[#101827]">
                <Warehouse className="w-4 h-4 text-[#12B8A6]" /> Warehouse Dispatch &amp; Logistics Board (Sample)
              </div>
              <span className="text-[10px] font-mono text-[#64748B]">WH-MAIN · Jaipur Hub</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Warehouse Stock', val: '4,820', c: 'text-[#101827]' },
                { label: 'Pending Dispatch', val: '3 Req', c: 'text-amber-600' },
                { label: 'In Transit', val: '5 Lots', c: 'text-[#12B8A6]' },
                { label: 'Received GRN', val: '28 Lots', c: 'text-emerald-600' }
              ].map((s) => (
                <div key={s.label} className="p-2.5 rounded-xl bg-[#F7F8FA] border border-slate-200/80 text-center">
                  <div className={`text-sm font-extrabold font-mono ${s.c}`}>{s.val}</div>
                  <div className="text-[10px] text-[#64748B] mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>
            <div className="space-y-2 text-[11px]">
              <div className="p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#101827]">EDP-2026-0041</span>
                  <span className="ml-2 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px]">EXTERNAL DISPATCH</span>
                  <div className="text-[#64748B] mt-0.5">To: Apex Builders Project Site · Truck RJ-14-GC-4455 · LR #8841</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-bold text-[10px]">PARTIALLY RECEIVED (30/50)</span>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#101827]">DSP-2026-0118</span>
                  <span className="ml-2 px-2 py-0.5 rounded bg-teal-50 text-teal-700 font-bold text-[10px]">BRANCH TRANSFER</span>
                  <div className="text-[#64748B] mt-0.5">To: West Retail Branch · 120 Units Verified (2 Damaged Claimed)</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">GRN COMPLETED</span>
              </div>
            </div>
          </div>
        }
      />

      {/* C. Purchase & Supplier Management */}
      <ModuleFeatureSection
        id="purchase-management"
        eyebrow="C · Purchases & Suppliers"
        heading="From Supplier Purchase to Stock Availability."
        description="Record single or multi-product bulk stock inward entries in one atomic step—updating warehouse stock, weighted average cost, supplier ledgers, and Input GST vouchers."
        theme="white"
        reversed={false}
        features={[
          'Supplier Directory & GSTINs',
          'Multi-Product Bulk Inward',
          'Draft & Atomic Confirm Flow',
          'Supplier Purchase Invoices',
          'Supplier-Wise Product History',
          'Landed Cost + Freight Allocation',
          'Credit & Payment Status',
          'Purchase Debit Notes',
          'GST Input Tax Ledger',
          'Excel, PDF & CSV Exports'
        ]}
        visual={
          <div className="bg-[#F7F8FA] rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-lg space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2 font-bold text-[#101827]">
                <ShoppingCart className="w-4 h-4 text-[#12B8A6]" /> Bulk Multi-Product Inward &amp; Supplier Trace (Sample)
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold text-[10px]">BINW-2026-0014</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px] bg-white p-2.5 rounded-xl border border-slate-200">
              <div><span className="text-[#64748B]">Supplier:</span> <strong>Rajasthan Agro Co.</strong></div>
              <div><span className="text-[#64748B]">Inv #:</span> <strong className="font-mono">SUP-9082</strong></div>
              <div><span className="text-[#64748B]">Status:</span> <strong className="text-amber-600">Credit Due</strong></div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 text-[#64748B] border-b">
                  <tr>
                    <th className="p-2 text-left">Item</th>
                    <th className="p-2 text-right">Qty &amp; Unit</th>
                    <th className="p-2 text-right">Base Added</th>
                    <th className="p-2 text-right">Rate</th>
                    <th className="p-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr><td className="p-2 font-semibold">Sugar Fine Grade</td><td className="p-2 text-right">4 BAG</td><td className="p-2 text-right font-mono text-[#12B8A6]">+100 KG</td><td className="p-2 text-right">₹1,150</td><td className="p-2 text-right font-mono font-bold">₹4,830</td></tr>
                  <tr><td className="p-2 font-semibold">Corrugated Carton</td><td className="p-2 text-right">200 PCS</td><td className="p-2 text-right font-mono text-[#12B8A6]">+200 PCS</td><td className="p-2 text-right">₹18</td><td className="p-2 text-right font-mono font-bold">₹4,248</td></tr>
                  <tr><td className="p-2 font-semibold">Packing Tape Roll</td><td className="p-2 text-right">5 BOX</td><td className="p-2 text-right font-mono text-[#12B8A6]">+60 ROL</td><td className="p-2 text-right">₹360</td><td className="p-2 text-right font-mono font-bold">₹2,124</td></tr>
                </tbody>
              </table>
            </div>
            <div className="flex justify-between items-center text-[11px] px-1">
              <span className="text-[#64748B]">Atomic Transaction + Purchase Ledger &amp; ITC Posted</span>
              <span className="font-mono font-extrabold text-[#101827]">Grand Total: ₹11,202.00</span>
            </div>
          </div>
        }
      />

      {/* D. Sales & Billing */}
      <ModuleFeatureSection
        id="sales-billing"
        eyebrow="D · Sales & GST Billing"
        heading="Every Sale. Properly Recorded."
        description="Generate rapid GST invoices across regular branches or warehouse counters, convert units automatically at sale time, and print either A4 invoices or compact 58mm/80mm thermal receipts."
        theme="navy"
        reversed={true}
        features={[
          'Fast Branch Counter Billing',
          'Automatic CGST/SGST & IGST',
          'Customer Directory & Credit',
          'Cash, UPI, Card & Mixed Pay',
          'Line Discounts & Round-Off',
          'Sales Returns & Credit Notes',
          'A4 Standard & Classic PDFs',
          '58mm & 80mm Thermal Receipts',
          'Branch-Specific Selling Price',
          'Optional Warehouse Direct Sales'
        ]}
        visual={
          <div className="grid sm:grid-cols-12 gap-4 items-stretch text-xs">
            <div className="sm:col-span-7 bg-[#17243A] rounded-2xl border border-white/15 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-bold text-white inline-flex items-center gap-1.5"><Receipt className="w-4 h-4 text-[#12B8A6]" /> GST Invoice Builder (Sample)</span>
                <span className="px-2 py-0.5 rounded bg-[#12B8A6]/20 text-[#12B8A6] text-[10px] font-bold">Intra-State GST</span>
              </div>
              <div className="space-y-2 text-[11px]">
                <div className="p-2.5 rounded-xl bg-[#101827] border border-white/10 flex justify-between">
                  <div>
                    <div className="font-semibold text-white">Premium Filter Coffee (BOX)</div>
                    <div className="text-slate-400 font-mono">2 BOX = 24 PCS deducted · GST 12%</div>
                  </div>
                  <div className="font-mono font-bold text-[#12B8A6]">₹2,688.00</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#101827] border border-white/10 flex justify-between">
                  <div>
                    <div className="font-semibold text-white">Stainless Flask 750ml</div>
                    <div className="text-slate-400 font-mono">1 PCS deducted · GST 18%</div>
                  </div>
                  <div className="font-mono font-bold text-[#12B8A6]">₹826.00</div>
                </div>
              </div>
              <div className="pt-2 border-t border-white/10 flex justify-between items-center font-mono">
                <span className="text-slate-300">Payment: UPI / Cash</span>
                <span className="text-base font-extrabold text-[#D6B46A]">Total: ₹3,514.00</span>
              </div>
            </div>

            {/* Authentic Thermal Receipt Preview */}
            <div className="sm:col-span-5 bg-white text-[#101827] rounded-xl p-4 font-mono text-[10px] shadow-2xl border border-slate-200 flex flex-col justify-between">
              <div className="text-center border-b border-dashed border-slate-400 pb-2">
                <div className="font-bold text-xs uppercase">BILLMASTER RETAIL MART</div>
                <div>MI Road, Jaipur, Rajasthan</div>
                <div>GSTIN: 08ABCDE1234F1Z5</div>
                <div className="font-bold mt-1">RETAIL INVOICE (80mm)</div>
              </div>
              <div className="py-1.5 border-b border-dashed border-slate-400 space-y-0.5">
                <div>Bill No: INV-2026-0148</div>
                <div>Customer: Walk-in Customer</div>
                <div>Pay Mode: UPI | DR Ref: DR-22</div>
              </div>
              <div className="py-1.5 border-b border-dashed border-slate-400 space-y-1">
                <div className="flex justify-between font-bold"><span>Item</span><span>Qty / Amt</span></div>
                <div className="flex justify-between"><span>Filter Coffee BOX</span><span>2  2400.00</span></div>
                <div className="flex justify-between"><span>Steel Flask 750ml</span><span>1   700.00</span></div>
              </div>
              <div className="pt-1.5 space-y-0.5">
                <div className="flex justify-between"><span>CGST + SGST</span><span>414.00</span></div>
                <div className="flex justify-between font-bold text-xs"><span>TOTAL</span><span>Rs 3514.00</span></div>
                <div className="text-center text-[9px] text-slate-500 pt-1">Thank You! E &amp; O.E</div>
              </div>
            </div>
          </div>
        }
      />

      {/* E. Manufacturing & Production */}
      <ModuleFeatureSection
        id="manufacturing"
        eyebrow="E · Factory & Manufacturing"
        heading="Turn Raw Materials into Finished Products."
        description="Enable the Manufacturing module for factory operations: manage raw materials, multi-version Bills of Materials, batch production orders, overhead expenses, quality acceptance, and exact unit costing."
        theme="ivory"
        reversed={false}
        features={[
          'Raw Material & Packaging Class',
          'Raw Material Purchases',
          'Multi-Version BOM Recipes',
          'Shortage Check Before Start',
          'Production Order Lifecycle',
          'Material Issue, Return & Wastage',
          'Labour, Power & Machine Costs',
          'QC Accepted vs Rejected Split',
          'Finished Goods Inventory',
          'Per-Unit Production Cost',
          'Finished Goods Sales Tracking',
          'Batch & SKU Profitability'
        ]}
        visual={
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-lg space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="font-bold text-[#101827] inline-flex items-center gap-1.5"><Factory className="w-4 h-4 text-[#12B8A6]" /> Production Batch &amp; Cost Pipeline (Sample)</span>
              <span className="px-2 py-0.5 rounded bg-[#101827] text-[#D6B46A] font-mono text-[10px]">PRD-2026-0009</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
              {['Raw Purchase', 'Material Stock', 'Production', 'Finished Goods', 'Sales', 'Profitability'].map((st, idx, arr) => (
                <React.Fragment key={st}>
                  <span className="px-2.5 py-1.5 rounded-lg bg-[#F7F8FA] border border-slate-200 font-bold text-[#101827]">{st}</span>
                  {idx < arr.length - 1 && <ArrowRight className="w-3.5 h-3.5 text-[#12B8A6]" />}
                </React.Fragment>
              ))}
            </div>
            <div className="grid sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200">
                <div className="text-[10px] text-[#64748B]">QC Inspection Result</div>
                <div className="font-mono font-bold text-emerald-700 mt-1">85 Accepted Units</div>
                <div className="text-[10px] text-rose-600 mt-0.5">10 Rejected · 5 Wastage (Blocked from stock)</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200">
                <div className="text-[10px] text-[#64748B]">Material + Overheads</div>
                <div className="font-mono font-bold text-[#101827] mt-1">₹4,586 + ₹2,000</div>
                <div className="text-[10px] text-[#64748B] mt-0.5">Labour &amp; Oven Power Allocated</div>
              </div>
              <div className="p-3 rounded-xl bg-[#101827] text-white">
                <div className="text-[10px] text-slate-400">True Unit Production Cost</div>
                <div className="font-mono font-extrabold text-[#12B8A6] text-base mt-0.5">₹77.48 / unit</div>
                <div className="text-[10px] text-[#D6B46A] mt-0.5">Selling: ₹120 · Gross Margin 35.4%</div>
              </div>
            </div>
          </div>
        }
      />

      {/* F. HR & Payroll */}
      <ModuleFeatureSection
        id="hr-payroll"
        eyebrow="F · HR, Attendance & Payroll"
        heading="Manage Your People. Not Just Your Business."
        description="Unify branch and warehouse workforce management with attendance verification, leave balances, holiday calendars, confidential salary profiles, advances, payroll runs, and printable salary slips."
        theme="white"
        reversed={true}
        features={[
          'Employee Master & UIDs',
          'Branch & Warehouse Managers',
          'Custom Roles & Permissions',
          'Attendance Submission',
          'Manager Attendance Approvals',
          'Leave Management & Balances',
          'Holidays & Weekly Off Rules',
          'Salary Structures & Advances',
          'Monthly Payroll Generation',
          'PDF Salary Slips & Reports'
        ]}
        visual={
          <div className="bg-[#F7F8FA] rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-lg space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="font-bold text-[#101827] inline-flex items-center gap-1.5"><Users className="w-4 h-4 text-[#12B8A6]" /> HR &amp; Payroll Command (Sample)</span>
              <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 font-bold text-[10px]">December Payroll Cycle</span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <div className="text-[10px] text-[#64748B]">Present Today</div>
                <div className="text-base font-extrabold text-[#101827] mt-0.5">42 / 46</div>
                <div className="text-[10px] text-[#12B8A6]">3 Branch + 1 WH</div>
              </div>
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <div className="text-[10px] text-[#64748B]">Pending Approvals</div>
                <div className="text-base font-extrabold text-amber-600 mt-0.5">4 Requests</div>
                <div className="text-[10px] text-[#64748B]">2 Attendance · 2 Leave</div>
              </div>
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <div className="text-[10px] text-[#64748B]">Monthly Net Payroll</div>
                <div className="text-base font-extrabold font-mono text-[#101827] mt-0.5">₹8,45,000</div>
                <div className="text-[10px] text-emerald-600">Salary Slips Ready</div>
              </div>
            </div>
            <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5 text-[11px]">
              <div className="flex justify-between items-center">
                <span className="font-semibold">EMP-0114 · Warehouse Supervisor</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">APPROVED (9h 15m)</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="font-semibold">EMP-0129 · Retail Cashier</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold">LEAVE REQUEST (1 Paid CL)</span>
              </div>
            </div>
          </div>
        }
      />

      {/* G. Finance & Accounting */}
      <ModuleFeatureSection
        id="finance-accounting"
        eyebrow="G · Finance & GST Accounting"
        heading="Understand Where Your Money Goes."
        description="Track daily branch and warehouse expenses with approval thresholds, reconcile supplier payables and customer receivables, and maintain clean double-entry GST ledgers without double counting."
        theme="ivory"
        reversed={false}
        features={[
          'Daily Branch Expenses',
          'Warehouse Operating Expenses',
          'Expense Approval Thresholds',
          'Supplier Payables & Settlements',
          'Customer Credit Receivables',
          'Cash-in-Hand & Bank Ledgers',
          'GST Input / Output Reports',
          'Double-Entry Vouchers & Trial Balance',
          'Profit & Loss Statement',
          'Linked Salary Payout Tracking'
        ]}
        visual={
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-lg space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="font-bold text-[#101827] inline-flex items-center gap-1.5"><Calculator className="w-4 h-4 text-[#12B8A6]" /> Financial Ledger &amp; Expense Breakdown (Sample)</span>
              <span className="text-[10px] font-mono text-emerald-700 font-bold">Trial Balance: Balanced</span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[11px]">
              <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-1.5">
                <div className="font-bold text-[#101827]">GST Ledger Position</div>
                <div className="flex justify-between"><span className="text-[#64748B]">Output GST (Sales)</span><span className="font-mono font-bold">₹1,84,200</span></div>
                <div className="flex justify-between"><span className="text-[#64748B]">Input ITC (Purchases)</span><span className="font-mono font-bold text-[#12B8A6]">₹1,12,450</span></div>
                <div className="flex justify-between pt-1 border-t"><span className="font-semibold">Net GST Liability</span><span className="font-mono font-bold text-[#101827]">₹71,750</span></div>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-1.5">
                <div className="font-bold text-[#101827]">Expense Allocation</div>
                <div className="flex justify-between"><span className="text-[#64748B]">Branch Utilities &amp; Rent</span><span className="font-mono">₹62,000</span></div>
                <div className="flex justify-between"><span className="text-[#64748B]">Warehouse Transport</span><span className="font-mono">₹38,400</span></div>
                <div className="flex justify-between"><span className="text-[#64748B]">Approved Payroll</span><span className="font-mono">₹8,45,000</span></div>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#101827] text-white flex items-center justify-between text-[11px]">
              <span>Receivables: <strong className="text-[#12B8A6] font-mono">₹1,94,000</strong></span>
              <span>Supplier Payables: <strong className="text-[#D6B46A] font-mono">₹1,32,500</strong></span>
            </div>
          </div>
        }
      />

      {/* H. Business Intelligence & Analytics */}
      <ModuleFeatureSection
        id="business-analytics"
        eyebrow="H · Business Intelligence & Analytics"
        heading="Turn Business Data into Better Decisions."
        description="Compare branch retail sales against warehouse direct sales cleanly—excluding internal transfers from revenue—while monitoring product profitability, stock valuation, and staff performance."
        theme="white"
        reversed={true}
        features={[
          'Executive Owner Dashboard',
          'Branch vs Warehouse Revenue Split',
          'Warehouse Analytics & Claims',
          'Monthly Sales & Purchase Trends',
          'Real-Time Inventory Valuation',
          'Expense Category Analysis',
          'Product & Manufacturing Margins',
          'Attendance & Payroll Costs',
          'Excel, PDF & CSV Exports'
        ]}
        visual={
          <div className="bg-[#F7F8FA] rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-lg space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="font-bold text-[#101827] inline-flex items-center gap-1.5"><BarChart3 className="w-4 h-4 text-[#12B8A6]" /> Channel &amp; Margin Intelligence (Sample)</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#12B8A6]"><FileSpreadsheet className="w-3.5 h-3.5" /> Excel / PDF Ready</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <div className="text-[10px] text-[#64748B]">Branch Retail Sales</div>
                <div className="font-mono font-extrabold text-[#101827] mt-0.5">₹12,90,000</div>
              </div>
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <div className="text-[10px] text-[#64748B]">Warehouse Direct Sales</div>
                <div className="font-mono font-extrabold text-[#12B8A6] mt-0.5">₹5,52,500</div>
              </div>
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <div className="text-[10px] text-[#64748B]">Internal Transfers</div>
                <div className="font-mono font-bold text-[#64748B] mt-0.5">₹4,10,000 (0 Rev)</div>
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2 text-[11px]">
              <div className="font-bold text-[#101827]">Top Performing Categories by Gross Margin</div>
              {[
                { label: 'Manufactured Finished Goods', pct: 38, amt: '35.4% Margin' },
                { label: 'Wholesale Carton Goods', pct: 26, amt: '24.8% Margin' },
                { label: 'Counter Retail Fast-Moving', pct: 21, amt: '19.5% Margin' }
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between"><span>{row.label}</span><span className="font-mono font-bold text-[#12B8A6]">{row.amt}</span></div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-[#101827] rounded-full" style={{ width: `${row.pct * 2}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        }
      />
    </div>
  );
}
