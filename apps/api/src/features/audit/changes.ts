import {
  auditAction,
  customFieldDataTypeLabels,
  customFieldObjectTypeLabels,
  inventoryLayerLabel,
  type AuditChange,
  statusText,
  postingText,
  scanSourceLabels,
  scanAttributionLabels,
  accountingPeriodStatusLabels,
  accountRoleLabels,
  bucketSwitchStatusLabels,
  cycleTypeLabels,
  cycleCountScopeLabels,
  cycleCountStatusLabels,
  exceptionPackageStatusLabels,
  printJobStatusLabels,
  printJobTypeLabels,
  printAliasObjectTypeLabels,
} from '@wms/contracts';
import { auditObject } from './input-summary.ts';
import { businessText } from './projection.ts';
const fields: Record<string, { label: string; unit: string }> = {
  username: { label: '账号', unit: '' },
  role: { label: '角色', unit: '' },
  disabled: { label: '账号状态', unit: '' },
  sessionsRevoked: { label: '登录会话', unit: '' },
  displayName: { label: '显示名', unit: '' },
  barcode: { label: '条码', unit: '' },
  productName: { label: '商品', unit: '' },
  productNameSnapshot: { label: '商品', unit: '' },
  productModelSnapshot: { label: '规格', unit: '' },
  number: { label: '单号', unit: '' },
  source: { label: '录入方式', unit: '' },
  attribution: { label: '归属方式', unit: '' },
  scanClosedAt: { label: '扫码进度', unit: '' },
  status: { label: '状态', unit: '' },
  reason: { label: '原因', unit: '' },
  postingState: { label: '入账状态', unit: '' },
  packages: { label: '包数', unit: '包' },
  weightGrams: { label: '重量', unit: '吨' },
  plannedPackages: { label: '计划包数', unit: '包' },
  plannedWeightGrams: { label: '计划重量', unit: '吨' },
  actualPackages: { label: '实发包数', unit: '包' },
  actualWeightGrams: { label: '实发重量', unit: '吨' },
  shortCloseReason: { label: '短关原因', unit: '' },
  shortClosedPackages: { label: '短关剩余包数', unit: '包' },
  shortClosedWeightGrams: { label: '短关剩余重量', unit: '吨' },
  name: { label: '名称', unit: '' },
  active: { label: '启用状态', unit: '' },
  vehicleNo: { label: '车牌', unit: '' },
  batchNo: { label: '批号', unit: '' },
  productionDate: { label: '生产日期', unit: '' },
  originPlace: { label: '产地', unit: '' },
  memo: { label: '备注', unit: '' },
  remark: { label: '备注', unit: '' },
  createdBy: { label: '登记人', unit: '' },
  createdAt: { label: '登记时间', unit: '' },
  voidReason: { label: '作废原因', unit: '' },
  voidedBy: { label: '作废人', unit: '' },
  voidedAt: { label: '作废时间', unit: '' },
  label: { label: '资料项名称', unit: '' },
  objectType: { label: '对象类型', unit: '' },
  fieldKey: { label: '资料项标识', unit: '' },
  dataType: { label: '数据类型', unit: '' },
  options: { label: '下拉选项', unit: '' },
  description: { label: '说明', unit: '' },
  unit: { label: '单位', unit: '' },
  decimalPlaces: { label: '小数位', unit: '位' },
  required: { label: '必填', unit: '' },
  searchable: { label: '可搜索', unit: '' },
  exportable: { label: '可导出', unit: '' },
  sortOrder: { label: '排序', unit: '' },
  businessDate: { label: '业务日期', unit: '' },
  period: { label: '会计期间', unit: '' },
  version: { label: '版本', unit: '' },
  snapshotVersion: { label: '记录版本', unit: '' },
  lineCount: { label: '记录行数', unit: '行' },
  rowCount: { label: '条码数', unit: '条' },
  rows: { label: '导出条数', unit: '条' },
  warehouseName: { label: '仓库', unit: '' },
  ownerName: { label: '货主', unit: '' },
  productModel: { label: '型号', unit: '' },
  expectedPackages: { label: '待切换包数', unit: '包' },
  expectedWeightGrams: { label: '待切换重量', unit: '吨' },
  shadowPieces: { label: '切换临时记录件数', unit: '件' },
  shadowWeightGrams: { label: '切换临时记录重量', unit: '吨' },
  shadowKeys: { label: '切换临时记录项数', unit: '个' },
  aggregatePackages: { label: '按包数和吨数登记剩余包数', unit: '包' },
  aggregateWeightGrams: { label: '按包数和吨数登记剩余重量', unit: '吨' },
  bucketPieces: { label: '完成切换件数', unit: '件' },
  bucketWeightGrams: { label: '完成切换重量', unit: '吨' },
  roughArea: { label: '区域', unit: '' },
  packagingTrait: { label: '包装特征', unit: '' },
  cycleType: { label: '周期', unit: '' },
  scopeKind: { label: '抽盘范围', unit: '' },
  scopeArea: { label: '抽盘区域', unit: '' },
  samplePercent: { label: '抽盘比例', unit: '%' },
  lockedCellCount: { label: '锁定格数', unit: '格' },
  inventoryLayer: { label: '库存计量方式', unit: '' },
  layer: { label: '库存计量方式', unit: '' },
  grade: { label: '等级', unit: '' },
  pieceWeightGrams: { label: '单件重量', unit: '克' },
  updatedAt: { label: '更新时间', unit: '' },
  workbenchUrl: { label: '工作台地址', unit: '' },
  timeoutSeconds: { label: '超时（秒）', unit: '秒' },
  defaultCopies: { label: '默认份数', unit: '份' },
  fallbackEnabled: { label: '允许简易打印', unit: '' },
  jimu: { label: '打印服务连接', unit: '' },
  reader: { label: '报表数据读取连接', unit: '' },
  workbench: { label: '打印工作台连接', unit: '' },
  catalog: { label: '打印数据项名称目录', unit: '' },
  purpose: { label: '用途与入口', unit: '' },
  reportId: { label: '报表编号', unit: '' },
  outputFormat: { label: '输出格式', unit: '' },
  paper: { label: '纸张', unit: '' },
  enabled: { label: '启用状态', unit: '' },
  fingerprint: { label: '模板内容摘要', unit: '' },
  alias: { label: '对外叫法', unit: '' },
  objectName: { label: '系统对象名称', unit: '' },
  applied: { label: '写入条数', unit: '条' },
  created: { label: '新增', unit: '条' },
  updated: { label: '更新', unit: '条' },
  jobType: { label: '任务类型', unit: '' },
  buttonLabel: { label: '打印入口', unit: '' },
  format: { label: '格式', unit: '' },
  itemCount: { label: '单据/项数', unit: '项' },
  succeeded: { label: '成功', unit: '项' },
  failed: { label: '失败', unit: '项' },
  cancelled: { label: '已取消', unit: '项' },
  reprintNo: { label: '补打次数', unit: '次' },
};
const customFieldProjectionFields = ['objectType', 'fieldKey', 'dataType', 'options', 'description'];
const stocktakeStates = new Map([
  ['counting', '盘点中'],
  ['completed', '已入账'],
  ['voided', '已作废'],
]);
export function parsedAuditObject(value: unknown) {
  if (typeof value !== 'string') return auditObject(value);
  try {
    return auditObject(JSON.parse(value));
  } catch {
    return {};
  }
}
function display(field: string, value: unknown, kind: string): string {
  if (field === 'scanClosedAt') return value == null ? '可扫码' : '已结束扫码';
  if (value == null) return '未记录';
  if (['updatedAt', 'createdAt', 'voidedAt'].includes(field) && typeof value === 'string') {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime()))
      return new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(date);
  }
  if (field === 'role')
    return Object.hasOwn(accountRoleLabels, String(value))
      ? accountRoleLabels[value as keyof typeof accountRoleLabels]
      : '未识别';
  if (field === 'disabled') return value === true || value === 1 ? '停用' : value === false || value === 0 ? '启用' : '未识别';
  if (field === 'sessionsRevoked')
    return value === true || value === 1 ? '已撤销' : value === false || value === 0 ? '未撤销' : '未识别';
  if (field === 'source') return scanSourceLabels[value as keyof typeof scanSourceLabels] ?? '未识别';
  if (field === 'attribution') return scanAttributionLabels[value as keyof typeof scanAttributionLabels] ?? '未识别';
  if (field === 'status' && kind === 'stocktake') return stocktakeStates.get(String(value)) ?? '未识别';
  if (field === 'status' && kind === 'cycle-count')
    return cycleCountStatusLabels[value as keyof typeof cycleCountStatusLabels] ?? '未识别';
  if (field === 'status' && kind === 'exception')
    return exceptionPackageStatusLabels[value as keyof typeof exceptionPackageStatusLabels] ?? '未识别';
  if (field === 'cycleType') return cycleTypeLabels[value as keyof typeof cycleTypeLabels] ?? '未识别';
  if (field === 'scopeKind') return cycleCountScopeLabels[value as keyof typeof cycleCountScopeLabels] ?? '未识别';
  if (field === 'inventoryLayer')
    return value === 'bucket' || value === 'aggregate' ? inventoryLayerLabel(String(value)) : '未识别';
  if (field === 'status' && kind === 'catalog')
    return (
      new Map([
        ['validated', '待发布'],
        ['published', '已发布'],
        ['abandoned', '已放弃'],
      ]).get(String(value)) ?? '未识别'
    );
  if (field === 'status' && kind === 'accounting-period')
    return accountingPeriodStatusLabels[value as keyof typeof accountingPeriodStatusLabels] ?? '未识别';
  if (field === 'status' && kind === 'stock' && Object.hasOwn(bucketSwitchStatusLabels, String(value)))
    return bucketSwitchStatusLabels[value as keyof typeof bucketSwitchStatusLabels];
  if (field === 'status' && kind === 'print-job')
    return printJobStatusLabels[value as keyof typeof printJobStatusLabels] ?? '未识别';
  if (field === 'jobType') return printJobTypeLabels[String(value)] ?? '未识别';
  if (field === 'format') return value === 'pdf' ? 'PDF' : value === 'xlsx' ? 'XLSX' : '未识别';
  if (field === 'objectType' && kind === 'print')
    return printAliasObjectTypeLabels[value as keyof typeof printAliasObjectTypeLabels] ?? '未识别';
  if (field === 'enabled')
    return value === true || value === 1 ? '启用' : value === false || value === 0 ? '停用' : '未识别';
  if (field === 'status') return statusText(String(value), kind === 'inbound' ? 'inbound' : 'outbound');
  if (field === 'postingState')
    return Object.hasOwn(postingText, String(value)) ? postingText[value as keyof typeof postingText] : '未识别';
  if (field === 'active')
    return value === true || value === 1 ? '启用' : value === false || value === 0 ? '停用' : '未识别';
  if (field === 'required' || field === 'searchable' || field === 'exportable')
    return value === true || value === 1 ? '是' : value === false || value === 0 ? '否' : '未识别';
  if (field === 'objectType')
    return customFieldObjectTypeLabels[value as keyof typeof customFieldObjectTypeLabels] ?? '未识别';
  if (field === 'dataType')
    return customFieldDataTypeLabels[value as keyof typeof customFieldDataTypeLabels] ?? '未识别';
  if (field === 'options')
    return Array.isArray(value) && value.length ? value.map((option) => businessText(option, '')).join('、') : '未记录';
  if (typeof value === 'number' && Number.isFinite(value))
    return field.endsWith('WeightGrams') || field === 'weightGrams' ? (value / 1_000_000).toFixed(4) : String(value);
  return typeof value === 'string' ? businessText(value) : '未识别';
}
export function auditChanges(actionName: string, beforeValue: unknown, afterValue: unknown): AuditChange[] {
  const action = auditAction(actionName);
  const before = parsedAuditObject(beforeValue),
    after = parsedAuditObject(afterValue);
  const customFieldAction = actionName.startsWith('custom-field.');
  const projected = customFieldAction
    ? [...new Set([...customFieldProjectionFields, ...action.fields])]
    : action.fields;
  return projected
    .filter(
      (key) =>
        fields[key] && (key in before || key in after) && JSON.stringify(before[key]) !== JSON.stringify(after[key]),
    )
    .map((key) => ({
      field: key,
      ...fields[key]!,
      before: display(key, before[key], action.kind),
      after: display(key, after[key], action.kind),
    }))
    // 仅 custom-field 的新增/编辑需要丢弃「未记录→未记录」这类可选空值噪声；不改全站其他审计。
    .filter((change) => !customFieldAction || change.before !== change.after);
}
export function auditSummary(changes: AuditChange[]): string | null {
  const summary = changes.map((change) => `${change.label} ${change.before}→${change.after}${change.unit}`).join('；');
  return summary ? summary.slice(0, 500) : null;
}
