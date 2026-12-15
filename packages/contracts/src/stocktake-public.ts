import { z } from 'zod';
import {
  stocktakeSchema,
  stocktakeLineSchema,
  stocktakePreviewSchema,
  stocktakeInProgressSummarySchema,
  stockNextUnrecordedSchema,
} from './stocktake.ts';
import { discoveryListSchema } from './stocktake-discovery.ts';

export const hiddenStocktakeSchema = stocktakeSchema
  .pick({
    id: true,
    number: true,
    warehouseCode: true,
    warehouseName: true,
    scope: true,
    inventoryLayer: true,
    mode: true,
    revealedAt: true,
    status: true,
    snapshotAt: true,
    revision: true,
    lineCount: true,
    recordedCount: true,
    createdBy: true,
    closedAt: true,
    closeReason: true,
    operationId: true,
    actualPackages: true,
    actualWeightGrams: true,
  })
  .extend({ visibility: z.literal('hidden'), mode: z.literal('blind'), revealedAt: z.null() });
export const visibleStocktakeSchema = stocktakeSchema.extend({ visibility: z.literal('visible') });
export const publicStocktakeSchema = z.discriminatedUnion('visibility', [
  hiddenStocktakeSchema,
  visibleStocktakeSchema,
]);
export const hiddenStocktakeLineSchema = stocktakeLineSchema
  .pick({
    productCode: true,
    discovery: true,
    productName: true,
    actual: true,
    revision: true,
    // P19：重量来源不是账面/差异，盲盘未揭示也返回用户自己的来源标记供重开抽屉判断。
    weightSource: true,
  })
  .extend({ visibility: z.literal('hidden') });
export const visibleStocktakeLineSchema = stocktakeLineSchema.extend({ visibility: z.literal('visible') });
export const publicStocktakeLineSchema = z.discriminatedUnion('visibility', [
  hiddenStocktakeLineSchema,
  visibleStocktakeLineSchema,
]);
export const publicStocktakeListSchema = z.object({
  items: z.array(publicStocktakeSchema),
  /** 计数失败时省略（总数未知），保留本页并允许重试。 */
  total: z.number().int().optional(),
  countStatus: z.enum(['ok', 'unavailable']).default('ok'),
  inProgressSummary: stocktakeInProgressSummarySchema,
});
export const publicStocktakeLinesSchema = z.object({
  items: z.array(publicStocktakeLineSchema),
  total: z.number().int(),
  filteredTotal: z.number().int(),
  /** P19：整单下一未盘定位；盲盘未揭示也只含身份/顺序/数量，不含账面与差异。 */
  nextUnrecorded: stockNextUnrecordedSchema.nullable(),
});
export const publicStocktakePreviewSchema = stocktakePreviewSchema.extend({ stocktake: visibleStocktakeSchema });
export const publicStocktakeDetailSchema = z.discriminatedUnion('visibility', [
  hiddenStocktakeSchema.extend({ discoveries: discoveryListSchema }),
  visibleStocktakeSchema.extend({ discoveries: discoveryListSchema }),
]);
export const revealStocktakeSchema = z.strictObject({ expectedRevision: z.number().int().nonnegative() });
export const stocktakeExportQuerySchema = z.strictObject({ kind: z.enum(['blank', 'result']).default('result') });
export const STOCKTAKE_EXPORT_PAGE_SIZE = 200;
export type PublicStocktake = z.infer<typeof publicStocktakeSchema>;
export type PublicStocktakeLine = z.infer<typeof publicStocktakeLineSchema>;
export type PublicStocktakePreview = z.infer<typeof publicStocktakePreviewSchema>;
