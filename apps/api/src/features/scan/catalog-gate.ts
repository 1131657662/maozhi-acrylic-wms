import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import { p24Columns } from './p24.ts';

/**
 * P24 共享目录校验：所有在线扫码、旧 PDA 事实回网、作业清单、待归行与交接绑定都走同一口径。
 * 只查当前单据货主的当前已发布目录（不查旧全局目录、不跨货主、不按前缀推断、不改写完整条码）。
 */
export type ScanCatalogState = 'mapped' | 'unmapped' | 'ambiguous' | 'invalid';
export type CatalogPublishKind = 'reference' | 'scan_ready';

export interface CatalogProduct {
  id: string;
  code: string;
  name: string;
  model: string | null;
  externalCode: string | null;
  ownerCode: string;
}

export interface OwnerCatalogEntry {
  versionId: number;
  publishKind: CatalogPublishKind | null;
  barcode: string;
  weightGrams: number;
  sourceSpec: string | null;
  sourceGroupKey: string | null;
  state: ScanCatalogState;
  reason: string | null;
  product: CatalogProduct | null;
  productNameSnapshot: string | null;
  productModelSnapshot: string | null;
  productExternalCodeSnapshot: string | null;
}

export interface OwnerCatalogLookup {
  ownerCode: string;
  found: boolean;
  otherOwner: boolean;
  versionId: number | null;
  publishKind: CatalogPublishKind | null;
  entry: OwnerCatalogEntry | null;
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined || value === '' ? null : String(value);
}

interface OwnerHeadRow {
  versionId: number;
  publishKind: CatalogPublishKind | null;
}

async function currentOwnerVersion(
  db: Database,
  ownerCode: string,
  versionColumns: Set<string>,
): Promise<OwnerHeadRow | null> {
  const publishKind = versionColumns.has('publish_kind') ? 'v.publish_kind' : 'NULL';
  const row = await db.get(
    `SELECT h.active_version_id AS versionId,${publishKind} AS publishKind
     FROM catalog_owner_heads h JOIN catalog_versions v ON v.version_id=h.active_version_id
     WHERE h.owner_code=? AND v.status='published'`,
    [ownerCode],
  );
  if (!row) return null;
  const kind = nullableString(row.publishKind);
  return {
    versionId: Number(row.versionId),
    publishKind: kind === 'reference' || kind === 'scan_ready' ? kind : null,
  };
}

async function otherOwnerHasBarcode(db: Database, ownerCode: string, barcode: string): Promise<boolean> {
  const row = await db.get(
    `SELECT 1 AS hit FROM catalog_owner_heads h
     JOIN catalog_versions v ON v.version_id=h.active_version_id AND v.status='published'
     JOIN catalog_entries e ON e.version_id=h.active_version_id
     WHERE h.owner_code<>? AND e.barcode=? LIMIT 1`,
    [ownerCode, barcode],
  );
  return Boolean(row);
}

async function candidateMappingState(
  db: Database,
  versionId: number,
  sourceGroupKey: string | null,
  mappingColumns: Set<string>,
): Promise<'ambiguous' | 'invalid' | null> {
  if (!sourceGroupKey || !mappingColumns.size) return null;
  const row = await db.get(
    `SELECT mapping_status AS status FROM catalog_candidate_group_mappings
     WHERE version_id=? AND source_key_sha256=?`,
    [versionId, sourceGroupKey],
  );
  const status = nullableString(row?.status);
  if (status === 'conflict' || status === 'pending') return 'ambiguous';
  if (status === 'invalid') return 'invalid';
  return null;
}

function productFromRow(row: Row, ownerCode: string): { product: CatalogProduct | null; reason: string | null } {
  if (row.p_id === null || row.p_id === undefined) return { product: null, reason: 'missing_product' };
  if (Number(row.p_del ?? 0) !== 0) return { product: null, reason: 'deleted_product' };
  if (Number(row.p_active ?? 0) !== 1) return { product: null, reason: 'inactive_product' };
  if (nullableString(row.p_owner) !== ownerCode) return { product: null, reason: 'owner_mismatch' };
  return {
    product: {
      id: String(row.p_id),
      code: String(row.p_code),
      name: String(row.p_name),
      model: nullableString(row.p_model),
      externalCode: nullableString(row.p_external_code),
      ownerCode,
    },
    reason: null,
  };
}

