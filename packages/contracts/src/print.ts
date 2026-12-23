import { z } from 'zod';
import { billingPrintInputSchema } from './billing.ts';

/** B9 打印数据合同版本：进入模板发布版本与任务快照；改字段合同必须升版本。 */
export const PRINT_DATA_CONTRACT_VERSION = 'b9-1';
/** 计费账单 PDF 独立数据合同版本；只投影已确认费用单的公开快照。 */
export const PRINT_BILLING_DATA_CONTRACT_VERSION = 'billing_statement.v1';
export const PRINT_DEFAULT_TIMEOUT_SECONDS = 30;
export const PRINT_DEFAULT_COPIES = 1;
export const PRINT_MAX_DOCUMENTS = 50;
export const PRINT_FILE_TTL_MS = 24 * 60 * 60 * 1000;
export const PRINT_SNAPSHOT_TTL_MS = 24 * 60 * 60 * 1000;
export const PRINT_JOB_POLL_MS = 800;
export const PRINT_ALIAS_IMPORT_MAX_ROWS = 1000;
export const PRINT_ALIAS_PREVIEW_TTL_MS = 15 * 60 * 1000;
/** B9-0 E4/F-03：WMS 签发的 snapshot_key 固定 32 位小写十六进制，接口层白名单校验。 */
export const PRINT_SNAPSHOT_KEY_LENGTH = 32;
export const printSnapshotKeySchema = z.string().regex(/^[a-f0-9]{32}$/);
/**
 * 目标实例数值 reportId：Jimu 2.3.0 真实 ID 为 19 位雪花整数（超出 JS 安全整数），
 * API 接受数字或纯数字字符串，统一按十进制字符串输出/落库，禁止传来源 code/旧 ID。
 */
export const printReportIdSchema = z
  .union([z.string().trim().regex(/^[1-9]\d{0,19}$/), z.number().int().positive().safe()])
  .transform((value) => String(value))
  .refine((value) => {
    try {
      return BigInt(value) <= 18446744073709551615n;
    } catch {
      return false;
    }
  }, '报表编号超出允许范围');
export type PrintReportId = z.infer<typeof printReportIdSchema>;
export const PRINT_TEXT = {
  notMigrated: '当前系统暂不支持打印，请联系系统维护人员完成升级后再试',
  billingNotAvailable: '计费账单打印尚未开放，本版本不提供该任务',
  invalidButton: '打印入口不存在或未注册',
  reportIdInvalid: '报表编号必须是打印报表工作台中的目标报表数值编号，不能填写来源编码或旧编号',
  ownerNotFound: '货主不存在',
  objectNotFound: '系统中的名称不存在',
  templateNotFound: '未找到可用模板',
  templateDisabled: '模板已停用，不能启用',
  templateNotPublished: '模板尚未发布，请先检查并发布',
  templatePublishedReadonly: '已发布模板不能直接修改，请复制为新的打印模板后重新发布新版本',
  templateFingerprintChanged: '目标模板内容已变化，已停止新任务；请复制为新的打印模板后发布新版本',
  templateNotChecked: '模板检查未通过，不能启用',
  templateFormatUnsupported: '当前模板不支持此输出方式',
  crossOwner: '请选择同一货主的单据',
  mixedOwner: '所选单据跨货主，不能合并为一个任务',
  noDocuments: '请先选择单据',
  tooManyDocuments: '单据数量超过上限（最多 50 张）',
  detailSingleOnly: '该入口一次只能打印一张单据',
  tripRequired: '请先选择本次出库趟次',
  tripNotConfirmed: '所选趟次尚未确认，不能打印本次送货单',
  tripMismatch: '所选趟次不属于所选出库单',
  tripSingleOnly: '本次送货单一次只能选择一个已确认趟次',
  documentNotFound: '单据不存在',
  documentNotPrintable: '单据状态不允许打印',
  outboundPaperOnly: '仅纸单出库单可打印，手持终端或历史订单不打印纸单',
  templateMismatch: '模板用途与打印入口不一致',
  aliasDuplicate: '该货主此对象已有别名，请编辑现有记录',
  aliasNotFound: '打印别名不存在',
  aliasImportInvalid: '导入检查未通过，整版不生效；请修正后重新预览',
  aliasPreviewExpired: '导入预览已失效或已使用，请重新检查',
  aliasFingerprintRequired: '缺少或无效的预览确认信息，请重新检查后提交',
  snapshotInvalid: '打印数据已过期，请重新选择单据',
  snapshotForbidden: '无权读取该打印数据',
  jobNotFound: '打印任务不存在',
  jobForbidden: '无权查看该打印记录',
  jobNotRetryable: '该任务没有需要重试的失败项',
  jobNotReprintable: '仅已生成文件的任务可以补打；失败任务请使用重试',
  jobNotCancellable: '任务已结束，不能取消',
  reprintReasonRequired: '请选择补打原因',
  reprintOtherNoteRequired: '补打原因为「其他」时必须填写备注',
  fileNotReady: '文件尚未生成，请稍候',
  fileExpired: '文件已过期，记录仍保留，可按原因发起补打',
  fileMissing: '文件丢失或检查失败，请重新生成',
  fileForbidden: '无权下载该打印文件',
  jimuUnavailable: '打印报表服务暂不可用',
  jimuAuthFailed: '打印报表服务连接检查未通过，请联系系统维护人员',
  jimuReportNotFound: '未找到可用模板',
  jimuResponseInvalid: '打印报表服务返回的文件无效，未生成可下载文件',
  jimuTimeout: '打印报表服务超时，未生成可下载文件',
  reportEmpty: '此范围没有可导出记录',
  reportTooLarge: '报表行数超过单文件上限，不允许截断导出，请缩小筛选范围',
  reportViewChanged: '报表数据已变化，请刷新后重试',
  reportScopeInvalid: '报表范围不合法，请刷新后重试',
  reportSelectionInvalid: '所选记录已变化，请刷新后重新核对选择',
  workbenchUrlInvalid: '工作台地址必须是 HTTPS 地址，且不能包含账号、密码或查询内容',
  settingsEmpty: '至少提交一个设置项',
  idempotencyRequired: '本次提交缺少必要标识，请刷新页面后重新提交',
  idempotencyConflict: '同一操作已提交过不同内容，本次操作未执行，请先核对相关记录后再处理',
  fileSignatureInvalid: '文件类型或签名检查失败，未生成可下载文件',
  mergeFailed: '打印报表服务返回的 PDF 无法合并，请按纸张拆单或联系管理员',
  catalogNotReady: '中文数据目录未就绪',
  statementNotFound: '月单版本不存在',
  statementVersionMismatch: '月单版本与指定版本不一致',
  optionsNotSupported: '模板不支持所选的显示选项',
  copyLimit: '份数超出允许范围',
} as const;

