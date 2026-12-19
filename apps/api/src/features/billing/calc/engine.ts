import type { Database, Row } from '../../../db/mysql.ts';
import { hash } from '../../../shared/hash.ts';
import { ownerRow } from '../guards.ts';
import { billingCurrentMonth } from '../clock.ts';
import { datesOfMonth, monthLastDate, monthRange } from '../calendar.ts';
import {
  addD, canonicalD, formatD, mulD, parseDec, roundD, subD, zeroD, type Dec,
} from '../decimal.ts';
import { algorithmLabels, feeTypeLabels, roundingScopeLabels } from '../labels.ts';
import { loadLedger, loadMeta, loadOwnerBillingData, type LedgerData } from './load.ts';
import { lookupPrice } from './price.ts';
import { resolveContainerPrice } from '../containers/collect.ts';

export interface CalcParams {
  ownerCode: string; fromMonth: string; toMonth: string; algorithm: 'tonnage' | 'model';
  precision: number; roundingScope: 'split' | 'merge'; allowedInvoiceId?: string | null;
  addEventIds?: string[] | null; warehouseCodes?: string[] | null;
}
interface Anomaly {
  code: string; message: string; severity: 'blocking' | 'warning';
  warehouseCode?: string; warehouseName?: string; month?: string; productCode?: string; productModel?: string;
  containerNo?: string; tripId?: string; eventId?: string; invoiceId?: string; invoiceNo?: string; action?: string;
}
interface LineDraft {
  lineKind: string; warehouseCode: string; month: string; productCode: string | null; productModel: string | null;
  feeItem: string; label: string; description: string; quantity: string; unit: string;
  unitPrice: string | null; raw: Dec; displayAmount: string; sourceRef: Record<string, unknown>;
}
interface SummaryDraft {
  warehouseCode: string; warehouseName: string; month: string; feeItem: string; label: string;
  quantity: string; unit: string; unitPrice: string | null; raw: Dec; displayAmount: string;
}
interface ExtraDraft {
  warehouseCode: string; occurredOn: string; allocationMonth: string; name: string; description: string; amount: string;
}
interface DayState { opening: Dec; increase: Dec; decrease: Dec; delta: Dec; closing: Dec; reduction: Dec; q: Dec; }
interface DailyStates { byWarehouse: Map<string, Map<string, Map<string, DayState>>>; activePairs:Set<string> }
const keyOf = (...parts: string[]) => parts.join('\u0000');
function anomalyKey(a: Anomaly): string {
  return [a.code, a.warehouseCode ?? '', a.month ?? '', a.productCode ?? '', a.productModel ?? '', a.containerNo ?? '', a.eventId ?? '', a.invoiceId ?? ''].join('|');
}

function dailyStatesOf(ledgers: Map<string, LedgerData>, fromMonth: string, toMonth: string) {
  const byWarehouse = new Map<string, Map<string, Map<string, DayState>>>();
  const activePairs = new Set<string>();
  const dates = monthRange(fromMonth, toMonth).flatMap((month) => datesOfMonth(month));
  for (const [wh, ledger] of ledgers) {
    const balances = new Map<string, Dec>();
    for (const [code, v] of ledger.prior) if (v.tonnes.n !== 0n) balances.set(code, v.tonnes);
    const whStates = new Map<string, Map<string, DayState>>();
    for (const date of dates) {
      if (String(ledger.baseline.effective_from) > `${fromMonth}-01` && String(ledger.baseline.effective_from) === date) {
        for (const line of ledger.baselineLines) balances.set(line.productCode, addD(balances.get(line.productCode) ?? zeroD(), line.tonnes));
      }
      const dayRows = ledger.byDate.get(date) ?? [];
      const increases = new Map<string, Dec>();
      const decreases = new Map<string, Dec>();
      for (const row of dayRows) {
        // 同日同商品先分别累计全部正向入库增量与全部负向出库减量（gross），不得先净额化。
        increases.set(row.productCode, addD(increases.get(row.productCode) ?? zeroD(), row.inbound));
        decreases.set(row.productCode, addD(decreases.get(row.productCode) ?? zeroD(), { n: -row.outbound.n, s: row.outbound.s }));
      }
      const products = new Set([...balances.keys(), ...increases.keys(), ...decreases.keys()]);
      const states = new Map<string, DayState>();
      for (const product of products) {
        const opening = balances.get(product) ?? zeroD();
        const increase = increases.get(product) ?? zeroD();
        const decrease = decreases.get(product) ?? zeroD();
        const delta = subD(increase, decrease);
        const closing = addD(opening, delta);
        // 收费数量 Q=E+N：N 为当日全部负向减量（毛额），即使净额为正仍加回减量。
        const reduction = decrease;
        const q = addD(closing, reduction);
        if (opening.n !== 0n || increase.n !== 0n || decrease.n !== 0n || closing.n !== 0n || q.n !== 0n) {
          states.set(product, { opening, increase, decrease, delta, closing, reduction, q });
        }
        if (closing.n !== 0n) balances.set(product, closing); else balances.delete(product);
      }
      if (states.size) {
        whStates.set(date, states);
        activePairs.add(keyOf(wh, date.slice(0, 7)));
      }
    }
    byWarehouse.set(wh, whStates);
  }
  return { byWarehouse, activePairs } satisfies DailyStates;
}

