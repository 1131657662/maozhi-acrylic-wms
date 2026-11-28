import { z } from 'zod';
import { hasGeneratedMasterCode } from './numbering-policy.ts';

// `suppliers` remains a deprecated alias of `owners` for one compatibility stage (P1_2).
export const masterCatalogSchema = z.enum(['products', 'categories', 'warehouses', 'customers', 'owners', 'suppliers']);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
export const masterEditableFields = {
  model: optionalText(200),
  categoryCode: z.string().trim().min(1).max(64).nullable().optional(),
  packageType: optionalText(100),
  packageColor: optionalText(100),
  strapColor: optionalText(100),
  minAlertTonnes: z.number().nonnegative().max(99_999_999).multipleOf(0.0001).nullable().optional(),
  maxAlertTonnes: z.number().nonnegative().max(99_999_999).multipleOf(0.0001).nullable().optional(),
  contact: optionalText(100),
  phone: optionalText(50),
  address: optionalText(500),
  memo: optionalText(500),
};
export const ownerPreferredMeasureModeSchema = z.enum(['package_tonne', 'piece_weight']);
export const ownerPreferredPickModeSchema = z.enum(['scan', 'manual']);
export const masterItemSchema = z.object({
  code: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  active: z.boolean(),
  legacyCode: z.string().max(80).nullable().optional(),
  ...masterEditableFields,
  originKind: z.enum(['local', 'legacy', 'unknown']).optional(),
  inventoryEligible: z.boolean().optional(),
  // Owner-only preferences (P1-3 owner tab); customer codes are not shown as raw owner codes.
  defaultCustomerCode: z.string().max(80).nullable().optional(),
  preferredMeasureMode: ownerPreferredMeasureModeSchema.nullable().optional(),
  preferredPickMode: ownerPreferredPickModeSchema.nullable().optional(),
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
});
export const createGeneratedMasterItemSchema = createManualMasterItemSchema.omit({ code: true });
export const createMasterItemSchema = createManualMasterItemSchema.partial({ code: true });
export function masterCreateSchema(catalog: MasterCatalog) {
  return hasGeneratedMasterCode(catalog) ? createGeneratedMasterItemSchema : createManualMasterItemSchema;
}
export const updateMasterItemSchema = z
  .strictObject({
    ...masterEditableFields,
    name: z.string().trim().min(1).max(200).optional(),
    active: z.boolean().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, '至少提供一个修改字段');
export type CreateMasterItem = z.infer<typeof createMasterItemSchema>;
export type UpdateMasterItem = z.infer<typeof updateMasterItemSchema>;
export type MasterCatalog = z.infer<typeof masterCatalogSchema>;
export type MasterItem = z.infer<typeof masterItemSchema>;
