import type { Detail } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';

export function selectedLine(order: Detail, productCode: string) {
  const line = order.lines.find((item) => item.productCode === productCode);
  if (!line) {
    const products = [
      ...new Map(order.lines.map((l) => [l.productCode, { code: l.productCode, name: l.productName }])).values(),
    ];
    throw new AppError('PRODUCT_MISMATCH', `请选择本单商品：${products.map((p) => p.name).join('、')}`, 422, {
      products,
    });
  }
  return line;
}
/**
 * P5-0 写入路径的归行：带 lineId 时必须是本单计划行且商品一致；
 * 不带 lineId 时沿用按商品取首行，但商品不在本单返回 LINE_NOT_IN_PLAN（区别于候选查询的 PRODUCT_MISMATCH）。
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
    return line;
  }
  const line = order.lines.find((item) => item.productCode === productCode);
  if (!line)
    throw new AppError('LINE_NOT_IN_PLAN', '该商品尚未进入本单正式计划；请先改计划或归行', 422, { productCode });
  return line;
}
export const catalogFrom = `FROM catalog_head h JOIN catalog_versions v ON v.version_id=h.active_version_id AND v.status='published'
  JOIN catalog_entries e ON e.version_id=v.version_id
  LEFT JOIN master_products p ON p.code=e.legacy_product_code AND p.inventory_eligible=1`;

export async function barcodeEntry(
  db: Database,
  barcode: string,
  productCode: string,
  context?: { lineNo?: number; orderOwnerCode?: string },
) {
  const row = await db.get(
    `SELECT e.*,p.code AS mapped_code,p.name AS mapped_name,p.owner_code AS mapped_owner
    ${catalogFrom} WHERE h.id=1 AND e.barcode=?`,
    [barcode],
  );
  if (!row) throw new AppError('UNKNOWN_BARCODE', '目录无此条码，请先更新目录', 422);
  if (row.mapped_code && context?.orderOwnerCode && String(row.mapped_owner) !== context.orderOwnerCode)
    throw new AppError('OWNER_MISMATCH', `条码属于其他货主：${String(row.mapped_name)}，不能跨货主登记`, 422, {
      barcodeOwnerCode: row.mapped_owner == null ? null : String(row.mapped_owner),
      orderOwnerCode: context.orderOwnerCode,
    });
  if (row.mapped_code && row.mapped_code !== productCode)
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
    weightTonnes: row.weight_tonnes,
    sourceSpec: row.source_spec == null ? null : String(row.source_spec),
    attribution: row.mapped_code ? ('catalog' as const) : ('manual' as const),
  };
}