function basePairs(loaded: Awaited<ReturnType<typeof loadOwnerBillingData>>, daily: DailyStates) {
  const pairs = new Set<string>();
  for (const rule of loaded.rules) pairs.add(keyOf(String(rule.warehouse_code), String(rule.month)));
  for (const fact of loaded.facts) pairs.add(keyOf(fact.warehouseCode, fact.date.slice(0, 7)));
  for (const event of loaded.events) pairs.add(keyOf(event.warehouseCode, event.allocationMonth));
  for (const pair of daily.activePairs) pairs.add(pair);
  for (const unit of loaded.units) {
    // 柜费只归属收费仓；仅参与不收费的跨仓参与仓不因柜费形成计费仓月，不要求仓储规则/基线。
    if (unit.chargedWarehouseCode) pairs.add(keyOf(unit.chargedWarehouseCode, unit.businessDate.slice(0, 7)));
  }
  return pairs;
}

function addDedupe(list: Anomaly[], seen: Set<string>, anomaly: Anomaly) {
  const key = anomalyKey(anomaly);
  if (!seen.has(key)) { seen.add(key); list.push(anomaly); }
}
function displayAmount(raw: Dec): string { return formatD(roundD(raw, 2), 2); }
function rawText(raw: Dec): string { return canonicalD(roundD(raw, 10), 10); }
function sumDec(values: Dec[]): Dec { return values.reduce((sum, value) => addD(sum, value), zeroD()); }
function uniquePrice(prices: Set<string>): string | null { return prices.size === 1 ? [...prices][0]! : null; }