export async function lookupOwnerBarcode(
  db: Database,
  ownerCode: string,
  barcode: string,
): Promise<OwnerCatalogLookup> {
  const versionColumns = await p24Columns(db, 'catalog_versions');
  const entryColumns = await p24Columns(db, 'catalog_entries');
  const mappingColumns = await p24Columns(db, 'catalog_candidate_group_mappings');
  const head = await currentOwnerVersion(db, ownerCode, versionColumns);
  if (!head) {
    return {
      ownerCode,
      found: false,
      otherOwner: await otherOwnerHasBarcode(db, ownerCode, barcode),
      versionId: null,
      publishKind: null,
      entry: null,
    };
  }
  const weightGrams = entryColumns.has('weight_grams') ? 'e.weight_grams' : 'NULL';
  const sourceGroupKey = entryColumns.has('source_group_key') ? 'e.source_group_key' : 'NULL';
  const nameSnapshot = entryColumns.has('product_name_snapshot') ? 'e.product_name_snapshot' : 'NULL';
  const modelSnapshot = entryColumns.has('product_model_snapshot') ? 'e.product_model_snapshot' : 'NULL';
  const externalSnapshot = entryColumns.has('product_external_code_snapshot')
    ? 'e.product_external_code_snapshot'
    : 'NULL';
  const row = await db.get(
    `SELECT e.barcode,e.weight_tonnes,e.source_spec,e.product_id,e.legacy_product_code,
       ${weightGrams} AS weight_grams,${sourceGroupKey} AS source_group_key,
       ${nameSnapshot} AS product_name_snapshot,${modelSnapshot} AS product_model_snapshot,
       ${externalSnapshot} AS product_external_code_snapshot,
       p.id AS p_id,p.code AS p_code,p.name AS p_name,p.model AS p_model,p.external_code AS p_external_code,
       p.owner_code AS p_owner,p.active AS p_active,p.source_del_flag AS p_del
     FROM catalog_entries e LEFT JOIN master_products p ON p.id=e.product_id
     WHERE e.version_id=? AND e.barcode=?`,
    [head.versionId, barcode],
  );
  if (!row) {
    return {
      ownerCode,
      found: false,
      otherOwner: await otherOwnerHasBarcode(db, ownerCode, barcode),
      versionId: head.versionId,
      publishKind: head.publishKind,
      entry: null,
    };
  }
  let state: ScanCatalogState = 'unmapped';
  let reason: string | null = null;
  let product: CatalogProduct | null = null;
  if (row.product_id !== null && row.product_id !== undefined) {
    const resolved = productFromRow(row, ownerCode);
    product = resolved.product;
    if (resolved.product) state = 'mapped';
    else {
      state = 'invalid';
      reason = resolved.reason;
    }
  } else {
    const groupKey = nullableString(row.source_group_key);
    const mapped = await candidateMappingState(db, head.versionId, groupKey, mappingColumns);
    if (mapped === 'ambiguous') {
      state = 'ambiguous';
      reason = 'mapping_conflict';
    } else if (mapped === 'invalid') {
      state = 'invalid';
      reason = 'mapping_invalid';
    }
  }
  const grams =
    row.weight_grams === null || row.weight_grams === undefined
      ? decimalToGrams(row.weight_tonnes)
      : Number(row.weight_grams);
  return {
    ownerCode,
    found: true,
    otherOwner: false,
    versionId: head.versionId,
    publishKind: head.publishKind,
    entry: {
      versionId: head.versionId,
      publishKind: head.publishKind,
      barcode,
      weightGrams: grams,
      sourceSpec: nullableString(row.source_spec),
      sourceGroupKey: nullableString(row.source_group_key),
      state,
      reason,
      product,
      productNameSnapshot: nullableString(row.product_name_snapshot) ?? product?.name ?? null,
      productModelSnapshot: nullableString(row.product_model_snapshot) ?? product?.model ?? null,
      productExternalCodeSnapshot: nullableString(row.product_external_code_snapshot) ?? product?.externalCode ?? null,
    },
  };
}

/** 在线/回网统一门禁：未找到、未映射、歧义、目标失效、跨货主均不得成为有效扫码项。 */
export async function requireScannableOwnerBarcode(
  db: Database,
  ownerCode: string,
  barcode: string,
): Promise<OwnerCatalogEntry> {
  if (!ownerCode) throw new AppError('OWNER_REQUIRED', '扫码登记必须选择单据货主', 422);
  const lookup = await lookupOwnerBarcode(db, ownerCode, barcode);
  if (!lookup.found) {
    if (lookup.otherOwner)
      throw new AppError('BARCODE_OTHER_OWNER', '该条码属于其他货主目录，不能跨货主登记', 422);
    throw new AppError('UNKNOWN_BARCODE', '目录无此条码，请先更新目录', 422);
  }
  const entry = lookup.entry!;
  if (entry.state === 'unmapped')
    throw new AppError('CATALOG_SCAN_UNMAPPED', '该条码在当前货主目录未映射商品，不能作为有效扫码项', 422, {
      barcode,
      catalogVersion: entry.versionId,
    });
  if (entry.state === 'ambiguous')
    throw new AppError('CATALOG_SCAN_AMBIGUOUS', '该条码在当前货主目录的商品对应存在歧义，不能作为有效扫码项', 422, {
      barcode,
      catalogVersion: entry.versionId,
    });
  if (entry.state === 'invalid')
    throw new AppError(
      entry.reason === 'owner_mismatch' ? 'OWNER_MISMATCH' : 'CATALOG_MAPPING_TARGET_INVALID',
      entry.reason === 'owner_mismatch'
        ? '条码对应商品不属于当前货主，不能跨货主登记'
        : '条码对应的系统商品已失效或不存在，请先修正目录',
      422,
      { barcode, catalogVersion: entry.versionId, reason: entry.reason },
    );
  if (!entry.product) throw new AppError('CATALOG_SCAN_UNMAPPED', '该条码在当前货主目录未映射商品，不能作为有效扫码项', 422);
  return entry;
}

/** 核对条码商品与所选计划行商品；不自动换行。 */
export function assertBarcodeForProduct(
  entry: OwnerCatalogEntry,
  productCode: string,
  context?: { lineNo?: number },
): CatalogProduct {
  const product = entry.product!;
  if (product.code === productCode) return product;
  throw context?.lineNo
    ? new AppError(
        'LINE_PRODUCT_MISMATCH',
        `条码属于商品：${product.name}，不能登记到第 ${context.lineNo} 行`,
        422,
        { lineNo: context.lineNo, barcodeProduct: { code: product.code, name: product.name } },
      )
    : new AppError('PRODUCT_MISMATCH', `条码属于商品：${product.name}，请切换当前商品`, 422, {
        mappedProduct: { code: product.code, name: product.name },
      });
}
