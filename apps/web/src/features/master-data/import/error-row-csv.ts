import type { MasterImportConfirmRow, MasterImportKind, MasterImportPreviewRow } from '@wms/contracts';
import { importCopy } from './copy';
import { importErrorCsvColumns } from './columns';

type ErrorRow = Pick<MasterImportPreviewRow | MasterImportConfirmRow, 'row' | 'status' | 'message' | 'warning'> &
  Partial<
    Pick<MasterImportPreviewRow | MasterImportConfirmRow, 'owner' | 'name' | 'model' | 'batchNo' | 'code' | 'plate'>
  >;

function csvCell(value: string | number): string {
  const text = String(value);
  // 防止 Excel 把单元格当公式执行（与条码目录错误清单同一口径）。
  const safe = /^\s*[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function cellText(row: ErrorRow, key: string): string | number {
  if (key === 'row') return row.row;
  if (key === 'reason') return row.message ?? row.warning ?? '';
  const value = (row as Record<string, unknown>)[key];
  return value === null || value === undefined ? '' : String(value);
}

/**
 * 错误行 CSV（前端生成，不新增接口）：列按导入类型定义（与预览同口径；货主/客户/仓库无编码列，
 * 商品无批号列，分类保留编码）；只导出预览/确认里的错误行；UTF-8 BOM 便于 Excel 直接打开。
 */
export function importErrorCsv(kind: MasterImportKind, rows: readonly ErrorRow[]): string {
  const columns = importErrorCsvColumns(kind);
  const header = columns.map((column) => column.title);
  const lines = rows
    .filter((row) => row.status === 'error')
    .map((row) => columns.map((column) => cellText(row, column.key)));
  return '\uFEFF' + [header, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** 浏览器下载错误行清单；文件名按导入类型固定。 */
export function downloadImportErrors(kind: MasterImportKind, rows: readonly ErrorRow[]): void {
  const url = URL.createObjectURL(
    new Blob([importErrorCsv(kind, rows)], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = importCopy.errorsFile(kind);
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
