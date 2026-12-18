import type { CatalogScanLookup } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { lookupOwnerBarcode } from '../scan/catalog-gate.ts';

/**
 * 共享目录查码（P24 §10.2/§12.1）：只查该货主当前已发布目录；未映射/歧义/失效/跨货主均不得成为有效扫码项。
 * 与 scan/catalog-gate.ts 同口径（在线扫码、回网、作业清单共用）；product.code 用于与计划行 productCode 比较。
 */
export async function lookupScanCatalog(
  db: Database,
  input: { ownerCode: string; barcode: string },
): Promise<CatalogScanLookup> {
  const lookup = await lookupOwnerBarcode(db, input.ownerCode, input.barcode);
  let ownerVersionNo: number | null = null;
  if (lookup.versionId !== null) {
    const row = await db
      .get('SELECT owner_version_no FROM catalog_versions WHERE version_id=?', [lookup.versionId])
      .catch(() => undefined);
    ownerVersionNo = row?.owner_version_no == null ? null : Number(row.owner_version_no);
  }
  if (!lookup.found || !lookup.entry) {
    return {
      found: false,
      ownerCode: input.ownerCode,
      versionId: lookup.versionId,
      ownerVersionNo,
      publishKind: lookup.publishKind,
      mappingStatus: lookup.otherOwner ? 'other_owner' : 'not_found',
      product: null,
      weightGrams: null,
      sourceSpec: null,
      sourceGroupKey: null,
      rawWeightValue: null,
      weightUnit: null,
      productNameSnapshot: null,
      productModelSnapshot: null,
      productExternalCodeSnapshot: null,
      mappingSource: null,
    };
  }
  const entry = lookup.entry;
  return {
    found: true,
    ownerCode: input.ownerCode,
    versionId: lookup.versionId,
    ownerVersionNo,
    publishKind: lookup.publishKind,
    mappingStatus: entry.state,
    product: entry.product
      ? {
          id: entry.product.id,
          code: entry.product.code,
          name: entry.product.name,
          model: entry.product.model,
          externalCode: entry.product.externalCode,
          ownerCode: entry.product.ownerCode,
          active: true,
        }
      : null,
    weightGrams: entry.weightGrams,
    sourceSpec: entry.sourceSpec,
    sourceGroupKey: entry.sourceGroupKey,
    rawWeightValue: null,
    weightUnit: null,
    productNameSnapshot: entry.productNameSnapshot,
    productModelSnapshot: entry.productModelSnapshot,
    productExternalCodeSnapshot: entry.productExternalCodeSnapshot,
    mappingSource: null,
  };
}
