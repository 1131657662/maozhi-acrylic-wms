import { z } from 'zod';
import { ownerFilterFields } from './owner-filter.ts';

/** 截止库存待确认清单每类最多返回的单据数；超过时以 total/truncated 提示。 */
export const STOCK_AS_OF_PENDING_LIMIT = 200;
export const STOCK_AS_OF_DATE_CUTOFF = 'T23:59:59.999+08:00';
export const STOCK_AS_OF_PAGE_SIZES = [50, 100, 200] as const;
export const STOCK_AS_OF_DEFAULT_PAGE_SIZE = 50;
export const STOCK_AS_OF_SORT_FIELDS = ['warehouseCode', 'productCode', 'packages', 'weightGrams'] as const;
/** P19：精确组合 cells 单次上限（仓库+货主+商品）；超过 422，不静默截断。 */
export const STOCK_CELLS_MAX = 200;
/** P19：截止来源标记（只用于范围提示，不参与版本令牌内容键）。 */
export const STOCK_AS_OF_SOURCES = ['query', 'selection', 'batch', 'grade', 'bucket', 'layer', 'model'] as const;
/** P19：综合搜索可选字段键（`all` 或指定字段；`cf:<key>` 为可搜索商品自定义字段）。 */
export const STOCK_SEARCH_FIELDS = [
  'all',
  'name',
  'model',
  'productCode',
  'externalCode',
  'categoryCode',
  'packageType',
  'packageColor',
  'strapColor',
  'unit',
  'ownerName',
  'warehouseName',
  'packagingTrait',
] as const;
export type StockSearchField = (typeof STOCK_SEARCH_FIELDS)[number];
export function stockSearchFieldValid(value: string): boolean {
  return (
    (STOCK_SEARCH_FIELDS as readonly string[]).includes(value) ||
    /^cf:[a-z][a-z0-9_]{1,39}$/.test(value)
  );
}
/** P19：综合搜索（NFKC + 大小写不敏感；逗号/分号/顿号/换行/竖线分组，组内空格 AND）。 */
export const stockSearchQueryFields = {
  searchText: z
    .string()
    .trim()
    .max(200)
    .optional(),
  searchField: z.string().trim().max(80).optional(),
  searchExact: z.preprocess(
    (value) => (value === '1' || value === 'true' ? true : value === '0' || value === 'false' ? false : value),
    z.boolean().optional(),
  ),
};
/**
 * P19：精确组合 `cells` 入参形态。
 * 每个组合是 `[ownerCode, warehouseCode, productCode]`，接受：
 * - 重复 query 参数且每项为 JSON 数组字符串：`cells=["S0001","W1","P1"]`；
 * - 单个 JSON 字符串（二维数组或单个三元组）：`cells=[["S0001","W1","P1"]]`。
 * P20（S01/S09/N03，P20-24）：列表/客户图另接受对象形式并可带 `inventoryLayer`/`batchNo`/`grade`/`pieceWeightGrams`；
 * 对象严格校验未知额外键、字段上限与跨字段矛盾。**as-of cells 仅支持 owner+warehouse+product，
 * 携带任何扩展维度一律 422 `STOCK_AS_OF_CELLS_INVALID`**（不得静默忽略/放宽）。
 * 具体解析/上限/格式错误码由服务层判定（`STOCK_CELLS_INVALID` / `STOCK_AS_OF_CELLS_INVALID`）。
 */
export const stockCellsInputSchema = z
  .union([
    z.string(),
    z.array(z.string()),
    z.array(z.array(z.string())),
    z.array(z.union([z.string(), z.array(z.string()), z.record(z.string(), z.unknown())])),
  ])
  .optional();
