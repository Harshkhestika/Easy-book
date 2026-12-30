export const INDIAN_STATES = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' }
];

export const BILLING_UNITS = [
  { code: 'PCS', label: 'Pieces (PCS)' },
  { code: 'KG', label: 'Kilograms (KG)' },
  { code: 'G', label: 'Grams (G)' },
  { code: 'LTR', label: 'Litres (LTR)' },
  { code: 'ML', label: 'Millilitres (ML)' },
  { code: 'M', label: 'Metres (M)' },
  { code: 'CM', label: 'Centimetres (CM)' },
  { code: 'BOX', label: 'Boxes (BOX)' },
  { code: 'CTN', label: 'Cartons (CTN)' },
  { code: 'PKT', label: 'Packets (PKT)' },
  { code: 'DOZ', label: 'Dozens (DOZ)' },
  { code: 'SET', label: 'Sets (SET)' },
  { code: 'BAG', label: 'Bags (BAG)' },
  { code: 'ITM', label: 'Items (ITM)' },
  { code: 'HR', label: 'Hours (HR)' },
  { code: 'DAY', label: 'Days (DAY)' },
  { code: 'UNT', label: 'Units (UNT)' },
  { code: 'OTHER', label: 'Other / Custom Unit' }
];

export const STANDARD_GST_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28];

export function resolveStateAndCode(stateNameOrCode, fallbackState = 'Delhi', fallbackCode = '07') {
  const raw = String(stateNameOrCode || '').trim();
  if (!raw) return { name: fallbackState, code: fallbackCode };

  const codeOnly = raw.padStart(2, '0');
  const byCode = INDIAN_STATES.find((s) => s.code === codeOnly);
  if (byCode) return { name: byCode.name, code: byCode.code };

  const lower = raw.toLowerCase();
  const exact = INDIAN_STATES.find((s) => s.name.toLowerCase() === lower);
  if (exact) return { name: exact.name, code: exact.code };

  const partial = INDIAN_STATES.find((s) => s.name.toLowerCase().includes(lower) || lower.includes(s.name.toLowerCase()));
  if (partial) return { name: partial.name, code: partial.code };

  return { name: raw, code: fallbackCode };
}

export function getStateCodeFromGstin(gstin) {
  const clean = String(gstin || '').trim().toUpperCase();
  if (/^\d{2}[A-Z0-9]{13}$/.test(clean)) {
    const code = clean.slice(0, 2);
    const match = INDIAN_STATES.find((s) => s.code === code);
    if (match) return match;
  }
  return null;
}
