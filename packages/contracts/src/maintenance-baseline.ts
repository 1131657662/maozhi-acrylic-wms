import { z } from 'zod';

const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const cell = z.object({ warehouse: z.string(), product: z.string(), packages: z.string(), tonnes: z.string() });
const inventory = z.object({ packages: z.string(), tonnes: z.string(), cells: z.array(cell) });
const baseline = z.object({
  capturedAt: z.iso.datetime(),
  tableCount: z.number().int().nonnegative(),
  tables: z.array(
    z.object({ name: z.string(), rows: z.number().int().nonnegative(), structure: fingerprint, content: fingerprint }),
  ),
  migrations: z.array(z.object({ id: z.string(), checksum: z.string(), state: z.string() })),
  documents: z.array(z.object({ kind: z.enum(['inbound', 'outbound']), number: z.string(), fingerprint })),
});
export const physicalBaselineSchema = baseline.extend({
  version: z.literal(2),
  inventory: inventory.extend({
    cells: z.array(cell.extend({ sourceDelFlag: z.union([z.literal(0), z.literal(1)]) })),
    // P3-3b1：件重桶是库存证据；基线同时记录实桶（is_shadow=0）行数/件数/克重合计。
    buckets: z
      .object({ rows: z.number().int().nonnegative(), pieces: z.number().int(), weightGrams: z.number().int() })
      .optional(),
  }),
});
/**
 * R2/F20 基线 v3：库存行与按件重登记的库存都按货主分别留存。
 * ownerCode 只用于恢复后的逐格核对；ownerName 是备份时显示名称，界面不得回显货主编码。
 */
export const ownerBaselineSchema = physicalBaselineSchema.extend({
  version: z.literal(3),
  inventory: physicalBaselineSchema.shape.inventory.extend({
    cells: z.array(
      cell.extend({
        ownerCode: z.string().min(1),
        ownerName: z.string().min(1),
        sourceDelFlag: z.union([z.literal(0), z.literal(1)]),
      }),
    ),
    bucketCells: z.array(
      z.object({
        warehouse: z.string(),
        ownerCode: z.string().min(1),
        ownerName: z.string().min(1),
        product: z.string(),
        pieces: z.number().int().nonnegative(),
        weightGrams: z.number().int().nonnegative(),
      }),
    ),
  }),
});
export const backupBaselineSchema = z.discriminatedUnion('version', [
  baseline.extend({ version: z.literal(1), inventory }),
  physicalBaselineSchema,
  ownerBaselineSchema,
]);
export type BackupBaseline = z.infer<typeof backupBaselineSchema>;
export type OwnerBaseline = z.infer<typeof ownerBaselineSchema>;
