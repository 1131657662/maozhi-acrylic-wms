import { z } from 'zod';
import { inventoryScopeFields, validInventoryScope } from './inventory-scope.ts';
import { WEB_LIST_DEFAULT_PAGE_SIZE, WEB_LIST_PAGE_SIZES } from './list-display.ts';
import { inboundBillTypeSchema, outboundBillTypeSchema } from './document-types.ts';
import { reportDimensionFields } from './report-interactions.ts';
import { ownerFilterFields } from './owner-filter.ts';
import { webStockListSchema, webStockRowSchema, webStockSummarySchema } from './web-list.ts';

export const webListKindSchema = z.enum(['inbound', 'outbound', 'stock', 'audit']);
export type WebListKind = z.infer<typeof webListKindSchema>;
const text = z.string().trim().max(200).default('');
const paging = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((value) => WEB_LIST_PAGE_SIZES.includes(value as (typeof WEB_LIST_PAGE_SIZES)[number]))
    .default(WEB_LIST_DEFAULT_PAGE_SIZE),
  direction: z.enum(['asc', 'desc']).default('desc'),
};
const dates = {
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
};
const status = { status: z.string().max(32).optional(), statusMissing: z.literal('true').optional() };
const productCodes = z.preprocess(
  (value) => {
    const values = Array.isArray(value) ? value : [value];
    const codes = values.flatMap((entry) => (typeof entry === 'string' ? entry.split(',') : []));
    const normalized = [...new Set(codes.map((code) => code.trim()).filter(Boolean))];
    return normalized.length ? normalized : undefined;
  },
  z.array(z.string().min(1).max(80)).max(100).optional(),
);
const productReverse = { productCodes, productMode: z.enum(['any', 'all']).default('any') };
/** P17：逗号/换行分隔的多项输入；去重、trim，最多 1000 项由服务端再按 200 上限判定错误码。 */
const multiValue = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    const values = Array.isArray(value) ? value : [value];
    const items = values.flatMap((entry) => (typeof entry === 'string' ? entry.split(/[,\n]/) : []));
    const normalized = [...new Set(items.map((item) => item.trim()).filter(Boolean))];
    return normalized.length ? normalized : undefined;
  },
  z.array(z.string().trim().min(1).max(200)).max(1000).optional(),
);
/** P17 布尔开关：只接受 1/true 与 0/false，其余值 422，避免静默忽略筛选条件。 */
const flag = z.preprocess(
  (value) => (value === '1' || value === 'true' ? true : value === '0' || value === 'false' ? false : value),
  z.boolean().optional(),
);
const shanghaiDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期需为北京时间 YYYY-MM-DD');
const grams = z.coerce.number().int().min(0).optional();
function validRange(value: { from?: string; to?: string; status?: string; statusMissing?: string }): boolean {
  return (
    !(value.from && value.to && Date.parse(value.from) > Date.parse(value.to)) &&
    !(value.status !== undefined && value.statusMissing)
  );
}
export const webInboundQuerySchema = z
  .strictObject({
    ...paging,
    ...dates,
    ...status,
    ...productReverse,
    ...ownerFilterFields,
    keyword: text,
    supplier: text,
    deliveryNo: text,
    vehicleNo: text,
    createdBy: text,
    quickStatus: z.enum(['pending', 'confirmed', 'voided', 'cancelled']).optional(),
    warehouse: text,
    postingState: z.enum(['legacy', 'pending', 'confirmed', 'reversed', 'voided']).optional(),
    /** P5-0：工作台待确认入库只含非历史来源单（source_id IS NULL）。 */
    history: z.enum(['live', 'all']).default('all'),
    billType: inboundBillTypeSchema.optional(),
    sortBy: z
      .enum([
        'createdAt',
        'receiptNo',
        'ownerName',
        'warehouseName',
        'status',
        'postingState',
        'packages',
        'weightGrams',
      ])
      .default('createdAt'),
  })
  .refine(validRange, '时间范围或状态条件冲突');
export const webOutboundQuerySchema = z
  .strictObject({
    ...paging,
    ...dates,
    ...status,
    ...productReverse,
    billType: outboundBillTypeSchema.optional(),
    ...ownerFilterFields,
    keyword: text,
    customer: text,
    quickStatus: z
      .enum(['pending', 'open', 'partially_shipped', 'confirmed', 'short_closed', 'voided', 'cancelled'])
      .optional(),
    /** 已扫码超时入口：配合 quickStatus=pending，与工作台 stale 计数同口径。 */
    stale: z.literal('true').optional(),
    createdBy: text,
    warehouse: text,
    vehicle: text,
    sortBy: z
      .enum([
        'createdAt',
        'orderNo',
        'customerName',
        'warehouseName',
        'vehicleNo',
        'status',
        'plannedPackages',
        'plannedWeightGrams',
        'actualPackages',
        'actualWeightGrams',
      ])
      .default('createdAt'),
  })
  .refine(validRange, '时间范围或状态条件冲突');
