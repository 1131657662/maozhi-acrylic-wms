import {
  miniappCatalogOwnersQuerySchema,
  miniappCatalogOwnersSchema,
  miniappCatalogLookupQuerySchema,
  miniappCatalogLookupSchema,
  miniappMeSchema,
  miniappStockQuerySchema,
  miniappStockSchema,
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
];