export const printJobTypes = ['document_print', 'report_template_export', 'statement_reprint', 'billing_statement'] as const;
export type PrintJobType = (typeof printJobTypes)[number];
export const printJobTypeSchema = z.enum([...printJobTypes, 'billing_statement']);
export const printJobTypeLabels: Record<string, string> = {
  document_print: '单据打印',
  report_template_export: '报表模板导出',
  statement_reprint: '月单重印',
  billing_statement: '计费账单打印',
};
export const printJobStatusSchema = z.enum([
  'waiting',
  'running',
  'partial',
  'succeeded',
  'failed',
  'cancel_requested',
  'cancelled',
]);
export type PrintJobStatus = z.infer<typeof printJobStatusSchema>;
export const printJobStatusLabels: Record<PrintJobStatus, string> = {
  waiting: '等待中',
  running: '生成中',
  partial: '部分失败',
  succeeded: '已完成',
  failed: '失败',
  cancel_requested: '正在取消',
  cancelled: '已取消',
};
export const printItemStatusSchema = z.enum(['waiting', 'running', 'succeeded', 'failed', 'cancelled']);
export type PrintItemStatus = z.infer<typeof printItemStatusSchema>;
export const printItemStatusLabels: Record<PrintItemStatus, string> = {
  waiting: '等待',
  running: '生成中',
  succeeded: '已生成',
  failed: '失败',
  cancelled: '已取消',
};
export const printFormatSchema = z.enum(['pdf', 'xlsx']);
export const printFormatLabels: Record<string, string> = { pdf: 'PDF', xlsx: 'XLSX' };
export const printReprintReasonSchema = z.enum(['lost', 'damaged', 'customer_request', 'other']);
export type PrintReprintReason = z.infer<typeof printReprintReasonSchema>;
export const printReprintReasonLabels: Record<PrintReprintReason, string> = {
  lost: '丢失',
  damaged: '污损',
  customer_request: '客户要求',
  other: '其他',
};
export const printErrorCategorySchema = z.enum(['product', 'environment', 'security']);
export type PrintErrorCategory = z.infer<typeof printErrorCategorySchema>;
export const printFileStateSchema = z.enum(['none', 'ready', 'expired', 'missing']);

/** 13 个 B9 入口（PRINT_SPEC §4/§5.1）；预留计费入口不注册界面。 */
export const PRINT_BUTTON_KEYS = [
  'inbound.list.print',
  'inbound.detail.print',
  'outbound.list.print',
  'outbound.detail.print',
  'outbound.trip.delivery-note.print',
  'outbound.task.print',
  'reports.details.template-export',
  'reports.stock-summary.template-export',
  'reports.stock-ledger.template-export',
  'reports.aging.template-export',
  'reports.turnover.template-export',
  'reports.count-variance.template-export',
  'statements.detail.reprint',
  'billing.statement.print',
] as const;
export type PrintButtonKey = (typeof PRINT_BUTTON_KEYS)[number];
export const printButtonKeySchema = z.enum(PRINT_BUTTON_KEYS);
export type PrintTargetType = 'inbound' | 'outbound' | 'outbound_trip' | 'outbound_task' | 'report' | 'statement' | 'billing';
export interface PrintButtonDefinition {
  key: PrintButtonKey;
  /** 中文入口名（页面/配置选择器显示，不显示技术 key）。 */
  label: string;
  actionLabel: string;
  purpose: string;
  targetType: PrintTargetType;
  groupKey: string;
  domain: 'document' | 'report' | 'statement' | 'billing';
  formats: readonly ('pdf' | 'xlsx')[];
  maxDocuments: number;
  reportKind: string | null;
  /** 报表与月单一律异步；单据 1–2 张同步、≥3 张异步。 */
  alwaysAsync: boolean;
}
const doc = (
  key: PrintButtonKey,
  label: string,
  actionLabel: string,
  targetType: PrintTargetType,
  groupKey: string,
  maxDocuments: number,
): PrintButtonDefinition => ({
  key,
  label,
  actionLabel,
  purpose: `${label} · ${actionLabel}`,
  targetType,
  groupKey,
  domain: 'document',
  formats: ['pdf'],
  maxDocuments,
  reportKind: null,
  alwaysAsync: false,
});
const report = (key: PrintButtonKey, label: string, reportKind: string): PrintButtonDefinition => ({
  key,
  label,
  actionLabel: '导出模板',
  purpose: `${label} · 导出模板`,
  targetType: 'report',
  groupKey: key,
  domain: 'report',
  formats: ['xlsx'],
  maxDocuments: 1,
  reportKind,
  alwaysAsync: true,
});
export const PRINT_BUTTONS: Readonly<Record<PrintButtonKey, PrintButtonDefinition>> = {
  'inbound.list.print': doc('inbound.list.print', '入库记录', '打印', 'inbound', 'inbound.print', PRINT_MAX_DOCUMENTS),
  'inbound.detail.print': doc('inbound.detail.print', '入库详情', '打印', 'inbound', 'inbound.print', 1),
  'outbound.list.print': doc('outbound.list.print', '出库列表', '打印', 'outbound', 'outbound.print', PRINT_MAX_DOCUMENTS),
  'outbound.detail.print': doc('outbound.detail.print', '出库详情', '打印', 'outbound', 'outbound.print', 1),
  'outbound.trip.delivery-note.print': doc(
    'outbound.trip.delivery-note.print',
    '本次送货单',
    '打印',
    'outbound_trip',
    'outbound.trip.print',
    1,
  ),
  'outbound.task.print': doc('outbound.task.print', '拣货任务', '打印', 'outbound_task', 'outbound.task.print', PRINT_MAX_DOCUMENTS),
  'reports.details.template-export': report('reports.details.template-export', '出入库明细', 'report-details'),
  'reports.stock-summary.template-export': report('reports.stock-summary.template-export', '收发存汇总', 'report-stock-summary'),
  'reports.stock-ledger.template-export': report('reports.stock-ledger.template-export', '库存流水', 'stock-journal'),
  'reports.aging.template-export': report('reports.aging.template-export', '库存库龄', 'report-aging'),
  'reports.turnover.template-export': report('reports.turnover.template-export', '周转率', 'report-turnover'),
  'reports.count-variance.template-export': report('reports.count-variance.template-export', '盘点差异', 'report-count-variance'),
  'statements.detail.reprint': {
    key: 'statements.detail.reprint',
    label: '货主月单',
    actionLabel: '重印',
    purpose: '货主月单 · 重印',
    targetType: 'statement',
    groupKey: 'statements.detail.reprint',
    domain: 'statement',
    formats: ['pdf'],
    maxDocuments: 1,
    reportKind: null,
    alwaysAsync: true,
  },
  'billing.statement.print': {
    key: 'billing.statement.print',
    label: '计费账单',
    actionLabel: '打印',
    purpose: '计费账单 · 打印',
    targetType: 'billing',
    groupKey: 'billing.statement.print',
    domain: 'billing',
    formats: ['pdf'],
    maxDocuments: 1,
    reportKind: null,
    alwaysAsync: true,
  },
};
export function printButton(key: string): PrintButtonDefinition | undefined {
  return (PRINT_BUTTONS as Record<string, PrintButtonDefinition>)[key];
}
export const PRINT_REPORT_BUTTONS = PRINT_BUTTON_KEYS.filter((key) => PRINT_BUTTONS[key].domain === 'report');
/** 计费账单打印已在本批注册为第 14 入口（保留常量供既有引用）。 */
export const PRINT_RESERVED_BILLING_BUTTON = { key: 'billing.statement.print', jobType: 'billing_statement' } as const;

