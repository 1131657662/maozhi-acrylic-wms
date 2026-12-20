import {
  miniappCatalogOwnersQuerySchema,
  miniappCatalogOwnersSchema,
  miniappCatalogLookupQuerySchema,
  miniappCatalogLookupSchema,
  miniappDocsInboundListSchema,
  miniappDocsOutboundListSchema,
  miniappDocsQuerySchema,
  miniappMeSchema,
  miniappStockQuerySchema,
  miniappStockSchema,
  miniappStockWarehousesSchema,
  miniappWorkHistoryQuerySchema,
  miniappWorkHistorySchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

/** P13-WX 小程序只读接口（仅 miniapp 会话）。 */
export const miniappReadOperations: Operation[] = [
  {
    method: 'get',
    path: '/miniapp/me',
    channel: 'miniapp',
    response: miniappMeSchema,
    summary: '小程序账号读取：用户名/显示名/角色/绑定状态与最近登录；不返回 OpenID、appid 或令牌',
  },
  {
    method: 'get',
    path: '/miniapp/work-history',
    channel: 'miniapp',
    query: miniappWorkHistoryQuerySchema,
    response: miniappWorkHistorySchema,
    summary: '我的作业/回执：当前账号 recorded_by 的作业项，服务端状态/时间/待核对原因，分页只读；不新建表',
  },
  {
    method: 'get',
    path: '/miniapp/catalog-lookup',
    channel: 'miniapp',
    query: miniappCatalogLookupQuerySchema,
    response: miniappCatalogLookupSchema,
    summary: '独立条码资料查询：必填货主，当前货主当前发布目录单码；最小字段，无内部 UUID/来源组键',
  },
  {
    method: 'get',
    path: '/miniapp/stock',
    channel: 'miniapp',
    query: miniappStockQuerySchema,
    response: miniappStockSchema,
    summary:
      '小程序只读双层库存：聚合层 aggregate（按包/吨）+ 件重实桶层 buckets（is_shadow=0）；可按货主/仓库/商品/关键词筛选分页，两层各给 total 与 summary，不混层相加',
  },
  {
    method: 'get',
    path: '/miniapp/catalog-owners',
    channel: 'miniapp',
    query: miniappCatalogOwnersQuerySchema,
    response: miniappCatalogOwnersSchema,
    summary: '已发布目录的货主候选（只读）：含无库存/无出库单的已发布目录货主；不含未发布/无目录货主；只返回 ownerCode/ownerName',
  },
  {
    method: 'get',
    path: '/miniapp/stock/warehouses',
    channel: 'miniapp',
    response: miniappStockWarehousesSchema,
    summary:
      '小程序按仓双层只读汇总：aggregate（按包/吨）与 buckets（is_shadow=0 且 pieces>0）分别按仓汇总并给服务端总计，两层不相加；仅列有库存仓库',
  },
  {
    method: 'get',
    path: '/miniapp/docs/outbound',
    channel: 'miniapp',
    query: miniappDocsQuerySchema,
    response: miniappDocsOutboundListSchema,
    summary:
      '小程序出库单只读列表：综合关键词/货主/仓库/状态/日期(业务日期或建单日)/分页；返回单据头、紧凑行、命中行 matchedLines 与筛选候选 facets；无计划日期字段，不返回 planDate',
  },
  {
    method: 'get',
    path: '/miniapp/docs/inbound',
    channel: 'miniapp',
    query: miniappDocsQuerySchema,
    response: miniappDocsInboundListSchema,
    summary:
      '小程序入库单只读列表：综合关键词/货主/仓库/状态/日期(业务日期或建单日)/分页；返回单据头、紧凑行、命中行 matchedLines 与筛选候选 facets；不改旧 /inbound 前缀搜索语义',
  },
];
