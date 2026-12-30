# EasyBooks Accounting & Inventory Rules

1. **Double-Entry Invariant**: Every `Voucher` must contain >= 2 `VoucherEntry` lines where each line has either `debit > 0` or `credit > 0` (never both) and `SUM(debit) = SUM(credit) > 0`.
2. **Voucher Immutability**: `POSTED` vouchers cannot be deleted or edited. Cancellations mark the original voucher `REVERSED` and post an equal-and-opposite reversal `Voucher`; Trial Balance sums include `status IN ('POSTED', 'REVERSED')` so reversals net cleanly to zero.
3. **Trading & P&L COGS**: `COGS = Opening Stock + Net Purchases (taxable) - Closing Stock`, where Opening and Closing Stock are reconstructed from `BranchInventory` and `StockMovement` timestamps using weighted-average unit costs.
4. **GST Classification**: Intra-state transactions (`branch.stateCode === party.stateCode`) split tax equally into `CGST` and `SGST`; inter-state transactions apply `IGST`. Output GST liability vs. Input GST ITC is reconciled directly from tax ledger voucher entries.
