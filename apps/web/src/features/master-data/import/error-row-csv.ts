import type { MasterImportConfirmRow, MasterImportKind, MasterImportPreviewRow } from '@wms/contracts';
import { importCopy } from './copy';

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

/**
 * 错误行 CSV（前端生成，不新增接口）：列「行号 / 货主 / 品名 / 规格 / 批号 / 原因」，
 * 只导出预览或确认里的错误行；UTF-8 BOM 便于 Excel 直接打开。
 */
export function importErrorCsv(kind: MasterImportKind, rows: readonly ErrorRow[]): string {
  const header =
    kind === 'vehicles'
      ? [importCopy.columns.row, '车牌', importCopy.csvReason]
      : kind === 'products' || kind === 'batches'
        ? [
            importCopy.columns.row,
            importCopy.columns.owner,
            importCopy.columns.name,
            importCopy.columns.model,
            importCopy.columns.batchNo,
            importCopy.csvReason,
          ]
        : [importCopy.columns.row, importCopy.columns.name, importCopy.columns.code, importCopy.csvReason];
  const lines = rows
    .filter((row) => row.status === 'error')
    .map((row) =>
      kind === 'vehicles'
        ? [row.row, row.plate ?? row.name ?? '', row.message ?? row.warning ?? '']
        : kind === 'products' || kind === 'batches'
          ? [
              row.row,
              row.owner ?? '',
              row.name ?? '',
              row.model ?? '',
              row.batchNo ?? '',
              row.message ?? row.warning ?? '',
            ]
          : [row.row, row.name ?? '', row.code ?? '', row.message ?? row.warning ?? ''],
    );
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