export async function calculateBilling(tx: Database, params: CalcParams) {
  const owner = await ownerRow(tx, params.ownerCode, false);
  const meta = await loadMeta(tx, params.ownerCode);
  const loaded = await loadOwnerBillingData(tx, params.ownerCode, params.fromMonth, params.toMonth);
  const whFilter = params.warehouseCodes?.length ? new Set(params.warehouseCodes) : null;
  if (whFilter) {
    loaded.rules = loaded.rules.filter((row) => whFilter.has(String(row.warehouse_code)));
    loaded.facts = loaded.facts.filter((fact) => whFilter.has(fact.warehouseCode));
    loaded.events = loaded.events.filter((event) => whFilter.has(event.warehouseCode));
    loaded.units = loaded.units.filter((unit) => unit.chargedWarehouseCode == null || whFilter.has(unit.chargedWarehouseCode));
    loaded.baselines = loaded.baselines.filter((row) => whFilter.has(String(row.warehouse_code)));
  }
  const ledgers = new Map<string, LedgerData>();
  for (const baseline of loaded.baselines) {
    const wh = String(baseline.warehouse_code);
    const ledger = await loadLedger(tx, params.ownerCode, wh, `${params.fromMonth}-01`, monthLastDate(params.toMonth));
    if (ledger) ledgers.set(wh, ledger);
  }
  const daily = dailyStatesOf(ledgers, params.fromMonth, params.toMonth);
  const pairs = [...basePairs(loaded, daily)].sort();
  const ruleBy = new Map(loaded.rules.map((row) => [keyOf(String(row.warehouse_code), String(row.month)), row]));
  const baselineBy = new Map(loaded.baselines.map((row) => [String(row.warehouse_code), row]));
  const draftWarehouses = new Set((await tx.all("SELECT warehouse_code AS warehouseCode FROM billing_opening_baselines WHERE owner_code=? AND status='draft'", [params.ownerCode])).map((row) => String(row.warehouseCode)));
  const anomalies: Anomaly[] = [];
  const seen = new Set<string>();
  if (params.fromMonth < '2027-01') addDedupe(anomalies, seen, { code: 'BILLING_BEFORE_OPENING', severity: 'blocking',
    message: '早于首个计费月 2027-01 的月份不能正式计费' });
  if (params.toMonth >= billingCurrentMonth()) addDedupe(anomalies, seen, { code: 'BILLING_MONTH_NOT_ENDED', severity: 'blocking',
    message: '尚未结束的完整自然月不能进入正式账单，试算结果不完整' });
  const activeRanges = await tx.all(
    `SELECT l.source_key AS sourceKey,l.invoice_id AS invoiceId,i.invoice_no AS invoiceNo
     FROM billing_invoice_source_links l JOIN billing_invoices i ON i.id=l.invoice_id
     WHERE l.source_type='warehouse_month' AND l.active=1 AND i.owner_code=?`, [params.ownerCode]);
  for (const link of activeRanges) {
    if (String(link.invoiceId) === params.allowedInvoiceId) continue;
    const parts = String(link.sourceKey).split('|');
    const wh = parts[1] ?? '', month = parts[2] ?? '';
    // 更正只重算本单链的仓库范围；同货主同月其他分仓账单是兄弟单，不是本单范围冲突。
    if (params.allowedInvoiceId && params.warehouseCodes?.length && !params.warehouseCodes.includes(wh)) continue;
    if (month >= params.fromMonth && month <= params.toMonth) {
      addDedupe(anomalies, seen, { code: 'BILLING_RANGE_ALREADY_BILLED', severity: 'blocking',
        message: `仓库 ${meta.warehouses.get(wh)?.name ?? wh} ${month} 已出账（${String(link.invoiceNo)}），不能重复确认；请查看原单或发起更正`,
        warehouseCode: wh, warehouseName: meta.warehouses.get(wh)?.name ?? wh, month, invoiceId: String(link.invoiceId), invoiceNo: String(link.invoiceNo), action: '查看原单/更正' });
    }
  }
  const baselineStatus: Array<{ warehouseCode: string; warehouseName: string; month: string; status: string; effectiveFrom: string | null; baselineId: string | null; message: string }> = [];
  for (const pair of pairs) {
    const [wh = '', month = ''] = pair.split('\u0000');
    const whName = meta.warehouses.get(wh)?.name ?? wh;
    if (!ruleBy.has(pair)) addDedupe(anomalies, seen, { code: 'BILLING_RULE_MISSING', severity: 'blocking',
      message: `仓库 ${whName} ${month} 缺少仓储计费方式规则，不能自动沿用其他月份`, warehouseCode: wh, warehouseName: whName, month, action: '补配置' });
    const baseline = baselineBy.get(wh);
    if (month < '2027-01') {
      baselineStatus.push({ warehouseCode: wh, warehouseName: whName, month, status: 'before_opening', effectiveFrom: null, baselineId: null, message: '早于首个计费月 2027-01，不可正式计费' });
      addDedupe(anomalies, seen, { code: 'BILLING_BEFORE_OPENING', severity: 'blocking', message: `${whName} ${month} 早于首个计费月 2027-01，不可正式计费`, warehouseCode: wh, warehouseName: whName, month });
    } else if (!baseline) {
      const draft = draftWarehouses.has(wh);
      baselineStatus.push({ warehouseCode: wh, warehouseName: whName, month, status: draft ? 'draft_only' : 'missing', effectiveFrom: null, baselineId: null, message: draft ? '开账基线仍为草稿，未确认不等于零期初' : '缺少已确认的开账基线' });
      addDedupe(anomalies, seen, { code: 'BILLING_BASELINE_MISSING', severity: 'blocking',
        message: draft ? `${whName} 开账基线未确认（草稿不是零期初），不能正式计费` : `${whName} 缺少已确认的计费开账基线，不能正式计费`,
        warehouseCode: wh, warehouseName: whName, month, action: '开账基线' });
    } else if (String(baseline.effective_from) > `${month}-01`) {
      baselineStatus.push({ warehouseCode: wh, warehouseName: whName, month, status: 'not_covering', effectiveFrom: String(baseline.effective_from), baselineId: String(baseline.id), message: `已确认基线生效日 ${String(baseline.effective_from)} 晚于该月首日，未覆盖` });
      addDedupe(anomalies, seen, { code: 'BILLING_BASELINE_NOT_COVERING', severity: 'blocking', message: `${whName} ${month} 早于已确认基线生效日 ${String(baseline.effective_from)}，不能计费`, warehouseCode: wh, warehouseName: whName, month, action: '开账基线' });
    } else {
      baselineStatus.push({ warehouseCode: wh, warehouseName: whName, month, status: 'covered', effectiveFrom: String(baseline.effective_from), baselineId: String(baseline.id), message: '已确认开账基线覆盖该月' });
    }
  }
  const allowedInvoiceId = params.allowedInvoiceId ?? null;
  for (const event of loaded.events) {
    if (event.billedInvoice && event.billedInvoice.id !== allowedInvoiceId) continue;
    if (event.pricingState === 'pending_price') addDedupe(anomalies, seen, { code: 'BILLING_FEE_PENDING_PRICE', severity: 'blocking',
      message: `费用事件“${event.name}”待定价（归属 ${event.allocationMonth}），请先补价或转期`, warehouseCode: event.warehouseCode, month: event.allocationMonth, eventId: event.id, productCode: undefined, action: '补价或转期' });
  }
  const variant = (algorithm: 'tonnage' | 'model') => computeVariant(tx, params, algorithm, loaded, meta, daily, ruleBy, baselineBy, anomalies, seen, String(owner.name));
  const tonnage = await variant('tonnage');
  const model = await variant('model');
  const digestOf = (value: unknown) => hash(JSON.stringify(value));
  for (const v of [tonnage, model]) v.digest = digestOf({
    ownerCode: params.ownerCode, fromMonth: params.fromMonth, toMonth: params.toMonth,
    algorithm: v.algorithm, precision: params.precision, roundingScope: params.roundingScope,
    anomalies: v.anomalies, baselineStatus, summary: v.summary, lines: v.lines, invoices: v.invoices,
    reminders: v.separateReminders,
  });
  const selected = params.algorithm === 'model' ? model : tonnage;
  return { ownerName: String(owner.name), variants: { tonnage, model }, selected, baselineStatus, anomalies: selected.anomalies };
}

