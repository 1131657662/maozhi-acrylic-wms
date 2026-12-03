import type { ReportMonthlyRow } from '@wms/contracts';
import type { CellChain, LedgerEvent, Period } from './types.ts';
import { chainFor, mark } from './periods.ts';
import { addExact } from './arithmetic.ts';
import { reportCopy } from './copy.ts';
import type { Cell } from './types.ts';

export function addMovement(row: ReportMonthlyRow, event: LedgerEvent): void {
  // Correction breakdown is informational: its signed delta is already in effective inbound/outbound.
  row.correctionPackages = addExact(row.correctionPackages, event.correctionOffsetPackages);
  row.correctionGrams = addExact(row.correctionGrams, event.correctionOffsetGrams);
  if (event.operationType === 'stock.correct') {
    row.correctionPackages = addExact(row.correctionPackages, event.deltaPackages);
    row.correctionGrams = addExact(row.correctionGrams, event.deltaGrams);
  }
  const q = event.packages,
    g = event.weightGrams;
  if (event.family === 'inbound') {
    row.inboundPackages = addExact(row.inboundPackages, q);
    row.inboundGrams = addExact(row.inboundGrams, g);
    if (event.reverse) {
      row.inboundReversedPackages = addExact(row.inboundReversedPackages, q);
      row.inboundReversedGrams = addExact(row.inboundReversedGrams, g);
    } else {
      row.inboundConfirmedPackages = addExact(row.inboundConfirmedPackages, q);
      row.inboundConfirmedGrams = addExact(row.inboundConfirmedGrams, g);
    }
  } else if (event.family === 'outbound') {
    row.outboundPackages = addExact(row.outboundPackages, q);
    row.outboundGrams = addExact(row.outboundGrams, g);
    if (event.reverse) {
      row.outboundReversedPackages = addExact(row.outboundReversedPackages, q);
      row.outboundReversedGrams = addExact(row.outboundReversedGrams, g);
    } else {
      row.outboundConfirmedPackages = addExact(row.outboundConfirmedPackages, q);
      row.outboundConfirmedGrams = addExact(row.outboundConfirmedGrams, g);
    }
  } else {
    const group = ['count', 'import'].includes(event.family) ? 'adjustment' : 'otherMovement';
    row[`${group}Packages`] = addExact(row[`${group}Packages`], event.deltaPackages);
    row[`${group}Grams`] = addExact(row[`${group}Grams`], event.deltaGrams);
    if (event.family !== 'correction') {
      row[`${event.family}Packages`] = addExact(row[`${event.family}Packages`], event.deltaPackages);
      row[`${event.family}Grams`] = addExact(row[`${event.family}Grams`], event.deltaGrams);
    }
    if (event.family === 'unknown' || event.family === 'correction') mark(row, reportCopy.unknown);
  }
}
export function invalidEvent(event: LedgerEvent): string | null {
  if (
    event.beforePackages === null ||
    event.beforeGrams === null ||
    event.afterPackages === null ||
    event.afterGrams === null
  )
    return reportCopy.missingBalance;
  if (
    event.beforePackages + event.deltaPackages !== event.afterPackages ||
    event.beforeGrams + event.deltaGrams !== event.afterGrams
  )
    return reportCopy.inconsistentChange;
  if (Math.min(event.beforePackages, event.afterPackages, event.beforeGrams, event.afterGrams) < 0)
    return reportCopy.negativeBalance;
  if (
    ['inbound', 'outbound'].includes(event.family) &&
    event.operationType !== 'stock.correct' &&
    (event.reverse ? event.packages > 0 || event.weightGrams > 0 : event.packages < 0 || event.weightGrams < 0)
  )
    return reportCopy.inconsistentDirection;
  return null;
}
function observeBoundary(chain: CellChain, row: ReportMonthlyRow, period: Period, event: LedgerEvent): void {
  const time = event.localTime!,
    bounds = chain.boundaries.get(period.key) ?? {};
  if (time < period.start && (!bounds.opening || time >= bounds.opening)) {
    row.openingPackages = event.afterPackages;
    row.openingGrams = event.afterGrams;
    bounds.opening = time;
  }
  if (time === period.start + '.000000' && row.openingPackages === null) {
    row.openingPackages = event.beforePackages;
    row.openingGrams = event.beforeGrams;
  }
  if (time < period.end && (!bounds.closing || time >= bounds.closing)) {
    row.closingPackages = event.afterPackages;
    row.closingGrams = event.afterGrams;
    bounds.closing = time;
  }
  chain.boundaries.set(period.key, bounds);
}
export function markInterval(
  target: { periods: Map<string, ReportMonthlyRow> },
  periods: Period[],
  interval: { start: string; end: string; reason: string },
): void {
  for (const period of periods)
    if (interval.start < period.end && interval.end >= period.start)
      mark(target.periods.get(period.key)!, interval.reason);
}
function checkChain(chain: CellChain, event: LedgerEvent, periods: Period[]): void {
  const prior = chain.previous;
  if (!prior?.localTime || !event.localTime) return;
  if (
    prior.afterPackages === event.beforePackages &&
    prior.afterGrams === event.beforeGrams &&
    prior.localTime <= event.localTime
  )
    return;
  markInterval(chain, periods, {
    start: prior.localTime < event.localTime ? prior.localTime : event.localTime,
    end: prior.localTime > event.localTime ? prior.localTime : event.localTime,
    reason: reportCopy.brokenChain,
  });
}
/** 按层链重放；聚合链与桶链各自校验前后值，不跨层拼链。 */
export function consumeEvent(cell: Cell, event: LedgerEvent, periods: Period[]): void {
  const chain = chainFor(cell, event, periods);
  chain.events.push(event);
  if (!event.localTime) {
    chain.missingTime = true;
    for (const row of chain.periods.values()) mark(row, reportCopy.missingTime);
  } else {
    chain.firstTime ??= event.localTime;
    checkChain(chain, event, periods);
    const issue = invalidEvent(event);
    for (const period of periods) {
      const row = chain.periods.get(period.key)!;
      if (event.historical) row.timeStatus = '时间未核实';
      observeBoundary(chain, row, period, event);
      if (event.localTime >= period.start && event.localTime < period.end) {
        addMovement(row, event);
        if (issue) mark(row, issue);
      }
    }
  }
  chain.previous = event;
  if (event.historical) chain.lastHistorical = event;
}
export function finishRow(row: ReportMonthlyRow): ReportMonthlyRow {
  row.netPackages = addExact(row.inboundPackages, -row.outboundPackages);
  row.netGrams = addExact(row.inboundGrams, -row.outboundGrams);
  if (
    row.openingPackages === null ||
    row.openingGrams === null ||
    row.closingPackages === null ||
    row.closingGrams === null
  )
    mark(row, '期初或期末证据不足；缺值不是 0');
  else {
    row.differencePackages = addExact(
      row.closingPackages,
      -row.openingPackages,
      -row.netPackages,
      -row.adjustmentPackages,
      -row.otherMovementPackages,
    );
    row.differenceGrams = addExact(
      row.closingGrams,
      -row.openingGrams,
      -row.netGrams,
      -row.adjustmentGrams,
      -row.otherMovementGrams,
    );
    if (row.differencePackages !== 0 || row.differenceGrams !== 0) mark(row, '对账存在差额；保留原值，未填入调整列');
  }
  return row;
}
