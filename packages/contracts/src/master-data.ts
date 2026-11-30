import { z } from 'zod';
import { hasGeneratedMasterCode } from './numbering-policy.ts';
import { ownerCodesSchema } from './owner-filter.ts';
import { customFieldsInputSchema, customFieldsValueSchema } from './custom-fields.ts';

// `suppliers` remains a deprecated alias of `owners` for one compatibility stage (P1_2).
export const masterCatalogSchema = z.enum(['products', 'categories', 'warehouses', 'customers', 'owners', 'suppliers']);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
export const masterEditableFields = {
  model: optionalText(200),
  externalCode: optionalText(80),
  categoryCode: z.string().trim().min(1).max(64).nullable().optional(),
  packageType: optionalText(100),
  packageColor: optionalText(100),
  strapColor: optionalText(100),
  unit: optionalText(16),
  minAlertTonnes: z.number().nonnegative().max(99_999_999).multipleOf(0.0001).nullable().optional(),
  maxAlertTonnes: z.number().nonnegative().max(99_999_999).multipleOf(0.0001).nullable().optional(),
  contact: optionalText(100),
  phone: optionalText(50),
  address: optionalText(500),
  memo: optionalText(500),
};
/** 商品单位只影响展示（P2_SPEC §3.2）；默认 KG/件，也允许录入其他短单位。 */
export const productUnitOptions = [
  { value: 'KG', label: 'KG' },
  { value: '件', label: '件' },
] as const;
export const PRODUCT_UNIT_DEFAULT = 'KG';
const ownerCodeField = z.string().trim().min(1).max(80).optional();
export const ownerPreferredMeasureModeSchema = z.enum(['package_tonne', 'piece_weight']);
export const ownerPreferredPickModeSchema = z.enum(['scan', 'manual']);
export const masterItemSchema = z.object({
  code: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  active: z.boolean(),
  // 商品（P2-1）：id 是内部 UUID 身份，ownerCode 只在内部关联用，界面只显示 ownerName。
  id: z.uuid().optional(),
  ownerCode: z.string().max(80).optional(),
  ownerName: z.string().max(200).nullable().optional(),
  updatedAt: z.iso.datetime().optional(),
  legacyCode: z.string().max(80).nullable().optional(),
  ...masterEditableFields,
  originKind: z.enum(['local', 'legacy', 'unknown']).optional(),
  inventoryEligible: z.boolean().optional(),
  // Owner-only preferences (P1-3 owner tab); customer codes are not shown as raw owner codes.
  defaultCustomerCode: z.string().max(80).nullable().optional(),
  preferredMeasureMode: ownerPreferredMeasureModeSchema.nullable().optional(),
  preferredPickMode: ownerPreferredPickModeSchema.nullable().optional(),
  // 商品/货主的自定义字段值（P2-4）；其他资料类型不返回该键。
  customFields: customFieldsValueSchema.optional(),
});
export const ownerPreferredMeasureModeOptions = [
  { value: 'package_tonne', label: '按包/吨' },
  { value: 'piece_weight', label: '按件重' },
] as const;
export const ownerPreferredPickModeOptions = [
  { value: 'scan', label: '扫码' },
  { value: 'manual', label: '手工' },
] as const;
export const masterItemsSchema = z.array(masterItemSchema);
export const masterListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  keyword: z.string().trim().max(200).default(''),
  q: z.string().trim().max(200).optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  scope: z.literal('inventory').optional(),
  selectableForNewDocuments: z.literal('true').optional(),
  // 商品（P2-1）筛选：货主/内部 UUID/外部编码/分类/包装与颜色/单位。
  owner: ownerCodesSchema,
  id: z.uuid().optional(),
  externalCode: z.string().trim().max(80).default(''),
  categoryCode: z.string().trim().max(80).default(''),
  packageType: z.string().trim().max(100).default(''),
  packageColor: z.string().trim().max(100).default(''),
  unit: z.string().trim().max(16).default(''),
});
export const masterPageSchema = z.object({
  items: masterItemsSchema,
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type MasterListQuery = z.infer<typeof masterListQuerySchema>;
export const createManualMasterItemSchema = z.strictObject({
  ...masterEditableFields,
  code: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(200),
  ownerCode: ownerCodeField,
  customFields: customFieldsInputSchema,
});
export const createGeneratedMasterItemSchema = createManualMasterItemSchema.omit({ code: true });
export const createMasterItemSchema = createManualMasterItemSchema.partial({ code: true });
/**
 * 商品（P2-1）：SKU 身份 = 货主 + 品名 + 规格。
 * `code` 变成内部兼容别名（新商品由服务端写成 UUID），`ownerCode`/`model` 必填。
 */
export const createProductItemSchema = z.strictObject({
  ...masterEditableFields,
  code: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  name: z.string().trim().min(1).max(200),
  model: z.string().trim().min(1).max(200),
  ownerCode: z.string().trim().min(1).max(80),
  customFields: customFieldsInputSchema,
});
export function masterCreateSchema(catalog: MasterCatalog) {
  if (hasGeneratedMasterCode(catalog)) return createGeneratedMasterItemSchema;
  if (catalog === 'products') return createProductItemSchema;
  return createManualMasterItemSchema;
}
export const updateMasterItemSchema = z
  .strictObject({
    ...masterEditableFields,
    name: z.string().trim().min(1).max(200).optional(),
    active: z.boolean().optional(),
    // 只用于明确拒绝「改货主 / 改商品 ID」（P2_SPEC §3.2）：值必须与原值一致。
    ownerCode: ownerCodeField,
    id: z.uuid().optional(),
    customFields: customFieldsInputSchema,
  })
  .refine((input) => Object.keys(input).length > 0, '至少提供一个修改字段');
export const productImportRowSchema = z.object({
  row: z.number().int().positive(),
  status: z.enum(['created', 'failed']),
  code: z.string().max(64).optional(),
  name: z.string().max(200).optional(),
  model: z.string().max(200).optional(),
  message: z.string().max(200).optional(),
});
export const productImportResultSchema = z.object({
  total: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  rows: z.array(productImportRowSchema),
});
export type ProductImportResult = z.infer<typeof productImportResultSchema>;
export type CreateMasterItem = z.infer<typeof createMasterItemSchema>;
export type UpdateMasterItem = z.infer<typeof updateMasterItemSchema>;
export type MasterCatalog = z.infer<typeof masterCatalogSchema>;
export type MasterItem = z.infer<typeof masterItemSchema>;