async function computeVariant(
  tx: Database, params: CalcParams, algorithm: 'tonnage' | 'model',
  loaded: Awaited<ReturnType<typeof loadOwnerBillingData>>, meta: Awaited<ReturnType<typeof loadMeta>>,
  daily: DailyStates, ruleBy: Map<string, Row>, baselineBy: Map<string, Row>,
  baseAnomalies: Anomaly[], baseSeen: Set<string>, ownerName: string,
) {
  const anomalies: Anomaly[] = [], seen = new Set<string>();
  for (const a of baseAnomalies) addDedupe(anomalies, seen, a);
  for (const key of baseSeen) seen.add(key);
  const lines: LineDraft[] = [], extras: ExtraDraft[] = [], storageDetails: Record<string, unknown>[] = [], handlingDetails: Record<string, unknown>[] = [], surchargeDetails: Record<string, unknown>[] = [], containerDetails: Record<string, unknown>[] = [];
  const reminders: Array<{ warehouseCode: string; warehouseName: string; month: string; checkDate: string | null }> = [];
  const warehouses = meta.warehouses;
  const months = monthRange(params.fromMonth, params.toMonth);
  const pairs = [...ruleBy.keys()].filter((k) => months.includes(k.split('\u0000')[1] ?? '')).sort();
  // 仓储：吨天（逐日 Q=E+N）与包库月租逐月读取规则，缺行不沿用。
  const dayStates = daily.byWarehouse;
  for (const pair of pairs) {
    const [wh = '', month = ''] = pair.split('\u0000');
    const rule = ruleBy.get(pair)!;
    const whName = warehouses.get(wh)?.name ?? wh;
    const baseline = baselineBy.get(wh);
    if (String(rule.mode) === 'ton_day') {
      if (!baseline || String(baseline.effective_from) > `${month}-01`) continue;
      const monthAccMap = new Map<string, { q: Dec; raw: Dec; prices: Set<string>; code: string | null; model: string | null; label: string }>();
      for (const date of datesOfMonth(month)) {
        if (date < String(baseline.effective_from)) continue;
        const states = dayStates.get(wh)?.get(date);
        if (!states) continue;
        const dayGroups = new Map<string, { q: Dec; opening: Dec; closing: Dec; outbound: Dec; raw: Dec; prices: Set<string>; code: string | null; model: string | null; label: string; productCode?: string }>();
        for (const [productCode, state] of states) {
          if (state.closing.n < 0n || state.q.n < 0n) {
            addDedupe(anomalies, seen, { code: 'BILLING_NEGATIVE_STOCK', severity: 'blocking',
              message: `仓库 ${whName} ${date} 商品 ${meta.products.get(productCode)?.name ?? productCode} 出现负库存，无法计量`, warehouseCode: wh, warehouseName: whName, month, productCode, productModel: meta.products.get(productCode)?.model ?? undefined });
            continue;
          }
          if (state.q.n === 0n) continue;
          const p = meta.products.get(productCode);
          if (!p) {
            addDedupe(anomalies, seen, { code: 'BILLING_PRODUCT_UNKNOWN', severity: 'blocking', message: `仓库 ${whName} 商品 ${productCode} 档案缺失，无法确定型号与取价`, warehouseCode: wh, warehouseName: whName, month, productCode });
            continue;
          }
          const groupKey = algorithm === 'model' && p.model ? `model:${p.model}` : `product:${productCode}`;
          const group = dayGroups.get(groupKey) ?? { q: zeroD(), opening: zeroD(), closing: zeroD(), outbound: zeroD(), raw: zeroD(), prices: new Set<string>(), code: algorithm === 'tonnage' ? productCode : null, model: algorithm === 'model' ? p.model : null, label: p.name };
          group.q = addD(group.q, state.q); group.opening = addD(group.opening, state.opening); group.closing = addD(group.closing, state.closing); group.outbound = addD(group.outbound, state.reduction);
          const lookup = lookupPrice(loaded.prices, { warehouseCode: wh, feeType: 'storage_ton_day', date, category: p.category, model: p.model });
          if (lookup.overlap) addDedupe(anomalies, seen, { code: 'BILLING_PRICE_OVERLAP', severity: 'blocking', message: `仓库 ${whName} ${date} 仓储吨天价存在同优先级重叠，不能确定适用价`, warehouseCode: wh, warehouseName: whName, month, productCode, productModel: p.model ?? undefined });
          else if (!lookup.hit) addDedupe(anomalies, seen, { code: 'BILLING_PRICE_MISSING', severity: 'blocking', message: `仓库 ${whName} ${date} 缺少适用的仓储吨天价格`, warehouseCode: wh, warehouseName: whName, month, productCode, productModel: p.model ?? undefined });
          else { group.raw = addD(group.raw, mulD(state.q, parseDec(lookup.hit.unitPrice))); group.prices.add(lookup.hit.unitPrice); }
          dayGroups.set(groupKey, group);
        }
        for (const [groupKey, day] of dayGroups) {
          const rawForDay = algorithm === 'model' ? roundD(day.raw, 2) : day.raw;
          const monthAcc = monthAccMap.get(groupKey) ?? { q: zeroD(), raw: zeroD(), prices: new Set<string>(), code: day.code, model: day.model, label: day.label };
          monthAcc.q = addD(monthAcc.q, day.q); monthAcc.raw = addD(monthAcc.raw, rawForDay);
          for (const price of day.prices) monthAcc.prices.add(price);
          monthAccMap.set(groupKey, monthAcc);
          storageDetails.push({
            warehouseCode: wh, warehouseName: whName, month, date, productName: day.label,
            productCode: day.code, productModel: day.model, openingTonnes: formatD(roundD(day.opening, 4), 4),
            inboundTonnes: formatD(roundD(subD(day.q, day.opening), 4), 4), outboundTonnes: formatD(roundD(day.outbound, 4), 4),
            closingTonnes: formatD(roundD(day.closing, 4), 4), billableTonDays: formatD(roundD(day.q, 4), 4),
            storedDays: 1, unitPrice: uniquePrice(day.prices), amount: displayAmount(rawForDay), rawAmount: rawText(rawForDay),
          });
        }
      }
      for (const [, acc] of [...monthAccMap.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        if (acc.q.n === 0n) continue;
        const unitPrice = uniquePrice(acc.prices);
        lines.push({
          lineKind: 'storage_ton_day', warehouseCode: wh, month, productCode: algorithm === 'tonnage' ? acc.code : null,
          productModel: algorithm === 'model' ? acc.model : null, feeItem: 'storage_ton_day', label: '仓储吨天费',
          description: algorithm === 'model' ? (acc.model ? `型号 ${acc.model}` : `商品 ${acc.label}`) : `商品 ${acc.label}`,
          quantity: formatD(roundD(acc.q, 4), 4), unit: '吨天', unitPrice, raw: acc.raw, displayAmount: displayAmount(acc.raw),
          sourceRef: { algorithm, detailDays: storageDetails.filter((d) => d.warehouseCode === wh && d.month === month && ((algorithm === 'model' && ((d.productModel ?? null) === acc.model)) || (algorithm === 'tonnage' && d.productCode === acc.code))).length },
        });
      }
    } else if (String(rule.mode) === 'package') {
      const agreementId = rule.package_agreement_id == null ? null : String(rule.package_agreement_id);
      const agreement = agreementId ? loaded.agreements.find((a) => String(a.id) === agreementId) : undefined;
      const coverings = loaded.agreements.filter((a) => String(a.enabled) === '1' && String(a.warehouse_code) === wh && String(a.owner_code) === params.ownerCode && String(a.start_month) <= month && String(a.end_month) >= month);
      if (!agreement || String(agreement.enabled) !== '1' || String(agreement.warehouse_code) !== wh || String(agreement.start_month) > month || String(agreement.end_month) < month)
        addDedupe(anomalies, seen, { code: 'BILLING_PACKAGE_AGREEMENT_INVALID', severity: 'blocking', message: `仓库 ${whName} ${month} 包库方式未关联覆盖该月的生效协议`, warehouseCode: wh, warehouseName: whName, month, action: '补配置' });
      else if (coverings.length > 1)
        addDedupe(anomalies, seen, { code: 'BILLING_AGREEMENT_OVERLAP', severity: 'blocking', message: `仓库 ${whName} ${month} 存在重叠的生效包库协议，不能确定月租`, warehouseCode: wh, warehouseName: whName, month, action: '补配置' });
      else if (String(agreement.rent_disposition) === 'separate') {
        reminders.push({ warehouseCode: wh, warehouseName: whName, month, checkDate: agreement.check_date == null ? null : String(agreement.check_date) });
      } else {
        let raw = zeroD(), quantity = '1', unit = '月', unitPrice: string | null = agreement.monthly_rent == null ? null : String(agreement.monthly_rent);
        if (String(agreement.rent_method) === 'area_unit_price') {
          if (agreement.area == null || agreement.unit_price == null) {
            addDedupe(anomalies, seen, { code: 'BILLING_PACKAGE_AMOUNT_MISSING', severity: 'blocking', message: `仓库 ${whName} ${month} 面积计价包库协议缺少面积或月单价`, warehouseCode: wh, warehouseName: whName, month, action: '补配置' });
            continue;
          }
          quantity = String(agreement.area); unit = '平方米'; unitPrice = String(agreement.unit_price);
          raw = mulD(parseDec(String(agreement.area)), parseDec(String(agreement.unit_price)));
        } else {
          if (agreement.monthly_rent == null) {
            addDedupe(anomalies, seen, { code: 'BILLING_PACKAGE_AMOUNT_MISSING', severity: 'blocking', message: `仓库 ${whName} ${month} 随单包库协议缺少约定月租`, warehouseCode: wh, warehouseName: whName, month, action: '补配置' });
            continue;
          }
          raw = parseDec(String(agreement.monthly_rent));
        }
        raw = roundD(raw, 2);
        lines.push({ lineKind: 'storage_package', warehouseCode: wh, month, productCode: null, productModel: null,
          feeItem: 'storage_package', label: '包库月租', description: '包库月租（随单）', quantity: unit === '月' ? '1' : quantity, unit,
          unitPrice, raw, displayAmount: displayAmount(raw), sourceRef: { agreementId: agreement.id, agreementRevision: Number(agreement.revision) } });
      }
    }
  }
  // 装卸：仅有效确认入库/Web 有效实发；按柜趟次免除普通出库装卸，按业务日取价。
  for (const fact of loaded.facts) {
    if (fact.weight.n === 0n) continue;
    const p = meta.products.get(fact.productCode);
    const whName = warehouses.get(fact.warehouseCode)?.name ?? fact.warehouseCode;
    const feeType = fact.direction === 'inbound' ? 'inbound_handling' : 'outbound_handling';
    const month = fact.date.slice(0, 7);
    if (!p) { addDedupe(anomalies, seen, { code: 'BILLING_PRODUCT_UNKNOWN', severity: 'blocking', message: `仓库 ${whName} ${fact.date} 装卸来源商品 ${fact.productCode} 档案缺失`, warehouseCode: fact.warehouseCode, warehouseName: whName, month, productCode: fact.productCode }); continue; }
    const lookup = lookupPrice(loaded.prices, { warehouseCode: fact.warehouseCode, feeType, date: fact.date, category: p.category, model: p.model });
    if (lookup.overlap) { addDedupe(anomalies, seen, { code: 'BILLING_PRICE_OVERLAP', severity: 'blocking', message: `仓库 ${whName} ${fact.date} ${feeTypeLabels[feeType]}价格存在重叠`, warehouseCode: fact.warehouseCode, warehouseName: whName, month, productCode: p.code, productModel: p.model ?? undefined }); continue; }
    if (!lookup.hit) { addDedupe(anomalies, seen, { code: 'BILLING_PRICE_MISSING', severity: 'blocking', message: `仓库 ${whName} ${fact.date} 缺少适用的${feeTypeLabels[feeType]}价格`, warehouseCode: fact.warehouseCode, warehouseName: whName, month, productCode: p.code, productModel: p.model ?? undefined }); continue; }
    const full = mulD(fact.weight, parseDec(lookup.hit.unitPrice));
    const raw = algorithm === 'model' ? roundD(full, 2) : full;
    const quantity = formatD(roundD(fact.weight, 4), 4);
    lines.push({ lineKind: feeType, warehouseCode: fact.warehouseCode, month, productCode: p.code,
      productModel: algorithm === 'model' ? p.model : null, feeItem: feeType, label: feeTypeLabels[feeType] ?? feeType,
      description: `${fact.documentNo}${fact.correction ? `（更正 ${fact.sourceNo}）` : ''}${p.model ? ` · ${p.model}` : ` · ${p.name}`}`,
      quantity, unit: '吨', unitPrice: lookup.hit.unitPrice, raw, displayAmount: displayAmount(raw),
      sourceRef: { direction: fact.direction, correction: fact.correction, sourceId: fact.sourceId, documentNo: fact.documentNo, sourceNo: fact.sourceNo, date: fact.date } });
    handlingDetails.push({ warehouseCode: fact.warehouseCode, warehouseName: whName, month, date: fact.date,
      productName: p.name, productModel: p.model, documentNo: fact.documentNo, itemName: `${feeTypeLabels[feeType] ?? feeType}${fact.correction ? '（更正）' : ''}`,
      direction: fact.direction, tonnes: quantity, unitPrice: lookup.hit.unitPrice, amount: displayAmount(raw), note: fact.correction ? `更正单 ${fact.sourceNo}` : '' });
  }
  // 柜费：同货主+业务日+规范化柜号唯一单元，已出单他单不重复收费。
  for (const unit of loaded.units) {
    if (unit.invoice && String(unit.invoice.invoiceId) !== params.allowedInvoiceId) continue;
    const whName = unit.chargedWarehouseCode ? warehouses.get(unit.chargedWarehouseCode)?.name ?? unit.chargedWarehouseCode : null;
    const month = unit.businessDate.slice(0, 7);
    const displayNo = unit.containerNos[0] ?? unit.normalizedContainerNo;
    if (unit.typeIssue === 'missing') { addDedupe(anomalies, seen, { code: 'BILLING_CONTAINER_TYPE_MISSING', severity: 'blocking', message: `柜号 ${displayNo} 存在有柜号无实际柜型的已确认趟次，不能计费`, warehouseCode: unit.chargedWarehouseCode ?? undefined, warehouseName: whName ?? undefined, month, containerNo: displayNo, action: '出库源事实补正' }); continue; }
    if (unit.typeIssue === 'conflict' || !unit.containerType) { addDedupe(anomalies, seen, { code: 'BILLING_CONTAINER_TYPE_CONFLICT', severity: 'blocking', message: `柜号 ${displayNo} 同一柜费单元内柜型不一致，不能计费`, warehouseCode: unit.chargedWarehouseCode ?? undefined, warehouseName: whName ?? undefined, month, containerNo: displayNo, action: '出库源事实补正' }); continue; }
    if (!unit.chargedWarehouseCode) { addDedupe(anomalies, seen, { code: 'BILLING_CONTAINER_PENDING_WAREHOUSE', severity: 'blocking', message: `柜号 ${displayNo} 未命中收费仓优先顺序，待指定实际参与仓`, month, containerNo: displayNo, action: '指定收费仓' }); continue; }
    const mode = await (async () => unit.pricingMode === 'follow_warehouse' ? 'follow_warehouse' as const : 'uniform' as const)();
    const price = await resolveContainerPrice(tx, { ownerCode: params.ownerCode, businessDate: unit.businessDate, containerType: unit.containerType, chargedWarehouseCode: unit.chargedWarehouseCode, pricingMode: mode });
    if (!price) { addDedupe(anomalies, seen, { code: 'BILLING_PRICE_MISSING', severity: 'blocking', message: `柜号 ${displayNo}（${unit.containerType === 'large' ? '大柜' : '小柜'}）缺少适用柜费价格`, warehouseCode: unit.chargedWarehouseCode, warehouseName: whName ?? undefined, month, containerNo: displayNo }); continue; }
    const amount = roundD(parseDec(price.unitPrice), 2);
    lines.push({ lineKind: 'container_fee', warehouseCode: unit.chargedWarehouseCode, month, productCode: null, productModel: null,
      feeItem: 'container_fee', label: '装柜费', description: `${unit.containerType === 'large' ? '大柜' : '小柜'} ${displayNo}`,
      quantity: '1', unit: '柜', unitPrice: price.unitPrice, raw: amount, displayAmount: formatD(amount, 2),
      sourceRef: { containerChargeId: unit.id, normalizedContainerNo: unit.normalizedContainerNo, businessDate: unit.businessDate, tripIds: unit.trips.map((t) => t.tripId) } });
    containerDetails.push({ warehouseCode: unit.chargedWarehouseCode, warehouseName: whName ?? unit.chargedWarehouseCode,
      month, normalizedContainerNo: unit.normalizedContainerNo, containerType: unit.containerType,
      businessContainerNo: unit.containerNos[0] ?? unit.normalizedContainerNo,
      businessDate: unit.businessDate, quantity: '1.0000', unitPrice: price.unitPrice,
      amount: formatD(amount, 2), participatingWarehouseNames: unit.warehouses.map((w) => w.warehouseName).sort(),
      note: '' });
  }
  // 附加费/调整：仅 priced；对外说明可与内部备注分离。
  for (const event of loaded.events) {
    if (event.billedInvoice && event.billedInvoice.id !== params.allowedInvoiceId) continue;
    if (params.allowedInvoiceId) {
      const own = event.billedInvoice && event.billedInvoice.id === params.allowedInvoiceId;
      if (!own && !(params.addEventIds ?? []).includes(event.id)) continue;
    }
    if (event.pricingState !== 'priced' || event.receivable == null) continue;
    const whName = warehouses.get(event.warehouseCode)?.name ?? event.warehouseCode;
    const raw = parseDec(event.receivable);
    const qty = event.quantity ?? '1';
    const unit = event.unit ?? '项';
    const unitPrice = event.unitPrice ?? null;
    lines.push({ lineKind: 'surcharge', warehouseCode: event.warehouseCode, month: event.allocationMonth,
      productCode: null, productModel: null, feeItem: 'surcharge', label: event.kind === 'adjustment' ? '补收调整' : '附加费用',
      description: event.name, quantity: qty, unit, unitPrice, raw, displayAmount: displayAmount(raw),
      sourceRef: { eventId: event.id, eventNo: event.eventNo, kind: event.kind, occurredOn: event.occurredOn,
        allocationMonth: event.allocationMonth, name: event.name, externalNote: event.externalNote, reason: event.reason } });
    extras.push({ warehouseCode: event.warehouseCode, occurredOn: event.occurredOn, allocationMonth: event.allocationMonth,
      name: event.name, description: event.externalNote ?? '', amount: displayAmount(raw) });
    surchargeDetails.push({ warehouseCode: event.warehouseCode, warehouseName: whName, month: event.allocationMonth,
      occurredOn: event.occurredOn, name: event.name, mode: event.method === 'quantity_times_unit_price' ? 'quantity_price' : 'direct_amount',
      basis: event.reason, quantity: event.method === 'quantity_times_unit_price' ? qty : null, unit: event.method === 'quantity_times_unit_price' ? unit : null,
      unitPrice: event.method === 'quantity_times_unit_price' ? unitPrice : null, amount: displayAmount(raw),
      note: event.externalNote ?? '', kind: event.kind });
  }
  // 汇总（按仓/月/费项），分仓或合并账单共用同一批冻结金额。
  const summaryMap = new Map<string, SummaryDraft>();
  for (const line of lines) {
    const key = keyOf(line.warehouseCode, line.month, line.feeItem);
    const existing = summaryMap.get(key);
    if (!existing) summaryMap.set(key, { warehouseCode: line.warehouseCode, warehouseName: warehouses.get(line.warehouseCode)?.name ?? line.warehouseCode,
      month: line.month, feeItem: line.feeItem, label: line.label, quantity: line.quantity, unit: line.unit,
      unitPrice: line.unitPrice, raw: line.raw, displayAmount: line.displayAmount });
    else {
      existing.raw = addD(existing.raw, line.raw);
      existing.displayAmount = displayAmount(existing.raw);
      if (existing.unitPrice !== line.unitPrice) existing.unitPrice = null;
      if (existing.unit !== line.unit) existing.unit = '项';
      existing.quantity = formatD(addD(parseDec(existing.quantity), parseDec(line.quantity)), 4);
    }
  }
  const summary: SummaryDraft[] = [...summaryMap.values()].sort((a,b) => a.warehouseCode.localeCompare(b.warehouseCode) || a.month.localeCompare(b.month) || a.feeItem.localeCompare(b.feeItem));
  const allWh = [...new Set(lines.map((line) => line.warehouseCode))].sort();
  const scopes: string[][] = params.roundingScope === 'split' ? allWh.map((wh) => [wh]) : allWh.length ? [allWh] : [];
  const invoices = scopes.map((whs) => buildInvoice(whs, lines, summary, extras, params, algorithm, algorithmLabels, roundingScopeLabels, warehouses, ownerName, storageDetails, handlingDetails, surchargeDetails, containerDetails));
  if (!invoices.length) addDedupe(anomalies, seen, { code: 'BILLING_EMPTY_SCOPE', severity: 'blocking', message: '计费范围内没有可出账费用，不生成零元账单', action: '调整范围或补充费用依据' });
  const blocking = anomalies.some((a) => a.severity === 'blocking');
  const canConfirm = !blocking && invoices.length > 0;
  const totals = {
    displaySubtotal: formatD(sumDec(invoices.map((inv) => parseDec(inv.displaySubtotal))), 2),
    finalReceivable: formatD(sumDec(invoices.map((inv) => parseDec(inv.finalReceivable))), params.precision),
    roundingAdjustment: formatD(sumDec(invoices.map((inv) => parseDec(inv.roundingAdjustment))), 2),
  };
  const publicLines = lines.map(({ raw: _raw, ...line }) => ({
    lineNo: 0, lineKind: line.lineKind, feeItem: line.feeItem, label: line.label, description: line.description,
    warehouseCode: line.warehouseCode, warehouseName: warehouses.get(line.warehouseCode)?.name ?? line.warehouseCode,
    month: line.month, productCode: line.productCode, productModel: line.productModel,
    quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice, rawAmount: rawText(_raw), displayAmount: line.displayAmount,
  })).sort((a,b) => a.warehouseCode.localeCompare(b.warehouseCode) || a.month.localeCompare(b.month) || a.feeItem.localeCompare(b.feeItem) || a.description.localeCompare(b.description)).map((line, i) => ({ ...line, lineNo: i + 1 }));
  return {
    algorithm, precision: params.precision, roundingScope: params.roundingScope, canConfirm, totals,
    summary: summary.map(({ raw, warehouseCode: _wc, ...rest }) => ({ ...rest, warehouseCode: _wc, rawAmount: rawText(raw) })),
    lines: publicLines, invoices, anomalies, separateReminders: reminders,
    storageDetails, handlingDetails, surchargeDetails, containerDetails, digest: '',
    details: { storageDetails, handlingDetails, surchargeDetails, containerDetails, reminders },
  };
}
function buildInvoice(
  warehouseCodes: string[], lines: LineDraft[], summary: SummaryDraft[], extras: ExtraDraft[], params: CalcParams,
  algorithm: 'tonnage' | 'model', algorithmLabels: Record<string,string>, roundingScopeLabels: Record<string,string>,
  warehouses: Map<string, { code: string; name: string; active: boolean }>, ownerName: string,
  storageDetails: Record<string, unknown>[], handlingDetails: Record<string, unknown>[], surchargeDetails: Record<string, unknown>[],
  containerDetails: Record<string, unknown>[],
) {
  const whSet = new Set(warehouseCodes);
  const invLines = lines.filter((line) => whSet.has(line.warehouseCode));
  const invSummary = summary.filter((row) => whSet.has(row.warehouseCode));
  const whNames = warehouseCodes.map((wh) => warehouses.get(wh)?.name ?? wh);
  const rawTotal = sumDec(invLines.map((line) => line.raw));
  const displaySubtotal = formatD(sumDec(invSummary.map((row) => parseDec(row.displayAmount))), 2);
  const final = formatD(roundD(rawTotal, params.precision), params.precision);
  const roundingAdjustment = formatD(subD(parseDec(final), parseDec(displaySubtotal)), 2);
  const sourceRefBase = (line: LineDraft) => ({ ...line.sourceRef });
  const apiLines = invLines.sort((a,b) => a.warehouseCode.localeCompare(b.warehouseCode) || a.month.localeCompare(b.month) || a.feeItem.localeCompare(b.feeItem) || a.description.localeCompare(b.description))
    .map((line, index) => ({ lineNo: index + 1, lineKind: line.lineKind, warehouseCode: line.warehouseCode,
      warehouseName: warehouses.get(line.warehouseCode)?.name ?? line.warehouseCode, month: line.month,
      productCode: line.productCode, productModel: line.productModel, feeItem: line.feeItem, label: line.label,
      description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice,
      rawAmount: rawText(line.raw), displayAmount: line.displayAmount, sourceRef: sourceRefBase(line) }));
  apiLines.push({ lineNo: apiLines.length + 1, lineKind: 'rounding_adjustment', warehouseCode: warehouseCodes[0] ?? '',
    warehouseName: whNames[0] ?? '', month: params.toMonth, productCode: null, productModel: null,
    feeItem: 'rounding_adjustment', label: '最终舍入差额', description: `最终应收减可见分项合计（${params.precision} 位精度）`,
    quantity: '1', unit: '元', unitPrice: roundingAdjustment, rawAmount: roundingAdjustment,
    displayAmount: roundingAdjustment, sourceRef: { roundingScope: params.roundingScope } });
  const publicSummary = invSummary.map((row) => ({ warehouseName: warehouses.get(row.warehouseCode)?.name ?? row.warehouseCode,
    month: row.month, feeItem: row.feeItem, label: row.label, quantity: row.quantity, unit: row.unit,
    unitPrice: row.unitPrice, amount: row.displayAmount }));
  const publicExtras = extras.filter((e) => whSet.has(e.warehouseCode)).map((e) => ({ occurredOn: e.occurredOn, allocationMonth: e.allocationMonth, name: e.name, description: e.description, amount: e.amount }));
  const subTotals = warehouseCodes.map((wh) => ({ warehouseName: warehouses.get(wh)?.name ?? wh,
    amount: formatD(sumDec(invSummary.filter((row) => row.warehouseCode === wh).map((row) => parseDec(row.displayAmount))), 2) }));
  const publicPreview = {
    documentKind: 'billing_invoice' as const, publicVersion: 'billing-public.v1' as const,
    statusLabel: '试算预览·未出账', invoiceNo: null, versionNo: 1, versionStatusLabel: '试算预览',
    ownerName, warehouseNames: whNames, fromMonth: params.fromMonth, toMonth: params.toMonth,
    algorithm, algorithmLabel: algorithmLabels[algorithm] ?? algorithm, precision: params.precision,
    precisionLabel: `${params.precision} 位小数`, roundingScope: params.roundingScope,
    roundingScopeLabel: roundingScopeLabels[params.roundingScope] ?? params.roundingScope,
    displaySubtotal, roundingAdjustment, finalReceivable: final, summary: publicSummary, extras: publicExtras,
    warehouseSubtotals: subTotals, previousFinalReceivable: null, deltaAmount: null, correctionReason: null,
    confirmedAt: null,
  };
  return {
    warehouseCodes, warehouseNames: whNames, fromMonth: params.fromMonth, toMonth: params.toMonth,
    rawTotalInternal: rawText(rawTotal), displaySubtotal, roundingAdjustment, finalReceivable: final,
    summary: invSummary.map(({ raw, ...rest }) => ({ ...rest, rawAmount: rawText(raw) })),
    lines: apiLines, publicPreview,
    details: {
      storageDetails: storageDetails.filter((d) => whSet.has(String(d.warehouseCode))),
      handlingDetails: handlingDetails.filter((d) => whSet.has(String(d.warehouseCode))),
      surchargeDetails: surchargeDetails.filter((d) => whSet.has(String(d.warehouseCode))),
      containerDetails: containerDetails.filter((d) => whSet.has(String(d.warehouseCode))),
    },
  };
}
