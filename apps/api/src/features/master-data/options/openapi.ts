import {
  createMasterOptionSchema,
  masterOptionLegacyApplySchema,
  masterOptionLegacyListSchema,
  masterOptionLegacyPlanSchema,
  masterOptionLegacyPreviewRequestSchema,
  masterOptionLegacyPreviewSchema,
  masterOptionListQuerySchema,
  masterOptionListSchema,
  masterOptionSchema,
  replaceMasterOptionSchema,
  updateMasterOptionSchema,
} from '@wms/contracts';
import type { Operation } from '../../../openapi.ts';

export const masterOptionOperations: Operation[] = [
  {
    method: 'get',
    path: '/options',
    summary: '业务字典列表（4 类：计量单位/包装类型/包装颜色/扎带颜色），含使用次数；operator 可读',
    query: masterOptionListQuerySchema,
    response: masterOptionListSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/options',
    summary: '新增字典项（admin）；同类型名称唯一，排序默认按类型内追加；无删除',
    body: createMasterOptionSchema,
    response: masterOptionSchema,
    channel: 'web',
  },
  {
    method: 'put',
    path: '/options/{id}',
    summary: '全量修改字典项（admin）；被商品引用时不能改名，只能停用；停用不改写商品历史值',
    body: replaceMasterOptionSchema,
    response: masterOptionSchema,
    channel: 'web',
  },
  {
    method: 'patch',
    path: '/options/{id}',
    summary: '部分修改字典项（admin）；名称唯一、被引用不可改名、可停用/启用',
    body: updateMasterOptionSchema,
    response: masterOptionSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/options/legacy',
    summary:
      '存量自由文本清单：四列 distinct 值 + 使用商品数 + 是否已有同名字典项（只读）；totalRows=使用行数合计、totalItems=distinct 项数（P23-12，可选增量）；单次映射上限 1,000 个动作',
    response: masterOptionLegacyListSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/options/legacy/preview',
    summary:
      '预览存量映射（admin，零写入）：逐项映射到已有项/新建并映射/保留历史值；请求仅 actions（不含仅 apply 有意义的 expectedFingerprint，T8 F-04）；totalAffected=覆盖处数（应用响应 appliedRows 同义）、affectedProductCount=有效非保留动作命中的商品去重数、newOptionCount=有效 create 按(type,newName)去重且排除已存在(含停用)/计划内重复/无效项的预计新建数、planFingerprint=规范化计划(type/value/action/optionId/newName/memo)+目标项存在/启用状态+影响行数/商品集合+预计新项 的 sha256 摘要（K2）；>1,000 动作 422 MASTER_OPTION_PLAN_TOO_LARGE（data.limit/totalItems）',
    body: masterOptionLegacyPreviewRequestSchema,
    response: masterOptionLegacyPreviewSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/options/legacy/apply',
    summary:
      '应用存量映射（admin，单事务）：只改 master_products 四列 + 1 条汇总审计，不自动合并/不丢弃，可重跑；请求可选 expectedFingerprint，事务内按当前状态重算（含目标项存在/启用状态与影响集合），不一致 409 MASTER_OPTION_PLAN_CHANGED（零写入，要求重新预览；即使方案已因目标停用而失效也先 409），缺失按原行为（无效 422）；响应含 affectedProductCount；>1,000 动作 422 MASTER_OPTION_PLAN_TOO_LARGE（data.limit/totalItems）',
    body: masterOptionLegacyPlanSchema,
    response: masterOptionLegacyApplySchema,
    channel: 'web',
  },
];
