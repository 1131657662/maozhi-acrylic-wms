import type { PrintButtonKey, PrintJobType, PrintTargetType } from '@wms/contracts';

/** B9-3 360px 打印面板：宽度不随 1440/1280 缩放（PRINT_SPEC §5.0）。 */
export const PRINT_PANEL_WIDTH = 360;
/** 模板行高度固定 48px；列表最多显示 5 行后自身滚动。 */
export const PRINT_PANEL_TEMPLATE_ROW = 48;
export const PRINT_PANEL_MAX_TEMPLATE_ROWS = 5;
/** 同步单据打印会等待服务器调用积木（超时最长 120 秒 + 合并/回传余量）。 */
export const PRINT_SYNC_TIMEOUT_MS = 150_000;
/** 配置页与记录页允许的批量上限/分页。 */
export const PRINT_CONFIG_PAGE_SIZE = 20;
export const PRINT_RECORD_PAGE_SIZE = 20;

/** 六个报表页与模板导出入口的对应关系（PRINT_SPEC §5.1）。 */
export const REPORT_TEMPLATE_BUTTONS: Readonly<Record<string, PrintButtonKey>> = {
  'report-details': 'reports.details.template-export',
  'report-stock-summary': 'reports.stock-summary.template-export',
  'stock-journal': 'reports.stock-ledger.template-export',
  'report-aging': 'reports.aging.template-export',
  'report-turnover': 'reports.turnover.template-export',
  'report-count-variance': 'reports.count-variance.template-export',
};

/** 单据类入口的打印按钮 key（列表/详情）。 */
export const PRINT_BUTTON_BY_TARGET: Readonly<Record<string, PrintButtonKey>> = {
  'inbound-list': 'inbound.list.print',
  'inbound-detail': 'inbound.detail.print',
  'outbound-list': 'outbound.list.print',
  'outbound-detail': 'outbound.detail.print',
  'outbound-trip': 'outbound.trip.delivery-note.print',
  'outbound-task': 'outbound.task.print',
  statement: 'statements.detail.reprint',
};

export const PRINT_JOB_TYPE_OPTIONS: readonly { value: PrintJobType; label: string }[] = [
  { value: 'document_print', label: '单据打印' },
  { value: 'report_template_export', label: '报表模板导出' },
  { value: 'statement_reprint', label: '月单重印' },
];

export const REPORT_TARGET_TYPES: readonly PrintTargetType[] = ['report'];
