import { z } from 'zod';

const code = z.string().min(1).max(80);
export const ROUGH_LOCATION_MAX = 64;
export const roughLocationCopy = {
  area: '区域',
  packagingTrait: '包装特征',
  update: '更新粗位置',
  empty: '未填写',
  hint: '只记大概位置（区域+包装特征），不建库位档案，不影响库存。',
  invalid: '区域/包装特征不能超过 64 个字符，且不能包含控制字符',
} as const;

/** 桶层定位键：完整桶键；聚合层不需要。 */
export const roughLocationBucketSchema = z.strictObject({
  batchId: z.uuid().nullable().default(null),
  grade: z.string().trim().min(1).max(32).nullable().default(null),
  pieceWeightGrams: z.number().int().positive().multipleOf(100),
});
export const updateRoughLocationSchema = z.strictObject({
  layer: z.enum(['aggregate', 'bucket']),
  warehouseCode: code,
  ownerCode: code,
  productCode: code,
  bucket: roughLocationBucketSchema.optional(),
  roughArea: z
    .string()
    .max(ROUGH_LOCATION_MAX, `区域不能超过 ${ROUGH_LOCATION_MAX} 个字符`)
    .nullable()
    .optional(),
  packagingTrait: z
    .string()
    .max(ROUGH_LOCATION_MAX, `包装特征不能超过 ${ROUGH_LOCATION_MAX} 个字符`)
    .nullable()
    .optional(),
});
export const roughLocationResultSchema = z.strictObject({
  layer: z.enum(['aggregate', 'bucket']),
  warehouseCode: code,
  ownerCode: code,
  productCode: code,
  batchId: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: z.number().int().nullable(),
  roughArea: z.string().nullable(),
  packagingTrait: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export const roughLocationOptionsSchema = z.strictObject({
  areas: z.array(z.string()),
  traits: z.array(z.string()),
});
export type UpdateRoughLocation = z.infer<typeof updateRoughLocationSchema>;
export type RoughLocationResult = z.infer<typeof roughLocationResultSchema>;
export type RoughLocationOptions = z.infer<typeof roughLocationOptionsSchema>;
