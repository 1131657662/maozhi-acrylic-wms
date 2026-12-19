import { z } from 'zod';

/** 计费生效常量（BILLING_SPEC §6）：受控开账首个自然月，不随请求覆盖。 */
export const BILLING_FIRST_MONTH = '2027-01';
export const BILLING_OPENING_DATE = '2027-01-01';
export const BILLING_PUBLIC_VERSION = 'billing-public.v1';
export const BILLING_EXCEL_TEMPLATE_KEY = 'billing-formula-r3r4';
export const BILLING_TEXT = {
  notMigrated: '当前数据库尚未完成计费迁移（064），计费功能暂不可用；请先完成迁移',
  adminOnly: '仅管理员可维护计费设置、开账基线及执行确认/更正',
  ownerNotFound: '货主不存在或已停用',
  warehouseNotFound: '仓库不存在或已停用',
  invalidMonth: '月份格式不正确，请使用 YYYY-MM',
  monthRange: '月份范围不合法，请选择连续且已结束的完整自然月',
  beforeOpening: '早于首个计费月 2027-01 的月份不能正式计费',
  futureMonth: '尚未结束的完整自然月不能正式出账',
  baselineMissing: '缺少已确认的计费开账基线，不能正式计费',
  baselineNotCovering: '已确认的开账基线生效日晚于账单月份，不能覆盖该月',
  baselineNeedsReason: '与系统账面参考存在差异或参考不可得，必须填写差异说明后才能确认基线',
  previewStale: '计费依据已变化，请重新试算后再确认',
  pendingPrice: '存在待定价费用事件，请先补价或转期',
  invoiceNotFound: '费用单据不存在',
  templateMissing: '尚未配置可用的公式核对 Excel 受控模板，暂不能导出；出账不受影响',
  excelFailed: '核对 Excel 生成校验失败，未生成文件',
  confirmedOnly: '仅已确认的费用单据版本可执行该操作',
} as const;

export const billingAlgorithmSchema = z.enum(['tonnage', 'model']);
export const billingPrecisionSchema = z.coerce.number().int().min(0).max(2);
export const billingRoundingScopeSchema = z.enum(['split', 'merge']);
export const billingContainerPricingModeSchema = z.enum(['uniform', 'follow_warehouse']);
export const billingFeeTypeSchema = z.enum([
  'storage_ton_day',
  'inbound_handling',
  'outbound_handling',
  'container_large',
  'container_small',
]);
export const billingMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, BILLING_TEXT.invalidMonth);
export const billingDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式不正确，请使用 YYYY-MM-DD');
export const billingCodeSchema = z.string().trim().min(1).max(80);
export const billingReasonSchema = z.string().trim().min(1).max(500);
export const billingDecimalSchema = z
  .string()
  .trim()
  .regex(/^-?\d{1,18}(\.\d{1,10})?$/, '金额或数量必须为十进制定点字符串');
export const billingPositiveDecimalSchema = z
  .string()
  .trim()
  .regex(/^\d{1,18}(\.\d{1,10})?$/, '数量或单价必须为非负十进制字符串');
export const billingMoneySchema = z
  .string()
  .trim()
  .regex(/^-?\d{1,16}(\.\d{1,2})?$/, '金额最多两位小数');

export const billingWarehousePrioritySchema = z.strictObject({
  warehouseCode: billingCodeSchema,
  priorityNo: z.number().int().min(1).max(9999),
});
export const billingOwnerSettingsPutSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  defaultAlgorithm: billingAlgorithmSchema.optional(),
  precision: billingPrecisionSchema.optional(),
  roundingScope: billingRoundingScopeSchema.optional(),
  containerPricingMode: billingContainerPricingModeSchema.optional(),
  warehousePriorities: z.array(billingWarehousePrioritySchema).max(500).optional(),
  reason: z.string().trim().max(500).optional(),
});
export const billingWarehouseMonthRulePutSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  mode: z.enum(['ton_day', 'package']),
  packageAgreementId: z.uuid().nullable().optional(),
  reason: z.string().trim().max(500).optional(),
});

