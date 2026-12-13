import { ANALYSIS, type Analysis } from '@wms/contracts';
import { dashboardLimits as limits } from './dashboard-copy';

type Movement = Pick<Analysis, 'comparison' | 'heatmap'>;
type Side = NonNullable<Analysis['comparison']['data']>['current'];

function ratio(value: number, total: number) {
  return ((value / total) * 100).toFixed(1) + '%';
}
export function stockEvidence(block: Analysis['aging']) {
  const aging = block.verification === 'failed' ? null : block.data;
  const closing = aging?.closingGrams ?? null;
  const unaged = aging?.unagedGrams ?? null;
  const unagedPercent =
    closing !== null && closing > 0 && unaged !== null && unaged >= 0 && unaged <= closing
      ? ratio(unaged, closing)
      : null;
  const buckets = aging?.buckets;
  let over90: string | null = null;
  if (
    block.verification === 'verified' &&
    closing !== null &&
    closing > 0 &&
    unaged === 0 &&
    buckets &&
    buckets.every((n) => n !== null && n >= 0) &&
    buckets.reduce<number>((a, b) => a + (b ?? 0), 0) === closing
  ) {
    over90 = ratio(
      buckets.slice(2).reduce<number>((a, b) => a + (b ?? 0), 0),
      closing,
    );
  }
  return { closing, unaged, unagedPercent, over90 };
}

export function netGrams(side?: Side) {
  return !side || side.inboundGrams === null || side.outboundGrams === null
    ? null
    : side.inboundGrams - side.outboundGrams;
}

export function periodSeries({ comparison, heatmap }: Movement, kind: 'inbound' | 'outbound') {
  const side = comparison.data?.current;
  if (
    !side ||
    comparison.verification !== 'verified' ||
    !heatmap.data ||
    heatmap.verification === 'failed' ||
    heatmap.basis !== comparison.basis ||
    heatmap.period.fromDay > side.fromDay ||
    heatmap.period.toDay < side.toDay
  )
    return null;
  const start = Date.parse(side.fromDay);
  const expected = (Date.parse(side.toDay) - start) / ANALYSIS.dayMs + 1;
  if (expected < 1 || expected > ANALYSIS.heatmapDays) return null;
  const days = heatmap.data.days.filter(({ day }) => day >= side.fromDay && day <= side.toDay);
  if (days.length !== expected) return null;
  const values: number[] = [];
  for (const [i, row] of days.entries()) {
    if (Date.parse(row.day) !== start + i * ANALYSIS.dayMs) return null;
    const n = kind === 'inbound' ? row.inboundGrams : row.outboundGrams === null ? null : -row.outboundGrams;
    if (n === null || n < 0) return null;
    values.push(n || 0);
  }
  const total = values.reduce((sum, n) => sum + n, 0);
  return total > 0 && total === side[`${kind}Grams`] ? values : null;
}

export function rankingShare(data: Movement & Pick<Analysis, 'tops'>, kind: 'products' | 'customers' | 'owners') {
  const { tops, comparison } = data;
  const current = comparison.data?.current;
  const rows = tops.data?.[kind];
  const direction = kind === 'owners' ? 'inbound' : 'outbound';
  if (
    !current ||
    !rows?.length ||
    tops.verification !== 'verified' ||
    tops.basis !== comparison.basis ||
    tops.period.fromDay !== current.fromDay ||
    tops.period.toDay !== current.toDay ||
    !periodSeries(data, direction)
  )
    return null;
  const total = current[`${direction}Grams`];
  if (!total || total < 0) return null;
  // Product and customer rankings describe the same outbound net amount. A reversal
  // visible in either ranking invalidates both percentages, including the summary.
  if (kind !== 'owners') {
    const other = tops.data?.[kind === 'products' ? 'customers' : 'products'];
    if (other?.length && rankedSubtotal(other, 'outbound', total) === null) return null;
  }
  const first = rankedSubtotal(rows, direction, total);
  return first === null ? null : ratio(first, total);
}

function rankedSubtotal(
  rows: NonNullable<Analysis['tops']['data']>['products'],
  direction: 'inbound' | 'outbound',
  total: number,
) {
  if (new Set(rows.map((r) => r.code)).size !== rows.length) return null;
  let sum = 0,
    first = 0;
  for (const [i, r] of rows.entries()) {
    if (
      !r.code.trim() ||
      r.rankedGrams <= 0 ||
      r.inboundGrams < 0 ||
      r.outboundGrams < 0 ||
      r.rankedGrams !== r[`${direction}Grams`] ||
      (i > 0 && r.rankedGrams > rows[i - 1]!.rankedGrams)
    )
      return null;
    sum += r.rankedGrams;
    if (i < limits.topVisible) first += r.rankedGrams;
  }
  if (sum > total || (rows.length < ANALYSIS.topLimit && sum !== total)) return null;
  return first;
}