export type StockCellsInput = z.infer<typeof stockCellsInputSchema>;
/**
 * P19（T26）：截止精确「货主+商品」成对选择（型号候选按货主+商品身份多选后应用）。
 * 每个组合是 `[ownerCode, productCode]`；接受：
 * - 重复 query 参数且每项为 JSON 数组字符串：`ownerProducts=["S0001","003"]`；
 * - 单个 JSON 字符串（二维数组或单个成对数组）：`ownerProducts=[["S0001","003"]]`。
 * 上限 200；格式/超限由服务层统一 422（STOCK_AS_OF_SCOPE_INVALID）。
 */
export const stockOwnerProductsInputSchema = z
  .union([z.string(), z.array(z.string()), z.array(z.array(z.string()))])
  .optional();
export type StockOwnerProductsInput = z.infer<typeof stockOwnerProductsInputSchema>;
export const stockOwnerProductKeySchema = z.strictObject({
  ownerCode: z.string().min(1).max(80),
  productCode: z.string().min(1).max(80),
});
export type StockOwnerProductKey = z.infer<typeof stockOwnerProductKeySchema>;
export const stockCellSchema = z.strictObject({
  ownerCode: z.string().min(1).max(80),
  warehouseCode: z.string().min(1).max(80),
  productCode: z.string().min(1).max(80),
  /**
   * P20（S01/S09/N03）：精确底层身份的可选层与桶维度；缺省表示整格（旧 `[货主,仓库,商品]` 兼容）。
   * 带 `batchNo`/`grade`/`pieceWeightGrams` 时只选实桶层匹配桶；`inventoryLayer=aggregate` 只选聚合层。
   */
  inventoryLayer: z.enum(['all', 'aggregate', 'bucket']).optional(),
  batchNo: z.string().trim().max(64).nullable().optional(),
  grade: z.string().trim().max(32).nullable().optional(),
  pieceWeightGrams: z.number().int().min(100).max(9_999_999_999).optional(),
});
export type StockCellKey = z.infer<typeof stockCellSchema>;
/**
 * P20 精确选择键：旧三元组（无任何扩展维度）保持原 JSON 三元组格式，兼容旧缺失/筛选外内部键；
 * 带层/桶维度时在键中追加 `[inventoryLayer, batchNo, grade, pieceWeightGrams]`，避免跨 split/层/桶碰撞。
 */
export function stockCellSelectionKey(cell: StockCellKey): string {
  const base = [cell.ownerCode, cell.warehouseCode, cell.productCode];
  if (
    cell.inventoryLayer === undefined &&
    cell.batchNo == null &&
    cell.grade == null &&
    cell.pieceWeightGrams === undefined
  )
    return JSON.stringify(base);
  return JSON.stringify([
    ...base,
    cell.inventoryLayer ?? null,
    cell.batchNo ?? null,
    cell.grade ?? null,
    cell.pieceWeightGrams ?? null,
  ]);
}
/** P17（C8）：截止口径。auto 命中期末快照时优先快照，否则按已入账流水重算。 */
export const STOCK_AS_OF_BASIS = ['auto', 'recalc', 'close'] as const;
/** P17（C9）：汇总视角；none 表示不汇总（summary 为空数组）。 */
export const STOCK_AS_OF_SUMMARY_BY = ['owner', 'warehouse', 'product', 'none'] as const;
/** P17：查询层范围。 */
export const STOCK_AS_OF_LAYERS = ['all', 'aggregate', 'bucket'] as const;
export const STOCK_AS_OF_TABS = ['result', 'pending-inbound', 'pending-outbound'] as const;
/** R1-F03：截止口径原因——快照 / 无快照 / 单层自动按流水重算 / 人工选择按流水重算。 */
export const STOCK_AS_OF_BASIS_REASONS = ['snapshot', 'no_snapshot', 'layer_scope', 'manual_recalc'] as const;
export type StockAsOfBasisReason = (typeof STOCK_AS_OF_BASIS_REASONS)[number];
/** P17（C1）：XLSX 布局。reconciliation=三工作表（新默认）；legacy=旧 8 列单表。 */
export const STOCK_AS_OF_LAYOUTS = ['reconciliation', 'legacy'] as const;
/** 旧 8 列单表（legacy 布局与 CSV 明细）列头，顺序固定。 */
export const STOCK_AS_OF_EXPORT_HEADERS = ['仓库', '货主', '商品', '规格', '包数', '吨数', '截止日', '需核对事项'] as const;
/** 三工作表列头（服务端快照值；业务编码写文本）。 */
export const STOCK_AS_OF_RECONCILIATION_HEADERS = ['货主', '商品数', '库存行数', '包数', '重量（吨）', '负库存行数'] as const;
export const STOCK_AS_OF_PRODUCT_HEADERS = [
  '货主',
  '商品编码',
  '品名',
  '型号',
  '仓库数',
  '包数',
  '重量（吨）',
  '需核对事项',
] as const;
export const STOCK_AS_OF_WAREHOUSE_HEADERS = [
  '货主',
  '商品编码',
  '品名',
  '型号',
  '仓库',
  '包数',
  '重量（吨）',
  '需核对事项',
] as const;

