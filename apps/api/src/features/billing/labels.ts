import type { PrintButtonDefinition } from '@wms/contracts';

export const feeTypeLabels: Record<string, string> = {
  storage_ton_day: '仓储吨天费',
  storage_package: '包库月租',
  inbound_handling: '入库装卸费',
  outbound_handling: '出库装卸费',
  container_fee: '装柜费',
  surcharge: '附加费用',
  rounding_adjustment: '最终舍入差额',
};
export const algorithmLabels: Record<string, string> = { tonnage: '按吨位', model: '按型号' };
export const roundingScopeLabels: Record<string, string> = { split: '分仓', merge: '合并' };
export const pricingModeLabels: Record<string, string> = { uniform: '货主统一价', follow_warehouse: '跟随收费仓价' };
export const rentMethodLabels: Record<string, string> = { fixed_monthly: '固定月租', area_unit_price: '面积×月单价' };
export const dispositionLabels: Record<string, string> = { on_statement: '随单收租', separate: '另结' };
export const feeEventStatusLabels: Record<string, string> = {
  pending_price: '待定价',
  pending_billing: '待入账',
  transferred: '已转下期',
  billed: '已入账',
};
export const baselineStatusLabels: Record<string, string> = {
  draft: '草稿',
  confirmed: '已确认',
  superseded: '已替换',
};
export const invoiceStatusLabels: Record<string, string> = { confirmed: '当前有效', superseded: '已被更正' };
export const auditActionLabels: Record<string, string> = {
  'billing.settings.update': '保存计费设置',
  'billing.price_version.create': '新增价格版本',
  'billing.price_version.update': '停用或启用价格版本',
  'billing.package_agreement.create': '新增包库协议',
  'billing.package_agreement.update': '修改包库协议',
  'billing.warehouse_month_rule.set': '设置仓库计费方式',
  'billing.surcharge_item.create': '新增附加费档案',
  'billing.surcharge_item.update': '修改附加费档案',
  'billing.opening_baseline.create': '新建开账基线草稿',
  'billing.opening_baseline.update': '编辑开账基线草稿',
  'billing.opening_baseline.confirm': '确认开账基线',
  'billing.opening_baseline.supersede': '替换开账基线',
  'billing.fee_event.create': '登记费用事件',
  'billing.fee_event.update': '编辑费用事件',
  'billing.fee_event.price': '补价费用事件',
  'billing.fee_event.transfer': '转期费用事件',
  'billing.container_charge.assign_warehouse': '指定柜费收费仓',
  'billing.invoice.confirm': '确认出账',
  'billing.invoice.correct': '更正费用单',
  'billing.invoice.excel_export': '导出核对 Excel',
  'billing.container_charge.sync': '同步柜费单元',
};
export function auditLabel(action: string): string {
  return auditActionLabels[action] ?? '计费变更';
}
export function printBillingButton(): PrintButtonDefinition | undefined {
  return undefined;
}
