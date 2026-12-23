import { z } from 'zod';
import { ownerFilterFields } from './owner-filter.ts';
import { reportKpiSchema } from './report-envelope.ts';
import { reportWatermarksSchema } from './report-view.ts';
import { reportDimensionFields } from './report-interactions.ts';
import { reportDateRangeIssue } from './report-query.ts';

export const journalQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) });
export const journalSchema = z.array(
  z.object({
    id: z.string(),
    type: z.string().nullable(),
    warehouseCode: z.string(),
    productCode: z.string(),
    // P2-1：商品编码可能是内部 UUID，界面只显示品名或历史人工编码。
    productName: z.string().nullable().default(null),
    ownerName: z.string().default('历史未记录'),
    packagesDelta: z.number().int(),
    weightDeltaGrams: z.number().int(),
    createdAt: z.string(),
    before: z.object({ packages: z.number().int(), weightGrams: z.number().int() }).nullable().default(null),
    after: z.object({ packages: z.number().int(), weightGrams: z.number().int() }).nullable().default(null),
    operationId: z.string().nullable().default(null),
    operationType: z.string().nullable().default(null),
    reason: z.string().nullable().default(null),
    evidenceKind: z.enum(['transaction', 'source-snapshot', 'legacy-unrecorded']).default('legacy-unrecorded'),
    // P3-3b1 桶层流水：聚合层行这些字段为 null；桶行的包/吨 delta 恒为 0，真实增减看 pieces*。
    inventoryLayer: z.enum(['aggregate', 'bucket']).default('aggregate'),
    piecesDelta: z.number().int().nullable().default(null),
    pieceWeightGrams: z.number().int().nullable().default(null),
    piecesBefore: z.number().int().nullable().default(null),
    piecesAfter: z.number().int().nullable().default(null),
  }),
);
/**
 * P9 库存流水报表（`GET /api/v1/web/stock/journal`）：复用 `stock_journal` 读模型，
 * 不改表/迁移/写链；筛选、分页、排序、asOf 与报表统一信封同快照。
 */
export const stockJournalLayerSchema = z.enum(['all', 'aggregate', 'bucket']);
/**
 * R05（P20 冻结口径）：库存流水不新增「撤销(reversal)」筛选，值域保持 inbound/outbound/
 * correction/adjustment/stocktake/import/unknown；旧流水 URL 的 `types=reversal` 由 Web 提示并
 * 规范化，不发送到本接口；直接传给本 schema 仍为非法（422），避免扩大流水类型口径。
 */
export const stockJournalTypeSchema = z.enum([
  'inbound',
  'outbound',
  'correction',
  'adjustment',
  'stocktake',
  'import',
  'unknown',
]);
export const stockJournalReportQuerySchema = z
  .strictObject({
    fromDay: z.iso.date(),
    toDay: z.iso.date(),
    ...ownerFilterFields,
    // P20（S10/N05）：精确过滤与旧模糊 `warehouse`/`product` 并存并按 AND 生效；
    // `owner` 本来就是货主编码精确过滤。`warehouseCodes`/`productCode` 与报表/库存查询同名。
    ...reportDimensionFields,
    warehouse: z.string().trim().max(200).default(''),
    product: z.string().trim().max(200).default(''),
    layer: stockJournalLayerSchema.default('all'),
    types: z
      .string()
      .max(4000)
      .optional()
      .refine((value) =>
        value === undefined
          ? true
          : [...new Set(value.split(',').filter(Boolean))].every((item) =>
              (stockJournalTypeSchema.options as readonly string[]).includes(item),
            ),
      ),
    sourceNo: z.string().trim().max(200).default(''),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce
      .number()
      .pipe(z.union([z.literal(20), z.literal(50), z.literal(100), z.literal(200)]))
      .default(50),
    sortBy: z.enum(['createdAt', 'id']).default('createdAt'),
    direction: z.enum(['asc', 'desc']).default('desc'),
    asOf: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine((q, ctx) => {
    // N16：倒置/超长分别提示；未来日期由 reader 的 REPORT_FUTURE 校验。
    const issue = reportDateRangeIssue(q.fromDay, q.toDay);
    if (issue) ctx.addIssue({ code: 'custom', message: issue, path: ['fromDay'] });
  });
export type StockJournalReportQuery = z.infer<typeof stockJournalReportQuerySchema>;
export const stockJournalReportRowSchema = z.strictObject({
  id: z.string(),
  createdAt: z.string(),
  type: z.string(),
  typeLabel: z.string(),
  directionLabel: z.string(),
  ownerCode: z.string(),
  ownerName: z.string(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  productCode: z.string(),
  productName: z.string(),
  /** P18：来自 master_products.model（按商品编码关联）。 */
  productModel: z.string(),
  inventoryLayer: z.enum(['aggregate', 'bucket']),
  inventoryLayerLabel: z.string(),
  sourceNo: z.string(),
  documentId: z.string().nullable(),
  operationId: z.string().nullable(),
  operationType: z.string().nullable(),
  reason: z.string(),
  packagesDelta: z.number().int(),
  gramsDelta: z.number().int(),
  beforePackages: z.number().int().nullable(),
  beforeGrams: z.number().int().nullable(),
  afterPackages: z.number().int().nullable(),
  afterGrams: z.number().int().nullable(),
  piecesDelta: z.number().int().nullable(),
  pieceWeightGrams: z.number().int().nullable(),
  checkState: z.enum(['可验证', '不可验证']),
  reasons: z.array(z.string()),
});
export type StockJournalReportRow = z.infer<typeof stockJournalReportRowSchema>;
const journalFacetSchema = z.strictObject({
  value: z.string(),
  label: z.string(),
  count: z.number().int().nonnegative(),
});
export const stockJournalReportSchema = z.strictObject({
  items: z.array(stockJournalReportRowSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  rowTokens: z.record(z.string(), z.string()),
  viewToken: z.string(),
  asOf: z.iso.datetime(),
  watermarks: reportWatermarksSchema,
  summary: z.strictObject({ kpis: z.array(reportKpiSchema) }),
  totals: z.strictObject({
    movementCount: z.number().int().nonnegative(),
    inboundPackages: z.number().int(),
    inboundGrams: z.number().int(),
    outboundPackages: z.number().int(),
    outboundGrams: z.number().int(),
    closingPackages: z.number().int().nullable(),
    closingGrams: z.number().int().nullable(),
  }),
  facets: z.strictObject({
    warehouses: z.array(journalFacetSchema),
    layers: z.array(journalFacetSchema),
    types: z.array(journalFacetSchema),
  }),
  emptyReason: z.enum(['no-data']).nullable(),
  related: z.array(
    z.strictObject({
      kind: z.enum(['report-details', 'report-stock-summary', 'stock-journal']),
      label: z.string(),
      params: z.record(z.string(), z.string()),
    }),
  ),
});
export type StockJournalReport = z.infer<typeof stockJournalReportSchema>;
export const stockJournalTypeLabels: Record<z.infer<typeof stockJournalTypeSchema>, string> = {
  inbound: '入库',
  outbound: '出库',
  correction: '更正',
  adjustment: '人工调整',
  stocktake: '盘点更新库存',
  import: '导入调整',
  unknown: '未分类',
};