export const stockAsOfCopy = {
  title: '截止库存',
  /** legacY 单表工作表名保持旧契约，避免破坏旧断言。 */
  exportSheet: '截止库存',
  reconciliationSheet: '对账汇总',
  productSheet: '商品汇总',
  warehouseSheet: '分仓明细',
  reconciliationTitle: '截止库存对账表',
  productTitle: '按货主汇总同款商品',
  warehouseTitle: '仓库与商品期末余额',
  futureDate: '截止日期不得晚于上海今天',
  negative: '负库存，需核对',
  negativeHint: '负库存',
  duplicateCodeHint: '编码重复',
  exportTooLarge: '截止库存行数超过单文件导出上限，请缩小筛选条件',
  missingOwner: '历史未记录',
  missingProduct: '历史未记录',
  unrecordedCode: '未记录',
  allOwners: '全部货主',
  multiOwners: '多货主',
  allWarehouses: '全部仓库',
  allModels: '全部型号',
  basisClose: '关账记录',
  basisRecalc: '按流水重算',
  recalcNote: '重算结果，非关账原件',
  closeUnavailable: '该截止日没有可用的关账记录，请改用按流水重算',
  // R1-F03：关账快照仅保存按仓库+货主+商品合并值，不能单独当聚合层/实桶层使用。
  closeLayerUnsupported:
    '关账记录只保存按仓库、货主、商品合并的库存，不能单独查询按包数和吨数登记或按件重登记的库存。请把统计方式切换为「按流水重算」，或把库存层切换为「全部库存」。',
  layerUnsupported: '当前系统不支持按库存层查询截止库存，请把库存层切换为「全部库存」。',
  layerRecalcNote: '关账记录只含按包数和吨数登记与按件重登记合并后的库存；按其中一种方式单独查询时，按已入账流水重算，不是关账原件。',
  layerScopeRecalc: '按单一计量方式重算',
  stale: '筛选范围或数据已变化，请重新核对后再导出',
  layoutUnsupported: '不支持的导出布局',
  scopeInvalid: '筛选组合不合法，请调整后再查询或导出',
  cutoverNote: '统计至截止日当天结束（含当天已入账流水）；待确认单据未计入合计，也不导出',
  generatedAtLabel: '生成时刻',
  rangeLabel: '有效范围',
  // P19：批次/等级/实桶/单层转整款范围提示与 cells 分类说明。
  batchWholeProduct: '由批次、等级、按件重登记或单一计量方式转入截止时，按整款的全部库存统计；导出不含批次、等级明细',
  cellsNoBalance: '部分已选组合在截止日没有余额行，导出仅包含实际返回行',
  cellsAbsent: '部分已选组合在当前库存数据集中无此身份（已失效），请重新核对后再查询',
  cellsOutOfScope: '部分已选组合被当前筛选、权限、库存层、日期或关账统计方式排除，未计入本次结果',
  cellsUnrecorded: '未记录',
} as const;