export const webStockQuerySchema = z
  .strictObject({
    ...paging,
    ...inventoryScopeFields,
    ...reportDimensionFields,
    ...ownerFilterFields,
    product: text,
    warehouse: text,
    /** P3-3b2b-2 / P5-3：all=全部层合并（默认），aggregate=仅聚合层，bucket=仅实桶层。 */
    layer: z.enum(['all', 'aggregate', 'bucket']).default('all'),
    sortBy: z.enum(['warehouseCode', 'productCode', 'productName', 'packages', 'weightGrams']).default('warehouseCode'),
    /**
     * P17（§5.2）组合查询兼容扩展：只增不改，旧参数与旧排序/分页/导出语义不变。
     * `view` 只改变展示分组，不改变底层计算粒度；`split` 仅单货主 + 单商品时允许。
     */
    view: z.enum(['rows', 'by-product', 'by-warehouse']).default('rows'),
    split: z.enum(['batch', 'grade', 'bucket']).optional(),
    productModel: multiValue,
    externalCode: z.string().trim().max(80).default(''),
    keyword: z.string().trim().max(80).default(''),
    batchNo: z.string().trim().max(64).default(''),
    grade: z.string().trim().max(32).default(''),
    hasPending: flag,
    zeroStock: flag,
    negativeStock: flag,
    planGap: flag,
    packagesMin: z.coerce.number().int().min(0).optional(),
    packagesMax: z.coerce.number().int().min(0).optional(),
    weightGramsMin: grams,
    weightGramsMax: grams,
    agingBucket: z.enum(['0-30', '31-60', '61-90', '91-180', 'over180']).optional(),
    hasUnaging: flag,
    lastMovementFrom: shanghaiDay.optional(),
    lastMovementTo: shanghaiDay.optional(),
    productList: multiValue,
    listMode: z.enum(['match', 'exclude']).default('match'),
    exact: z.preprocess(
      (value) => (value === '1' || value === 'true' ? true : value === '0' || value === 'false' ? false : value),
      z.boolean().default(false),
    ),
  })
  .refine(validInventoryScope, 'source与scope必须且只能提供一个');

/**
 * P17（STOCK_GROUP_V2_SPEC §5.2）库存查询结果契约：
 * 在 P6-1 基础行/摘要/列表上**只增不改**——行增加业务编码、批次/等级/实桶分行字段与跨仓缺口；
 * 摘要增加缺口行数与覆盖货主/仓库数；列表增加 `view`/`split` 标识。
 * 基础 schema 仍在 `web-list.ts`（入库/出库/审计共用），这里只做库存查询的增量扩展。
 */
const gapQuantity = z.strictObject({
  packages: z.number().int().safe().nonnegative(),
  weightGrams: z.number().int().safe().nonnegative(),
});
export const webStockQueryRowSchema = webStockRowSchema.extend({
  /** 业务商品编码 = master_products.external_code；缺失 null，前端显示「未记录」。 */
  externalCode: z.string().max(80).nullable().optional(),
  /** `split=batch|grade|bucket` 分行字段；非分行行不返回。 */
  batchNo: z.string().max(64).nullable().optional(),
  grade: z.string().max(32).nullable().optional(),
  pieceWeightGrams: z.number().int().safe().positive().optional(),
  /** 按商品汇总视图：覆盖仓库数与其中有缺口的仓库数。 */
  warehouseCount: z.number().int().safe().nonnegative().optional(),
  gapWarehouseCount: z.number().int().safe().nonnegative().optional(),
  /** 按仓库汇总视图：商品数与其中有缺口的商品数。 */
  productCount: z.number().int().safe().nonnegative().optional(),
  gapProductCount: z.number().int().safe().nonnegative().optional(),
  /** 行级计划缺口：待发超过在库的部分按包/吨分别判断，不跨仓抵销、不用于调账。 */
  hasGap: z.boolean().optional(),
  gap: gapQuantity.optional(),
});
export const webStockQuerySummarySchema = webStockSummarySchema.extend({
  /** 有缺口的库存格行数（不是净额）。 */
  gapRows: z.number().int().safe().nonnegative(),
  gap: gapQuantity,
  ownerCount: z.number().int().safe().nonnegative(),
  warehouseCount: z.number().int().safe().nonnegative(),
});
export const webStockQueryListSchema = webStockListSchema.extend({
  /** 明细/按商品汇总/按仓库汇总；分组不改变账面数量与计算粒度。 */
  view: z.enum(['rows', 'by-product', 'by-warehouse']),
  /** 批次/等级/实桶分行；仅单货主 + 单商品时允许，否则 422 STOCK_SPLIT_SCOPE_INVALID。 */
  split: z.enum(['batch', 'grade', 'bucket']).nullable(),
  items: z.array(webStockQueryRowSchema),
  summary: webStockQuerySummarySchema,
});
export type WebStockQueryRow = z.infer<typeof webStockQueryRowSchema>;
export type WebStockQuerySummary = z.infer<typeof webStockQuerySummarySchema>;
export type WebStockQueryList = z.infer<typeof webStockQueryListSchema>;
export const webAuditQuerySchema = z
  .strictObject({
    ...paging,
    ...dates,
    action: text,
    target: text,
    keyword: text,
    channel: z.enum(['web', 'pda', 'miniapp', 'missing']).optional(),
    result: z.enum(['success', 'failed', 'cancelled', 'unknown', 'missing']).optional(),
    dangerous: z.enum(['true', 'false']).optional(),
    sortBy: z.enum(['createdAt', 'id', 'action', 'targetId', 'objectLabel', 'actor']).default('createdAt'),
  })
  .refine(validRange, '开始时间不能晚于结束时间');
export const webStatusOptionsSchema = z.array(z.string().nullable());
export type WebInboundQuery = z.infer<typeof webInboundQuerySchema>;
export type WebOutboundQuery = z.infer<typeof webOutboundQuerySchema>;
export type WebStockQuery = z.infer<typeof webStockQuerySchema>;
export type WebAuditQuery = z.infer<typeof webAuditQuerySchema>;
