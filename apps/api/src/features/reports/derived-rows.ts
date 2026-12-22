import type { ReportAgingQuery, ReportAgingRow, ReportTurnoverQuery, ReportTurnoverRow } from '@wms/contracts';
import { ageBuckets, applyFifo, emptyFifo, markFifoUnknown } from './fifo.ts';
import { snapshotPeriod, periodCounts, shiftDay, stateReasons } from './derived-common.ts';
import type { Cell, LedgerEvent, Projection } from './types.ts';
import type { DatedEvent } from './restated-events.ts';
import { turnoverBasis } from './turnover-basis.ts';
import { reportCopy } from './copy.ts';

const turnoverFormula =
  '周转率 = 有效出库量 ÷ 平均库存；周转天数 = 统计天数 ÷ 周转率；平均库存 = 每日库存之和 ÷ 统计天数；有效出库按吨统计，含更正与撤销';
const agingBasis =
  '按库存流水的入账顺序逐笔计算库龄；按包数和吨数登记的库存，以及按件重登记的每类货物分别按先进先出计算后再合计；优先按业务日期，没有业务日期时按上海入账日期；吨数先进先出；已耗用入库撤销后剩余余额无法确定库龄';

function commonFields(kind: string, query: { fromDay: string; toDay: string }, cell: Cell, projection: Projection) {
  const period = snapshotPeriod(query, projection),
    countToDay = period.throughDay,
    state = cell.periods.get('range')!;
  return {
    id: JSON.stringify([kind, cell.warehouseCode, cell.productCode]),
    warehouseCode: cell.warehouseCode,
    warehouseName: cell.warehouseName,
    productCode: cell.productCode,
    productName: cell.productName,
    // P18：读模型层按商品编码从 master_products.model 回填，此处先占位。
    productModel: '',
    source: projection.metadata.source,
    timeStatus: projection.metadata.timeStatus,
    watermark: projection.metadata.watermark,
    checkState: state.checkState,
    reasons: stateReasons(cell),
    ...periodCounts(cell.events ?? [], query.fromDay, countToDay),
    fromDay: query.fromDay,
    toDay: query.toDay,
  };
}

export function turnoverRow(
  query: ReportTurnoverQuery,
  cell: Cell,
  projection: Projection,
  restated?: DatedEvent[],
): ReportTurnoverRow {
  const common = commonFields('report-turnover', query, cell, projection),
    { period, balances, netOutboundGrams, reasons, averageGrams, turns, turnoverDays } = turnoverBasis(
      query,
      cell,
      projection,
      restated,
    );
  return {
    ...common,
    days: period.days.length,
    completeDays: balances.completeDays,
    netOutboundGrams: projection.chronological ? netOutboundGrams : null,
    dailyClosingGramsSum: balances.sumGrams,
    averageInventory: averageGrams === null ? null : (averageGrams / 1_000_000).toFixed(4),
    turns:
      turns === null
        ? netOutboundGrams === 0 && averageGrams !== null && averageGrams > 0
          ? '0.0000'
          : null
        : turns.toFixed(4),
    turnoverDays: turnoverDays === null ? null : turnoverDays.toFixed(1),
    formula: `${turnoverFormula}${restated ? reportCopy.restatedTurnoverBasis : ''}；统计天数 ${period.days.length} 天；平均库存 ${averageGrams === null ? '不可验证' : (averageGrams / 1_000_000).toFixed(4) + ' 吨'}`,
    checkState: reasons.length ? '不可验证' : common.checkState,
    reasons: reasons.slice(0, 12),
  };
}

