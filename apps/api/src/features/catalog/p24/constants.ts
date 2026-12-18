/** P24 目录导入/解析/模板常量（中文错误文案集中）。 */
export const P24_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const P24_MAX_UNZIP_BYTES = 64 * 1024 * 1024;
export const P24_MAX_ROWS = 100_000;
export const P24_MAX_SHEETS = 20;
export const P24_MAX_CELLS = 2_000_000;
export const P24_PARSE_TIME_LIMIT_MS = 30_000;
export const P24_IMPORT_ERROR_LIMIT = 500;
export const P24_TEMPLATE_VERSION = 'p24-map-v1';
export const P24_TEMPLATE_MAX_ROWS = 100_000;
export const P24_TEMPLATE_PREVIEW_LIMIT = 500;
export const P24_MAX_PRODUCTS_SCAN = 10_000;

export const SOURCE_FIELD_LABELS: Record<string, string> = {
  description: '来源描述',
  productName: '来源品名',
  productCode: '来源编码',
  model: '规格型号',
  batch: '批号',
  grade: '等级',
};

export const RESERVED_SOURCE_FIELDS = ['description', 'productName', 'productCode', 'model', 'batch', 'grade'] as const;

export function errorMessageList(errors: Array<{ line?: number | null; column?: number | null; reason: string }>): string {
  const first = errors[0];
  if (!first) return '文件解析失败';
  const where = first.line ? `第 ${first.line} 行${first.column ? `第 ${first.column} 列` : ''}：` : '';
  return `${where}${first.reason}`;
}
