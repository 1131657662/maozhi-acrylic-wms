import {
  customFieldListQuerySchema,
  customFieldPageSchema,
  miniappCatalogOwnersQuerySchema,
  miniappCatalogOwnersSchema,
  miniappCatalogLookupQuerySchema,
  miniappCatalogLookupSchema,
  miniappDocsInboundListSchema,
  miniappDocsOutboundListSchema,
  miniappDocsQuerySchema,
  miniappInboundDocFieldsSchema,
  miniappMeSchema,
  miniappOutboundDocFieldsSchema,
  miniappStockQuerySchema,
  miniappStockSchema,
  miniappStockSnapshotQuerySchema,
  miniappStockSnapshotSchema,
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
    path: '/miniapp/stock/snapshot',
    channel: 'miniapp',
    query: miniappStockSnapshotQuerySchema,
    response: miniappStockSnapshotSchema,
    summary:
      '小程序库存一致快照（只读）：单 DB readSnapshot 内返回 aggregate（按包/吨）与 buckets（件重实桶）完整有界行/汇总（每层≤200行）、同快照标签匹配 labelMatch（带 label/pieceWeightGrams 时）与 sha256 规范哈希 snapshotVersion；超上限 complete=false 且 items 全为空（不返回部分行）；明细窄查询 ownerCode/productCode/warehouseCode；旧 /miniapp/stock 不变',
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
      '小程序出库单只读列表（批量读模型）：综合关键词/货主/仓库/状态/日期(业务日期或建单日)/分页；返回单据头摘要/数量/日期/状态/lineCount、关键词命中行 matchedLines 与 facets；不返回全部 lines（完整行走 /outbound/:id）；无计划日期字段，不返回 planDate',
  },
  {
    method: 'get',
    path: '/miniapp/docs/inbound',
    channel: 'miniapp',
    query: miniappDocsQuerySchema,
    response: miniappDocsInboundListSchema,
    summary:
      '小程序入库单只读列表（批量读模型）：综合关键词/货主/仓库/状态/日期(业务日期或建单日)/分页；返回单据头摘要/数量/日期/状态/lineCount、关键词命中行 matchedLines 与 facets；不返回全部 lines（完整行走 /inbound/:id）；不改旧 /inbound 前缀搜索语义',
  },
  {
    method: 'get',
    path: '/miniapp/custom-fields',
    channel: 'miniapp',
    query: customFieldListQuerySchema,
    response: customFieldPageSchema,
    summary:
      '小程序只读自定义字段定义列表：仅 miniapp 会话可读，复用既有对象类型/数据类型/状态/标签或字段键筛选与分页；不放宽 /master*，不返回字段值或写/回填能力',
  },
  {
    method: 'get',
    path: '/miniapp/docs/outbound/{id}/fields',
    channel: 'miniapp',
    response: miniappOutboundDocFieldsSchema,
    summary: '小程序出库单据字段上下文（只读）：返回表头/明细及关联对象已按货主能力裁剪的字段值、顺序与本地搜索键',
  },
  {
    method: 'get',
    path: '/miniapp/docs/inbound/{id}/fields',
    channel: 'miniapp',
    response: miniappInboundDocFieldsSchema,
    summary: '小程序入库单据字段上下文（只读）：返回表头/明细及关联对象已按货主能力裁剪的字段值、顺序与本地搜索键',
  },
];
