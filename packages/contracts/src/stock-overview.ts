import { z } from 'zod';

/**
 * P6-1 库存概览：单次只读请求返回同一快照下的 KPI、每仓汇总、最近变动与提示。
 * 所有数量均由服务端在同一事务/快照内读取，页面不得重算合计。
 */
const quantity = z.strictObject({ packages: z.number().int().safe(), weightGrams: z.number().int().safe() });
const count = z.number().int().safe().nonnegative();
const grams = z.number().int().safe().nonnegative();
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
  evidenceHref: z.string().startsWith('/reports/stock-ledger?'),
});
export const stockOverviewSchema = z.strictObject({
  source: z.literal('inventory'),
  asOf: z.iso.datetime(),
  watermark: z.string().regex(/^[a-f0-9]{64}$/),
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
  recentMovements: z.array(stockOverviewMovementSchema).max(6),
  alerts: z.strictObject({
    negativeRows: count,
    planGapRows: count,
    pendingInboundCount: count,
    pendingOutboundCount: count,
  }),
});
/** P6-1 概览没有查询参数；严格 schema 让未知参数直接 422。 */
export const stockOverviewQuerySchema = z.strictObject({});
export type StockOverview = z.infer<typeof stockOverviewSchema>;
export type StockOverviewWarehouse = z.infer<typeof stockOverviewWarehouseSchema>;
export type StockOverviewMovement = z.infer<typeof stockOverviewMovementSchema>;
