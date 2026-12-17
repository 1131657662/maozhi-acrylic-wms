import type { MasterSearchHit, MasterSummary } from '@wms/contracts';
import type { CSSProperties } from 'react';

/**
 * P23 Wave 2 基础资料列表纯函数（可单测）：
 * - 05 分类单元三态（未分类 / 分类待核实 / 名称）
 * - 07 跨资料搜索命中定位关键字（`ref` 不进入 DOM/导出/日志）
 * - 09 重名三类目标
 * - 11 导出草稿是否已生效
 * - 18 列表四态与假 0
 */
export const MASTER_EXPORT_LIMIT = 20_000;

export type CategoryCellKind = 'none' | 'resolved' | 'unverified';

/** 仅空编码才是「未分类」；有编码但名称未取到（加载中/软删/服务失败）一律「分类待核实」。 */
export function categoryCellState(
  categoryCode: string | null | undefined,
  categoryName: string | null | undefined,
): { kind: CategoryCellKind; label: string } {
  if (!categoryCode || !categoryCode.trim()) return { kind: 'none', label: '未分类' };
  const name = categoryName?.trim();
  return name ? { kind: 'resolved', label: name } : { kind: 'unverified', label: '分类待核实' };
}

export function categoryCodesOf(rows: readonly { categoryCode?: string | null }[]): string[] {
  return [...new Set(rows.map((row) => row.categoryCode?.trim()).filter((code): code is string => Boolean(code)))];
}

export type MasterSearchCatalog =
  | 'products'
  | 'categories'
  | 'warehouses'
  | 'customers'
  | 'owners'
  | 'suppliers'
  | 'vehicles';

/**
 * 跨资料搜索选中后用于列表筛选的关键字。
 * 商品优先用可显示的外部编码（可被列表 keyword 检索到），无外部编码时退回品名；
 * 客户/仓库/分类用可显示编码；货主不展示内部编码，只用品名；车辆用车牌。
 * 不使用 `ref`：`ref` 仅程序定位，禁止进入 DOM/导出/日志/提示/URL 可见文本。
 */
export function searchHitKeyword(catalog: MasterSearchCatalog, hit: Pick<MasterSearchHit, 'name' | 'code' | 'externalCode'>): string {
  if (catalog === 'products') return hit.externalCode?.trim() || hit.name;
  if (catalog === 'owners' || catalog === 'suppliers' || catalog === 'vehicles') return hit.name;
  return hit.code?.trim() || hit.name;
}

/** 下拉分组标题：总数与展示数分开（K3 保持 total 与 items 分离）。 */
export function searchGroupTitle(label: string, total: number, shown: number): string {
  return `${label} · 共 ${total} 条，展示前 ${shown} 条`;
}

export interface DuplicateNameTarget {
  key: 'customers' | 'owners' | 'warehouses';
  label: string;
  tab: 'customers' | 'owners' | 'warehouses';
  count?: number;
}

/** 重名档案三类目标（K4 `duplicateNamesBy` 可选；缺失时保留三类入口、不猜分项数）。 */
export function duplicateNameTargets(
  by: MasterSummary['quality']['duplicateNamesBy'] | undefined,
  total: number,
): { total: number; targets: DuplicateNameTarget[] } {
  const base: Omit<DuplicateNameTarget, 'count'>[] = [
    { key: 'customers', label: '客户', tab: 'customers' },
    { key: 'owners', label: '货主', tab: 'owners' },
    { key: 'warehouses', label: '仓库', tab: 'warehouses' },
  ];
  return {
    total,
    targets: base.map((item) => (by ? { ...item, count: by[item.key] } : item)),
  };
}

/** 搜索输入草稿与已生效条件不一致：导出前需先按回车/查询生效。 */
export function keywordDraftPending(draft: string, committed: string): boolean {
  return draft.trim() !== committed.trim();
}

export type ListStateKind = 'data' | 'loading' | 'error' | 'quality' | 'filtered' | 'first';

/** 列表加载/失败/质量空/筛选空/首次空/有数据 六态互斥。 */
export function listStateKind(input: {
  loading: boolean;
  error: boolean;
  hasData: boolean;
  quality: boolean;
  hasFilters: boolean;
}): ListStateKind {
  if (input.error) return 'error';
  if (input.loading && !input.hasData) return 'loading';
  if (input.hasData) return 'data';
  if (input.quality) return 'quality';
  if (input.hasFilters) return 'filtered';
  return 'first';
}

/** S3：加载/失败/未取到时不显示假 0；仅在请求成功且有数据时展示总数。 */
export function listTotalText(total: number | undefined, options: { loading: boolean; error: boolean }): string | null {
  if (options.error || options.loading || total === undefined) return null;
  return `共 ${total} 条`;
}

/** 导出上限预检：超过标准列上限时禁用并提示（服务端仍 422 兜底）。 */
export function exportLimitReason(total: number | undefined): string | null {
  if (total === undefined) return null;
  if (total > MASTER_EXPORT_LIMIT)
    return `当前筛选共 ${total.toLocaleString('en-US')} 条，超过 ${MASTER_EXPORT_LIMIT.toLocaleString('en-US')} 行上限，请缩小筛选后导出`;
  return null;
}

/** 行操作可访问名称带业务名（同名行可由屏幕阅读器区分）。 */
export function rowActionLabel(action: string, businessName: string): string {
  return `${action} ${businessName}`;
}

/** 视觉隐藏但保留在可访问名称中的附加业务名（用于菜单项「停用」等短文字）。 */
export const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
};
