import { z } from 'zod';

/**
 * P2-6 商品/批次 Excel 导入：模板 → 预览 → 确认。
 * 预览只暂存归一化后的行（`master_import_jobs`/`master_import_rows`），不创建商品/批次；
 * 确认只落库预览通过行，错误行只报告。导入只建商品/批次主数据，不建单据、不写库存。
 */
export const masterImportKinds = ['products', 'batches'] as const;
export const masterImportKindSchema = z.enum(masterImportKinds);
export type MasterImportKind = z.infer<typeof masterImportKindSchema>;
export const masterImportKindLabels: Record<MasterImportKind, string> = {
  products: '商品',
  batches: '批次',
};

const importText = (max: number) => z.string().max(max);
const productActionSchema = z.enum(['create', 'reuse']);

/** 预览逐行结论：ready=确认时可落库；error=错误行（只在结果里报告）。 */
export const masterImportPreviewRowSchema = z.object({
  row: z.number().int().positive(),
  status: z.enum(['ready', 'error']),
  message: z.string().max(500).optional(),
  warning: z.string().max(500).optional(),
  owner: importText(200),
  name: importText(200),
  model: importText(200),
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
  productsToCreate: z.number().int().nonnegative(),
  productsToReuse: z.number().int().nonnegative(),
  batchesToCreate: z.number().int().nonnegative(),
  rows: z.array(masterImportPreviewRowSchema),
});
export type MasterImportPreview = z.infer<typeof masterImportPreviewSchema>;

/** 确认逐行结论：created=本次落库；error=预览错误行（不落库，原因照常返回）。 */
export const masterImportConfirmRowSchema = masterImportPreviewRowSchema
  .omit({ status: true })
  .extend({ status: z.enum(['created', 'error']) });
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
  productsCreated: z.number().int().nonnegative(),
  productsReused: z.number().int().nonnegative(),
  batchesCreated: z.number().int().nonnegative(),
  rows: z.array(masterImportConfirmRowSchema),
});
export type MasterImportConfirm = z.infer<typeof masterImportConfirmSchema>;
