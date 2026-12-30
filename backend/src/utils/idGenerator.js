/**
 * Concurrency-safe unique ID generator backed by PostgreSQL atomic upserts.
 * IDs are monotonic and never reused even after deactivation.
 */

export async function nextGlobalSeq(tx, kind) {
  const rows = await tx.$queryRaw`
    INSERT INTO "GlobalSequence" ("kind", "lastValue")
    VALUES (${kind}, 1)
    ON CONFLICT ("kind")
    DO UPDATE SET "lastValue" = "GlobalSequence"."lastValue" + 1
    RETURNING "lastValue";
  `;
  return Number(rows[0].lastValue);
}

export async function nextCompanySeq(tx, companyId, kind) {
  const rows = await tx.$queryRaw`
    INSERT INTO "IdSequence" ("id", "companyId", "kind", "lastValue")
    VALUES (gen_random_uuid()::text, ${companyId}, ${kind}, 1)
    ON CONFLICT ("companyId", "kind")
    DO UPDATE SET "lastValue" = "IdSequence"."lastValue" + 1
    RETURNING "lastValue";
  `;
  return Number(rows[0].lastValue);
}

export async function nextCompanyCode(tx) {
  const year = new Date().getFullYear();
  const seq = await nextGlobalSeq(tx, 'COMPANY');
  return `COM-${year}-${String(seq).padStart(4, '0')}`;
}

export async function nextUserUid(tx, userType) {
  const prefixMap = { OWNER: 'OWN', EMPLOYEE: 'EMP', ACCOUNTANT: 'ACC' };
  const prefix = prefixMap[userType] || 'EMP';
  const seq = await nextGlobalSeq(tx, userType);
  return `${prefix}-${String(seq).padStart(4, '0')}`;
}

export async function nextBranchCodes(tx, companyId) {
  const globalSeq = await nextGlobalSeq(tx, 'BRANCH');
  const companySeq = await nextCompanySeq(tx, companyId, 'BRANCH');
  return {
    branchCode: `BR-${String(globalSeq).padStart(3, '0')}`,
    sequenceCode: `BR-${String(companySeq).padStart(3, '0')}`
  };
}

export async function nextWarehouseCodes(tx, companyId) {
  const globalSeq = await nextGlobalSeq(tx, 'WAREHOUSE');
  const companySeq = await nextCompanySeq(tx, companyId, 'WAREHOUSE');
  return {
    warehouseCode: `WH-${String(globalSeq).padStart(3, '0')}`,
    warehouseSeqCode: `WH-${String(companySeq).padStart(3, '0')}`
  };
}

export async function nextYearlyCompanyDocNo(tx, companyId, kind, prefix) {
  const year = new Date().getFullYear();
  const seq = await nextCompanySeq(tx, companyId, `${kind}_${year}`);
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}