const quantity = z.number().int().safe();
const count = z.number().int().safe().nonnegative();
const flag = z.preprocess(
  (value) => (value === '1' || value === 'true' ? true : value === '0' || value === 'false' ? false : value),
  z.boolean().optional(),
);
/** 逗号/换行分隔的多项（型号/仓库编码/货主编码），去重、trim。 */
const multiValue = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    const values = Array.isArray(value) ? value : [value];
    const items = values.flatMap((entry) => (typeof entry === 'string' ? entry.split(/[,\n]/) : []));
    const normalized = [...new Set(items.map((item) => item.trim()).filter(Boolean))];
    return normalized.length ? normalized : undefined;
  },
  z.array(z.string().trim().min(1).max(120)).max(1000).optional(),
);

export const stockAsOfRowSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  /** P6-1：规格取 master_products.model，历史 source_model 兜底。 */
  productModel: z.string().max(200).nullable(),
  /** P17（C2）：业务商品编码 = external_code；缺失为 null，界面与导出显示「未记录」。 */
  externalCode: z.string().max(80).nullable(),
  packages: quantity,
  weightGrams: quantity,
  negative: z.boolean(),
});
export const stockAsOfWarehouseTotalSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  packages: quantity,
  weightGrams: quantity,
  productCount: count,
  negativeRows: count,
});
/**
 * P17：汇总视角行（服务端聚合，前端不重算）。
 * T3b：每组行补服务端权威去重计数——`warehouseCount`（owner 分组用于「每货主仓库数」）、
 * `ownerCount`（warehouse/product 分组用于「涉及货主数」）；均在全筛选集上统计、不受分页影响。
 */
export const stockAsOfSummaryRowSchema = z.strictObject({
  group: z.enum(['owner', 'warehouse', 'product']),
  /** F-02：稳定身份码（与名称同时返回）；界面仍只显示名称，rowKey/单家动作按 code。 */
  ownerCode: z.string().nullable(),
  warehouseCode: z.string().nullable(),
  productCode: z.string().nullable(),
  name: z.string(),
  packages: quantity,
  weightGrams: quantity,
  productCount: count,
  rowCount: count,
  negativeRows: count,
  warehouseCount: count,
  ownerCount: count,
});
export const stockAsOfPendingInboundSchema = z.strictObject({
  documentNo: z.string(),
  businessDate: z.iso.date(),
  effectiveBusinessDate: z.iso.date(),
  warehouseName: z.string(),
  ownerName: z.string(),
  packages: quantity.nonnegative(),
  weightGrams: quantity.nonnegative(),
});
export const stockAsOfPendingOutboundSchema = stockAsOfPendingInboundSchema.extend({ status: z.string() });
const pending = <T extends z.ZodType>(item: T) =>
  z.strictObject({ items: z.array(item), total: count, truncated: z.boolean() });
