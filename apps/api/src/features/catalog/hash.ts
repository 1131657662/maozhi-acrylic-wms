import { createHash } from 'node:crypto';
export interface CatalogEntry {
  barcode: string;
  sourceSpec: string | null;
  rawWeightKg: string;
  /** 单位未确认的 P24 草稿为 null（不换算、不猜单位）；已发布/旧条目非空。 */
  weightGrams: number | null;
  legacyProductCode: string | null;
  productId?: string | null;
  sourceProductCode?: string | null;
  // P24 加性字段（旧候选/旧版本为空；新来源快照、来源组、商品快照与映射来源）。
  sourceGroupKey?: string | null;
  sourceFields?: Record<string, string | null> | null;
  rawWeightValue?: string | null;
  weightUnit?: string | null;
  productNameSnapshot?: string | null;
  productModelSnapshot?: string | null;
  productCodeSnapshot?: string | null;
  productExternalCodeSnapshot?: string | null;
  mappingSource?: string | null;
  sourceRowNo?: number | null;
}
/** 旧版本目录摘要（不重算：版本绑定；新版本使用 `catalogContentHashV2` 并标记 content_schema_version）。 */
export function contentHash(entries: CatalogEntry[]): string {
  const ordered = [...entries].sort((a, b) => Buffer.compare(Buffer.from(a.barcode), Buffer.from(b.barcode)));
  return createHash('sha256')
    .update(JSON.stringify(ordered.map((e) => [e.barcode, e.sourceSpec, e.weightGrams])))
    .digest('hex');
}
export const CATALOG_CONTENT_SCHEMA_V1 = 'p24-content-v1';
export const CATALOG_SOURCE_SNAPSHOT_V1 = 'p24-source-v1';
export interface CatalogContentContext {
  ownerCode: string;
  ruleId: string | null;
  ruleVersion: number | null;
  sourceKeyDefSha256: string | null;
  contentSchemaVersion?: string;
}
function canonicalSourceFields(fields: Record<string, string | null> | null | undefined): unknown {
  if (!fields) return null;
  return Object.keys(fields)
    .sort()
    .map((key) => [key, fields[key] ?? null]);
}
/**
 * P24 目录语义摘要（`P24_SPEC` §11）：覆盖货主、完整条码、精确重量（克）、来源结构化值/来源组键、
 * 最终商品身份（product_id 及当时外部编码快照）、来源键定义/规范化版本、内容格式版本。
 * 同样文字与重量但商品归属不同 → 摘要不同。
 */
export function catalogContentHashV2(entries: CatalogEntry[], context: CatalogContentContext): string {
  const ordered = [...entries].sort((a, b) => Buffer.compare(Buffer.from(a.barcode), Buffer.from(b.barcode)));
  return createHash('sha256')
    .update(
      JSON.stringify([
        context.contentSchemaVersion ?? CATALOG_CONTENT_SCHEMA_V1,
        context.ownerCode,
        context.ruleId,
        context.ruleVersion,
        context.sourceKeyDefSha256,
        ordered.map((e) => [
          e.barcode,
          e.sourceSpec,
          e.weightGrams,
          e.productId ?? null,
          e.productCodeSnapshot ?? null,
          e.productExternalCodeSnapshot ?? null,
          e.sourceGroupKey ?? null,
          canonicalSourceFields(e.sourceFields),
        ]),
      ]),
    )
    .digest('hex');
}
/** P24 合并后完整来源快照摘要（模板硬上下文；覆盖全部来源行结构化值，不依赖商品目标）。 */
export function sourceSnapshotHashV2(input: {
  ownerCode: string;
  ruleId: string | null;
  ruleVersion: number | null;
  sourceKeyDefSha256: string | null;
  format: string;
  rows: Array<{
    barcode: string;
    sourceFields: Record<string, string | null> | null;
    rawWeightValue: string | null;
    weightUnit: string | null;
    weightGrams: number | null;
    sourceRowNo: number | null;
  }>;
}): string {
  const ordered = [...input.rows].sort((a, b) => Buffer.compare(Buffer.from(a.barcode), Buffer.from(b.barcode)));
  return createHash('sha256')
    .update(
      JSON.stringify([
        CATALOG_SOURCE_SNAPSHOT_V1,
        input.ownerCode,
        input.ruleId,
        input.ruleVersion,
        input.sourceKeyDefSha256,
        input.format,
        ordered.map((row) => [
          row.barcode,
          row.sourceFields ?? null,
          row.rawWeightValue,
          row.weightUnit,
          row.weightGrams,
          row.sourceRowNo,
        ]),
      ]),
    )
    .digest('hex');
}
export function bytesHash(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}
