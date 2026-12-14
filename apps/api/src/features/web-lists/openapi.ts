import {
  webInboundQuerySchema,
  webOutboundQuerySchema,
  webStockQuerySchema,
  webStockQueryListSchema,
  webAuditQuerySchema,
  webInboundListSchema,
  webOutboundListSchema,
  webAuditListSchema,
  webAuditDetailSchema,
  webStatusOptionsSchema,
  batchPreviewCommandSchema,
  batchPreviewResponseSchema,
  stockJournalReportQuerySchema,
  stockJournalReportSchema,
  webStockImageQuerySchema,
  webStockImageResultSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const webListOperations: Operation[] = [
  {
    method: 'post',
    path: '/web/lifecycle/batch-preview',
    summary: '一次返回 1–50 单的撤销资格/数量/原业务日/阻断原因；只读，不写库存/审计',
    channel: 'web',
    body: batchPreviewCommandSchema,
    response: batchPreviewResponseSchema,
  },
  {
    method: 'get',
    path: '/web/lists/inbound',
    summary:
      'Web 入库分页；登记时间、原始状态与入账状态独立筛选；返回当前查询全量 summary 与排除状态 facet 的 statusCounts',
    query: webInboundQuerySchema,
    response: webInboundListSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/lists/outbound',
    summary: 'Web 出库分页；计划与扫码实绩分别汇总；返回全量 summary/statusCounts 与未知状态计数',
    query: webOutboundQuerySchema,
    response: webOutboundListSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/lists/stock',
    summary:
      'Web 库存分页、全筛选在库小计/汇总与仓库条、本页待发/可发/FIFO 库龄、商品规格与最近变动；统一读取快照；P19 新增精确 cells（≤200，响应 selection 命中/缺失/零库存）、综合搜索 searchText+searchField+searchExact（NFKC/分组/字段权限）、分行取消单货主单商品限制（全部层聚合行归「未记录/未分批」）、列表按有效可见字段补品类/包装/颜色/单位/动态属性',
    query: webStockQuerySchema,
    response: webStockQueryListSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/stock/customer-image',
    summary:
      'P19 客户图只读数据：单货主；入参 warehouseCodes/productCodes/精确 cells、layer、split=product|warehouse|batch|grade|batch-grade|pieceWeight、stockBasis=onHand|available、fields（externalCode/categoryCode/packageType/packageColor/strapColor/unit/cf:<key>，按有效货主 visible && exportable 裁剪，显式请求关闭字段 422）；返回全量分组行（rowCount/total，不 200 截断）、asOf/watermark；按批号/等级/逐桶无可发分配依据时 available=null + unallocated + batchWarning；不生成图片、不写库',
    query: webStockImageQuerySchema,
    response: webStockImageResultSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/lists/audit',
    summary: '近 7 天统一安全记录分页；不读取原始 JSON',
    query: webAuditQuerySchema,
    response: webAuditListSchema,
    safeEnvelope: true,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/lists/audit/{id}',
    summary: '服务端结构化变化与关联摘要；原始数据需专用入口',
    response: webAuditDetailSchema,
    safeEnvelope: true,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/stock/journal',
    summary:
      'P9 库存流水报表：复用 stock_journal；按上海入账日/货主/仓库/商品/层/类型/来源单筛选；asOf 同时是数据上界与快照水位（水位=asOf 前最大 id），期末结存上界 min(nextDay(toDay), asOf)；返回分页/合计/KPI/facet/emptyReason',
    query: stockJournalReportQuerySchema,
    response: stockJournalReportSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/lists/{kind}/statuses',
    summary: '入库/出库原始状态选项，保留未知值和空值',
    response: webStatusOptionsSchema,
    channel: 'web',
  },
];