export const stockAsOfPendingSchema = z.strictObject({
  inbound: pending(stockAsOfPendingInboundSchema),
  outbound: pending(stockAsOfPendingOutboundSchema),
});
export const stockAsOfSchema = z.strictObject({
  date: z.iso.date(),
  cutoff: z.string(),
  asOf: z.string(),
  /** P17：截止口径与关账快照来源标注；重算结果不得称「关账原件」。 */
  basis: z.enum(['close_snapshot', 'recalc']),
  /** R1-F03：口径原因（snapshot / no_snapshot / layer_scope / manual_recalc），供页面、预览与导出统一标注。 */
  basisReason: z.enum(STOCK_AS_OF_BASIS_REASONS),
  closePeriod: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  closeVersion: z.number().int().positive().nullable(),
  closeSnapshotAt: z.iso.datetime().nullable(),
  recomputeAvailable: z.boolean(),
  isCloseOriginal: z.boolean(),
  /** 有效范围中文摘要（不含内部编码）。 */
  range: z.string().max(500),
  /** P19：来源（查询/已选/批次/等级/实桶/单层/型号候选）；仅范围提示，不参与令牌。 */
  from: z.enum(STOCK_AS_OF_SOURCES).nullable(),
  /** P19：批次/等级/实桶/单层转整款时的范围提示（按整款全部层）；无则不提示。 */
  batchWarning: z.string().nullable(),
  /** P19：精确组合 cells 的命中/无余额/失效分类；未传 cells 为 null。 */
  cellsMeta: z
    .strictObject({
      requested: count,
      matched: count,
      absentCells: z.array(stockCellSchema),
      noBalanceCells: z.array(stockCellSchema),
      /** P20-19（N08）：合法有效但被当前筛选/权限/日期范围/层排除；有余额也不得计入 noBalanceCells。 */
      outOfScopeCells: z.array(stockCellSchema).default([]),
    })
    .nullable(),
  layer: z.enum(STOCK_AS_OF_LAYERS),
  summaryBy: z.enum(STOCK_AS_OF_SUMMARY_BY),
  tab: z.enum(STOCK_AS_OF_TABS),
  summary: z.array(stockAsOfSummaryRowSchema),
  /** 同一版本令牌贯穿查询、汇总、预览与下载；内容或范围变化即失效。 */
  versionToken: z.string(),
  watermark: z.string(),
  /** P6-1：rows 只含当前页；totals/warehouseTotals 始终为全部筛选结果。 */
  rows: z.array(stockAsOfRowSchema),
  total: count,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totals: z.strictObject({
    packages: quantity,
    weightGrams: quantity,
    productCount: count,
  }),
  negativeRows: count,
  warehouseTotals: z.array(stockAsOfWarehouseTotalSchema),
  pending: stockAsOfPendingSchema,
});

/** F-11：截止查询改为严格对象，未知参数一律 422（中文），不再静默丢弃。 */
export const stockAsOfQuerySchema = z.strictObject({
  date: z.iso.date(),
  warehouse: z.string().trim().min(1).max(120).optional(),
  /** P17：仓库多选（编码，逗号/换行分隔或重复参数）。 */
  warehouseCodes: multiValue,
  product: z.string().trim().min(1).max(120).optional(),
  /** P19：精确商品身份多选（`master_products.code`），与模糊 `product` 并存；≤200。 */
  productCodes: multiValue,
  /**
   * P19（T26）：精确「货主+商品」成对条件（型号候选多选应用）；≤200。
   * 与 productCodes/cells/owners/warehouses/layer/basis 等其余条件 AND；SQL 按 (owner_code, product_code) 成对匹配。
   */
  ownerProducts: stockOwnerProductsInputSchema,
  /**
   * P19/P20-24：精确组合（仓库+货主+商品），≤200，全部层；与其它筛选 AND。
   * 仅支持 owner+warehouse+product；携带 layer/batch/grade/pieceWeight 扩展维度 → 422
   * `STOCK_AS_OF_CELLS_INVALID`；未知/不可库存主数据同样 422。
   */
  cells: stockCellsInputSchema,
  ...stockSearchQueryFields,
  /** P19：来源标记（批次/等级/实桶/单层/已选/型号候选），用于范围提示。 */
  from: z.enum(STOCK_AS_OF_SOURCES).optional(),
  /** P17：关键词匹配名称/型号/业务编码片段。 */
  keyword: z.string().trim().min(1).max(120).optional(),
  /** P17：型号多选。 */
  productModel: multiValue,
  ...ownerFilterFields,
  /** P17：货主多选的等价参数（与 owner 合并去重）。 */
  ownerCodes: multiValue,
  layer: z.enum(STOCK_AS_OF_LAYERS).default('all'),
  basis: z.enum(STOCK_AS_OF_BASIS).default('auto'),
  summaryBy: z.enum(STOCK_AS_OF_SUMMARY_BY).default('owner'),
  tab: z.enum(STOCK_AS_OF_TABS).default('result'),
  packagesMin: z.coerce.number().int().min(0).optional(),
  packagesMax: z.coerce.number().int().min(0).optional(),
  weightGramsMin: z.coerce.number().int().min(0).optional(),
  weightGramsMax: z.coerce.number().int().min(0).optional(),
  negativeOnly: flag,
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((value) => STOCK_AS_OF_PAGE_SIZES.includes(value as (typeof STOCK_AS_OF_PAGE_SIZES)[number]))
    .default(STOCK_AS_OF_DEFAULT_PAGE_SIZE),
  sortBy: z.enum(STOCK_AS_OF_SORT_FIELDS).default('warehouseCode'),
  direction: z.enum(['asc', 'desc']).default('asc'),
});
export const stockAsOfExportQuerySchema = stockAsOfQuerySchema.extend({
  format: z.enum(['xlsx', 'csv']).default('xlsx'),
  /** P17（C1）：默认三工作表；legacy 保留旧 8 列单表入口。 */
  layout: z.enum(STOCK_AS_OF_LAYOUTS).default('reconciliation'),
  /**
   * P17（C10）：可选版本令牌。提供时必须是 64 位十六进制（拼错/空串 → 422），
   * 与当前范围/快照不一致返回 409；只有「未提供」才走 legacy 兼容。
   */
  versionToken: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/, '版本令牌格式不正确，请重新查询后再导出')
    .optional(),
});

