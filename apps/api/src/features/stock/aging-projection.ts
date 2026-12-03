import { STOCK_AGING_UPPER_DAYS, type StockAging } from '@wms/contracts';
import { applyFifo, emptyFifo, markFifoUnknown } from '../reports/fifo.ts';
import { bucketFifo } from '../reports/fifo-buckets.ts';
import { invalidEvent } from '../reports/accumulate.ts';
import { nullableInt, objectJson, optionalGrams } from '../reports/source-values.ts';
import type { LedgerEvent } from '../reports/types.ts';

const SHANGHAI_OFFSET_MS = 8 * 3_600_000;
const zero = () => [0, 0, 0, 0, 0, 0] as number[];

export interface AgingChain {
  layer: 'aggregate' | 'bucket';
  events: LedgerEvent[];
  /** 该层（桶为桶键）当前余额；未知时 null。 */
  closing: { packages: number; grams: number } | null;
  /** 聚合层的历史导入锚点（桶层无）。 */
  sourceRow?: unknown;
}
function chainMatchesStock(chain: AgingChain): boolean {
  const last = chain.events.at(-1);
  if (!last || !chain.closing) return false;
  if (last.afterGrams !== chain.closing.grams || last.afterPackages !== chain.closing.packages) return false;
  if (chain.layer !== 'aggregate') return true;
  const historical = chain.events.findLast((event) => event.historical);
  if (!historical) return true;
  const source = objectJson(chain.sourceRow);
  return (
    historical.afterPackages === nullableInt(source.stock_qty) &&
    historical.afterGrams === optionalGrams(source.stock_weight)
  );
}
/** 单层链 FIFO；返回五档与“该链无法归龄吨”。未知/非法链返回全未知。 */
function chainBins(chain: AgingChain, cutoffDay: string, asOf: string): number[] | null {
  const fifo = emptyFifo();
  let previous: LedgerEvent | undefined,
    invalidTime = false;
  for (const event of chain.events) {
    invalidTime ||=
      !event.localTime ||
      !event.postedAt ||
      Date.parse(event.postedAt) > Date.parse(asOf) ||
      Boolean(previous?.localTime && event.localTime < previous.localTime);
    if (invalidEvent(event) || (previous && previous.afterPackages !== event.beforePackages)) markFifoUnknown(fifo);
    applyFifo(fifo, event, event.afterGrams);
    previous = event;
  }
  if (invalidTime || !chainMatchesStock(chain)) markFifoUnknown(fifo);
  const bins = bucketFifo(fifo, cutoffDay, {
    closingGrams: chain.closing?.grams ?? null,
    upperDays: STOCK_AGING_UPPER_DAYS,
  });
  return bins.some((value: number | null) => value === null) ? null : (bins as number[]);
}
/**
 * P3-3b2b-2：逐层 FIFO 后合计（MULTI_OWNER_SPEC §13.4）；桶链按完整桶键一层。
 * 任一链缺证据只把该链余额计入“无法归龄”，不污染其他链。
 */
export function projectStockAging(chains: AgingChain[], asOf: string): StockAging {
  const cutoffDay = new Date(Date.parse(asOf) + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
  let closingGrams = 0,
    closingKnown = true;
  const totals = zero();
  for (const chain of chains) {
    if (!chain.closing) {
      closingKnown = false;
      continue;
    }
    closingGrams += chain.closing.grams;
    const bins = chainBins(chain, cutoffDay, asOf);
    if (!bins) {
      // 该链不可验证：其全部余额进“无法归龄”，不进入五档。
      continue;
    }
    for (let i = 0; i < totals.length; i++) totals[i]! += bins[i] ?? 0;
  }
  const aged = totals.slice(0, 5).reduce((sum, value) => sum + value, 0);
  return {
    agingBuckets: [totals[0]!, totals[1]!, totals[2]!, totals[3]!, totals[4]!],
    unagingGrams: closingKnown ? closingGrams - aged : Math.max(0, closingGrams - aged),
  };
}
