import type { Cell, LedgerEvent } from './types.ts';

type Boundary = { first: LedgerEvent; last: LedgerEvent };
const indexes = new WeakMap<LedgerEvent[], { length: number; chains: Map<string, Map<string, Boundary>> }>();

// Projection event arrays are complete before derived reports read them. Index once for all monthly windows.
function chainDays(events: LedgerEvent[]): Map<string, Map<string, Boundary>> {
  const cached = indexes.get(events);
  if (cached?.length === events.length) return cached.chains;
  const chains = new Map<string, Map<string, Boundary>>();
  for (const event of events) {
    if (!event.localTime) continue;
    const days = chains.get(event.chainKey) ?? new Map<string, Boundary>(),
      day = event.localTime.slice(0, 10),
      current = days.get(day);
    if (current) current.last = event;
    else days.set(day, { first: event, last: event });
    chains.set(event.chainKey, days);
  }
  indexes.set(events, { length: events.length, chains });
  return chains;
}

/** 单层链在窗口首日的日初余额：窗口前最后一条 after；无则首笔 before=0 可证为 0。 */
function opening(byDay: Map<string, Boundary>, first: string | undefined): number | null {
  if (!first) return null;
  let prior: LedgerEvent | undefined, next: LedgerEvent | undefined;
  for (const [day, boundary] of byDay) {
    if (day < first) prior = boundary.last;
    else {
      next = boundary.first;
      break;
    }
  }
  return prior?.afterGrams ?? (next?.beforeGrams === 0 ? 0 : null);
}

/**
 * P3-3b2b-2：逐层链计算日终余额再相加（聚合层 + 每个桶键）。
 * 任一层当日余额未知/为负，该日不可验证；空层贡献 0。
 */
export function dailyBalances(cell: Cell, days: string[]) {
  const chains = chainDays(cell.events ?? []),
    states = new Map<string, { balance: number | null; byDay: Map<string, Boundary> }>();
  for (const [key, byDay] of chains) states.set(key, { balance: opening(byDay, days[0]), byDay });
  let completeDays = 0,
    sumGrams = 0;
  for (const day of days) {
    let total = 0,
      known = true;
    for (const state of states.values()) {
      const boundary = state.byDay.get(day);
      if (boundary) state.balance = boundary.last.afterGrams;
      if (state.balance === null || state.balance < 0) known = false;
      else total += state.balance;
    }
    if (known) {
      completeDays++;
      sumGrams += total;
    }
  }
  return { completeDays, sumGrams: completeDays === days.length ? sumGrams : null };
}
