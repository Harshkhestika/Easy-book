# EasyBooks Quick Billing Portal — Setup & Demo Guide

## Overview
**EasyBooks Quick Billing** is an independent, lightweight GST Bill & Invoice Generator portal inside EasyBooks, designed for shopkeepers, retailers, wholesalers, traders, freelancers, and service providers.

## Demo Login Credentials (Local / Dev)
- **Email:** `quickbilling.demo@easybooks.demo`
- **Password:** `Demo@12345`
- **Seed Command:** `npm run seed:quick-billing` (in `/backend`)

### Included Multi-Business Demo Profiles
1. **Sharma Electronics (DEMO)** — Regular GST (`03DEMOSH1234E1Z5`), Ludhiana, Punjab (`03`)
2. **Gupta Traders (DEMO)** — Regular GST (`07DEMOGU1234T1Z2`), New Delhi, Delhi (`07`)
3. **Verma Services (DEMO)** — Unregistered (`Bill of Supply`), Pune, Maharashtra (`27`)

### Reusing Existing EasyBooks Accounts
- Any active Main EasyBooks ERP user (`User`) or CA Professional Portal user (`ProUser`) can sign in directly at `/quick-billing/auth` using their existing credentials (or click **Continue with Current EasyBooks Account** when already signed in). No duplicate user accounts are created.

## Key Features & GST Compliance
- **No Inventory Setup Required**: Enter product names, HSN/SAC, quantities, units (`PCS`, `KG`, `LTR`, `BOX`, or custom units like `KH`), prices, and discounts directly on the bill.
- **Two-Level Discounts Before GST**: Applies item-level (`₹` or `%`) discounts first, allocates invoice-level (`₹` or `%`) discount proportionally before tax, then computes GST on net taxable value.
- **Automatic Place-of-Supply Split**:
  - Same-state supply -> equal **CGST + SGST**
  - Inter-state supply -> **IGST**
  - Unregistered / Composition businesses -> **Bill of Supply / Estimate / Proforma** (blocks ordinary GST collection)
- **Immutable Issued Invoices & Atomic Sequence**: Unique sequential numbers per business and financial year (`PREFIX-YEAR-0001`). Cancelled numbers are never reused. Controlled corrections create a linked revision draft while preserving original records.
- **4 Print/PDF Formats**: Standard A4, Compact, Thermal 80mm, and Thermal 58mm with live preview.
- **Public Customer Sharing**: Generate unguessable, expirable, revocable links (`/billing/invoice/share/:token`) plus ready-to-send WhatsApp/Email messages.

## Running Automated Tests
```bash
cd backend
npm run seed:quick-billing
npm run test:quick-billing
```
