import { z } from 'zod';
import { businessDateFields } from './business-date.ts';
import { plateSchema } from './vehicles.ts';
import { correctionSummarySchema } from './corrections.ts';
import { inboundBillTypeSchema, DOCUMENT_EXTRA_LIMITS } from './document-types.ts';
import { customFieldsInputSchema, customFieldsValueSchema } from './custom-fields.ts';
import {
  lineBatchIdSchema,
  lineGradeSchema,
  lineMeasureModeSchema,
  lineMeasureResponseShape,
  pieceWeightsGramsSchema,
} from './line-measure.ts';

const codeSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);
const gramsSchema = z.number().int().positive().max(99_999_999_999_900).multipleOf(100);

export const inboundLineInputSchema = z.strictObject({
  productCode: codeSchema,
  packages: z.number().int().positive().max(1_000_000),
  weightGrams: gramsSchema,
  // P3-3a：计量模式按行选择，批次/等级可选；件重明细只有按件重行才有（100 克整数倍）。
  measureMode: lineMeasureModeSchema.optional(),
  batchId: lineBatchIdSchema.nullable().optional(),
  grade: lineGradeSchema.nullable().optional(),
  pieceWeightsGrams: pieceWeightsGramsSchema.optional(),
  memo: z.string().trim().max(DOCUMENT_EXTRA_LIMITS.memo).nullable().optional(),
  customFields: customFieldsInputSchema,
});
export const createInboundSchema = z
  .strictObject({
    ...businessDateFields,
    contactId: z.uuid().nullable().optional(),
    receiptNo: z.string().trim().min(1).max(100).optional(),
    deliveryNo: z.string().trim().max(100).nullable().optional(),
    vehicleNo: z.union([plateSchema, z.string().trim().length(0)]).optional(),
    ownerCode: codeSchema.optional(),
    // Deprecated input alias: read and map to ownerCode, never written back.
    supplierCode: codeSchema.optional(),
    warehouseCode: codeSchema,
    billType: inboundBillTypeSchema.default('purchase'),
    containerNo: z.string().trim().max(DOCUMENT_EXTRA_LIMITS.containerNo).nullable().optional(),
    memo: z.string().trim().max(DOCUMENT_EXTRA_LIMITS.memo).optional(),
    customFields: customFieldsInputSchema,
    lines: z.array(inboundLineInputSchema).min(1).max(50),
  })
  .refine((value) => Boolean(value.ownerCode ?? value.supplierCode), {
    message: '请选择货主',
    path: ['ownerCode'],
  });
export const inboundLineSchema = inboundLineInputSchema
  .omit({ measureMode: true, batchId: true, grade: true, pieceWeightsGrams: true })
  .extend({
    id: codeSchema,
    productName: z.string(),
    productModel: z.string().nullable().optional(),
    packageType: z.string().nullable().optional(),
    memo: z.string().nullable().default(null),
    customFields: customFieldsValueSchema,
    ...lineMeasureResponseShape,
    pieceWeightsGrams: pieceWeightsGramsSchema.default([]),
  });
export const inboundReceiptSchema = z.object({
  id: codeSchema,
  receiptNo: z.string(),
  vehicleNo: z.string().nullable().default(null),
  deliveryNo: z.string().nullable().default(null),
  status: z.string().nullable().default(null),
  postingState: z.enum(['legacy', 'pending', 'confirmed', 'reversed', 'voided']).default('legacy'),
  confirmationOperationId: z.uuid().nullable().default(null),
  ownerCode: codeSchema,
  ownerName: z.string(),
  warehouseCode: codeSchema,
  warehouseName: z.string(),
  billType: inboundBillTypeSchema.nullable().default(null),
  containerNo: z.string().nullable().default(null),
  contactId: z.uuid().nullable().optional(),
  deliveryName: z.string().nullable().optional(),
  deliveryPhone: z.string().nullable().optional(),
  deliveryAddress: z.string().nullable().optional(),
  memo: z.string().nullable(),
  createdBy: z.string(),
  createdAt: z.string(),
  businessDate: z.string().nullable().default(null),
  effectiveBusinessDate: z.string().nullable().default(null),
  corrections: correctionSummarySchema.nullable().default(null),
  customFields: customFieldsValueSchema,
  packages: z.number().int(),
  weightGrams: z.number().int(),
  lines: z.array(inboundLineSchema),
});
export const inboundListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  keyword: z.string().max(50).default(''),
});
export const inboundListSchema = z.object({
  items: z.array(inboundReceiptSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type CreateInbound = z.input<typeof createInboundSchema>;
export type InboundReceipt = z.infer<typeof inboundReceiptSchema>;
