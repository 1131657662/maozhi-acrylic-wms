import {
  reportQuerySchema,
  reportDetailsSchema,
  reportStockSummaryQuerySchema,
  reportStockSummarySchema,
  reportTurnoverQuerySchema,
  reportAgingQuerySchema,
  reportTurnoverSchema,
  reportAgingSchema,
  reportCountVarianceQuerySchema,
  reportCountVarianceSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';
/**
 * P9 六张报表的后端读接口：kinds 固定为 report-details / report-stock-summary /
 * report-turnover / report-aging / report-count-variance（库存流水复用 /web/stock/journal）。
 * 月度汇总已下线：旧 `/reports/monthly` 只在 Web 侧隐藏重定向，不再有 API kind。
 */
export const reportOperations: Operation[] = [
  {
    method: 'get',
    path: '/web/reports/details',
    summary:
      '出入库明细，默认入账口径；支持重述、截止时间与双水位、未归期及分类桥接，实际余额独立保留；统一 meta/summary/chart/related 信封；P20：types 继续支持 reversal/correction（明细自身可准确表达撤销，旧 URL types=reversal 保留）；related 按目标 schema 白名单产出并保留 asOf；P20 t29 range-exact：明细→流水仅在方向/类型范围可精确表达时产出 stock-journal 链接并映射 types（单方向须 types 同时含该方向与 reversal 且不含 correction，映射为该方向；无方向/双向须 inbound 与 reversal、outbound 与 reversal 同时选中/不选中，映射为对应 family + correction；缺省 types→inbound,outbound,correction，inbound,outbound,reversal→inbound,outbound，correction→correction），其余（单方向-only、movement=inbound&types=inbound、仅 types=inbound、不符合上述 inbound/outbound 与 reversal 对齐条件的 reversal 混合如仅 types=reversal、无方向/双向 types=inbound,reversal 或 outbound,reversal、types=reversal,correction，以及单方向含 correction 等）不产出该链接，由 Web 隐藏/禁用并提示；当流水作为相关分析来源时，report-details 链接仅由流水的精确映射产出（见 /web/stock/journal），汇总/周转/库龄等其它来源的 report-details 链接仍按各自目标白名单产出；旧流水 URL types=reversal 由 Web 规范化；日期倒置/超长分别 422 REPORT_RANGE，未来日期 REPORT_FUTURE',
    channel: 'web',
    query: reportQuerySchema,
    response: reportDetailsSchema,
  },
  {
    method: 'get',
    path: '/web/reports/stock-summary',
    summary:
      '收发存汇总：groupBy=product|warehouse|owner；期初/入库/出库/调整/其他/期末/差额同快照，单数按业务单号去重；图表与表格同 asOf；trendMonths 只扩展图表趋势区间（chart.range），activity 行过滤并返回 summary.movementCounts 全量计数，支持 activity/数值列服务端排序；P20（R06）：movement/movements/types 仅旧调用方兼容接收但不生效，meta.filters 与 related 均不携带（仅汇总，不泛化明细/流水）；仓库 facet count 为当前筛选下的报表行数；related 按目标 schema 白名单；日期倒置/超长分别 422 REPORT_RANGE',
    channel: 'web',
    query: reportStockSummaryQuerySchema,
    response: reportStockSummarySchema,
  },
  {
    method: 'get',
    path: '/web/reports/turnover',
    summary:
      '吨数净出库除以完整日逐日日终平均库存；chart.emptyReason=insufficient-points 表示不足 2 个完整月，不画趋势；P20（R07）：emptyReason=unverifiable 表示完整月≥2 但可计算 turnoverDays 的点不足 2 个（含全部为空），具体原因在 chart.reasons；category=noOutbound/calculable/empty 行过滤并返回 summary.categories 全量计数，支持 risk/turnoverDays/averageInventory/netOutboundGrams 服务端排序；related 按目标 schema 白名单且不向明细/汇总携带 category；日期倒置/超长分别 422 REPORT_RANGE',
    channel: 'web',
    query: reportTurnoverQuerySchema,
    response: reportTurnoverSchema,
  },
  {
    method: 'get',
    path: '/web/reports/aging',
    summary:
      '截止水位吨数 FIFO 库龄五档；全部不可归龄/不可验证时 chart.emptyReason 给原因，不补 0、不画空坐标轴；quick=over90/unaged 行过滤并返回 summary.quickCounts 全量计数；P20（R03）：aging→details 的 related 去掉 cutoffDay/band/quick 并保留期间/asOf，目标 schema 可解析；日期倒置/超长分别 422 REPORT_RANGE',
    channel: 'web',
    query: reportAgingQuerySchema,
    response: reportAgingSchema,
  },
  {
    method: 'get',
    path: '/web/reports/count-variance',
    summary:
      '盘点差异：只读 stocktakes/cycle_counts；差异行=包数或吨数任一不同，方向先吨后包；默认 scope=diff，summary.accuracy=1−有差异行/盘点总行；返回 basis/watermarks/balanceMode/inventoryBasis，无 report 收发存对账；P20（N11）：差异方向 direction=all|surplus|shortage 与表头排序 sortBy+sortDirection 分离，旧 direction=asc|desc 不接受（由 Web 归一化）；P20（N16）：related→流水不带 basis=posted 等不支持条件；仓库 facet count 为报表行数；日期倒置/超长分别 422 REPORT_RANGE',
    channel: 'web',
    query: reportCountVarianceQuerySchema,
    response: reportCountVarianceSchema,
  },
];