/** 中文字段目录（PRINT_SPEC §10.5 / PRINT_DESIGN_PROPOSAL §4；不含内部数据集代号）。 */
export interface PrintCatalogField {
  name: string;
  type: string;
  unit: string | null;
  precision: string | null;
  description: string;
  example: string;
}
export interface PrintCatalogDataset {
  name: string;
  description: string;
  fields: readonly PrintCatalogField[];
}
export interface PrintCatalogGroup {
  name: string;
  datasets: readonly PrintCatalogDataset[];
}
const f = (
  name: string,
  type: string,
  unit: string | null,
  description: string,
  example: string,
  precision: string | null = null,
): PrintCatalogField => ({ name, type, unit, precision, description, example });
const groups: PrintCatalogGroup[] = [
  {
    name: '入库',
    datasets: [
      {
        name: '入库单头',
        description: '一张已确认入库单一行',
        fields: [
          f('入库单号', '文本', null, '入库单编号', 'RK-20261219-0001'),
          f('单据类型', '文本', null, '采购入库/退货入库/其他', '采购入库'),
          f('货主名称', '文本', null, '来货方名称', '宁波加成'),
          f('入库业务日期', '日期', null, '入库业务日期', '2026-12-19'),
          f('仓库显示名称', '文本', null, '应用货主别名后的仓库名称', '一号仓'),
          f('车号', '文本', null, '来货车号', '浙B12345'),
          f('入库柜号', '文本', null, '入库单柜号；空显示—', 'MSKU1234567'),
          f('来货单号', '文本', null, '随货单号；空显示—', 'SH-001'),
          f('备注', '文本', null, '入库单备注；空显示—', '—'),
          f('单据状态', '文本', null, '中文业务状态', '已确认'),
          f('确认时间', '日期时间', null, '确认时间（业务时区）', '2026-12-19 10:20'),
        ],
      },
      {
        name: '入库明细',
        description: '每张入库单的商品行',
        fields: [
          f('行号', '整数', null, '单据行序号', '1'),
          f('商品显示名称', '文本', null, '应用货主别名后的商品名称', '腈纶纤维 A'),
          f('规格型号', '文本', null, '商品规格型号', '1.5D'),
          f('批号', '文本', null, '批次号；空显示—', 'B20261201'),
          f('等级', '文本', null, '等级；空显示—', '优等品'),
          f('计量方式', '文本', null, '按包数和吨数登记，或按件重登记', '按包数和吨数登记'),
          f('实收包数', '整数', '包', '按包数和吨数登记的实收包数；按件重登记的行不推算包数', '40'),
          f('实收件数', '整数', '件', '按件重登记的实收件数；按包数和吨数登记的行不推算件数', '0'),
          f('实收重量（千克）', '数值', '千克', '实收重量，100 克整数倍换算', '12000.0'),
          f('实收重量（吨）', '数值', '吨', '实收重量，4 位小数', '12.0000', '0.0001'),
          f('行备注', '文本', null, '行备注；空显示—', '—'),
        ],
      },
      {
        name: '入库合计',
        description: '系统按计量方式分别汇总',
        fields: [
          f('实收包数合计', '整数', '包', '按包数和吨数登记的实收包数合计', '40'),
          f('实收件数合计', '整数', '件', '按件重登记的实收件数合计', '0'),
          f('实收重量（千克）合计', '数值', '千克', '实收重量合计', '12000.0'),
          f('实收重量（吨）合计', '数值', '吨', '实收重量合计，4 位小数', '12.0000', '0.0001'),
        ],
      },
    ],
  },
  {
    name: '本次出库',
    datasets: [
      {
        name: '本次出库趟次',
        description: '一张已确认趟次一行；明确选定趟次，不回退计划柜号',
        fields: [
          f('出库单号', '文本', null, '出库单编号', 'CK-20261219-0001'),
          f('货主名称', '文本', null, '货主名称', '宁波加成'),
          f('收货方名称', '文本', null, '应用客户别名后的收货方名称', '华东纺织'),
          f('客户联系人', '文本', null, '收货联系人；空显示—', '张经理'),
          f('联系电话', '文本', null, '收货联系电话；空显示—', '0574-00000000'),
          f('收货地址', '文本', null, '收货地址；空显示—', '—'),
          f('仓库显示名称', '文本', null, '应用货主别名后的仓库名称', '一号仓'),
          f('趟次序号', '整数', null, '本次趟次序号', '2'),
          f('本次业务日期', '日期', null, '被选趟次业务日期', '2026-12-19'),
          f('车号', '文本', null, '本趟车号', '浙B12345'),
          f('本趟柜号', '文本', null, '本趟确认柜号；不回退计划柜号', 'MSKU7654321'),
          f('趟次状态', '文本', null, '中文趟次状态', '已确认'),
        ],
      },
      {
        name: '本次出库明细',
        description: '只取被选已确认趟次 Web 确认的有效实发',
        fields: [
          f('行号', '整数', null, '出库单行序号', '1'),
          f('商品显示名称', '文本', null, '应用货主别名后的商品名称', '腈纶纤维 A'),
          f('规格型号', '文本', null, '商品规格型号', '1.5D'),
          f('批号', '文本', null, '批次号；空显示—', 'B20261201'),
          f('等级', '文本', null, '等级；空显示—', '优等品'),
          f('实发包数', '整数', '包', '本趟有效实发包数', '20'),
          f('实发件数', '整数', '件', '按件重登记的本趟有效实发件数', '0'),
          f('实发重量（千克）', '数值', '千克', '本趟有效实发重量', '6000.0'),
          f('实发重量（吨）', '数值', '吨', '本趟有效实发重量，4 位小数', '6.0000', '0.0001'),
          f('合同号', '文本', null, '合同号；空显示—', 'HT-202612'),
          f('行备注', '文本', null, '行备注；空显示—', '—'),
        ],
      },
      {
        name: '本次件重汇总',
        description: '按商品、批号、等级、单件重量汇总，不含件级码',
        fields: [
          f('商品显示名称', '文本', null, '应用货主别名后的商品名称', '腈纶纤维 A'),
          f('规格型号', '文本', null, '商品规格型号', '1.5D'),
          f('批号', '文本', null, '批次号；空显示—', 'B20261201'),
          f('等级', '文本', null, '等级；空显示—', '优等品'),
          f('单件重量（千克）', '数值', '千克', '单件重量，0.1 千克', '300.0'),
          f('件数', '整数', '件', '该单件重量的有效件数', '20'),
          f('汇总重量（千克）', '数值', '千克', '件数×单件重量', '6000.0'),
          f('汇总重量（吨）', '数值', '吨', '汇总重量，4 位小数', '6.0000', '0.0001'),
        ],
      },
      {
        name: '出库单头',
        description: '一张纸单出库单一行（列表/详情/拣货任务）',
        fields: [
          f('出库单号', '文本', null, '出库单编号', 'CK-20261219-0001'),
          f('单据类型', '文本', null, '销售出库/样品出库/退货出库/其他', '销售出库'),
          f('货主名称', '文本', null, '货主名称', '宁波加成'),
          f('收货方名称', '文本', null, '应用客户别名后的收货方名称', '华东纺织'),
          f('仓库显示名称', '文本', null, '应用货主别名后的仓库名称', '一号仓'),
          f('车号', '文本', null, '计划车号', '浙B12345'),
          f('计划柜号', '文本', null, '计划柜号；空显示—', 'MSKU0000001'),
          f('单据状态', '文本', null, '中文单据状态', '已确认'),
          f('业务日期', '日期', null, '单据业务日期', '2026-12-19'),
          f('备注', '文本', null, '单据备注；空显示—', '—'),
        ],
      },
      {
        name: '出库单明细',
        description: '计划量与已确认实发分列，不互相冒充',
        fields: [
          f('行号', '整数', null, '出库单行序号', '1'),
          f('商品显示名称', '文本', null, '应用货主别名后的商品名称', '腈纶纤维 A'),
          f('规格型号', '文本', null, '商品规格型号', '1.5D'),
          f('批号', '文本', null, '批次号；空显示—', 'B20261201'),
          f('等级', '文本', null, '等级；空显示—', '优等品'),
          f('计量方式', '文本', null, '按包数和吨数登记，或按件重登记', '按包数和吨数登记'),
          f('计划包数', '整数', '包', '计划包数（非实发）', '40'),
          f('计划重量（吨）', '数值', '吨', '计划重量，4 位小数', '12.0000', '0.0001'),
          f('已确认实发包数', '整数', '包', 'Web 已确认趟次有效实发合计', '20'),
          f('已确认实发重量（吨）', '数值', '吨', 'Web 已确认趟次有效实发合计', '6.0000', '0.0001'),
          f('合同号', '文本', null, '合同号；空显示—', 'HT-202612'),
          f('行备注', '文本', null, '行备注；空显示—', '—'),
        ],
      },
      {
        name: '出库单合计',
        description: '计划与已确认实发分别汇总',
        fields: [
          f('计划包数合计', '整数', '包', '计划包数合计', '40'),
          f('计划重量（吨）合计', '数值', '吨', '计划重量合计', '12.0000', '0.0001'),
          f('已确认实发包数合计', '整数', '包', '已确认实发包数合计', '20'),
          f('已确认实发重量（吨）合计', '数值', '吨', '已确认实发重量合计', '6.0000', '0.0001'),
        ],
      },
    ],
  },
  {
    name: '月度对账',
    datasets: [
      {
        name: '月单信息',
        description: '指定货主×业务月×版本一行；只读该版本生成时保存的内容',
        fields: [
          f('月单号', '文本', null, '月单编号', 'DZ-202611-0001'),
          f('货主名称', '文本', null, '月单版本生成时保存的货主名称', '宁波加成'),
          f('业务月份', '文本', null, 'YYYY-MM', '2026-11'),
          f('版本号', '整数', null, '版本号，原版为 1', '1'),
          f('版本状态', '文本', null, '原版/更正版中文', '原版'),
          f('入库包数合计', '整数', '包', '该版本入库包数合计', '40'),
          f('入库重量（吨）合计', '数值', '吨', '该版本入库重量合计', '12.0000', '0.0001'),
          f('出库包数合计', '整数', '包', '该版本出库包数合计', '20'),
          f('出库重量（吨）合计', '数值', '吨', '该版本出库重量合计', '6.0000', '0.0001'),
          f('更正原因', '文本', null, '更正版原因；原版显示—', '—'),
          f('生成时间', '日期时间', null, '版本生成时间', '2026-12-01 09:00'),
          f('生成人', '文本', null, '版本生成人显示名', '管理员'),
        ],
      },
      {
        name: '月单明细',
        description: '月单版本保存的事实/更正行',
        fields: [
          f('业务日期', '日期', null, '业务日期', '2026-11-12'),
          f('方向', '文本', null, '入库/出库', '出库'),
          f('来源单号', '文本', null, '来源单据编号', 'CK-20261112-0001'),
          f('趟次序号', '整数', null, '趟次序号；无则—', '1'),
          f('车号', '文本', null, '车号', '浙B12345'),
          f('仓库显示名称', '文本', null, '应用别名后的仓库名称', '一号仓'),
          f('收货方名称', '文本', null, '收货方名称', '华东纺织'),
          f('商品显示名称', '文本', null, '应用别名后的商品名称', '腈纶纤维 A'),
          f('规格型号', '文本', null, '规格型号', '1.5D'),
          f('批号', '文本', null, '批号；空显示—', 'B20261201'),
          f('等级', '文本', null, '等级；空显示—', '优等品'),
          f('包数', '整数', '包', '事实包数', '20'),
          f('吨数', '数值', '吨', '事实重量，4 位小数', '6.0000', '0.0001'),
          f('事实/更正类型', '文本', null, '事实或更正类型中文', '已确认出库'),
          f('更正原因', '文本', null, '更正原因；无则—', '—'),
        ],
      },
      {
        name: '月单差额',
        description: '更正版差额区：原因、车次与差额',
        fields: [
          f('差额序号', '整数', null, '差额行序号', '1'),
          f('差额类型', '文本', null, '变更类型中文', '数量更正'),
          f('方向', '文本', null, '入库/出库', '出库'),
          f('来源单号', '文本', null, '来源单据编号', 'CK-20261112-0001'),
          f('车号', '文本', null, '车号', '浙B12345'),
          f('业务日期', '日期', null, '业务日期', '2026-11-12'),
          f('变更前包数', '整数', '包', '变更前包数', '20'),
          f('变更前吨数', '数值', '吨', '变更前重量', '6.0000', '0.0001'),
          f('变更后包数', '整数', '包', '变更后包数', '18'),
          f('变更后吨数', '数值', '吨', '变更后重量', '5.4000', '0.0001'),
          f('差额包数', '整数', '包', '包数差额', '-2'),
          f('差额吨数', '数值', '吨', '重量差额', '-0.6000', '0.0001'),
          f('更正原因', '文本', null, '更正原因', '仓库复盘更正'),
        ],
      },
    ],
  },
  {
    name: '计费账单',
    datasets: [
      {
        name: '计费账单信息',
        description: '已确认费用单版本的公开头信息（只读；不含内部备注/内部标识）',
        fields: [
          f('费用单号', '文本', null, '正式费用单号', 'JFD2027010001'),
          f('版本号', '整数', null, '版本号', '1'),
          f('版本状态', '文本', null, '当前有效/已被更正/原版/更正版', '原版'),
          f('存货方', '文本', null, '货主对外称呼', '示例货主'),
          f('仓库范围', '文本', null, '仓库别名范围', '一号仓、二号仓'),
          f('计费月份范围', '文本', null, 'YYYY-MM 至 YYYY-MM', '2027-01 至 2027-01'),
          f('算法版本', '文本', null, '按吨位/按型号', '按吨位'),
          f('精度', '文本', null, '最终精度', '2 位小数'),
          f('分合仓', '文本', null, '分仓/合并', '分仓'),
          f('可见分项合计', '文本', null, '对外分项 2 位合计', '100.00'),
          f('最终舍入差额', '文本', null, '最终应收减可见分项合计', '0.00'),
          f('最终应收', '文本', null, '本版最终应收', '100.00'),
          f('原应收', '文本', null, '更正版上一版应收；原版—', '—'),
          f('本次差额', '文本', null, '本版应收减上一版应收', '—'),
          f('更正原因', '文本', null, '更正版原因；原版—', '—'),
          f('确认时间', '日期时间', null, '版本确认时间（上海）', '2027-02-01 09:00'),
        ],
      },
      {
        name: '计费账单汇总',
        description: '按仓库、月份、费用分项的已确认公开金额（2 位小数）',
        fields: [
          f('仓库名称', '文本', null, '仓库别名', '一号仓'),
          f('月份', '文本', null, 'YYYY-MM', '2027-01'),
          f('费用分项', '文本', null, '仓储/装卸/装柜/附加费等中文分项', '仓储吨天费'),
          f('数量', '文本', null, '十进制数量', '31.0000'),
          f('单位', '文本', null, '业务单位', '吨天'),
          f('单价', '文本', null, '适用单价；无则—', '1.20'),
          f('金额', '文本', null, '展示金额 2 位', '37.20'),
        ],
      },
      {
        name: '计费账单核对明细',
        description: '按所选算法生成的仓储、包库、装卸、装柜核对明细',
        fields: [
          f('仓库名称', '文本', null, '仓库别名', '一号仓'),
          f('月份', '文本', null, 'YYYY-MM', '2027-01'),
          f('业务日期', '文本', null, '业务日；无则—', '2027-01-31'),
          f('明细类型', '文本', null, '中文明细类型', '仓储吨天费'),
          f('项目', '文本', null, '商品/型号/柜号等公开名称', '示例商品'),
          f('单据编号', '文本', null, '公开单据号；无则—', 'RK-20270101-0001'),
          f('数量', '文本', null, '十进制数量', '10.0000'),
          f('单位', '文本', null, '单位', '吨'),
          f('单价', '文本', null, '适用单价；无则—', '1.20'),
          f('金额', '文本', null, '2 位展示金额', '12.00'),
          f('说明', '文本', null, '公开说明', '—'),
        ],
      },
      {
        name: '计费账单附加费',
        description: '附加费/补收/调整公开明细（对外说明，不含内部备注）',
        fields: [
          f('原发生日', '文本', null, '费用事件发生日', '2027-01-15'),
          f('归属月', '文本', null, '计费归属月', '2027-01'),
          f('名称', '文本', null, '附加费名称', '过磅费'),
          f('对外说明', '文本', null, '对外说明；无则—', '—'),
          f('金额', '文本', null, '2 位金额', '8.20'),
        ],
      },
      {
        name: '计费账单仓库小计',
        description: '合并账单各仓可见小计；分仓单张仅本仓',
        fields: [
          f('仓库名称', '文本', null, '仓库别名', '一号仓'),
          f('小计金额', '文本', null, '该仓可见分项 2 位合计', '100.00'),
        ],
      },
    ],
  },
  {
    name: '报表模板导出',
    datasets: [
      {
        name: '出入库明细',
        description: '出入库明细当前筛选或选中范围的数据；遵守所选数据项、排序与行数上限',
        fields: [
          f('入账时间（上海）', '日期', null, '入账时间', '2026-12-19 10:20:00'),
          f('方向', '文本', null, '入库/出库', '入库'),
          f('原单号', '文本', null, '来源单据号', 'RK-20261219-0001'),
          f('类型', '文本', null, '业务类型', '入库'),
          f('仓库', '文本', null, '仓库名称', '一号仓'),
          f('货主', '文本', null, '货主名称', '宁波加成'),
          f('商品名称', '文本', null, '商品名称', '腈纶纤维 A'),
          f('业务包数', '整数', '包', '业务包数', '40'),
          f('业务重量（吨）', '数值', '吨', '业务重量', '12.0000', '0.0001'),
          f('业务日期', '日期', null, '业务日期', '2026-12-19'),
          f('批号', '文本', null, '批号；空显示—', 'B20261201'),
          f('等级', '文本', null, '等级；空显示—', '优等品'),
        ],
      },
      {
        name: '收发存汇总',
        description: '收发存汇总当前筛选范围的数据',
        fields: [
          f('入账月份', '文本', null, 'YYYY-MM', '2026-12'),
          f('货主', '文本', null, '货主名称', '宁波加成'),
          f('仓库', '文本', null, '仓库名称', '一号仓'),
          f('商品名称', '文本', null, '商品名称', '腈纶纤维 A'),
          f('期初（包）', '整数', '包', '期初包数', '0'),
          f('期初（吨）', '数值', '吨', '期初重量', '0.0000', '0.0001'),
          f('入库（包）', '整数', '包', '入库包数', '40'),
          f('入库（吨）', '数值', '吨', '入库重量', '12.0000', '0.0001'),
          f('出库（包）', '整数', '包', '出库包数', '20'),
          f('出库（吨）', '数值', '吨', '出库重量', '6.0000', '0.0001'),
          f('期末（包）', '整数', '包', '期末包数', '20'),
          f('期末（吨）', '数值', '吨', '期末重量', '6.0000', '0.0001'),
          f('差额（包）', '整数', '包', '差额包数', '0'),
          f('差额（吨）', '数值', '吨', '差额重量', '0.0000', '0.0001'),
        ],
      },
      {
        name: '库存流水',
        description: '库存流水当前筛选范围的数据',
        fields: [
          f('入账时间', '日期时间', null, '流水入账时间', '2026-12-19 10:20'),
          f('类型', '文本', null, '流水类型中文', '入库'),
          f('方向', '文本', null, '入库/出库', '入库'),
          f('货主', '文本', null, '货主名称', '宁波加成'),
          f('仓库', '文本', null, '仓库名称', '一号仓'),
          f('商品名称', '文本', null, '商品名称', '腈纶纤维 A'),
          f('批号', '文本', null, '批号；空显示—', 'B20261201'),
          f('等级', '文本', null, '等级；空显示—', '优等品'),
          f('单据号', '文本', null, '来源单据号', 'RK-20261219-0001'),
          f('变化包数', '整数', '包', '包数变化', '40'),
          f('变化重量（吨）', '数值', '吨', '重量变化', '12.0000', '0.0001'),
          f('变动前包数', '整数', '包', '变动前包数', '0'),
          f('变动前重量（吨）', '数值', '吨', '变动前重量', '0.0000', '0.0001'),
          f('变动后包数', '整数', '包', '变动后包数', '40'),
          f('变动后重量（吨）', '数值', '吨', '变动后重量', '12.0000', '0.0001'),
          f('原因', '文本', null, '原因/备注；空显示—', '—'),
        ],
      },
      {
        name: '库存库龄',
        description: '库存库龄当前筛选范围的数据',
        fields: [
          f('仓库', '文本', null, '仓库名称', '一号仓'),
          f('商品名称', '文本', null, '商品名称', '腈纶纤维 A'),
          f('规格', '文本', null, '规格型号', '1.5D'),
          f('截止日', '日期', null, '库龄截止日', '2026-12-19'),
          f('账面包数', '整数', '包', '账面截止包数', '20'),
          f('0–30 天（吨）', '数值', '吨', '0–30 天吨数', '6.0000', '0.0001'),
          f('31–90 天（吨）', '数值', '吨', '31–90 天吨数', '0.0000', '0.0001'),
          f('91–180 天（吨）', '数值', '吨', '91–180 天吨数', '0.0000', '0.0001'),
          f('181–365 天（吨）', '数值', '吨', '181–365 天吨数', '0.0000', '0.0001'),
          f('>365 天（吨）', '数值', '吨', '超过 365 天吨数', '0.0000', '0.0001'),
          f('无法归龄（吨）', '数值', '吨', '无法归龄吨数', '0.0000', '0.0001'),
          f('截止库存（吨）', '数值', '吨', '截止库存吨数', '6.0000', '0.0001'),
        ],
      },
      {
        name: '周转率',
        description: '周转率当前筛选范围的数据',
        fields: [
          f('仓库', '文本', null, '仓库名称', '一号仓'),
          f('商品名称', '文本', null, '商品名称', '腈纶纤维 A'),
          f('规格', '文本', null, '规格型号', '1.5D'),
          f('期间起日', '日期', null, '统计起日', '2026-12-01'),
          f('期间止日', '日期', null, '统计止日', '2026-12-19'),
          f('期间完整日数 D', '整数', null, '完整日数', '19'),
          f('净出库（吨）', '数值', '吨', '净出库吨数', '6.0000', '0.0001'),
          f('Σ日终库存（吨·日）', '数值', '吨·日', '日终库存合计', '114.0000'),
          f('分母 M（吨）', '文本', null, '平均库存分母', '6.0000'),
          f('期间周转次数', '文本', null, '周转次数', '1.00'),
          f('周转天数', '文本', null, '周转天数', '19.00'),
        ],
      },
      {
        name: '盘点差异',
        description: '盘点差异当前筛选范围的数据',
        fields: [
          f('盘点日期', '日期', null, '盘点日期', '2026-12-18'),
          f('盘点单号', '文本', null, '盘点单号', 'PD-20261218-0001'),
          f('类型', '文本', null, '库存盘点/循环盘点', '库存盘点'),
          f('仓库', '文本', null, '仓库名称', '一号仓'),
          f('货主', '文本', null, '货主名称', '宁波加成'),
          f('商品名称', '文本', null, '商品名称', '腈纶纤维 A'),
          f('账面（包）', '整数', '包', '账面包数', '20'),
          f('账面（吨）', '数值', '吨', '账面重量', '6.0000', '0.0001'),
          f('实盘（包）', '整数', '包', '实盘包数', '18'),
          f('实盘（吨）', '数值', '吨', '实盘重量', '5.4000', '0.0001'),
          f('差异（包）', '整数', '包', '差异包数', '-2'),
          f('差异（吨）', '数值', '吨', '差异重量', '-0.6000', '0.0001'),
          f('差异原因', '文本', null, '盘盈/盘亏', '盘亏'),
          f('状态', '文本', null, '盘点状态中文', '已完成'),
        ],
      },
    ],
  },
  {
    name: '公共信息',
    datasets: [
      {
        name: '打印信息',
        description: '每次任务生成时保存；补打按新任务保存，不改写原任务',
        fields: [
          f('打印时间', '日期时间', null, '本次任务打印时间', '2026-12-19 14:30'),
          f('打印人显示名', '文本', null, '操作人显示名', '管理员'),
          f('补打标记', '布尔值', null, '是否补打', '否'),
          f('补打次数', '整数', null, '第 N 次补打；首次为 0', '0'),
          f('补打原因', '文本', null, '丢失/污损/客户要求/其他+备注', '—'),
          f('水印文案', '文本', null, '按单据状态与补打生成的中文标记', '—'),
          f('显示货主名称', '布尔值', null, '本次任务保存的显示选项', '是'),
          f('显示收货方名称', '布尔值', null, '本次任务保存的显示选项', '是'),
        ],
      },
    ],
  },
];
export const PRINT_DATA_CATALOG: readonly PrintCatalogGroup[] = groups;
/**
 * B9-5/Jimu 2.3.0 兼容：Freemarker 的 #{数据集.字段} 不能解析全角括号/斜杠等字段名，
 * 模板数据集 SQL 以安全别名（fieldName）暴露数据，fieldText 仍为合同中文名；WMS 校验时按此映射还原。
 */
