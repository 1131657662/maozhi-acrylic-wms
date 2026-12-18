import type { CatalogDiffRow } from '@wms/contracts';
import type { CatalogEntry } from './hash.ts';
import { businessProductCode } from './p24/products.ts';
export function catalogDiff(before: CatalogEntry[], after: CatalogEntry[]): CatalogDiffRow[] {
  const old = new Map(before.map((e) => [e.barcode, e]));
  const next = new Map(after.map((e) => [e.barcode, e]));
  return [...new Set([...old.keys(), ...next.keys()])]
    .sort()
    .map((barcode) => diffRow(barcode, old.get(barcode), next.get(barcode)));
}
function diffRow(barcode: string, old: CatalogEntry | undefined, next: CatalogEntry | undefined): CatalogDiffRow {
  const weightChanged = !!old && !!next && old.weightGrams !== next.weightGrams;
  const specChanged = !!old && !!next && old.sourceSpec !== next.sourceSpec;
  const productChanged =
    !!old &&
    !!next &&
    ((old.productId ?? null) !== (next.productId ?? null) ||
      (businessProductCode(old.productCodeSnapshot) ?? null) !== (businessProductCode(next.productCodeSnapshot) ?? null) ||
      (old.productExternalCodeSnapshot ?? null) !== (next.productExternalCodeSnapshot ?? null) ||
      (old.productNameSnapshot ?? null) !== (next.productNameSnapshot ?? null) ||
      (old.productModelSnapshot ?? null) !== (next.productModelSnapshot ?? null));
  const sourceChanged =
    !!old &&
    !!next &&
    (old.sourceFields !== undefined || next.sourceFields !== undefined) &&
    JSON.stringify(old.sourceFields ?? null) !== JSON.stringify(next.sourceFields ?? null);
  const kind = !old
    ? 'added'
    : !next
      ? 'removed'
      : weightChanged || specChanged || productChanged || sourceChanged
        ? 'changed'
        : 'unchanged';
  const row: CatalogDiffRow = {
    barcode,
    kind,
    oldSpec: old?.sourceSpec ?? null,
    newSpec: next?.sourceSpec ?? null,
    oldWeightGrams: old?.weightGrams ?? null,
    newWeightGrams: next?.weightGrams ?? null,
    weightChanged,
    specChanged,
  };
  // P24：仅当任一侧有 P24 来源/商品快照字段或确实发生归属/来源变化时输出加性字段（旧行保持旧形状）。
  const p24 =
    productChanged ||
    sourceChanged ||
    [old, next].some(
      (e) =>
        !!e &&
        (e.sourceGroupKey != null ||
          e.sourceFields != null ||
          e.weightUnit != null ||
          businessProductCode(e.productCodeSnapshot) != null ||
          e.productExternalCodeSnapshot != null ||
          e.productNameSnapshot != null ||
          e.productModelSnapshot != null),
    );
  if (p24) {
    row.productChanged = productChanged;
    row.oldProductName = old?.productNameSnapshot ?? null;
    row.newProductName = next?.productNameSnapshot ?? null;
    row.oldProductModel = old?.productModelSnapshot ?? null;
    row.newProductModel = next?.productModelSnapshot ?? null;
    row.oldProductExternalCode = old?.productExternalCodeSnapshot ?? null;
    row.newProductExternalCode = next?.productExternalCodeSnapshot ?? null;
    row.oldProductCode = businessProductCode(old?.productCodeSnapshot) ?? null;
    row.newProductCode = businessProductCode(next?.productCodeSnapshot) ?? null;
    row.sourceChanged = sourceChanged;
  }
  return row;
}
export function diffCounts(rows: CatalogDiffRow[]) {
  return {
    added: rows.filter((r) => r.kind === 'added').length,
    removed: rows.filter((r) => r.kind === 'removed').length,
    weight: rows.filter((r) => r.weightChanged).length,
    spec: rows.filter((r) => r.specChanged).length,
    changed: rows.filter((r) => r.kind === 'changed').length,
    unchanged: rows.filter((r) => r.kind === 'unchanged').length,
  };
}
