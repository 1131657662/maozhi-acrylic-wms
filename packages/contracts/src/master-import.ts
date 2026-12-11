import { z } from 'zod';

/**
 * P2-6 商品/批次 Excel 导入：模板 → 预览 → 确认。
 * P11 起扩展为 6 类基础资料 + 批次（products/batches/categories/warehouses/customers/owners/vehicles）：
 * 预览只暂存归一化后的行（`master_import_jobs`/`master_import_rows`），不创建档案；
 * 确认只落库预览通过行，错误行只报告，重复键按「跳过」计（不覆盖既有档案）。
 * 导入只建基础资料，不建单据、不写库存。
 */
export const masterImportKinds = [
  'products',
  'batches',
  'categories',
  'warehouses',
  'customers',
  'owners',
  'vehicles',
] as const;
export const masterImportKindSchema = z.enum(masterImportKinds);
export type MasterImportKind = z.infer<typeof masterImportKindSchema>;
export const masterImportKindLabels: Record<MasterImportKind, string> = {
  products: '商品',
  batches: '批次',
  categories: '分类',
  warehouses: '仓库',
  customers: '客户',
  owners: '货主',
  vehicles: '车辆',
};
/** P11-1 新增的 5 类基础资料导入；它们依赖迁移 058（job.kind/action 扩展）。 */
export const masterCatalogImportKinds = ['categories', 'warehouses', 'customers', 'owners', 'vehicles'] as const;
export type MasterCatalogImportKind = (typeof masterCatalogImportKinds)[number];
export function requiresMasterConfigMigration(kind: MasterImportKind): kind is MasterCatalogImportKind {
  return (masterCatalogImportKinds as readonly string[]).includes(kind);
}

const importText = (max: number) => z.string().max(max);
const productActionSchema = z.enum(['create', 'reuse']);

/** 预览逐行结论：ready=确认时可落库；skip=重复键跳过；error=错误行（只在结果里报告）。 */
export const masterImportPreviewRowSchema = z.object({
  row: z.number().int().positive(),
  status: z.enum(['ready', 'skip', 'error']),
  message: z.string().max(500).optional(),
  warning: z.string().max(500).optional(),
  /** 商品/批次：货主名；分类/仓库/客户/货主：档案名；车辆：车牌。 */
  owner: importText(200).optional(),
  name: importText(200).optional(),
  model: importText(200).optional(),
  code: z.string().max(64).optional(),
  plate: z.string().max(100).optional(),
  batchNo: z.string().max(64).optional(),
  /** 批次导入：商品将新建 / 复用；商品导入不返回该键。 */
  productAction: productActionSchema.optional(),
});
export type MasterImportPreviewRow = z.infer<typeof masterImportPreviewRowSchema>;

export const masterImportPreviewSchema = z.object({
  jobId: z.uuid(),
  kind: masterImportKindSchema,
  fileName: z.string().min(1).max(255),
  fileHash: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.iso.datetime(),
  total: z.number().int().nonnegative(),
  valid: z.number().int().nonnegative(),
  errors: z.number().int().nonnegative(),
  /** 重复键跳过行数：valid + errors + skipped = total。 */
  skipped: z.number().int().nonnegative(),
  productsToCreate: z.number().int().nonnegative(),
  productsToReuse: z.number().int().nonnegative(),
  batchesToCreate: z.number().int().nonnegative(),
  rows: z.array(masterImportPreviewRowSchema),
});
export type MasterImportPreview = z.infer<typeof masterImportPreviewSchema>;

/** 确认逐行结论：created=本次落库；skipped=重复跳过；error=预览错误行（不落库，原因照常返回）。 */
export const masterImportConfirmRowSchema = masterImportPreviewRowSchema
  .omit({ status: true })
  .extend({ status: z.enum(['created', 'skipped', 'error']) });
export type MasterImportConfirmRow = z.infer<typeof masterImportConfirmRowSchema>;

export const masterImportConfirmSchema = z.object({
  jobId: z.uuid(),
  kind: masterImportKindSchema,
  status: z.literal('confirmed'),
  fileName: z.string().min(1).max(255),
  fileHash: z.string().regex(/^[a-f0-9]{64}$/),
  confirmedAt: z.iso.datetime(),
  total: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  /** 批次导入中复用既有商品（本次未新建）的行数；商品导入恒为 0。 */
  reused: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  /** 重复键跳过的行数（不覆盖既有档案）。 */
  skipped: z.number().int().nonnegative(),
  productsCreated: z.number().int().nonnegative(),
  productsReused: z.number().int().nonnegative(),
  batchesCreated: z.number().int().nonnegative(),
  rows: z.array(masterImportConfirmRowSchema),
});
export type MasterImportConfirm = z.infer<typeof masterImportConfirmSchema>;