export function jimuFieldAlias(field: string): string {
  // Freemarker 字段引用只保留 Unicode 字母/数字/下划线；去掉 Σ 以及括号、斜杠、空格、>、– 等表达式字符。
  // 真实 Jimu 2.3.0 会把 SQL 字段名里的 ASCII 字母转小写，模板 alias 不保留 ASCII 字母以避免大小写失配。
  const cleaned = field.replace(/[A-Za-z]/g, '').replace(/Σ/g, '').replace(/[^\p{L}\p{N}_]/gu, '');
  // Freemarker 标识符不能以数字开头（如 0–30 天、>365 天 去符号后会以数字开头）。
  return /^[\p{L}_]/u.test(cleaned) ? cleaned : `f_${cleaned}`;
}
export function catalogDatasetsForButton(buttonKey: PrintButtonKey): readonly PrintCatalogDataset[] {
  const button = PRINT_BUTTONS[buttonKey];
  if (button.domain === 'billing')
    return groups.filter((group) => group.name === '计费账单' || group.name === '公共信息').flatMap((group) => group.datasets);
  const groupNames =
    button.domain === 'report'
      ? ['报表模板导出']
      : button.targetType === 'inbound'
        ? ['入库', '公共信息']
        : button.targetType === 'outbound_trip'
          ? ['本次出库', '公共信息']
          : button.targetType === 'statement'
            ? ['月度对账', '公共信息']
            : ['本次出库', '公共信息'];
  return groups
    .filter((group) => groupNames.includes(group.name))
    .flatMap((group) => group.datasets)
    .filter((dataset) =>
      button.domain === 'report'
        ? dataset.name === PRINT_BUTTONS[buttonKey].label
        : button.targetType === 'statement'
          ? true
          : dataset.name === '打印信息' ||
            (button.targetType === 'inbound'
              ? dataset.name.startsWith('入库')
              : button.targetType === 'outbound_trip'
                ? ['本次出库趟次', '本次出库明细', '本次件重汇总'].includes(dataset.name)
                : ['出库单头', '出库单明细', '出库单合计'].includes(dataset.name)),
    );
}
export function catalogRequiredFields(buttonKey: PrintButtonKey): string[] {
  return catalogDatasetsForButton(buttonKey)
    .filter((dataset) => dataset.name !== '打印信息')
    .flatMap((dataset) => dataset.fields.map((field) => field.name));
}

