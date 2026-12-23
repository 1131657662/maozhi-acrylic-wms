import type { StockDisplayPlanConfig } from '@wms/contracts';

/** 本页显示偏好（与 query-attributes 的 StockDisplayPrefs 结构一致）。 */
export interface StockDisplayPrefsLike {
  view: string;
  split: string;
  show: readonly string[];
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

/** OVR-5：显示方案草稿是否与当前生效方案一致（字段顺序也属于显示/预览结果）。 */
export function sameStockDisplayPlan(left: StockDisplayPlanConfig, right: StockDisplayPlanConfig): boolean {
  return (
    left.groupMode === right.groupMode &&
    left.stockBasis === right.stockBasis &&
    left.imageSplit === right.imageSplit &&
    sameList(left.viewFields, right.viewFields) &&
    sameList(left.shareFields, right.shareFields)
  );
}

/** OVR-5 L/配置：本页显示偏好或服务端方案草稿任一被编辑即视为脏，关闭前需确认。 */
export function stockDisplayDirty(
  draft: StockDisplayPrefsLike,
  value: StockDisplayPrefsLike,
  planDraft: StockDisplayPlanConfig,
  server: StockDisplayPlanConfig,
): boolean {
  if (draft.view !== value.view || draft.split !== value.split) return true;
  if (!sameList(draft.show, value.show)) return true;
  return !sameStockDisplayPlan(planDraft, server);
}