export const billingPackageAgreementFields = {
  ownerCode: billingCodeSchema,
  warehouseCode: billingCodeSchema,
  startMonth: billingMonthSchema,
  endMonth: billingMonthSchema,
  rentMethod: z.enum(['fixed_monthly', 'area_unit_price']),
  monthlyRent: billingDecimalSchema.nullable().optional(),
  area: billingDecimalSchema.nullable().optional(),
  unitPrice: billingDecimalSchema.nullable().optional(),
  rentDisposition: z.enum(['on_statement', 'separate']),
  checkDate: billingDateSchema.nullable().optional(),
  enabled: z.boolean().optional(),
};
function agreementRules(
  value: {
    startMonth: string;
    endMonth: string;
    rentMethod: 'fixed_monthly' | 'area_unit_price';
    monthlyRent?: string | null | undefined;
    area?: string | null | undefined;
    unitPrice?: string | null | undefined;
    rentDisposition: 'on_statement' | 'separate';
  },
  ctx: z.RefinementCtx,
) {
  if (value.endMonth < value.startMonth) ctx.addIssue({ code: 'custom', message: '结束月份不能早于开始月份', path: ['endMonth'] });
  const nonneg = (v: string | null | undefined) => v == null || Number(v) >= 0;
  if (!nonneg(value.monthlyRent) || !nonneg(value.area) || !nonneg(value.unitPrice))
    ctx.addIssue({ code: 'custom', message: '协议金额、面积与单价不得为负', path: ['monthlyRent'] });
  if (value.rentMethod === 'fixed_monthly') {
    if (value.area != null || value.unitPrice != null)
      ctx.addIssue({ code: 'custom', message: '固定月租协议不能填写面积或面积单价', path: ['area'] });
    if (value.rentDisposition === 'on_statement' && value.monthlyRent == null)
      ctx.addIssue({ code: 'custom', message: '随单收租的固定月租协议必须填写约定月租', path: ['monthlyRent'] });
  } else if (value.monthlyRent != null || value.area == null || value.unitPrice == null) {
    ctx.addIssue({ code: 'custom', message: '面积计价协议必须填写面积与月单价，且不能填写固定月租', path: ['area'] });
  }
}
export const billingPackageAgreementCreateSchema = z
  .strictObject({ ...billingPackageAgreementFields, ownerCode: billingCodeSchema })
  .superRefine(agreementRules);
export const billingPackageAgreementUpdateSchema = z
  .strictObject({
    revision: z.number().int().nonnegative(),
    ownerCode: billingCodeSchema.optional(),
    warehouseCode: billingCodeSchema.optional(),
    startMonth: billingMonthSchema.optional(),
    endMonth: billingMonthSchema.optional(),
    rentMethod: z.enum(['fixed_monthly', 'area_unit_price']).optional(),
    monthlyRent: billingDecimalSchema.nullable().optional(),
    area: billingDecimalSchema.nullable().optional(),
    unitPrice: billingDecimalSchema.nullable().optional(),
    rentDisposition: z.enum(['on_statement', 'separate']).optional(),
    checkDate: billingDateSchema.nullable().optional(),
    enabled: z.boolean().optional(),
    reason: z.string().trim().max(500).optional(),
  });

export const billingPriceVersionCreateSchema = z
  .strictObject({
    ownerCode: billingCodeSchema,
    warehouseCode: billingCodeSchema.nullable().optional(),
    feeType: billingFeeTypeSchema,
    appliesCategory: z.string().trim().max(80).nullable().optional(),
    appliesModel: z.string().trim().max(200).nullable().optional(),
    unit: z.string().trim().min(1).max(32),
    unitPrice: billingPositiveDecimalSchema,
    effectiveFrom: billingDateSchema,
    effectiveTo: billingDateSchema.nullable().optional(),
    zeroPriceReason: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.effectiveTo && value.effectiveTo < value.effectiveFrom)
      ctx.addIssue({ code: 'custom', message: '失效日期不能早于生效日期', path: ['effectiveTo'] });
    if (Number(value.unitPrice) === 0 && !value.zeroPriceReason?.trim())
      ctx.addIssue({ code: 'custom', message: '零价必须填写不收费依据', path: ['zeroPriceReason'] });
  });
export const billingPriceVersionUpdateSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  enabled: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export const billingSurchargePriceInputSchema = z.strictObject({
  warehouseCode: billingCodeSchema.nullable().optional(),
  unitPrice: billingPositiveDecimalSchema.nullable().optional(),
  fixedAmount: billingDecimalSchema.nullable().optional(),
  effectiveFrom: billingDateSchema,
  effectiveTo: billingDateSchema.nullable().optional(),
  enabled: z.boolean().optional(),
});
export const billingSurchargeItemCreateSchema = z.strictObject({
  ownerCode: billingCodeSchema,
  name: z.string().trim().min(1).max(200),
  method: z.enum(['fixed_amount', 'quantity_times_unit_price']),
  unit: z.string().trim().max(32).nullable().optional(),
  enabled: z.boolean().optional(),
  prices: z.array(billingSurchargePriceInputSchema).max(200).optional(),
});
export const billingSurchargeItemUpdateSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  enabled: z.boolean().optional(),
  name: z.string().trim().min(1).max(200).optional(),
  unit: z.string().trim().max(32).nullable().optional(),
  prices: z.array(billingSurchargePriceInputSchema).max(200).optional(),
  reason: z.string().trim().max(500).optional(),
});

export const billingBaselineLineSchema = z.strictObject({
  productCode: billingCodeSchema,
  packages: z.coerce.number().int().min(0).max(2_147_483_647),
  weightTonnes: z.string().trim().regex(/^\d{1,8}(\.\d{1,4})?$/, '期初吨数必须为非负且最多四位小数'),
});
export const billingBaselineCreateSchema = z.strictObject({
  ownerCode: billingCodeSchema,
  warehouseCode: billingCodeSchema,
  effectiveFrom: billingDateSchema,
  sourceDescription: z.string().trim().min(1).max(500),
  lines: z.array(billingBaselineLineSchema).max(5000).default([]),
  supersedesId: z.uuid().nullable().optional(),
});
export const billingBaselineUpdateSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  effectiveFrom: billingDateSchema.optional(),
  sourceDescription: z.string().trim().min(1).max(500).optional(),
  lines: z.array(billingBaselineLineSchema).max(5000).optional(),
});
export const billingBaselineConfirmSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  differenceReason: z.string().trim().max(1000).nullable().optional(),
});
export const billingBaselineReplaceSchema = z.strictObject({
  reason: billingReasonSchema,
  effectiveFrom: billingDateSchema.optional(),
  sourceDescription: z.string().trim().min(1).max(500).optional(),
  lines: z.array(billingBaselineLineSchema).max(5000).optional(),
  differenceReason: z.string().trim().max(1000).nullable().optional(),
});