export const printCatalogSchema = z.strictObject({
  contractVersion: z.string(),
  groups: z.array(
    z.strictObject({
      name: z.string(),
      datasets: z.array(
        z.strictObject({
          name: z.string(),
          description: z.string(),
          fields: z.array(
            z.strictObject({
              name: z.string(),
              type: z.string(),
              unit: z.string().nullable(),
              precision: z.string().nullable(),
              description: z.string(),
              example: z.string(),
            }),
          ),
        }),
      ),
    }),
  ),
});

export const printOptionsSchema = z.strictObject({
  showOwnerName: z.boolean(),
  showConsigneeName: z.boolean(),
  copies: z.number().int().min(1).max(50),
});
export type PrintOptions = z.infer<typeof printOptionsSchema>;
export const printOptionsInputSchema = z.strictObject({
  showOwnerName: z.boolean().optional(),
  showConsigneeName: z.boolean().optional(),
  copies: z.number().int().min(1).max(50).optional(),
});

const printableId = z.string().trim().min(1).max(80);
const reportScopeSchema = z.enum(['all', 'page', 'selected']);
const reportQueryValueSchema = z
  .union([z.string().max(4000), z.number(), z.array(z.string().trim().max(80)).max(100)])
  .transform((value) => (Array.isArray(value) ? value.join(',') : String(value)));