/** P17：导出预览（只读，不生成文件、不写审计）。 */
export const stockAsOfPreviewSheetSchema = z.strictObject({
  key: z.enum(['reconciliation', 'product', 'warehouse']),
  title: z.string(),
  headers: z.array(z.string()),
  /** 服务端全量分组的样例行（前 5 行；与下载文件同一分组/格式化口径）。 */
  rows: z.array(z.array(z.string())).max(5),
  /** 该工作表的分组总行数（不含合计行）。 */
  rowCount: count,
  /** 合计行（服务端静态值；与下载文件同一行）。 */
  totalRow: z.array(z.string()).nullable(),
});
export type StockAsOfPreviewSheet = z.infer<typeof stockAsOfPreviewSheetSchema>;
export const stockAsOfExportPreviewSchema = z.strictObject({
  layout: z.enum(STOCK_AS_OF_LAYOUTS),
  format: z.enum(['xlsx', 'csv']),
  filename: z.string(),
  rowCount: count,
  ownerCount: count,
  /** F-12：涉及仓库数（与 ownerCount 一起供页头/预览显示「N 家/N 仓」）。 */
  warehouseCount: count,
  productCount: count,
  owners: z.array(
    z.strictObject({
      /** F-02：单家预览/单家下载按稳定 code 选择，名称仅展示。 */
      ownerCode: z.string(),
      ownerName: z.string(),
      rowCount: count,
      packages: quantity,
      weightGrams: quantity,
    }),
  ),
  range: z.string().max(500),
  basis: z.enum(['close_snapshot', 'recalc']),
  basisReason: z.enum(STOCK_AS_OF_BASIS_REASONS),
  closeVersion: z.number().int().positive().nullable(),
  versionToken: z.string(),
  generatedAt: z.iso.datetime({ offset: true }),
  /** P17 规则 15：超过 5 个货主/仓库时预览需提示行数与总数。 */
  bulkNotice: z.string().nullable(),
  /** P19：服务端全量分组的三工作表预览（不依赖前端 200 行；含第 201 行同款）。 */
  previews: z.strictObject({
    reconciliation: stockAsOfPreviewSheetSchema,
    product: stockAsOfPreviewSheetSchema,
    warehouse: stockAsOfPreviewSheetSchema,
  }),
});

