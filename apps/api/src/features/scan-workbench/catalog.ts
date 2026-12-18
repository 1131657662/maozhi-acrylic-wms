import type { Detail } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { p24Columns } from '../scan/p24.ts';
import {
  assertBarcodeForProduct,
  requireScannableOwnerBarcode,
  type CatalogPublishKind,
  type OwnerCatalogEntry,
} from '../scan/catalog-gate.ts';

/**
 * 选中计划行（P24 §12.1）：同商品多行时必须由操作者提供原行，缺 lineId 拒绝而非取首行；
 * 不同商品必须匹配所选行；不自动换行/分摊。
 */
export function selectedLine(order: Detail, productCode: string, lineId?: string) {
  if (lineId) {
    const line = order.lines.find((item) => item.id === lineId);
    if (!line)
      throw new AppError('LINE_NOT_IN_PLAN', '该明细行不在本单计划中；临时换规格请先改计划或归行', 422, { lineId });
    if (line.productCode !== productCode)
      throw new AppError(
        'LINE_PRODUCT_MISMATCH',
        `所选行是「${line.productName}」，不能按「${productCode}」条码登记；请按原计划行归行`,
        422,
        { lineId, lineProduct: { code: line.productCode, name: line.productName } },
      );
    return line;
  }
  const lines = order.lines.filter((item) => item.productCode === productCode);
  if (!lines.length) {
    const products = [
      ...new Map(order.lines.map((l) => [l.productCode, { code: l.productCode, name: l.productName }])).values(),
    ];
    throw new AppError('PRODUCT_MISMATCH', `请选择本单商品：${products.map((p) => p.name).join('、')}`, 422, {
      products,
    });
  }
  if (lines.length > 1)
    throw new AppError('LINE_REQUIRED', '本单存在多个同商品行，请先选择对应的原计划行', 422, {
      productCode,
      lineCount: lines.length,
    });
  return lines[0]!;
}

/**
 * P5-0/P24 写入路径的归行：带 lineId 时必须是本单有效计划行且商品一致；
 * 不带 lineId 时仅在同商品唯一行时可用，同品多行拒绝（LINE_REQUIRED）；
 * 已结束待发的行不能继续登记。
 */
export function writeLine(order: Detail, productCode: string, lineId?: string) {
  if (lineId) {
    const line = order.lines.find((item) => item.id === lineId);
    if (!line)
      throw new AppError('LINE_NOT_IN_PLAN', '该明细行不在本单计划中；临时换规格请先改计划或归行', 422, { lineId });
    if (line.productCode !== productCode)
      throw new AppError(
        'LINE_PRODUCT_MISMATCH',
        `所选行是「${line.productName}」，不能登记「${productCode}」条码；请按原计划行归行`,
        422,
        {
          lineId,
          lineNo: order.lines.indexOf(line) + 1,
          lineProduct: { code: line.productCode, name: line.productName },
        },
      );
    assertLineOpen(order, line);
    return line;
  }
  const lines = order.lines.filter((item) => item.productCode === productCode);
  if (!lines.length)
    throw new AppError('LINE_NOT_IN_PLAN', '该商品尚未进入本单正式计划；请先改计划或归行', 422, { productCode });
  if (lines.length > 1)
    throw new AppError('LINE_REQUIRED', '本单存在多个同商品行，请先选择对应的原计划行', 422, {
      productCode,
      lineCount: lines.length,
    });
  assertLineOpen(order, lines[0]!);
  return lines[0]!;
}

function assertLineOpen(order: Detail, line: Detail['lines'][number]) {
  if (line.pendingClosed)
    throw new AppError('LINE_ALREADY_CLOSED', '该行已结束待发，不能继续登记', 409, {
      lineId: line.id,
      lineNo: order.lines.indexOf(line) + 1,
    });
}

/** 旧全局目录（056 前/旧设备/历史回放）：只读，不用于新作业写路径。 */
export const catalogFrom = `FROM catalog_head h JOIN catalog_versions v ON v.version_id=h.active_version_id AND v.status='published'
  JOIN catalog_entries e ON e.version_id=v.version_id
  LEFT JOIN master_products p ON p.code=e.legacy_product_code AND p.inventory_eligible=1`;

/** 货主当前目录（P5-3/P24）：按 owner 当前已发布版本查完整码，条目商品归属走 product_id。 */
export const ownerCatalogFrom = `FROM catalog_owner_heads h JOIN catalog_versions v ON v.version_id=h.active_version_id AND v.status='published'
  JOIN catalog_entries e ON e.version_id=v.version_id
  LEFT JOIN master_products p ON p.id=e.product_id`;

/** 当前货主当前发布目录里“已映射且目标商品有效”的候选（未映射/失效/跨货主不返回）。 */
export const mappedOwnerCatalogFrom = `FROM catalog_owner_heads h JOIN catalog_versions v ON v.version_id=h.active_version_id AND v.status='published'
  JOIN catalog_entries e ON e.version_id=v.version_id
  JOIN master_products p ON p.id=e.product_id AND p.active=1 AND p.source_del_flag=0 AND p.owner_code=h.owner_code`;