export const documentPrintInputSchema = z.strictObject({
  jobType: z.literal('document_print'),
  buttonKey: printButtonKeySchema,
  templateId: z.uuid(),
  documentIds: z.array(printableId).min(1).max(PRINT_MAX_DOCUMENTS),
  tripId: z.uuid().nullable().optional(),
  format: z.literal('pdf').default('pdf'),
  options: printOptionsInputSchema.optional(),
});
export type DocumentPrintInput = z.infer<typeof documentPrintInputSchema>;
export const reportTemplateExportInputSchema = z.strictObject({
  jobType: z.literal('report_template_export'),
  buttonKey: printButtonKeySchema,
  templateId: z.uuid(),
  format: z.literal('xlsx').default('xlsx'),
  scope: reportScopeSchema,
  query: z.record(z.string().max(64), reportQueryValueSchema),
  viewToken: z.string().regex(/^[a-f0-9]{64}$/),
  selected: z
    .array(z.strictObject({ id: z.string().min(1).max(300), token: z.string().regex(/^[a-f0-9]{64}$/) }))
    .max(5000)
    .default([]),
});
export type ReportTemplateExportInput = z.infer<typeof reportTemplateExportInputSchema>;
export const statementReprintInputSchema = z.strictObject({
  jobType: z.literal('statement_reprint'),
  buttonKey: z.literal('statements.detail.reprint'),
  templateId: z.uuid(),
  statementId: z.uuid(),
  statementVersion: z.number().int().positive().optional(),
  format: z.literal('pdf').default('pdf'),
  reason: z.string().trim().min(1).max(500),
  note: z.string().trim().max(500).nullable().optional(),
  options: printOptionsInputSchema.optional(),
});
export type StatementReprintInput = z.infer<typeof statementReprintInputSchema>;
export const printJobInputSchema = z.discriminatedUnion('jobType', [
  documentPrintInputSchema,
  reportTemplateExportInputSchema,
  statementReprintInputSchema,
  billingPrintInputSchema,
]);
export type PrintJobInput = z.infer<typeof printJobInputSchema>;

