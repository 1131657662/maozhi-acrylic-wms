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
      'Web 入库分页；登记时间、原始状态与入账状态独立筛选；UIC-3 documentNo 仅匹配入库单号（receipt_no 包含）、containerNo 匹配表头柜号（包含，二者 AND）；旧 keyword 仍兼容（单号或表头柜号合并口径）；返回当前查询全量 summary 与排除状态 facet 的 statusCounts',
    query: webInboundQuerySchema,
    response: webInboundListSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/lists/outbound',
    summary:
      'Web 出库分页；计划与扫码实绩分别汇总；P21 行带全部 trips[]（含取消，逐趟车号/柜号）与 tripVehicleSummary/tripContainerSummary（有效趟次=非取消、去重计数）；UIC-3 documentNo 仅匹配出库单号（order_no 包含）；containerNo 包含筛选（计划柜号或任意趟次柜号，EXISTS 去重，p61Ready=false 仅计划）；旧 keyword 仍兼容（单号/计划柜号/任意趟柜号合并口径）；返回全量 summary/statusCounts 与未知状态计数',
    query: webOutboundQuerySchema,
    response: webOutboundListSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/lists/stock',
    summary:
      'Web 库存分页、全筛选在库小计/汇总与仓库条、本页待发/可发/FIFO 库龄、商品规格与最近变动；统一读取快照；P19 新增精确 cells（≤200，响应 selection 命中/缺失/零库存）、综合搜索 searchText+searchField+searchExact（NFKC/分组/字段权限）、分行取消单货主单商品限制（全部层聚合行归「未记录/未分批」）、列表按有效可见字段补品类/包装/颜色/单位/动态属性；P20：cells 支持对象数组与精确层/批号/等级/件重身份（旧三元组整格兼容），对象 cells 严格校验未知额外键、类型/件重上限、跨字段矛盾（P20-24）；selection 增 outOfScope（筛选外/不可见）并与 missing（无当前库存）区分；非法/未知码/未知额外键/超限/跨字段或层矛盾 422 STOCK_CELLS_INVALID/STOCK_QUERY_INVALID；行/汇总增 pendingUnknown/availableUnknown 未知标记与 identityKey，结果回显 layer（N07/S01/S03/S09/N03）',
    query: webStockQuerySchema,
    response: webStockQueryListSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/stock/customer-image',
    summary:
      'P19 客户图只读数据：单货主；入参 warehouseCodes/productCodes/精确 cells、layer、split=product|warehouse|batch|grade|batch-grade|pieceWeight、stockBasis=onHand|available、fields（externalCode/categoryCode/packageType/packageColor/strapColor/unit/cf:<key>，按有效货主 visible && exportable 裁剪，显式请求关闭字段 422）；返回全量分组行（rowCount/total，不 200 截断）、asOf/watermark；按批号/等级/逐桶无可发分配依据时 available=null + unallocated + batchWarning；不生成图片、不写库；P20：cells 支持精确层/批号/等级/件重身份，结果级增 hasGap/gap/blocked/blockReason（stockBasis=available 且任一仓×品格存在计划缺口或待发未知时 blocked，禁止可发图），行级增 gap/gapWarehouseCount/identityKey/pendingUnknown；selected/list 保留 layer 与精确桶身份（S01/S02/S03/S09/N09）',
    query: webStockImageQuerySchema,
    response: webStockImageResultSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/web/lists/audit',
    summary:
      '近 7 天统一安全记录分页；不读取原始 JSON；P22 服务端 category=business|identity|configuration（按 audit-registry 动作映射，未登记/历史归 business）与 actor（操作人，trim 精确匹配）在完整查询范围过滤；统计/时间线/导出同谓词同水位',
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
      'P9 库存流水报表：复用 stock_journal；按上海入账日/货主/仓库/商品/层/类型/来源单筛选；asOf 同时是数据上界与快照水位（水位=asOf 前最大 id），期末结存上界 min(nextDay(toDay), asOf)；返回分页/合计/KPI/facet/emptyReason；P20：精确过滤新增 warehouseCodes/productCode（旧模糊 warehouse/product 保留并 AND），owner 未传仍默认仅启用货主（N06）；类型域不含 reversal（旧流水 URL types=reversal 由 Web 规范化不发送，直接请求 422），correction 保留（R05）；related 按目标 schema 白名单产出并保留 asOf/types/精确条件（N04/N13）；P20 t29 range-exact 相关分析：流水→明细仅当 types 集合为 {inbound}/{outbound}/{inbound,outbound}/{correction}/{inbound,outbound,correction} 时产出 report-details 链接，分别映射 movement=inbound&types=inbound,reversal / movement=outbound&types=outbound,reversal / types=inbound,outbound,reversal / types=correction / types=inbound,outbound,reversal,correction；无 types（流水默认含 adjustment/stocktake/import/unknown 全部 family）、含这些类型或与可表达类型混合、inbound,correction 或 outbound,correction 等不可精确表达时不产出 report-details 链接（report-stock-summary 链接保留）；明细→流水仅按 /web/reports/details 所述 range-exact 条件产出 stock-journal 链接（方向/类型含 reversal 或 correction 时仅可精确表达的组合映射，如单方向需 types 含该方向与 reversal 且不含 correction、无方向/双向需 inbound/outbound 与 reversal 对齐），不可精确表达时不产出该链接，由 Web 隐藏/禁用并提示；P20-24/N16：fromDay/toDay 倒置/超长在 schema 前 422 REPORT_RANGE（具体中文原因），合法/旧参数（warehouse/product/types/owner/layer/sourceNo）不回退，未来/asOf 仍按 REPORT_FUTURE 校验',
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
