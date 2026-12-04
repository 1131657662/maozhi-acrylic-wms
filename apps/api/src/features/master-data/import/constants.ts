/** P2-6 导入阈值：集中常量，不散落在路由/解析里。 */
export const MASTER_IMPORT_MAX_ROWS = 2000;
export const MASTER_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
/** raw 中间件略放宽，让「超过 2 MB」由业务返回 422 中文原因，而不是 413。 */
export const MASTER_IMPORT_RAW_LIMIT = MASTER_IMPORT_MAX_BYTES + 1024 * 1024;
export const MASTER_IMPORT_TTL_HOURS = 24;
export const CUSTOM_FIELD_HEADER_PREFIX = '自定义字段：';
export const MASTER_IMPORT_MESSAGE_MAX = 500;
export const MASTER_IMPORT_XLSX_MEDIA =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
