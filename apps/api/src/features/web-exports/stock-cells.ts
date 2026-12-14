import { listCellText, type ExportKind, type ListField } from '@wms/contracts';

/**
 * F-09 / F-10：库存导出的单元格文案收口。
 * - 业务编码列：缺失写「未记录」（不再写内部 productCode / 占位符）；
 * - 分行/未分配待发：pending/available 写「未按批分配」，不把未知写成 0。
 * 其余列沿用统一 `listCellText`，不改变旧列文案。
 */
export function stockCellText(kind: ExportKind, field: ListField, row: Record<string, unknown>): string {
  if (field.key === 'externalCode')
    return row.externalCode == null || row.externalCode === '' ? '未记录' : String(row.externalCode);
  if ((field.key === 'pending' || field.key === 'available') && row.pendingAllocation === 'unallocated')
    return '未按批分配';
  return listCellText(kind, field, row);
}
