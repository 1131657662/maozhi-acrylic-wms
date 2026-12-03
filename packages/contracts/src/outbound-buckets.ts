import { z } from 'zod';
import { lineMeasureModeSchema } from './line-measure.ts';

const integer = z.number().int().safe();

/** P3-3b2a：出库确认前可选的实桶候选（只读、按行范围过滤；is_shadow=0 且 pieces>0）。 */
export const outboundBucketOptionSchema = z.strictObject({
  id: z.string(),
  batchId: z.string().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  pieceWeightGrams: integer.positive(),
  pieces: integer.nonnegative(),
  weightGrams: integer.nonnegative(),
});
export const outboundBucketOptionsLineSchema = z.strictObject({
  lineId: z.string(),
  measureMode: lineMeasureModeSchema,
  productCode: z.string(),
  productName: z.string(),
  batchId: z.string().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  buckets: z.array(outboundBucketOptionSchema),
});
export const outboundBucketOptionsSchema = z.strictObject({
  revision: integer.nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  lines: z.array(outboundBucketOptionsLineSchema),
});
export type OutboundBucketOption = z.infer<typeof outboundBucketOptionSchema>;
export type OutboundBucketOptionsLine = z.infer<typeof outboundBucketOptionsLineSchema>;
export type OutboundBucketOptions = z.infer<typeof outboundBucketOptionsSchema>;
