import type { ColumnStates } from '../../components/BusinessList/column-settings';

/**
 * P25 §3.1/§3.2 推荐核对布局：只描述库存查询 `stock` 列集、顺序与宽度。
 * - 仅作为「新用户默认」与用户主动「应用推荐核对布局」的目标值；不改写已保存的 stock 列偏好；
 * - 不涉及显示方案、客户图字段、保存视图、默认视图或列 key/schema/version；
 * - 规划宽度合计 1084（含展开 48、勾选 48），见 P25_SPEC §3.1 表。
 */
export const STOCK_RECOMMENDED_WIDTH = {
  expand: 48,
  selection: 48,
  productName: 180,
  warehouseCode: 108,
  ownerName: 100,
  packages: 92,
  weightGrams: 96,
  pending: 90,
  available: 90,
  agingBuckets: 140,
  action: 92,
} as const;

export const STOCK_RECOMMENDED_TOTAL_WIDTH =
  STOCK_RECOMMENDED_WIDTH.expand +
  STOCK_RECOMMENDED_WIDTH.selection +
  STOCK_RECOMMENDED_WIDTH.productName +
  STOCK_RECOMMENDED_WIDTH.warehouseCode +
  STOCK_RECOMMENDED_WIDTH.ownerName +
  STOCK_RECOMMENDED_WIDTH.packages +
  STOCK_RECOMMENDED_WIDTH.weightGrams +
  STOCK_RECOMMENDED_WIDTH.pending +
  STOCK_RECOMMENDED_WIDTH.available +
  STOCK_RECOMMENDED_WIDTH.agingBuckets +
  STOCK_RECOMMENDED_WIDTH.action;

/** 推荐布局下默认显示的业务列（固定列/操作列由列定义自带 fixed 与 hideInSetting）。 */
export const STOCK_RECOMMENDED_VISIBLE_KEYS = [
  'productName',
  'warehouseCode',
  'ownerName',
  'packages',
  'weightGrams',
  'pending',
  'available',
  'agingBuckets',
] as const;

/** 分行视图的上下文字段：推荐布局下仍显示，排在货主之后、数量列之前。 */
export const STOCK_RECOMMENDED_SPLIT_KEYS = ['batchNo', 'grade', 'pieceWeightGrams'] as const;

/** 默认隐藏但仍可在列设置中开启的列（以及重置时的默认宽度）。 */
const OPTIONAL_COLUMN_WIDTH: Record<string, number> = {
  productModel: 96,
  externalCode: 104,
  categoryCode: 96,
  packageType: 96,
  packageColor: 96,
  strapColor: 96,
  unit: 96,
  gap: 88,
  roughArea: 112,
  packagingTrait: 120,
  lastMovementAt: 132,
  productCode: 170,
  batchNo: 120,
  grade: 96,
  pieceWeightGrams: 120,
};

const HIDDEN_CUSTOM_WIDTH = 108;
const HIDDEN_FALLBACK_WIDTH = 120;

function optionalColumnWidth(key: string, current: ColumnStates[string] | undefined): number {
  if (key.startsWith('cf:')) return HIDDEN_CUSTOM_WIDTH;
  return OPTIONAL_COLUMN_WIDTH[key] ?? current?.width ?? HIDDEN_FALLBACK_WIDTH;
}

/**
 * 生成「应用推荐核对布局」要写入的 stock 列偏好映射（show/order/fixed/width，P25-12）。
 * 以当前生效列全集为准：推荐列显式显示、归位、设宽并重置固定状态（商品左固定、操作右固定、其余取消固定）；
 * 其余业务列显式隐藏并取消固定（仍可在列设置开启），
 * 不写入任何非 stock 偏好，也不返回/修改筛选、显示方案、视图等状态。
 */
export function stockRecommendedColumns(current: ColumnStates): ColumnStates {
  const keys = Object.keys(current);
  const has = (key: string) => keys.includes(key);
  const next: ColumnStates = {};
  let order = 0;
  const show = (key: string, width: number, fixed: 'left' | 'right' | null = null) => {
    next[key] = { show: true, order: order++, width, fixed };
  };
  for (const key of ['productName', 'warehouseCode', 'ownerName'] as const) {
    // 商品左固定、其余业务列取消自定义固定（显式 fixed:null，避免沿用旧 fixed）。
    if (has(key)) show(key, STOCK_RECOMMENDED_WIDTH[key], key === 'productName' ? 'left' : null);
  }
  for (const key of STOCK_RECOMMENDED_SPLIT_KEYS) {
    if (has(key)) show(key, optionalColumnWidth(key, current[key]));
  }
  for (const key of ['packages', 'weightGrams', 'pending', 'available', 'agingBuckets'] as const) {
    if (has(key)) show(key, STOCK_RECOMMENDED_WIDTH[key]);
  }
  const hidden = keys
    .filter((key) => !next[key] && key !== 'action')
    .sort((left, right) => (current[left]?.order ?? 0) - (current[right]?.order ?? 0));
  for (const key of hidden) {
    next[key] = { show: false, order: order++, width: optionalColumnWidth(key, current[key]), fixed: null };
  }
  if (has('action')) next.action = { show: true, order: order++, width: STOCK_RECOMMENDED_WIDTH.action, fixed: 'right' };
  return next;
}