export const billingFeeEventCreateSchema = z.strictObject({
  kind: z.enum(['normal', 'adjustment']).default('normal'),
  ownerCode: billingCodeSchema,
  warehouseCode: billingCodeSchema,
  occurredOn: billingDateSchema,
  allocationMonth: billingMonthSchema.optional(),
  name: z.string().trim().min(1).max(200),
  reason: z.string().trim().min(1).max(500),
  method: z.enum(['fixed_amount', 'quantity_times_unit_price']),
  quantity: billingPositiveDecimalSchema.nullable().optional(),
  unit: z.string().trim().max(32).nullable().optional(),
  unitPrice: billingPositiveDecimalSchema.nullable().optional(),
  receivable: billingMoneySchema.nullable().optional(),
  pricingState: z.enum(['pending_price', 'priced']).optional(),
  externalNote: z.string().trim().max(1000).nullable().optional(),
  internalNote: z.string().trim().max(2000).nullable().optional(),
  sourceType: z.enum(['manual', 'inbound', 'outbound', 'outbound_trip']).nullable().optional(),
  sourceDocumentId: z.string().trim().max(80).nullable().optional(),
  sourceTripId: z.uuid().nullable().optional(),
  surchargeItemId: z.uuid().nullable().optional(),
  surchargePriceId: z.uuid().nullable().optional(),
  referenceInvoiceId: z.uuid().nullable().optional(),
  referenceEventId: z.uuid().nullable().optional(),
});
export const billingFeeEventPatchSchema = z.strictObject({
  version: z.number().int().positive(),
  kind: z.enum(['normal', 'adjustment']).optional(),
  ownerCode: billingCodeSchema.optional(),
  warehouseCode: billingCodeSchema.optional(),
  occurredOn: billingDateSchema.optional(),
  allocationMonth: billingMonthSchema.optional(),
  name: z.string().trim().min(1).max(200).optional(),
  reason: z.string().trim().min(1).max(500).optional(),
  method: z.enum(['fixed_amount', 'quantity_times_unit_price']).optional(),
  quantity: billingPositiveDecimalSchema.nullable().optional(),
  unit: z.string().trim().max(32).nullable().optional(),
  unitPrice: billingPositiveDecimalSchema.nullable().optional(),
  receivable: billingMoneySchema.nullable().optional(),
  pricingState: z.enum(['pending_price', 'priced']).optional(),
  externalNote: z.string().trim().max(1000).nullable().optional(),
  internalNote: z.string().trim().max(2000).nullable().optional(),
  sourceType: z.enum(['manual', 'inbound', 'outbound', 'outbound_trip']).nullable().optional(),
  sourceDocumentId: z.string().trim().max(80).nullable().optional(),
  sourceTripId: z.uuid().nullable().optional(),
  surchargeItemId: z.uuid().nullable().optional(),
  surchargePriceId: z.uuid().nullable().optional(),
  referenceInvoiceId: z.uuid().nullable().optional(),
  referenceEventId: z.uuid().nullable().optional(),
});
export const billingFeeEventPriceSchema = z.strictObject({
  version: z.number().int().positive(),
  method: z.enum(['fixed_amount', 'quantity_times_unit_price']).optional(),
  quantity: billingPositiveDecimalSchema.nullable().optional(),
  unit: z.string().trim().max(32).nullable().optional(),
  unitPrice: billingPositiveDecimalSchema.nullable().optional(),
  receivable: billingMoneySchema.nullable().optional(),
  reason: z.string().trim().max(500).optional(),
});
export const billingFeeEventTransferSchema = z.strictObject({
  version: z.number().int().positive(),
  targetMonth: billingMonthSchema,
  reason: billingReasonSchema,
});

export const billingContainerAssignSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  warehouseCode: billingCodeSchema,
  reason: z.string().trim().min(1).max(500),
});
export const billingSettlementPreviewSchema = z.strictObject({
  ownerCode: billingCodeSchema,
  fromMonth: billingMonthSchema,
  toMonth: billingMonthSchema,
  algorithm: billingAlgorithmSchema.optional(),
  precision: z.coerce.number().int().min(0).max(2).optional(),
  roundingScope: billingRoundingScopeSchema.optional(),
});
export const billingInvoiceConfirmSchema = z.strictObject({
  ownerCode: billingCodeSchema,
  fromMonth: billingMonthSchema,
  toMonth: billingMonthSchema,
  algorithm: billingAlgorithmSchema,
  precision: z.coerce.number().int().min(0).max(2),
  roundingScope: billingRoundingScopeSchema,
  previewDigest: z.string().regex(/^[a-f0-9]{64}$/),
});
export const billingInvoiceCorrectSchema = z.strictObject({
  expectedCurrentVersionId: z.uuid(),
  reason: billingReasonSchema,
  addEventIds: z.array(z.uuid()).max(1000).default([]),
});

const pageQuery = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
export const billingListQuerySchema = z.strictObject({
  ...pageQuery,
  ownerCode: billingCodeSchema.optional(),
  warehouseCode: billingCodeSchema.optional(),
  status: z.string().trim().max(32).optional(),
  q: z.string().trim().max(100).optional(),
  from: billingDateSchema.optional(),
  to: billingDateSchema.optional(),
  allocationMonth: billingMonthSchema.optional(),
  fromDate: billingDateSchema.optional(),
  toDate: billingDateSchema.optional(),
  fromMonth: billingMonthSchema.optional(),
  toMonth: billingMonthSchema.optional(),
  version: z.enum(['original', 'corrected', 'current', 'history']).optional(),
});

export const billingPrintInputSchema = z.strictObject({
  jobType: z.literal('billing_statement'),
  buttonKey: z.literal('billing.statement.print'),
  templateId: z.uuid(),
  invoiceId: z.uuid(),
  format: z.literal('pdf').default('pdf'),
  options: z
    .strictObject({
      copies: z.number().int().min(1).max(50).optional(),
    })
    .optional(),
});
export type BillingPrintInput = z.infer<typeof billingPrintInputSchema>;
