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
      '出入库明细，默认入账口径；支持重述、截止时间与双水位、未归期及分类桥接，实际余额独立保留；统一 meta/summary/chart/related 信封',
    channel: 'web',
    query: reportQuerySchema,
    response: reportDetailsSchema,
  },
  {
    method: 'get',
    path: '/web/reports/stock-summary',
    summary:
      '收发存汇总：groupBy=product|warehouse|owner；期初/入库/出库/调整/其他/期末/差额同快照，单数按业务单号去重；图表与表格同 asOf；trendMonths 只扩展图表趋势区间（chart.range），activity 行过滤并返回 summary.movementCounts 全量计数，支持 activity/数值列服务端排序',
    channel: 'web',
    query: reportStockSummaryQuerySchema,
    response: reportStockSummarySchema,
  },
  {
    method: 'get',
    path: '/web/reports/turnover',
    summary:
      '吨数净出库除以完整日逐日日终平均库存；chart.emptyReason=insufficient-points 表示不足 2 个完整月，不画趋势；category=noOutbound/calculable/empty 行过滤并返回 summary.categories 全量计数，支持 risk/turnoverDays/averageInventory/netOutboundGrams 服务端排序',
    channel: 'web',
    query: reportTurnoverQuerySchema,
    response: reportTurnoverSchema,
  },
  {
    method: 'get',
    path: '/web/reports/aging',
    summary:
      '截止水位吨数 FIFO 库龄五档；全部不可归龄/不可验证时 chart.emptyReason 给原因，不补 0、不画空坐标轴；quick=over90/unaged 行过滤并返回 summary.quickCounts 全量计数',
    channel: 'web',
    query: reportAgingQuerySchema,
    response: reportAgingSchema,
  },
  {
    method: 'get',
    path: '/web/reports/count-variance',
    summary:
      '盘点差异：只读 stocktakes/cycle_counts；差异行=包数或吨数任一不同，方向先吨后包；默认 scope=diff，summary.accuracy=1−有差异行/盘点总行；返回 basis/watermarks/balanceMode/inventoryBasis，无 report 收发存对账',
    channel: 'web',
    query: reportCountVarianceQuerySchema,
    response: reportCountVarianceSchema,
  },
];
