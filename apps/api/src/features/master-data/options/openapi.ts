import {
  createMasterOptionSchema,
  masterOptionLegacyApplySchema,
  masterOptionLegacyListSchema,
  masterOptionLegacyPlanSchema,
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
    summary: '存量自由文本清单：四列 distinct 值 + 使用商品数 + 是否已有同名字典项（只读）',
    response: masterOptionLegacyListSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/options/legacy/preview',
    summary: '预览存量映射影响行数（admin）：逐项映射到已有项/新建并映射/保留历史值；零写入',
    body: masterOptionLegacyPlanSchema,
    response: masterOptionLegacyPreviewSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/options/legacy/apply',
    summary:
      '应用存量映射（admin，单事务）：只改 master_products 四列 + 1 条汇总审计，不自动合并/不丢弃，可重跑',
    body: masterOptionLegacyPlanSchema,
    response: masterOptionLegacyApplySchema,
    channel: 'web',
  },
];
