import { tonnes } from '@wms/contracts';

export function kpiCountText(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : value.toLocaleString('zh-CN');
}

export function kpiGramsValue(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : tonnes(value);
}

/** R08：主值带单位「吨」；未知保持「—」，不补 0。 */
export function kpiGramsWithUnit(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${tonnes(value)} 吨`;
}

/** R08：入库/出库卡副标题同时显示单、包；未知不补 0。 */
export function detailQuantityDetail(
  documents: number | null | undefined,
  packages: number | null | undefined,
): string {
  return `${kpiCountText(documents)} 单 · ${kpiCountText(packages)} 包`;
}

/** N17/A7：KPI 链接可访问名含指标名/单位/范围与查看动作，不只读数值。 */
export function kpiLinkLabel(name: string, value: string, action: string): string {
  return `${name} ${value}，${action}`;
}
