import { z } from 'zod';
import { inventoryScopeFields, validInventoryScope } from './inventory-scope.ts';
import { WEB_LIST_DEFAULT_PAGE_SIZE, WEB_LIST_PAGE_SIZES } from './list-display.ts';
import { inboundBillTypeSchema, outboundBillTypeSchema } from './document-types.ts';
import { reportDimensionFields } from './report-interactions.ts';
import { ownerFilterFields } from './owner-filter.ts';
import { webStockQuantitySchema, webStockListSchema, webStockRowSchema, webStockSummarySchema } from './web-list.ts';
import { stockCellsInputSchema, stockSearchQueryFields } from './stock-as-of.ts';
import { auditCategorySchema } from './audit.ts';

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
const multiValueWithMax = (max: number) =>
  z.preprocess(
    (value) => {
      if (value === undefined) return undefined;
      const values = Array.isArray(value) ? value : [value];
      const items = values.flatMap((entry) => (typeof entry === 'string' ? entry.split(/[,\n]/) : []));
      const normalized = [...new Set(items.map((item) => item.trim()).filter(Boolean))];
      return normalized.length ? normalized : undefined;
    },
    z.array(z.string().trim().min(1).max(200)).max(max).optional(),
  );
const multiValue = multiValueWithMax(1000);
/** P17-T2b：品类/包装特征/包装颜色/单位多值筛选；逗号/换行分隔、trim、去重，最多 50 项。 */
const multiValue50 = multiValueWithMax(50);
/** P17 布尔开关：只接受 1/true 与 0/false，其余值 422，避免静默忽略筛选条件。 */
const flag = z.preprocess(
  (value) => (value === '1' || value === 'true' ? true : value === '0' || value === 'false' ? false : value),
  z.boolean().optional(),
);
const shanghaiDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期需为北京时间 YYYY-MM-DD');
const grams = z.coerce.number().int().min(0).optional();
const count = z.number().int().safe().nonnegative();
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
    /** UIC-3：入库单号独立包含匹配（仅 receipt_no，不匹配柜号）；UI 新查询不再生成 keyword。 */
    documentNo: text,
    supplier: text,
    deliveryNo: text,
    vehicleNo: text,
    /** P21：入库柜号（表头，包含匹配）。 */
    containerNo: text,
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
    /** UIC-3：出库单号独立包含匹配（仅 order_no，不匹配计划/趟次柜号）；UI 新查询不再生成 keyword。 */
    documentNo: text,
    customer: text,
    quickStatus: z
      .enum(['pending', 'open', 'partially_shipped', 'confirmed', 'short_closed', 'voided', 'cancelled'])
      .optional(),
    /** 已扫码超时入口：配合 quickStatus=pending，与工作台 stale 计数同口径。 */
    stale: z.literal('true').optional(),
    createdBy: text,
    warehouse: text,
    vehicle: text,
    /** P21：出库柜号筛选（计划柜号 OR 任意趟次，包含匹配；旧库仅计划柜号）。 */
    containerNo: text,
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
    /** `batch-grade`：按批号 + 等级分行（不含具体件重）；与 batch/grade/bucket 互斥。 */
    split: z.enum(['batch', 'grade', 'bucket', 'batch-grade']).optional(),
    /**
     * P19：精确组合（仓库+货主+商品，≤200）；与其它筛选 AND，格式/超限 422 STOCK_CELLS_INVALID。
     * 传入时响应带 `selection`（requested/matched/missing/zeroStockCount），零库存行按有效结果返回。
     */
    cells: stockCellsInputSchema,
    /** P19：综合搜索（与旧 keyword/fragments 语义独立、并存）；字段/归一化规则与截止共用。 */
    ...stockSearchQueryFields,
    productModel: multiValue,
    externalCode: z.string().trim().max(80).default(''),
    keyword: z.string().trim().max(80).default(''),
    /**
     * P17（规则 06）：空格分隔的「乱序片段」，最多 8 段（每段 1–40 字符）。
     * 每段都必须在商品名称/型号/业务编码任一中出现（段间 AND、与 keyword 也 AND）。
     * 语义校验（数量/长度）在服务层抛 422 STOCK_QUERY_INVALID。
     */
    fragments: z.string().trim().max(500).default(''),
    batchNo: z.string().trim().max(64).default(''),
    grade: z.string().trim().max(32).default(''),
    hasPending: flag,
    zeroStock: flag,
    negativeStock: flag,
    planGap: flag,
    /** P17-T2b：仅看有库存（包数 > 0 或重量 > 0）；与零/负库存等条件按 AND 组合。 */
    hasStock: flag,
    /** P17-T2b 商品属性筛选：品类多值（精确匹配 master_product_categories.code）。 */
    categoryCodes: multiValue50,
    /** P17-T2b 商品属性筛选：包装特征多值（精确匹配库存行 packaging_trait）。 */
    packagingTraits: multiValue50,
    /** P17-T2b 商品属性筛选：包装颜色多值（精确匹配 master_products.package_color）。 */
    packageColors: multiValue50,
    /** P17-T2b 商品属性筛选：单位多值（精确匹配 master_products.unit）。 */
    units: multiValue50,
    /**
     * P17-T2b 商品属性筛选：JSON 对象，键为货主能力档案中 searchable=true 的商品自定义字段，
     * 值为精确匹配文本；最多 5 个字段。结构校验在服务端，未知/不可搜索字段 422。
     */
    attributes: z.string().trim().max(4000).optional(),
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
    /**
     * F-01：多选商品编码（精确匹配，逗号/换行分隔，≤200 项；上限在服务层判定）。
     * 与 `productList` 的区别：这里只比对商品编码，不扩展到名称/型号/业务编码。
     * `productMode` 保留入库/出库语义（any=任一编码），库存行是单商品行，any/all 等价（仅兼容参数）。
     */
    productCodes: multiValue,
    productMode: z.enum(['any', 'all']).default('any'),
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
  /**
   * P19：按有效货主字段能力（visible）裁剪后的商品属性；字段关闭时返回 null 或不返回。
   * 分组行/分行行同样按所在商品回填。
   */
  categoryCode: z.string().max(80).nullable().optional(),
  categoryName: z.string().max(120).nullable().optional(),
  packageType: z.string().max(100).nullable().optional(),
  packageColor: z.string().max(100).nullable().optional(),
  strapColor: z.string().max(100).nullable().optional(),
  unit: z.string().max(16).nullable().optional(),
  /** P19：商品动态属性值（键为自定义字段键，不含 cf: 前缀）；按有效可见字段裁剪。 */
  customFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  /** P19：分行行所在层；聚合层无批次行归入「未记录/未分批」单独成组，不与桶行混合。 */
  inventoryLayer: z.enum(['aggregate', 'bucket']).optional(),
  /** `split=batch|grade|bucket` 分行字段；非分行行不返回。 */
  batchNo: z.string().max(64).nullable().optional(),
  grade: z.string().max(32).nullable().optional(),
  pieceWeightGrams: z.number().int().safe().positive().optional(),
  /**
   * P20（S03）：待发/可发未知（未按批分配、只选部分桶/层等）。旧数值字段保留兼容，
   * 但 T3 必须优先判 `pendingUnknown`/`availableUnknown`，不得把旧占位值当作已知。
   */
  pendingUnknown: z.literal(true).optional(),
  availableUnknown: z.literal(true).optional(),
  /** P20（S01/S09/N03）：底层库存身份稳定键（层 + 仓/货主/商品 + 批号/等级/件重 + 来源维度）。 */
  identityKey: z.string().optional(),
  /** 按商品汇总视图：覆盖仓库数与其中有缺口的仓库数。 */
  warehouseCount: z.number().int().safe().nonnegative().optional(),
  gapWarehouseCount: z.number().int().safe().nonnegative().optional(),
  /** 按仓库汇总视图：商品数与其中有缺口的商品数。 */
  productCount: z.number().int().safe().nonnegative().optional(),
  gapProductCount: z.number().int().safe().nonnegative().optional(),
  /** 行级计划缺口：待发超过在库的部分按包/吨分别判断，不跨仓抵销、不用于调账。 */
  hasGap: z.boolean().optional(),
  gap: gapQuantity.optional(),
  /**
   * F-10：该行待发/可发没有按批分配（分行/未分配待发）。
   * 导出据此写「未按批分配」而不是 0，避免把未知当成零。
   */
  pendingAllocation: z.enum(['unallocated']).optional(),
});
export const webStockQuerySummarySchema = webStockSummarySchema.extend({
  /** 有缺口的库存格行数（不是净额）。 */
  gapRows: z.number().int().safe().nonnegative(),
  gap: gapQuantity,
  ownerCount: z.number().int().safe().nonnegative(),
  warehouseCount: z.number().int().safe().nonnegative(),
  /** P20（S03）：摘要含未知待发/可发（精确桶选择等未分配待发）时标记；旧数值仍保留兼容。 */
  pendingUnknown: z.literal(true).optional(),
  availableUnknown: z.literal(true).optional(),
});
/** P20-18（N07）：精确选择 `cells` 的命中/缺失/筛选外/零库存分类（缺失与筛选外为内部定位键）。 */
export const stockSelectionSchema = z.strictObject({
  requested: z.number().int().safe().nonnegative(),
  matched: z.number().int().safe().nonnegative(),
  /** P20-18：合法有权但当前库存数据集不存在（无当前库存/已失效）。 */
  missing: z.array(z.string()),
  /** P20-18：合法有效但被当前筛选或读权限排除；不得计为 missing/零库存/失效。 */
  outOfScope: z.array(z.string()).default([]),
  zeroStockCount: z.number().int().safe().nonnegative(),
});
export type StockSelection = z.infer<typeof stockSelectionSchema>;
export const webStockQueryListSchema = webStockListSchema.extend({
  /** 明细/按商品汇总/按仓库汇总；分组不改变账面数量与计算粒度。 */
  view: z.enum(['rows', 'by-product', 'by-warehouse']),
  /** 批次/等级/实桶分行；P19 起支持任意货主/商品范围（多货主不可在聚合层分行）。 */
  split: z.enum(['batch', 'grade', 'bucket', 'batch-grade']).nullable(),
  /** P20（N09）：回显当前层，客户图/selected/list 保留层条件。 */
  layer: z.enum(['all', 'aggregate', 'bucket']).default('all'),
  /** P20-18：传 `cells` 时的精确选择命中/缺失/筛选外/零库存分类（缺失/筛选外均为内部定位键）。 */
  selection: stockSelectionSchema.optional(),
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
    /** P22：业务操作 / 账号与安全 / 配置变更；不传=全部（服务端按动作注册表完整范围过滤，不读 raw JSON）。 */
    category: auditCategorySchema.optional(),
    /** P22：操作人；trim 后精确匹配审计 actor（空忽略）；上限沿用文本参数 200。 */
    actor: text,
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

/**
 * P19 客户图只读数据接口（`GET /api/v1/web/stock/customer-image`）：
 * 单货主、全量分组行（不分页/不 200 截断）、字段集按有效货主能力 visible && exportable 裁剪；
 * 复用库存查询谓词/余额/分行逻辑，只在浏览器 Canvas 端出图，不生成图片文件。
 */
export const WEB_STOCK_IMAGE_SPLITS = ['product', 'warehouse', 'batch', 'grade', 'batch-grade', 'pieceWeight'] as const;
export const WEB_STOCK_IMAGE_BASES = ['onHand', 'available'] as const;
export type WebStockImageSplit = (typeof WEB_STOCK_IMAGE_SPLITS)[number];
export type WebStockImageBasis = (typeof WEB_STOCK_IMAGE_BASES)[number];
export const webStockImageQuerySchema = z.strictObject({
  /** 客户图一次只输出一个货主。 */
  owner: z.string().trim().min(1).max(80),
  warehouseCodes: multiValue,
  productCodes: multiValue,
  cells: stockCellsInputSchema,
  /** all=聚合层+实桶合计；aggregate=仅聚合层；bucket=仅实桶层。 */
  layer: z.enum(['all', 'aggregate', 'bucket']).default('all'),
  /** 图片分行：按商品汇总/分仓/批号/等级/批号+等级/逐桶（件重）。 */
  split: z.enum(WEB_STOCK_IMAGE_SPLITS).default('product'),
  /** 数量口径：在库或可发（按批号/等级/逐桶无可发分配依据时 available=null 并标 unallocated）。 */
  stockBasis: z.enum(WEB_STOCK_IMAGE_BASES).default('onHand'),
  /**
   * 字段集：允许 externalCode / categoryCode / packageType / packageColor / strapColor / unit /
   * `cf:<key>`；品名/型号固定。关闭（或非 visible && exportable）字段显式请求返回 422。
   */
  fields: multiValue50,
  /**
   * P19：与库存列表同一套生效条件（客户图与列表/分仓/导出同口径）。
   * 全部可选；与 cells/productCodes/warehouseCodes 按 AND 组合。
   */
  productModel: multiValue,
  keyword: z.string().trim().max(80).optional(),
  /** 空格分隔乱序片段（旧参数语义不变）。 */
  fragments: z.string().trim().max(500).optional(),
  batchNo: z.string().trim().max(64).optional(),
  grade: z.string().trim().max(32).optional(),
  ...stockSearchQueryFields,
  productList: multiValue,
  listMode: z.enum(['match', 'exclude']).optional(),
  categoryCodes: multiValue50,
  packagingTraits: multiValue50,
  packageColors: multiValue50,
  units: multiValue50,
  attributes: z.string().trim().max(4000).optional(),
  packagesMin: z.coerce.number().int().min(0).optional(),
  packagesMax: z.coerce.number().int().min(0).optional(),
  weightGramsMin: z.coerce.number().int().min(0).optional(),
  weightGramsMax: z.coerce.number().int().min(0).optional(),
  zeroStock: flag,
  negativeStock: flag,
  hasStock: flag,
  exact: flag,
});
export type WebStockImageQuery = z.infer<typeof webStockImageQuerySchema>;
export const webStockImageRowSchema = z.strictObject({
  ownerCode: z.string(),
  ownerName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().max(200).nullable(),
  warehouseCode: z.string().nullable(),
  warehouseName: z.string().nullable(),
  batchNo: z.string().max(64).nullable(),
  grade: z.string().max(32).nullable(),
  pieceWeightGrams: z.number().int().safe().positive().nullable(),
  inventoryLayer: z.enum(['aggregate', 'bucket']).nullable(),
  /** 展示数量（= onHand 与 stockBasis 对应口径；由服务端权威计算）。 */
  packages: z.number().int().safe(),
  weightGrams: z.number().int().safe(),
  onHand: webStockQuantitySchema,
  pending: webStockQuantitySchema.nullable(),
  available: webStockQuantitySchema.nullable(),
  pendingAllocation: z.enum(['unallocated']).optional(),
  pendingUnknown: z.literal(true).optional(),
  zeroStock: z.boolean(),
  hasGap: z.boolean(),
  /** P20（S02）：本行按仓×品格保留的计划缺口（不跨仓抵销）；聚合行取各格缺口之和。 */
  gap: gapQuantity.optional(),
  gapWarehouseCount: z.number().int().safe().nonnegative().optional(),
  /** P20（S01/S09/N03）：底层身份稳定键。 */
  identityKey: z.string().optional(),
  /** 业务字段值（键为字段键；categoryCode 值为品类名称，按展示口径）。 */
  fields: z.record(z.string(), z.string().nullable()),
});
export type WebStockImageRow = z.infer<typeof webStockImageRowSchema>;
export const webStockImageResultSchema = z.strictObject({
  asOf: z.iso.datetime(),
  watermark: z.string().regex(/^[a-f0-9]{64}$/),
  owner: z.strictObject({ ownerCode: z.string(), ownerName: z.string() }),
  layer: z.enum(['all', 'aggregate', 'bucket']),
  split: z.enum(WEB_STOCK_IMAGE_SPLITS),
  stockBasis: z.enum(WEB_STOCK_IMAGE_BASES),
  /** 实际返回的字段键（已按有效权限裁剪）。 */
  fields: z.array(z.string()),
  rowCount: z.number().int().safe().nonnegative(),
  total: z.number().int().safe().nonnegative(),
  /** 客户图取全量分组行，不截断（显式 false，避免 200 行误读）。 */
  truncated: z.literal(false),
  /** 批次/等级/逐桶按可发出图无可发分配依据时的中文提示；否则 null。 */
  batchWarning: z.string().nullable(),
  /** P20（S02）：任一仓×品格存在计划缺口即为 true；不因跨仓净额抵销而变 false。 */
  hasGap: z.boolean(),
  gap: z.strictObject({
    hasGap: z.boolean(),
    warehouseCount: count,
    cellCount: count,
    packages: count,
    weightGrams: count,
  }),
  /** P20（S02）：`stockBasis=available` 且存在任一仓×品格缺口时必须拦截“可发”客户图。 */
  blocked: z.boolean(),
  blockReason: z.string().nullable(),
  /** P20（N09）：传 `cells` 时的精确选择命中/缺失/筛选外/零库存分类。 */
  selection: stockSelectionSchema.optional(),
  rows: z.array(webStockImageRowSchema),
});
export type WebStockImageResult = z.infer<typeof webStockImageResultSchema>;