export type StockAsOf = z.infer<typeof stockAsOfSchema>;
export type StockAsOfRow = z.infer<typeof stockAsOfRowSchema>;
export type StockAsOfWarehouseTotal = z.infer<typeof stockAsOfWarehouseTotalSchema>;
export type StockAsOfSummaryRow = z.infer<typeof stockAsOfSummaryRowSchema>;
export type StockAsOfExportPreview = z.infer<typeof stockAsOfExportPreviewSchema>;
type StockAsOfOptions = {
  page?: number;
  pageSize?: number;
  sortBy?: (typeof STOCK_AS_OF_SORT_FIELDS)[number];
  direction?: 'asc' | 'desc';
  layer?: (typeof STOCK_AS_OF_LAYERS)[number];
  basis?: (typeof STOCK_AS_OF_BASIS)[number];
  summaryBy?: (typeof STOCK_AS_OF_SUMMARY_BY)[number];
  tab?: (typeof STOCK_AS_OF_TABS)[number];
  negativeOnly?: boolean;
};
export type StockAsOfQuery = Omit<
  z.infer<typeof stockAsOfQuerySchema>,
  'page' | 'pageSize' | 'sortBy' | 'direction' | 'layer' | 'basis' | 'summaryBy' | 'tab' | 'negativeOnly'
> &
  StockAsOfOptions;
export type StockAsOfExportQuery = z.infer<typeof stockAsOfExportQuerySchema>;
/** 服务层入口允许省略分页/排序/视角（测试与内部调用），与 HTTP 解析后的默认值一致。 */
export type StockAsOfQueryInput = StockAsOfQuery;
export type StockAsOfExportQueryInput = StockAsOfQueryInput & {
  format?: 'xlsx' | 'csv';
  layout?: (typeof STOCK_AS_OF_LAYOUTS)[number];
  versionToken?: string;
};
export type StockAsOfPendingInbound = z.infer<typeof stockAsOfPendingInboundSchema>;
export type StockAsOfPendingOutbound = z.infer<typeof stockAsOfPendingOutboundSchema>;
export type StockAsOfLayout = (typeof STOCK_AS_OF_LAYOUTS)[number];

/** P19：截止型号候选（只读）：按截止日/货主/仓库/层/口径返回实际有记录的商品。 */
export const stockAsOfModelOptionsQuerySchema = z.strictObject({
  /** 省略按上海今天；未来日期 422。 */
  date: z.iso.date().optional(),
  ...ownerFilterFields,
  ownerCodes: multiValue,
  warehouse: z.string().trim().min(1).max(120).optional(),
  warehouseCodes: multiValue,
  layer: z.enum(STOCK_AS_OF_LAYERS).default('all'),
  basis: z.enum(STOCK_AS_OF_BASIS).default('auto'),
  keyword: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type StockAsOfModelOptionsQuery = z.infer<typeof stockAsOfModelOptionsQuerySchema>;
export type StockAsOfModelOptionsQueryInput = z.input<typeof stockAsOfModelOptionsQuerySchema>;
export const stockAsOfModelOptionSchema = z.strictObject({
  ownerCode: z.string(),
  ownerName: z.string(),
  /** 精确商品身份（接口/URL 定位用，不在界面展示）。 */
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().max(200).nullable(),
  /** 业务商品编码（受货主字段权限；不可见或未记录为 null）。 */
  externalCode: z.string().max(80).nullable(),
  packages: quantity,
  weightGrams: quantity,
  warehouseCount: count,
  /** 仅出现在待确认单据中（截止日尚未入账）：数量为 0，明确标注。 */
  pendingOnly: z.boolean(),
});
export type StockAsOfModelOption = z.infer<typeof stockAsOfModelOptionSchema>;
export const stockAsOfModelOptionsSchema = z.strictObject({
  date: z.iso.date(),
  layer: z.enum(STOCK_AS_OF_LAYERS),
  basis: z.enum(['close_snapshot', 'recalc']),
  basisReason: z.enum(STOCK_AS_OF_BASIS_REASONS),
  closeVersion: z.number().int().positive().nullable(),
  options: z.array(stockAsOfModelOptionSchema),
  total: count,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type StockAsOfModelOptions = z.infer<typeof stockAsOfModelOptionsSchema>;
