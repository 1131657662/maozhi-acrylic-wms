import { listCellText, publicReportText, type ExportKind, type ListField } from '@wms/contracts';

/**
 * P18 §4.7：报表与库存流水导出默认只选商品名称列（规格列 productModel 默认隐藏），
 * 屏幕商品列是「名称 + 规格」两行；导出在名称列携带规格，避免屏幕/导出不一致。
 * 仅导出层使用，不改 contracts `listCellText`（屏幕列表仍由 UI 自己拼两行，避免重复规格）。
 * 无规格/空规格仅输出名称，不输出 null/undefined；名称缺失保持原占位。
 */
export function exportCellText(kind: ExportKind, field: ListField, row: Record<string, unknown>): string {
  const base = listCellText(kind, field, row);
  if (!(kind === 'stock-journal' || kind.startsWith('report-')) || field.key !== 'productName') return base;
  if (base === '-' || base === '') return base;
  const model = row.productModel == null ? '' : String(row.productModel).trim();
  if (model === '') return base;
  const text = `${base}（${model}）`;
  return kind.startsWith('report-') ? publicReportText(text) : text;
}