interface AgingChainView {
  layer: 'aggregate' | 'bucket';
  events: LedgerEvent[];
  closing: { packages: number; grams: number } | null;
}
/** 按层链分组：聚合层一条，件重桶层每个完整桶键一条。 */
function agingChains(cell: Cell, cutoffDay: string): AgingChainView[] {
  const events = cell.events ?? [],
    end = shiftDay(cutoffDay, 1) + ' 00:00:00',
    byChain = new Map<string, LedgerEvent[]>();
  for (const event of events) {
    const group = byChain.get(event.chainKey) ?? [];
    group.push(event);
    byChain.set(event.chainKey, group);
  }
  function closing(
    chainEvents: LedgerEvent[],
    chainKey: string,
    layer: 'aggregate' | 'bucket',
  ): AgingChainView['closing'] {
    const next = chainEvents.find((event) => event.localTime !== null && event.localTime >= end);
    if (next)
      return next.beforePackages === null || next.beforeGrams === null
        ? null
        : { packages: next.beforePackages, grams: next.beforeGrams };
    const last = chainEvents.at(-1);
    if (last)
      return last.afterPackages === null || last.afterGrams === null
        ? null
        : { packages: last.afterPackages, grams: last.afterGrams };
    const chain = cell.chains.get(chainKey);
    if (chain?.snapshotPackages != null && chain.snapshotGrams != null)
      return { packages: chain.snapshotPackages, grams: chain.snapshotGrams };
    if (layer === 'aggregate' && cell.snapshotPackages != null && cell.snapshotGrams != null)
      return { packages: cell.snapshotPackages, grams: cell.snapshotGrams };
    return layer === 'bucket' ? null : { packages: 0, grams: 0 };
  }
  const chains: AgingChainView[] = [];
  const aggregateEvents = [...byChain.values()].find((group) => group[0]!.inventoryLayer === 'aggregate') ?? [];
  chains.push({
    layer: 'aggregate',
    events: aggregateEvents,
    closing: closing(aggregateEvents, 'aggregate', 'aggregate'),
  });
  for (const group of byChain.values())
    if (group[0]!.inventoryLayer === 'bucket')
      chains.push({ layer: 'bucket', events: group, closing: closing(group, group[0]!.chainKey, 'bucket') });
  return chains;
}
function chainBins(chain: AgingChainView, cutoffDay: string, known: boolean): number[] | null {
  if (!known) return null;
  const fifo = emptyFifo();
  let previous: LedgerEvent | undefined;
  for (const event of chain.events) {
    if (!event.localTime) {
      markFifoUnknown(fifo);
      break;
    }
    if (previous && previous.afterPackages !== event.beforePackages) markFifoUnknown(fifo);
    applyFifo(fifo, event, event.afterGrams);
    previous = event;
  }
  const bins = ageBuckets(fifo, cutoffDay, chain.closing?.grams ?? null);
  return bins.some((value) => value === null) ? null : (bins as number[]);
}
/**
 * P3-3b2b-2：库龄按层 FIFO 后合计（聚合层 + 每个实桶键），影子桶不计；
 * 任一链缺证据只把该链余额计入“无法归龄”，不污染其他链。
 */
export function agingRow(query: ReportAgingQuery, cell: Cell, projection: Projection): ReportAgingRow {
  const common = commonFields('report-aging', query, cell, projection),
    chains = agingChains(cell, query.cutoffDay),
    reasons = [...common.reasons],
    totals = [0, 0, 0, 0, 0];
  let closingPackages: number | null = 0,
    closingGrams: number | null = 0,
    knownChain = true,
    knownAges = false;
  for (const chain of chains) {
    if (!chain.closing) {
      knownChain = false;
      closingPackages = null;
      closingGrams = null;
      continue;
    }
    if (closingPackages !== null) closingPackages += chain.closing.packages;
    if (closingGrams !== null) closingGrams += chain.closing.grams;
    // 只按链路自身证据判定：合并行不可验证（例如另一链锚点/断链）不得连坐干净链（T4-F3）。
    const bins = chainBins(chain, query.cutoffDay, projection.chronological);
    if (!bins) continue;
    knownAges = true;
    for (let index = 0; index < totals.length; index++) totals[index]! += bins[index] ?? 0;
  }
  const agedGrams = totals.reduce((sum, value) => sum + value, 0),
    unagedGrams = closingGrams === null ? null : closingGrams - agedGrams;
  if (knownChain && unagedGrams !== 0 && closingGrams !== 0) reasons.push('FIFO 层证据不完整或不能与截止库存核对，剩余余额无法归龄');
  if (closingGrams === null) reasons.push('截止日余额缺少可靠边界，不填零');
  if (!projection.chronological) reasons.push('入账顺序与本地时间不单调，FIFO 年龄不可验证');
  return {
    ...common,
    cutoffDay: query.cutoffDay,
    closingPackages,
    closingGrams,
    age0To30Grams: closingGrams === null || !knownAges ? null : totals[0]!,
    age31To90Grams: closingGrams === null || !knownAges ? null : totals[1]!,
    age91To180Grams: closingGrams === null || !knownAges ? null : totals[2]!,
    age181To365Grams: closingGrams === null || !knownAges ? null : totals[3]!,
    ageOver365Grams: closingGrams === null || !knownAges ? null : totals[4]!,
    unagedGrams: closingGrams === null ? null : knownAges ? closingGrams - agedGrams : closingGrams,
    coverage:
      closingGrams && closingGrams > 0 && unagedGrams !== null
        // P20-27/N12：覆盖率最终展示 1 位小数（计算仍全精度，不先舍入）。
        ? (((closingGrams - unagedGrams) / closingGrams) * 100).toFixed(1) + '%'
        : null,
    fifoBasis: agingBasis,
    checkState: reasons.length ? '不可验证' : common.checkState,
    reasons: reasons.slice(0, 12),
  };
}

export function derivedRows(
  kind: 'report-turnover' | 'report-aging',
  query: ReportTurnoverQuery | ReportAgingQuery,
  cells: Cell[],
  projection: Projection,
  restated?: DatedEvent[],
) {
  return kind === 'report-turnover'
    ? cells.map((cell) => turnoverRow(query as ReportTurnoverQuery, cell, projection, restated))
    : cells.map((cell) => agingRow(query as ReportAgingQuery, cell, projection));
}
