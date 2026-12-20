import { businessDateSchema, shanghaiToday } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p51Ready, p52Ready } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';
import type { InventoryOperation } from './operation.ts';

/** stock_journal.effective_date_source 的既有 CHECK 取值（039），不得新增。 */
export type EffectiveDateSource = 'business_date' | 'operation' | 'created_at';

/** 归属日取值的业务来源，只写审计，不落库。 */
export type EffectiveDateBasis = 'original_journal' | 'document_business_date' | 'user' | 'operation';

export interface EffectiveDate {
  date: string;
  source: EffectiveDateSource;
}

export interface EffectiveDateResolution extends EffectiveDate {
  basis: EffectiveDateBasis;
  /** 原确认流水/更正流水的归属日（去重升序），用于审计 before。 */
  originalDates: string[];
  originalSource: EffectiveDateSource | null;
  /** 未显式改选时的缺省归属日；审计 before 与 after 用同一口径，避免「未改日期」被读成改过。 */
  defaultDate: string;
  defaultBasis: EffectiveDateBasis;
  defaultSource: EffectiveDateSource;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function day(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.slice(0, 10);
  return DAY.test(text) ? text : null;
}

function sourceOf(value: unknown): EffectiveDateSource {
  return value === 'business_date' || value === 'created_at' ? value : 'operation';
}

async function operationDay(db: Database, operationId: string): Promise<string | null> {
  const row = await db.get('SELECT DATE(created_at + INTERVAL 8 HOUR) AS day FROM inventory_operations WHERE id=?', [
    operationId,
  ]);
  return day(row?.day);
}

/**
 * P3-0c：撤销/更正的可选业务日期。只接受合法日历日且不晚于上海今天；缺省不传。
 * 非法日历日由契约 z.iso.date() 在入口拦截；这里给出同义的 422 业务错误，供服务层复用。
 */
export function requestedEffectiveDate(value: string | undefined, today = shanghaiToday()): string | undefined {
  if (value === undefined) return undefined;
  const parsed = businessDateSchema.safeParse(value);
  if (!parsed.success) throw new AppError('EFFECTIVE_DATE_INVALID', '业务日期必须是合法日历日（YYYY-MM-DD）', 422);
  if (parsed.data > today) throw new AppError('EFFECTIVE_DATE_FUTURE', '业务日期不得晚于上海今天', 422);
  return parsed.data;
}

/** 单据当前有效业务日期：最新日期更正优先，否则头表 business_date；供预览/摘要只读展示。 */
export async function documentEffectiveBusinessDate(
  db: Database,
  kind: 'inbound' | 'outbound',
  id: string,
): Promise<string | null> {
  const table = kind === 'inbound' ? 'inbound_receipts' : 'outbound_orders';
  const row = await db.get(
    `SELECT COALESCE((SELECT dc.after_date FROM document_date_corrections dc
      WHERE dc.document_kind=? AND dc.document_id=t.id ORDER BY dc.revision DESC LIMIT 1),t.business_date) AS day
    FROM ${table} t WHERE t.id=?`,
    [kind, id],
  );
  return day(row?.day);
}

/** P5-2 趟次有效业务日 SQL：最新趟级更正 > 趟次原始业务日期。仅调用已应用 054 的库。 */
export function outboundTripEffectiveDateSql(alias = 't'): string {
  return `COALESCE((SELECT c.after_date FROM outbound_trip_date_corrections c
    WHERE c.trip_id=${alias}.id ORDER BY c.seq DESC LIMIT 1),${alias}.business_date)`;
}

/**
 * R1 F02 出库趟有效业务日 SQL（确认流水/月单事实/报表/打印/计费共用口径；仅调用已应用 054 的库）：
 * 1) 该趟最新趟级更正；
 * 2) 历史整单兼容：仅当时已确认的趟（closed_at <= dc.created_at）适用的最新整单更正；
 * 3) 趟原始业务日期。
 * 与 outboundTripEffectiveDateSql 的区别：后者保持“仅趟级更正链”语义，供更正链校验与 mirror beforeDate 使用；
 * 本函数含历史整单兼容分支，只用于事实取数与读模型，不得混入 mirror 链计算。
 */
export function outboundTripBusinessDateSql(alias = 't'): string {
  return `COALESCE((SELECT c.after_date FROM outbound_trip_date_corrections c
    WHERE c.trip_id=${alias}.id ORDER BY c.seq DESC LIMIT 1),
    (SELECT dc.after_date FROM document_date_corrections dc
      WHERE dc.document_kind='outbound' AND dc.document_id=${alias}.order_id
        AND ${alias}.closed_at IS NOT NULL AND ${alias}.closed_at <= dc.created_at
      ORDER BY dc.revision DESC LIMIT 1),
    ${alias}.business_date)`;
}

/** 单趟当前有效业务日期（最新更正 > 原趟业务日期）。 */
export async function outboundTripEffectiveDate(db: Database, tripId: string): Promise<string | null> {
  const row = await db.get(
    `SELECT ${outboundTripEffectiveDateSql('t')} AS day FROM outbound_trips t WHERE t.id=?`,
    [tripId],
  );
  return day(row?.day);
}

/**
 * P5-2 趟级日期更正只移动该趟确认流水（shipment.operation_id）的 effective_date，
 * 不改数量、不新增/删除流水，也不改 outbound_trips/ outbound_shipments.business_date 原值。
 */
export async function syncTripEffectiveDate(db: Database, tripId: string, date: string): Promise<number> {
  const result = await db.run(
    `UPDATE stock_journal j
     JOIN outbound_shipments sh ON sh.operation_id=j.operation_id
     SET j.effective_date=?,j.effective_date_source='business_date'
     WHERE sh.trip_id=? AND j.source_del_flag=0`,
    [date, tripId],
  );
  return result.changes;
}

function journalDates(rows: Record<string, unknown>[]): EffectiveDate[] {
  return rows
    .map((row) => {
      const date = day(row.effective_date);
      return date ? { date, source: sourceOf(row.effective_date_source) } : null;
    })
    .filter((item): item is EffectiveDate => item !== null);
}

async function originalJournalDates(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
): Promise<EffectiveDate[]> {
  const rows = await db.all(
    `SELECT j.effective_date,j.effective_date_source FROM stock_journal j
    JOIN inventory_operations o ON o.id=j.operation_id
    WHERE o.operation_type=? AND o.target_id=? AND j.source_del_flag=0
    ORDER BY j.effective_date,j.id`,
    [`${kind}.confirm`, documentId],
  );
  return journalDates(rows);
}

/**
 * P3-0c：该单全部库存流水（确认 + 数量更正）的归属日。
 * 撤销缺省取其中最晚日：若单据已有记到更晚日期的更正流水，撤销也记到该日，
 * 避免「较早日期的反向流水冲减较晚日期才记入的增量」造成截止库存逐日为负。
 */
async function documentJournalDates(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
): Promise<EffectiveDate[]> {
  const ref = kind === 'inbound' ? 'inbound_receipt_id' : 'order_id';
  const rows = await db.all(
    `SELECT j.effective_date,j.effective_date_source FROM stock_journal j
    WHERE j.source_del_flag=0 AND (
      j.${ref}=?
      OR j.correction_id IN (SELECT c.id FROM document_corrections c WHERE c.${ref === 'order_id' ? 'outbound_order_id' : 'inbound_receipt_id'}=?)
    )
    ORDER BY j.effective_date,j.id`,
    [`${documentId}`, documentId],
  );
  return journalDates(rows);
}

function placeholders(count: number) {
  return Array.from({ length: count }, () => '?').join(',');
}

/**
 * 更正摘要用：按「选择键」返回原确认流水归属日（入库 = 原行 ID，出库 = 发货行 ID），同一键取最晚。
 * 前端切换发货批次时据此重算缺省日期，与服务端 resolveCorrectionEffectiveDate 保持同一口径。
 */
export async function correctionLineEffectiveDates(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
  lines: Array<{ originalLineId: string; shipmentLineId?: string | null }>,
): Promise<Map<string, EffectiveDate>> {
  if (kind === 'inbound') {
    const lineIds = [...new Set(lines.map((line) => line.originalLineId))];
    if (!lineIds.length) return new Map();
    const rows = await db.all(
      `SELECT j.source_line_id AS line_key,j.effective_date,j.effective_date_source FROM stock_journal j
      JOIN inventory_operations o ON o.id=j.operation_id
      WHERE o.operation_type='inbound.confirm' AND o.target_id=? AND j.source_del_flag=0
        AND j.source_line_id IN (${placeholders(lineIds.length)})
      ORDER BY j.effective_date,j.id`,
      [documentId, ...lineIds],
    );
    return latestByKey(rows);
  }
  const shipmentLineIds = [
    ...new Set(lines.map((line) => line.shipmentLineId).filter((id): id is string => Boolean(id))),
  ];
  if (!shipmentLineIds.length) return new Map();
  const rows = await db.all(
    `SELECT sl.id AS line_key,j.effective_date,j.effective_date_source FROM outbound_shipment_lines sl
    JOIN outbound_shipments sh ON sh.id=sl.shipment_id
    JOIN stock_journal j ON j.operation_id=sh.operation_id
    WHERE sl.id IN (${placeholders(shipmentLineIds.length)}) AND j.source_del_flag=0
    ORDER BY j.effective_date,j.id`,
    shipmentLineIds,
  );
  return latestByKey(rows);
}

function latestByKey(rows: Record<string, unknown>[]): Map<string, EffectiveDate> {
  const result = new Map<string, EffectiveDate>();
  for (const row of rows) {
    const date = day(row.effective_date);
    if (!date) continue;
    const key = String(row.line_key);
    const previous = result.get(key);
    if (!previous || date > previous.date) result.set(key, { date, source: sourceOf(row.effective_date_source) });
  }
  return result;
}

/** 单据全部原确认流水的归属日（去重升序），供更正摘要回退与预览展示。 */
export async function documentJournalEffectiveDates(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
): Promise<string[]> {
  return [...new Set((await originalJournalDates(db, kind, documentId)).map((item) => item.date))].sort();
}

/** 更正差额流水缺省归属：该更正行对应原确认流水的归属日。 */
async function originalCorrectionDates(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
  lines: Array<{ originalLineId: string; shipmentLineId?: string | null }>,
): Promise<EffectiveDate[]> {
  return [...(await correctionLineEffectiveDates(db, kind, documentId, lines)).values()];
}

/**
 * 多批次/多行时取最晚的原流水业务日：把撤销/更正记到该日，可保证「截止该日净额归零/已更正」；
 * 更早的截止日仍保留当日历史事实。
 */
function originalDate(dates: EffectiveDate[]): EffectiveDate | null {
  if (!dates.length) return null;
  return [...dates].sort((left, right) => right.date.localeCompare(left.date))[0]!;
}

function resolution(
  chosen: EffectiveDate,
  basis: EffectiveDateBasis,
  originals: EffectiveDate[],
  fallback: EffectiveDate & { basis: EffectiveDateBasis },
): EffectiveDateResolution {
  const unique = [...new Set(originals.map((item) => item.date))].sort();
  return {
    date: chosen.date,
    source: chosen.source,
    basis,
    originalDates: unique,
    originalSource: originals[0]?.source ?? null,
    defaultDate: fallback.date,
    defaultBasis: fallback.basis,
    defaultSource: fallback.source,
  };
}

interface DefaultEffectiveDate extends EffectiveDate {
  basis: EffectiveDateBasis;
}

async function reverseFallback(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
  originals: EffectiveDate[],
): Promise<DefaultEffectiveDate> {
  const original = originalDate(originals);
  if (original) return { ...original, basis: 'original_journal' };
  const documentDate = await documentEffectiveBusinessDate(db, kind, documentId);
  if (documentDate) return { date: documentDate, source: 'business_date', basis: 'document_business_date' };
  return { date: shanghaiToday(), source: 'operation', basis: 'operation' };
}

/**
 * P3-0c 撤销归属日：
 * - 显式日期 = 用户选择（全部反向流水同一日）；
 * - 缺省 = 该单全部流水（确认 + 数量更正）的最晚业务日，回退单据有效业务日，再回退操作日。
 */
export async function resolveReverseEffectiveDate(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
  requested?: string,
): Promise<EffectiveDateResolution> {
  const userDate = requestedEffectiveDate(requested);
  const originals = await documentJournalDates(db, kind, documentId);
  const fallback = await reverseFallback(db, kind, documentId, originals);
  if (userDate) return resolution({ date: userDate, source: 'business_date' }, 'user', originals, fallback);
  return resolution({ date: fallback.date, source: fallback.source }, fallback.basis, originals, fallback);
}

/** P3-0c 更正归属日：缺省取被更正原行的确认流水归属日（多行取最晚），其余回退同上。 */
export async function resolveCorrectionEffectiveDate(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
  lines: Array<{ originalLineId: string; shipmentLineId?: string | null }>,
  requested?: string,
): Promise<EffectiveDateResolution> {
  const userDate = requestedEffectiveDate(requested);
  const lineDates = await originalCorrectionDates(db, kind, documentId, lines);
  const documentDates = lineDates.length ? lineDates : await originalJournalDates(db, kind, documentId);
  const original = originalDate(lineDates) ?? originalDate(documentDates);
  let fallback: DefaultEffectiveDate;
  if (original) fallback = { ...original, basis: 'original_journal' };
  else {
    const documentDate = await documentEffectiveBusinessDate(db, kind, documentId);
    fallback = documentDate
      ? { date: documentDate, source: 'business_date', basis: 'document_business_date' }
      : { date: shanghaiToday(), source: 'operation', basis: 'operation' };
  }
  if (userDate) return resolution({ date: userDate, source: 'business_date' }, 'user', documentDates, fallback);
  return resolution({ date: fallback.date, source: fallback.source }, fallback.basis, documentDates, fallback);
}

/**
 * 确认类流水归属日（P3-0c 统一 F1）：
 * - 入库确认 = 最新日期更正 > 入库单业务日期；
 * - 出库确认（R1 F02，053+）= 本趟有效业务日（最新趟级更正 > 仅当时已确认趟的历史整单兼容 > 趟业务日期）
 *   > 本次发货业务日期 > 出库单业务日期；绝不以整单历史更正作为新趟首选；053 前旧库保持原整单优先口径；
 * - 缺业务日期（历史/无法判定）= 操作 created_at 上海日并标记推算值；
 * - 撤销/更正默认日期由 resolveReverseEffectiveDate / resolveCorrectionEffectiveDate 显式传入。
 */
export async function effectiveDateFor(db: Database, operation: InventoryOperation): Promise<EffectiveDate> {
  if (operation.type === 'inbound.confirm') {
    const corrected = await latestDateCorrection(db, 'inbound', operation.targetId);
    if (corrected) return { date: corrected, source: 'business_date' };
    const receipt = await db.get('SELECT business_date FROM inbound_receipts WHERE id=?', [operation.targetId]);
    const date = day(receipt?.business_date);
    if (date) return { date, source: 'business_date' };
  }
  if (operation.type === 'outbound.confirm') {
    if (await p51Ready(db)) {
      // 053+ 每趟确认都有趟：只认本趟有效日；历史整单更正只经 closed_at <= dc.created_at 兼容当时已确认趟。
      const p52 = await p52Ready(db);
      const tripDay = p52
        ? `COALESCE(${outboundTripBusinessDateSql('t')},sh.business_date,o.business_date)`
        : 'COALESCE(t.business_date,sh.business_date,o.business_date)';
      const row = await db.get(
        `SELECT ${tripDay} AS day FROM outbound_shipments sh
         JOIN outbound_orders o ON o.id=sh.order_id
         LEFT JOIN outbound_trips t ON t.id=sh.trip_id
         WHERE sh.operation_id=?`,
        [operation.id],
      );
      const value = day(row?.day);
      if (value) return { date: value, source: 'business_date' };
    } else {
      // 053 前旧库：保持既有「整单更正 > 本次发货业务日 > 出库单业务日」兼容行为，不引用 053/054 表。
      const corrected = await latestDateCorrection(db, 'outbound', operation.targetId);
      if (corrected) return { date: corrected, source: 'business_date' };
      const shipment = await db.get('SELECT business_date FROM outbound_shipments WHERE operation_id=?', [operation.id]);
      const shipped = day(shipment?.business_date);
      if (shipped) return { date: shipped, source: 'business_date' };
      const order = await db.get('SELECT business_date FROM outbound_orders WHERE id=?', [operation.targetId]);
      const planned = day(order?.business_date);
      if (planned) return { date: planned, source: 'business_date' };
    }
  }
  if (operation.type === 'inbound.confirm' || operation.type === 'outbound.confirm') {
    const fallback = await operationDay(db, operation.id);
    if (fallback) return { date: fallback, source: 'created_at' };
  }
  const created = await operationDay(db, operation.id);
  if (created) return { date: created, source: 'operation' };
  return { date: shanghaiToday(), source: 'operation' };
}

async function latestDateCorrection(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
): Promise<string | null> {
  const row = await db.get(
    'SELECT after_date FROM document_date_corrections WHERE document_kind=? AND document_id=? ORDER BY revision DESC LIMIT 1',
    [kind, documentId],
  );
  return day(row?.after_date);
}

/**
 * P3-0d：日期更正实际会移动的流水归属日（与 syncDocumentEffectiveDate 的 UPDATE 同集合），
 * 供守卫检查「移出关账月」与「移入关账月」两侧。
 */
export async function documentSyncDates(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
): Promise<string[]> {
  const ref = kind === 'inbound' ? 'inbound_receipt_id' : 'outbound_order_id';
  const rows = await db.all(
    `SELECT DISTINCT j.effective_date AS day FROM stock_journal j
    JOIN inventory_operations o ON o.id=j.operation_id
    WHERE (o.operation_type=? AND o.target_id=?)
      OR j.correction_id IN (SELECT c.id FROM document_corrections c WHERE c.${ref}=?)`,
    [`${kind}.confirm`, documentId, documentId],
  );
  return rows.map((row) => day(row.day)).filter((value): value is string => value !== null);
}

/**
 * 已入账单据的日期更正同步流水归属日：只改 effective_date，不改数量、不新增/删除流水。
 * P3-0c 起同时移动该单的数量更正流水（差额也属于本单的业务事实），保持 as-of 净额一致；
 * 撤销流水随单据终结，日期更正对已撤销单不可用。
 */
export async function syncDocumentEffectiveDate(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
  date: string,
): Promise<number> {
  const ref = kind === 'inbound' ? 'inbound_receipt_id' : 'outbound_order_id';
  const result = await db.run(
    `UPDATE stock_journal j
    JOIN inventory_operations o ON o.id=j.operation_id
    SET j.effective_date=?,j.effective_date_source='business_date'
    WHERE (o.operation_type=? AND o.target_id=?)
      OR j.correction_id IN (SELECT c.id FROM document_corrections c WHERE c.${ref}=?)`,
    [date, `${kind}.confirm`, documentId, documentId],
  );
  return result.changes;
}
