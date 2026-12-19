import { z } from 'zod';
import {
  billingBaselineConfirmSchema, billingBaselineCreateSchema, billingBaselineReplaceSchema, billingBaselineUpdateSchema,
  billingContainerAssignSchema, billingFeeEventCreateSchema, billingFeeEventPatchSchema, billingFeeEventPriceSchema,
  billingFeeEventTransferSchema, billingInvoiceConfirmSchema, billingInvoiceCorrectSchema,
  billingListQuerySchema, billingOwnerSettingsPutSchema, billingPackageAgreementCreateSchema, billingPackageAgreementUpdateSchema,
  billingPriceVersionCreateSchema, billingPriceVersionUpdateSchema, billingSettlementPreviewSchema,
  billingSurchargeItemCreateSchema, billingSurchargeItemUpdateSchema, billingWarehouseMonthRulePutSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

const envelope = z.object({ code: z.string(), message: z.string(), data: z.unknown(), traceId: z.string() });
const op = (input: Omit<Operation, 'response' | 'channel'> & { response?: z.ZodType }): Operation => ({
  ...input, response: input.response ?? envelope, channel: 'web',
});
const owner = z.object({ ownerCode: z.string().optional(), warehouseCode: z.string().optional() });
export const billingOperations: Operation[] = [
  op({ method: 'get', path: '/billing/settings', summary: '读取货主计费设置聚合（默认/优先仓/协议/价格/规则/附加费/开线基线摘要）', query: owner }),
  op({ method: 'put', path: '/billing/settings/owners/{ownerCode}', summary: '保存货主默认与收费仓优先顺序（admin，revision CAS，审计）', body: billingOwnerSettingsPutSchema, idempotent: true }),
  op({ method: 'put', path: '/billing/settings/owners/{ownerCode}/warehouses/{warehouseCode}/months/{month}', summary: '设置货主仓月计费方式 ton_day/package（admin，revision CAS，审计）', body: billingWarehouseMonthRulePutSchema, idempotent: true }),
  op({ method: 'get', path: '/billing/price-versions', summary: '列出费率版本（只读）' }),
  op({ method: 'post', path: '/billing/price-versions', summary: '新增费率版本（admin，零价须依据，重叠拒绝，幂等）', body: billingPriceVersionCreateSchema, idempotent: true }),
  op({ method: 'put', path: '/billing/price-versions/{id}', summary: '启用/停用费率版本；金额/范围/有效期不可原地修改（admin）', body: billingPriceVersionUpdateSchema }),
  op({ method: 'get', path: '/billing/package-agreements', summary: '列出包库协议（只读）' }),
  op({ method: 'post', path: '/billing/package-agreements', summary: '新增包库协议（admin，同仓生效覆盖月不重叠，幂等）', body: billingPackageAgreementCreateSchema, idempotent: true }),
  op({ method: 'put', path: '/billing/package-agreements/{id}', summary: '修改或停用包库协议；已被账单引用不得改商业字段（admin）', body: billingPackageAgreementUpdateSchema }),
  op({ method: 'get', path: '/billing/surcharge-items', summary: '列出附加费档案及适用价格（只读）' }),
  op({ method: 'post', path: '/billing/surcharge-items', summary: '新增附加费档案及价格版本（admin，幂等）', body: billingSurchargeItemCreateSchema, idempotent: true }),
  op({ method: 'put', path: '/billing/surcharge-items/{id}', summary: '修改/停用附加费档案并追加新有效期价格（admin）', body: billingSurchargeItemUpdateSchema }),
  op({ method: 'get', path: '/billing/change-log', summary: '计费设置与档案变更记录（中文动作/摘要，operator 可读）' }),
  op({ method: 'get', path: '/billing/opening-baselines', summary: '列出货主仓开账基线版本、行明细与系统账面参考核对' }),
  op({ method: 'get', path: '/billing/opening-baselines/reference', summary: '只读读取系统账面库存作为基线草稿参考（不确认、不写库存）' }),
  op({ method: 'post', path: '/billing/opening-baselines', summary: '新建受控开账基线草稿（admin，首日不早于 2027-01-01，幂等）', body: billingBaselineCreateSchema, idempotent: true }),
  op({ method: 'put', path: '/billing/opening-baselines/{id}', summary: '编辑开账基线草稿（admin，revision CAS）', body: billingBaselineUpdateSchema, idempotent: true }),
  op({ method: 'post', path: '/billing/opening-baselines/{id}/confirm', summary: '确认受控开账基线（admin，二次确认，差异须说明，确认后不可变）', body: billingBaselineConfirmSchema, idempotent: true }),
  op({ method: 'post', path: '/billing/opening-baselines/{id}/replace', summary: '替换未使用的已确认基线（admin，新版本草稿，原因必填）', body: billingBaselineReplaceSchema, idempotent: true }),
  op({ method: 'get', path: '/billing/fee-events', summary: '费用事件分页/状态/日期/归属月筛选（全部/待定价/待入账/已转下期/已入账）', query: billingListQuerySchema }),
  op({ method: 'get', path: '/billing/fee-events/{id}', summary: '费用事件详情与转期链' }),
  op({ method: 'post', path: '/billing/fee-events', summary: '登记费用事件（admin/operator；待定价 receivable=null，来源/独立同一 API，幂等）', body: billingFeeEventCreateSchema, idempotent: true }),
  op({ method: 'patch', path: '/billing/fee-events/{id}', summary: '编辑未入账事件；operator 禁改计价/归属/补价/转期（403），admin 可', body: billingFeeEventPatchSchema }),
  op({ method: 'post', path: '/billing/fee-events/{id}/price', summary: '待定价补价（admin，version CAS，幂等，审计）', body: billingFeeEventPriceSchema, idempotent: true }),
  op({ method: 'post', path: '/billing/fee-events/{id}/transfer', summary: '转期到更晚归属月（admin，原因必填，发生日不变，幂等）', body: billingFeeEventTransferSchema, idempotent: true }),
  op({ method: 'get', path: '/billing/container-charges', summary: '实时归集柜费计费单元：参与趟次/仓、柜型异常、收费仓、价格、占用' }),
  op({ method: 'post', path: '/billing/container-charges/{id}/assign-warehouse', summary: '临时指定柜费收费仓（admin，仅未占用且实际参与仓，幂等）', body: billingContainerAssignSchema, idempotent: true }),
  op({ method: 'post', path: '/billing/settlement/preview', summary: '只读试算（两版对比、舍入/差额、异常定位、基线覆盖、previewDigest；不占源）', body: billingSettlementPreviewSchema }),
  op({ method: 'post', path: '/billing/invoices/confirm', summary: '确认出账（admin，事务重算+digest+唯一占用，分仓/合并，幂等）', body: billingInvoiceConfirmSchema, idempotent: true }),
  op({ method: 'get', path: '/billing/invoices', summary: '费用单版本列表（当前/历史/原版/更正版筛选，分页）', query: billingListQuerySchema }),
  op({ method: 'get', path: '/billing/invoices/{id}', summary: '费用单版本详情（内部冻结快照、版本链、来源、审计摘要）' }),
  op({ method: 'get', path: '/billing/invoices/{id}/preview', summary: '公开预览：仅返回冻结 public_snapshot_json 白名单，不含内部备注/内部 ID' }),
  op({ method: 'post', path: '/billing/invoices/{id}/correct', summary: '原期更正生成新版本并迁移占用（admin，expectedCurrentVersionId，幂等）', body: billingInvoiceCorrectSchema, idempotent: true }),
  op({ method: 'get', path: '/billing/invoices/{id}/export.xlsx', summary: '导出公式核对 Excel（ExcelJS 直出受控模板、冻结缓存不重算、审计、同版本等价；失败中文）', response: z.string(), responseMedia: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
];
