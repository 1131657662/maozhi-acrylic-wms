import { customFieldDataTypeLabels, customFieldObjectTypeLabels, type CustomFieldItem } from '@wms/contracts';

type DataShape = Pick<CustomFieldItem, 'dataType' | 'unit' | 'decimalPlaces' | 'options'>;
type RuleShape = Pick<CustomFieldItem, 'required' | 'searchable' | 'exportable'>;

/**
 * P23-17：字段表“数据格式”合列文案。
 * - 数字：类型 · 单位（未设单列） · 小数位（0 位小数 与 未设置 分开）；
 * - 下拉：类型 · N 项；其余类型只显示类型，不出现 0 或小数位。
 */
export function customFieldDataFormat(row: DataShape): string {
  if (row.dataType === 'number') {
    const unit = row.unit ? row.unit : '单位未设';
    const precision =
      row.decimalPlaces === null ? '小数位未设' : row.decimalPlaces === 0 ? '0 位小数' : `${row.decimalPlaces} 位小数`;
    return `数字 · ${unit} · ${precision}`;
  }
  if (row.dataType === 'select') return `${customFieldDataTypeLabels.select} · ${row.options.length} 项`;
  return customFieldDataTypeLabels[row.dataType];
}

/** 字段详情的“小数位”展示：数字 0 位 / N 位；非数字不适用（不是“未设置”）。 */
export function customFieldDecimalDetail(row: Pick<CustomFieldItem, 'dataType' | 'decimalPlaces'>): string {
  if (row.dataType !== 'number') return '不适用';
  if (row.decimalPlaces === null) return '未设置';
  return row.decimalPlaces === 0 ? '0 位（整数）' : `${row.decimalPlaces} 位`;
}

export function customFieldUnitDetail(row: Pick<CustomFieldItem, 'dataType' | 'unit'>): string {
  if (row.dataType !== 'number') return '不适用';
  return row.unit ? row.unit : '未设置';
}

export function customFieldObjectLabel(row: Pick<CustomFieldItem, 'objectType'>): string {
  return customFieldObjectTypeLabels[row.objectType];
}

export interface CustomFieldRuleLabels {
  required: string;
  searchable: string;
  exportable: string;
}

/** 三种规则各自给出显式文字（非仅颜色/图标），全部显示以便扫读。 */
export function customFieldRuleLabels(row: RuleShape): CustomFieldRuleLabels {
  return {
    required: row.required ? '必填' : '非必填',
    searchable: row.searchable ? '可搜索' : '不可搜索',
    exportable: row.exportable ? '可导出' : '不可导出',
  };
}