export const printReprintInputSchema = z
  .strictObject({
    reason: printReprintReasonSchema,
    note: z.string().trim().max(500).nullable().optional(),
  })
  .refine((value) => value.reason !== 'other' || Boolean(value.note && value.note.trim()), {
    message: PRINT_TEXT.reprintOtherNoteRequired,
    path: ['note'],
  });
export type PrintReprintInput = z.infer<typeof printReprintInputSchema>;

export const printJobFileSchema = z.strictObject({
  state: printFileStateSchema,
  name: z.string().nullable(),
  bytes: z.number().int().nonnegative(),
  expiresAt: z.string().nullable(),
  mediaType: z.string().nullable(),
});
export type PrintJobFile = z.infer<typeof printJobFileSchema>;
export const printJobItemSchema = z.strictObject({
  id: z.uuid(),
  itemNo: z.number().int().positive(),
  itemType: z.string(),
  targetLabel: z.string(),
  status: printItemStatusSchema,
  statusLabel: z.string(),
  errorMessage: z.string().nullable(),
  file: printJobFileSchema,
  attemptCount: z.number().int().nonnegative(),
});
export type PrintJobItem = z.infer<typeof printJobItemSchema>;
export const printJobSummarySchema = z.strictObject({
  id: z.uuid(),
  jobNo: z.string(),
  jobType: z.string(),
  jobTypeLabel: z.string(),
  buttonKey: z.string(),
  buttonLabel: z.string(),
  status: printJobStatusSchema,
  statusLabel: z.string(),
  format: printFormatSchema,
  templateId: z.uuid().nullable(),
  templateName: z.string().nullable(),
  templateVersion: z.number().int().nullable(),
  options: printOptionsSchema,
  ownerNames: z.array(z.string()),
  parentJobId: z.uuid().nullable(),
  reprintNo: z.number().int().nullable(),
  reprintReason: printReprintReasonSchema.nullable(),
  reprintReasonLabel: z.string().nullable(),
  reprintNote: z.string().nullable(),
  operator: z.string(),
  operatorName: z.string(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
  errorMessage: z.string().nullable(),
  file: printJobFileSchema,
  totalItems: z.number().int().nonnegative(),
  succeededItems: z.number().int().nonnegative(),
  failedItems: z.number().int().nonnegative(),
  cancelledItems: z.number().int().nonnegative(),
});
export type PrintJobSummary = z.infer<typeof printJobSummarySchema>;
export const printJobSchema = printJobSummarySchema.extend({
  items: z.array(printJobItemSchema),
});
export type PrintJob = z.infer<typeof printJobSchema>;
export const printJobAcceptedSchema = z.strictObject({
  jobId: z.uuid(),
  jobNo: z.string(),
  status: printJobStatusSchema,
  statusLabel: z.string(),
  async: z.literal(true),
});
export type PrintJobAccepted = z.infer<typeof printJobAcceptedSchema>;

export const printJobListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  view: z.enum(['tasks', 'documents']).default('tasks'),
  jobType: printJobTypeSchema.optional(),
  status: printJobStatusSchema.optional(),
  format: printFormatSchema.optional(),
  ownerCode: z.string().trim().max(80).optional(),
  keyword: z.string().trim().max(80).default(''),
});
export type PrintJobListQuery = z.infer<typeof printJobListQuerySchema>;
export const printDocumentAggregateSchema = z.strictObject({
  targetType: z.string(),
  targetLabel: z.string(),
  latestJobId: z.uuid(),
  latestJobNo: z.string(),
  jobType: z.string(),
  jobTypeLabel: z.string(),
  buttonLabel: z.string(),
  templateName: z.string().nullable(),
  ownerNames: z.array(z.string()),
  format: printFormatSchema,
  status: printJobStatusSchema,
  statusLabel: z.string(),
  reprintNo: z.number().int().nullable(),
  reprintReasonLabel: z.string().nullable(),
  createdAt: z.string(),
  operatorName: z.string(),
  file: printJobFileSchema,
});
export type PrintDocumentAggregate = z.infer<typeof printDocumentAggregateSchema>;
export const printJobListSchema = z.strictObject({
  view: z.enum(['tasks', 'documents']),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  items: z.array(printJobSummarySchema),
  documentItems: z.array(printDocumentAggregateSchema),
});
export type PrintJobList = z.infer<typeof printJobListSchema>;

export const printTemplateCapabilitiesSchema = z.strictObject({
  showOwnerName: z.boolean(),
  showConsigneeName: z.boolean(),
});
export type PrintTemplateCapabilities = z.infer<typeof printTemplateCapabilitiesSchema>;
export const printTemplateOutputFormatSchema = z.enum(['pdf', 'xlsx', 'both']);
export const printTemplateSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  buttonKey: printButtonKeySchema,
  buttonLabel: z.string(),
  purpose: z.string(),
  ownerCode: z.string().nullable(),
  ownerName: z.string().nullable(),
  ownerScope: z.enum(['owner', 'common']),
  reportId: z.string().regex(/^\d+$/),
  outputFormat: printTemplateOutputFormatSchema,
  paper: z.string(),
  enabled: z.boolean(),
  published: z.boolean(),
  publishedVersion: z.number().int().nullable(),
  publishedAt: z.string().nullable(),
  capabilities: printTemplateCapabilitiesSchema,
  updatedAt: z.string(),
});
export type PrintTemplate = z.infer<typeof printTemplateSchema>;
export const printTemplateListQuerySchema = z.strictObject({
  buttonKey: printButtonKeySchema.optional(),
  ownerCode: z.string().trim().max(80).optional(),
  scope: z.enum(['business', 'manage']).default('business'),
});
export type PrintTemplateListQuery = z.infer<typeof printTemplateListQuerySchema>;
export const printTemplateListSchema = z.strictObject({ items: z.array(printTemplateSchema) });
export const printTemplateValidateInputSchema = z.strictObject({
  buttonKey: printButtonKeySchema,
  ownerCode: z.string().trim().max(80).nullable().optional(),
  reportId: printReportIdSchema,
  outputFormat: printTemplateOutputFormatSchema,
  paper: z.string().trim().min(1).max(80),
});
export type PrintTemplateValidateInput = z.infer<typeof printTemplateValidateInputSchema>;
export const printTemplateCreateInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  buttonKey: printButtonKeySchema,
  ownerCode: z.string().trim().max(80).nullable(),
  reportId: printReportIdSchema,
  outputFormat: printTemplateOutputFormatSchema,
  paper: z.string().trim().min(1).max(80),
});
export type PrintTemplateCreateInput = z.infer<typeof printTemplateCreateInputSchema>;
export const printTemplateUpdateInputSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    buttonKey: printButtonKeySchema.optional(),
    ownerCode: z.string().trim().max(80).nullable().optional(),
    reportId: printReportIdSchema.optional(),
    outputFormat: printTemplateOutputFormatSchema.optional(),
    paper: z.string().trim().min(1).max(80).optional(),
    enabled: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: PRINT_TEXT.settingsEmpty });