export interface ScannedCatalogEntry {
  versionId: number;
  weightGrams: number;
  sourceSpec: string | null;
  sourceGroupKey: string | null;
  attribution: 'catalog';
  publishKind: CatalogPublishKind | null;
  product: {
    id: string;
    code: string;
    name: string;
    model: string | null;
    externalCode: string | null;
  };
  productNameSnapshot: string | null;
  productModelSnapshot: string | null;
  productExternalCodeSnapshot: string | null;
}

/** 写路径查码：统一走 P24 共享校验（未映射/歧义/失效/跨货主/错商品一律拒绝，不人工归行）。 */
export async function barcodeEntry(
  db: Database,
  barcode: string,
  productCode: string,
  context?: { lineNo?: number; orderOwnerCode?: string },
): Promise<ScannedCatalogEntry> {
  const ownerAware = await p53CatalogReady(db);
  if (ownerAware) {
    if (!context?.orderOwnerCode)
      throw new AppError('OWNER_REQUIRED', '扫码登记必须选择单据货主', 422);
    const entry = await requireScannableOwnerBarcode(db, context.orderOwnerCode, barcode);
    assertBarcodeForProduct(entry, productCode, context.lineNo ? { lineNo: context.lineNo } : undefined);
    return scannedEntry(entry);
  }
  const row = await db.get(
    `SELECT e.*,p.code AS mapped_code,p.name AS mapped_name,p.owner_code AS mapped_owner
    ${catalogFrom} WHERE h.id=1 AND e.barcode=?`,
    [barcode],
  );
  if (!row) throw new AppError('UNKNOWN_BARCODE', '目录无此条码，请先更新目录', 422);
  if (!row.mapped_code)
    throw new AppError('CATALOG_SCAN_UNMAPPED', '该条码在当前目录未映射商品，不能作为有效扫码项', 422, { barcode });
  if (context?.orderOwnerCode && String(row.mapped_owner) !== context.orderOwnerCode)
    throw new AppError('OWNER_MISMATCH', `条码属于其他货主：${String(row.mapped_name)}，不能跨货主登记`, 422, {
      barcodeOwnerCode: row.mapped_owner == null ? null : String(row.mapped_owner),
      orderOwnerCode: context.orderOwnerCode,
    });
  if (row.mapped_code !== productCode)
    throw context?.lineNo
      ? new AppError('LINE_PRODUCT_MISMATCH', `条码属于商品：${String(row.mapped_name)}，不能登记到第 ${context.lineNo} 行`, 422, {
          lineNo: context.lineNo,
          barcodeProduct: { code: row.mapped_code, name: row.mapped_name },
        })
      : new AppError('PRODUCT_MISMATCH', `条码属于商品：${String(row.mapped_name)}，请切换当前商品`, 422, {
          mappedProduct: { code: row.mapped_code, name: row.mapped_name },
        });
  return {
    versionId: Number(row.version_id),
    weightGrams: decimalToGrams(row.weight_tonnes),
    sourceSpec: row.source_spec == null ? null : String(row.source_spec),
    sourceGroupKey: null,
    attribution: 'catalog',
    publishKind: null,
    product: {
      id: '',
      code: String(row.mapped_code),
      name: String(row.mapped_name ?? row.mapped_code),
      model: null,
      externalCode: null,
    },
    productNameSnapshot: row.mapped_name == null ? null : String(row.mapped_name),
    productModelSnapshot: null,
    productExternalCodeSnapshot: null,
  };
}

function scannedEntry(entry: OwnerCatalogEntry): ScannedCatalogEntry {
  const product = entry.product!;
  return {
    versionId: entry.versionId,
    weightGrams: entry.weightGrams,
    sourceSpec: entry.sourceSpec,
    sourceGroupKey: entry.sourceGroupKey,
    attribution: 'catalog',
    publishKind: entry.publishKind,
    product: {
      id: product.id,
      code: product.code,
      name: product.name,
      model: product.model,
      externalCode: product.externalCode,
    },
    productNameSnapshot: entry.productNameSnapshot,
    productModelSnapshot: entry.productModelSnapshot,
    productExternalCodeSnapshot: entry.productExternalCodeSnapshot,
  };
}

/** 当前目录条目重量表达式：P24 优先精确克列，旧库/旧行回退吨列换算。 */
export async function entryWeightSql(db: Database): Promise<string> {
  const columns = await p24Columns(db, 'catalog_entries');
  return columns.has('weight_grams') ? 'COALESCE(e.weight_grams,ROUND(e.weight_tonnes*1000000))' : 'ROUND(e.weight_tonnes*1000000)';
}

export function rowWeightGrams(row: Row): number {
  if (row.weightGrams !== null && row.weightGrams !== undefined) return Number(row.weightGrams);
  return decimalToGrams(row.weight_tonnes);
}
