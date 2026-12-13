import { z } from 'zod';

/**
 * P6-1 库存概览：单次只读请求返回同一快照下的 KPI、每仓汇总、最近变动与提示。
 * 所有数量均由服务端在同一事务/快照内读取，页面不得重算合计。
 *
 * P17（STOCK_GROUP_V2_SPEC §5.3）兼容扩展：保留旧字段，新增货主视角 `owners`、
 * 构成 `composition`、上月末对账 `lastMonthReconciliation`、跨仓缺口 `gapSummary`；
 * 缺口按仓库×货主×商品格判断，汇总只提示「N 仓有缺口」，不用净额跨仓抵销。
 */
const quantity = z.strictObject({ packages: z.number().int().safe(), weightGrams: z.number().int().safe() });
const count = z.number().int().safe().nonnegative();
const grams = z.number().int().safe().nonnegative();
/** 缺口数量恒为非负：只表示「计划缺口」大小，参与净额仍由 available 表达。 */
const gapQuantity = z.strictObject({ packages: count, weightGrams: grams });
export const stockAgingBucketsSchema = z.strictObject({
  buckets: z.tuple([grams, grams, grams, grams, grams]),
  unagingGrams: z.number().int().safe(),
});
export const stockOverviewTopProductSchema = z.strictObject({
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  packages: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
});
/** 仓库卡：P17 增 `gap`/`gapProductCount`（本仓有缺口的商品格数与缺口量，不跨仓抵销）。 */
export const stockOverviewWarehouseSchema = z.strictObject({
  warehouseCode: z.string(),
  warehouseName: z.string(),
  active: z.boolean(),
  packages: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
  productCount: count,
  ownerCount: count,
  pending: quantity,
  available: quantity,
  aging: stockAgingBucketsSchema,
  topProducts: z.array(stockOverviewTopProductSchema).max(2),
  gap: gapQuantity,
  gapProductCount: count,
});
/** 货主视角卡（P17）：字段与仓库卡对齐，`warehouseCount` 替换 `ownerCount`。 */
export const stockOverviewOwnerSchema = z.strictObject({
  ownerCode: z.string(),
  ownerName: z.string(),
  active: z.boolean(),
  packages: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
  productCount: count,
  warehouseCount: count,
  pending: quantity,
  available: quantity,
  aging: stockAgingBucketsSchema,
  topProducts: z.array(stockOverviewTopProductSchema).max(2),
  gap: gapQuantity,
  gapProductCount: count,
});
export const stockOverviewMovementSchema = z.strictObject({
  id: z.string(),
  createdAt: z.iso.datetime(),
  type: z.string().nullable(),
  inventoryLayer: z.enum(['aggregate', 'bucket']),
  warehouseName: z.string().nullable(),
  productName: z.string().nullable(),
  productModel: z.string().nullable(),
  packagesDelta: z.number().int().safe(),
  weightGramsDelta: z.number().int().safe(),
  piecesDelta: z.number().int().safe().optional(),
  pieceWeightGrams: z.number().int().safe().optional(),
  evidenceHref: z.string().startsWith('/stock/journal?'),
});
/** 构成 Top 5：占比由服务端按千分比给出，前端不得重算。 */
export const stockOverviewCompositionItemSchema = z.strictObject({
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  packages: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
  sharePermille: z.number().int().min(0).max(1000),
});
/** 上月末对账摘要：口径明确标注关账快照或按已入账流水重算，不称「关账原件」。 */
export const stockOverviewReconciliationSchema = z.strictObject({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  packages: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
  difference: quantity,
  basis: z.enum(['close_snapshot', 'recalc']),
  closeVersion: z.number().int().positive().nullable(),
});
/** 跨仓缺口汇总：仓库数/商品格数/包/吨；`warehouses` 只列有缺口的仓库。 */
export const stockOverviewGapSummarySchema = z.strictObject({
  warehouseCount: count,
  productCount: count,
  cellCount: count,
  packages: count,
  weightGrams: grams,
  warehouses: z.array(
    z.strictObject({
      warehouseCode: z.string(),
      warehouseName: z.string(),
      productCount: count,
      packages: count,
      weightGrams: grams,
    }),
  ),
});
export const stockOverviewSchema = z.strictObject({
  source: z.literal('inventory'),
  asOf: z.iso.datetime(),
  watermark: z.string().regex(/^[a-f0-9]{64}$/),
  /** P17：当前视角；旧客户端不传时为 owner。 */
  view: z.enum(['owner', 'warehouse']),
  totals: z.strictObject({
    onHand: quantity,
    pending: quantity,
    available: quantity,
    productCount: count,
    warehouseCount: count,
    ownerCount: count,
    pendingDocumentCount: count,
  }),
  aging: stockAgingBucketsSchema,
  warehouses: z.array(stockOverviewWarehouseSchema),
  owners: z.array(stockOverviewOwnerSchema),
  composition: z.array(stockOverviewCompositionItemSchema).max(5),
  lastMonthReconciliation: stockOverviewReconciliationSchema,
  gapSummary: stockOverviewGapSummarySchema,
  recentMovements: z.array(stockOverviewMovementSchema).max(6),
  alerts: z.strictObject({
    negativeRows: count,
    planGapRows: count,
    pendingInboundCount: count,
    pendingOutboundCount: count,
    /** P17：有缺口的仓库数（与 gapSummary.warehouseCount 一致）。 */
    gapWarehouseCount: count,
  }),
});
/** P17：`view` 决定页面默认展示货主卡还是仓库卡；其余查询参数仍严格 422。 */
export const stockOverviewQuerySchema = z.strictObject({
  view: z.enum(['owner', 'warehouse']).default('owner'),
});
export type StockOverview = z.infer<typeof stockOverviewSchema>;
export type StockOverviewWarehouse = z.infer<typeof stockOverviewWarehouseSchema>;
export type StockOverviewOwner = z.infer<typeof stockOverviewOwnerSchema>;
export type StockOverviewCompositionItem = z.infer<typeof stockOverviewCompositionItemSchema>;
export type StockOverviewReconciliation = z.infer<typeof stockOverviewReconciliationSchema>;
export type StockOverviewGapSummary = z.infer<typeof stockOverviewGapSummarySchema>;
export type StockOverviewMovement = z.infer<typeof stockOverviewMovementSchema>;
