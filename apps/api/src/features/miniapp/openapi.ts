import {
  miniappCatalogLookupQuerySchema,
  miniappCatalogLookupSchema,
  miniappMeSchema,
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
];
