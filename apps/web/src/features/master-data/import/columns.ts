import type { MasterImportKind } from '@wms/contracts';
import { importCopy as copy } from './copy';

/**
 * P23-15：导入预览与错误 CSV 按导入类型共用列定义（单一来源），不再用通用「编码」列套货主等类型。
 * 原因列最小宽 240；表内横滚（rows-table 用 scroll.x='max-content'），避免被窄列压成竖排。
 */
export const IMPORT_REASON_WIDTH = 240;
export type ImportColumnKey =
  | 'row'
  | 'status'
  | 'reason'
  | 'productAction'
  | 'owner'
  | 'name'
  | 'model'
  | 'batchNo'
  | 'code'
  | 'plate';

export interface ImportColumn {
  key: ImportColumnKey;
  title: string;
  width: number;
}

export function importPreviewColumns(kind: MasterImportKind): ImportColumn[] {
  const row: ImportColumn = { key: 'row', title: copy.columns.row, width: 64 };
  const status: ImportColumn = { key: 'status', title: copy.columns.status, width: 84 };
  const reason: ImportColumn = { key: 'reason', title: copy.columns.reason, width: IMPORT_REASON_WIDTH };
  const owner: ImportColumn = { key: 'owner', title: copy.columns.owner, width: 128 };
  const name: ImportColumn = { key: 'name', title: copy.columns.name, width: 160 };
  const model: ImportColumn = { key: 'model', title: copy.columns.model, width: 132 };
  const batchNo: ImportColumn = { key: 'batchNo', title: copy.columns.batchNo, width: 112 };
  const code: ImportColumn = { key: 'code', title: copy.columns.code, width: 120 };
  const catalogName: ImportColumn = { key: 'name', title: copy.columns.catalogName, width: 160 };
  const plate: ImportColumn = { key: 'plate', title: copy.columns.plate, width: 150 };
  const productAction: ImportColumn = { key: 'productAction', title: copy.columns.productAction, width: 116 };
  if (kind === 'products') return [row, status, reason, owner, name, model];
  if (kind === 'batches') return [row, status, reason, productAction, owner, name, model, batchNo];
  if (kind === 'categories') return [row, status, reason, code, catalogName];
  if (kind === 'vehicles') return [row, status, reason, plate];
  return [row, status, reason, catalogName]; // warehouses / customers / owners：模板无编码列
}

export interface ErrorCsvColumn {
  key: 'row' | 'owner' | 'name' | 'model' | 'batchNo' | 'code' | 'plate' | 'reason';
  title: string;
}

/** 错误行 CSV 表头与预览同口径：货主/客户/仓库无编码列；商品无批号列；分类保留编码。 */
export function importErrorCsvColumns(kind: MasterImportKind): ErrorCsvColumn[] {
  const row = { key: 'row' as const, title: copy.columns.row };
  const reason = { key: 'reason' as const, title: copy.csvReason };
  if (kind === 'vehicles') return [row, { key: 'plate', title: copy.columns.plate }, reason];
  if (kind === 'products')
    return [
      row,
      { key: 'owner', title: copy.columns.owner },
      { key: 'name', title: copy.columns.name },
      { key: 'model', title: copy.columns.model },
      reason,
    ];
  if (kind === 'batches')
    return [
      row,
      { key: 'owner', title: copy.columns.owner },
      { key: 'name', title: copy.columns.name },
      { key: 'model', title: copy.columns.model },
      { key: 'batchNo', title: copy.columns.batchNo },
      reason,
    ];
  if (kind === 'categories')
    return [row, { key: 'code', title: copy.columns.code }, { key: 'name', title: copy.columns.catalogName }, reason];
  return [row, { key: 'name', title: copy.columns.catalogName }, reason];
}

/** 明示「只导入 N 行，另有 M 行错误/跳过不会导入」；无错误/跳过时说明无错误。 */
export function importImpactText(valid: number, errors: number, skipped = 0): string {
  const excluded: string[] = [];
  if (errors > 0) excluded.push(`${errors} 行错误`);
  if (skipped > 0) excluded.push(`${skipped} 行跳过`);
  if (!excluded.length) return `将导入 ${valid} 行，没有错误或跳过行`;
  return `将导入 ${valid} 行；另有 ${excluded.join('、')}，不会导入`;
}