export type PrintTemplateUpdateInput = z.infer<typeof printTemplateUpdateInputSchema>;
export const printTemplateCheckSchema = z.strictObject({
  key: z.string(),
  label: z.string(),
  passed: z.boolean(),
  message: z.string(),
});
export const printTemplateValidationSchema = z.strictObject({
  passed: z.boolean(),
  checks: z.array(printTemplateCheckSchema),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  dataContract: z.string(),
  imageDependencyHash: z.string().nullable(),
});
export type PrintTemplateValidation = z.infer<typeof printTemplateValidationSchema>;
export const printTemplatePublishSchema = z.strictObject({
  template: printTemplateSchema,
  version: z.number().int().positive(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});

export const printCredentialStatusSchema = z.strictObject({
  exportBaseUrlConfigured: z.boolean(),
  apiTokenConfigured: z.boolean(),
  readerConfigured: z.boolean(),
});
export const printConnectionCategorySchema = z.enum(['jimu', 'reader', 'workbench', 'catalog']);
export type PrintConnectionCategory = z.infer<typeof printConnectionCategorySchema>;
export const printConnectionCategoryLabels: Record<PrintConnectionCategory, string> = {
  jimu: '系统 → 打印报表服务',
  reader: '打印报表服务 → 报表数据读取账号',
  workbench: '管理员浏览器 → 打印报表工作台',
  catalog: '中文数据目录',
};
export const printConnectionCheckSchema = z.strictObject({
  category: printConnectionCategorySchema,
  label: z.string(),
  status: z.enum(['ok', 'failed']),
  message: z.string(),
  checkedAt: z.string(),
});
export type PrintConnectionCheck = z.infer<typeof printConnectionCheckSchema>;
export const printSettingsSchema = z.strictObject({
  workbenchUrl: z.string().nullable(),
  timeoutSeconds: z.number().int().positive(),
  defaultCopies: z.number().int().positive(),
  fallbackEnabled: z.boolean(),
  credentials: printCredentialStatusSchema,
  lastCheck: z.strictObject({ checkedAt: z.string(), checks: z.array(printConnectionCheckSchema) }).nullable(),
  updatedAt: z.string().nullable(),
  updatedBy: z.string().nullable(),
});
export type PrintSettings = z.infer<typeof printSettingsSchema>;
export const printSettingsUpdateSchema = z
  .strictObject({
    workbenchUrl: z.string().trim().max(500).nullable().optional(),
    timeoutSeconds: z.number().int().min(5).max(120).optional(),
    defaultCopies: z.number().int().min(1).max(50).optional(),
    fallbackEnabled: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: PRINT_TEXT.settingsEmpty });
export type PrintSettingsUpdate = z.infer<typeof printSettingsUpdateSchema>;
export const printConnectionTestSchema = z.strictObject({
  checkedAt: z.string(),
  checks: z.array(printConnectionCheckSchema),
});

export const printButtonSchema = z.strictObject({
  key: printButtonKeySchema,
  label: z.string(),
  actionLabel: z.string(),
  purpose: z.string(),
  targetType: z.string(),
  groupKey: z.string(),
  formats: z.array(z.enum(['pdf', 'xlsx'])),
  maxDocuments: z.number().int().positive(),
  reportKind: z.string().nullable(),
  alwaysAsync: z.boolean(),
  available: z.boolean(),
  templateCount: z.number().int().nonnegative(),
});
export const printButtonsSchema = z.strictObject({ items: z.array(printButtonSchema) });

export const printAliasObjectTypeSchema = z.enum(['warehouse', 'customer', 'product']);
export type PrintAliasObjectType = z.infer<typeof printAliasObjectTypeSchema>;
export const printAliasObjectTypeLabels: Record<PrintAliasObjectType, string> = {
  warehouse: '仓库',
  customer: '客户',
  product: '商品',
};
export const printAliasItemSchema = z.strictObject({
  ownerCode: z.string(),
  ownerName: z.string(),
  objectType: printAliasObjectTypeSchema,
  objectTypeLabel: z.string(),
  objectCode: z.string(),
  objectName: z.string(),
  alias: z.string(),
  enabled: z.boolean(),
  updatedAt: z.string(),
});
export type PrintAliasItem = z.infer<typeof printAliasItemSchema>;
export const printAliasListQuerySchema = z.strictObject({
  ownerCode: z.string().trim().max(80).optional(),
  objectType: printAliasObjectTypeSchema.optional(),
});
export const printAliasListSchema = z.strictObject({ items: z.array(printAliasItemSchema) });
export const printAliasSaveSchema = z.strictObject({
  ownerCode: z.string().trim().min(1).max(80),
  objectType: printAliasObjectTypeSchema,
  objectCode: z.string().trim().min(1).max(120),
  alias: z.string().trim().min(1).max(200),
  enabled: z.boolean().default(true),
});
export type PrintAliasSave = z.input<typeof printAliasSaveSchema>;
export const printAliasImportRowInputSchema = z
  .strictObject({
    objectCode: z.string().trim().min(1).max(120).optional(),
    objectName: z.string().trim().min(1).max(200).optional(),
    alias: z.string().trim().min(1).max(200),
    enabled: z.boolean().default(true),
  })
  .refine((value) => Boolean(value.objectCode || value.objectName), {
    message: '对象标识或对象名称至少填写一项',
    path: ['objectCode'],
  });
export const printAliasImportPreviewInputSchema = z.strictObject({
  ownerCode: z.string().trim().min(1).max(80),
  objectType: printAliasObjectTypeSchema,
  rows: z
    .array(printAliasImportRowInputSchema)
    .min(1)
    .max(PRINT_ALIAS_IMPORT_MAX_ROWS),
});
export type PrintAliasImportPreviewInput = z.infer<typeof printAliasImportPreviewInputSchema>;
export const printAliasImportPreviewRowSchema = z.strictObject({
  rowNo: z.number().int().positive(),
  objectCode: z.string().nullable(),
  objectName: z.string().nullable(),
  alias: z.string(),
  enabled: z.boolean(),
  action: z.enum(['create', 'update', 'noop', 'error']),
  issues: z.array(z.string()),
});
export const printAliasImportPreviewSchema = z.strictObject({
  previewToken: z.string(),
  fingerprint: z.string(),
  valid: z.boolean(),
  expiresAt: z.string(),
  rows: z.array(printAliasImportPreviewRowSchema),
  issues: z.array(z.string()),
});
export type PrintAliasImportPreview = z.infer<typeof printAliasImportPreviewSchema>;
export const printAliasImportCommitInputSchema = z.strictObject({
  previewToken: z.string().regex(/^[a-f0-9]{64}$/),
  /** V-05：预览指纹必填，提交时始终比对；缺省/格式错返回中文 422，与预览不符返回 409。 */
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});
export const printAliasImportCommitSchema = z.strictObject({
  applied: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  unchanged: z.number().int().nonnegative(),
});
export type PrintAliasImportCommit = z.infer<typeof printAliasImportCommitSchema>;
