import type { ReportWatermarks } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p52Ready } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';

export const REPORT_BATCH_SIZE = 2000;
const SNAPSHOT_TTL_MS = 30 * 60 * 1000;
const SNAPSHOT_MAX_ENTRIES = 256;
export interface DateCorrectionEvidence {
  id: string;
  documentKind: string;
  documentId: string;
  afterDate: string;
  revision: number;
  /** UTC DATETIME(3) 字符串；历史整单兼容（closed_at <= dc.created_at）比较用。 */
  createdAt: string;
}
/** R1 SR01：同一快照时点冻结的已确认趟证据（原业务日、确认时间、最新趟级更正）。 */
export interface TripDateEvidence {
  tripId: string;
  orderId: string;
  operationId: string;
  businessDate: string | null;
  closedAt: string;
  afterDate: string | null;
}
export interface ReportSnapshot {
  database: string;
  watermarks: ReportWatermarks;
  corrections: DateCorrectionEvidence[];
  tripDates: TripDateEvidence[];
}
interface CachedSnapshot {
  model?: import('./export-model.ts').ReportExportModel;
  bytes: number;
  snapshot: ReportSnapshot;
  signature: string;
  expiresAt: number;
}
const snapshots = new Map<string, CachedSnapshot>();
const SNAPSHOT_MAX_BYTES = 256 * 1024 * 1024;
import { REPORT_EXPORT_EXPIRED as REPORT_SNAPSHOT_EXPIRED } from '@wms/contracts';
export function reportQueryFingerprint(query: object, snapshot: ReportSnapshot): string {
  return hash(
    JSON.stringify(
      Object.fromEntries(
        Object.entries({ ...query, asOf: snapshot.watermarks.asOf }).sort(([a], [b]) => a.localeCompare(b)),
      ),
    ),
  );
}
export function rememberReportSnapshot(
  token: string,
  query: object,
  snapshot: ReportSnapshot,
  model?: import('./export-model.ts').ReportExportModel,
): void {
  const now = Date.now();
  for (const [key, value] of snapshots) if (value.expiresAt <= now) snapshots.delete(key);
  snapshots.set(token, {
    model: model ? structuredClone(model) : undefined,
    bytes: model ? Buffer.byteLength(JSON.stringify(model)) : 0,
    snapshot,
    signature: reportQueryFingerprint(query, snapshot),
    expiresAt: now + SNAPSHOT_TTL_MS,
  });
  while (snapshots.size > SNAPSHOT_MAX_ENTRIES) snapshots.delete(snapshots.keys().next().value!);
  while ([...snapshots.values()].reduce((sum, entry) => sum + entry.bytes, 0) > SNAPSHOT_MAX_BYTES && snapshots.size)
    snapshots.delete(snapshots.keys().next().value!);
}
async function replaySnapshot(db: Database, query: { asOf?: string }, token: string): Promise<ReportSnapshot> {
  const cached = snapshots.get(token);
  const database = String((await db.get('SELECT DATABASE() AS name'))?.name);
  if (!cached || cached.expiresAt <= Date.now() || cached.snapshot.database !== database)
    throw new AppError('EXPORT_VIEW_CHANGED', REPORT_SNAPSHOT_EXPIRED, 409);
  const { snapshot } = cached;
  if (
    reportQueryFingerprint(query, snapshot) !== cached.signature ||
    (query.asOf && new Date(query.asOf).toISOString() !== snapshot.watermarks.asOf)
  )
    throw new AppError('EXPORT_VIEW_CHANGED', REPORT_SNAPSHOT_EXPIRED, 409);
  return snapshot;
}
export async function replayReportModel(
  db: Database,
  options: { query: { asOf?: string }; token: string; kind: string },
) {
  await replaySnapshot(db, options.query, options.token);
  const model = snapshots.get(options.token)?.model;
  if (!model || model.kind !== options.kind) throw new AppError('EXPORT_VIEW_CHANGED', REPORT_SNAPSHOT_EXPIRED, 409);
  return model;
}
export async function reportSnapshot(
  db: Database,
  query: { asOf?: string },
  viewToken?: string,
): Promise<ReportSnapshot> {
  if (viewToken) return replaySnapshot(db, query, viewToken);
  const head = await db.get(
    'SELECT DATABASE() AS name,UTC_TIMESTAMP(3) AS now,(SELECT MAX(id) FROM stock_journal) AS maximum',
  );
  const now = new Date(String(head!.now).replace(' ', 'T') + 'Z').toISOString();
  const asOf = query.asOf ? new Date(query.asOf).toISOString() : now;
  if (asOf > now) throw new AppError('REPORT_FUTURE', '数据截止时间不能晚于当前时间', 422);
  const asOfUtc = asOf.replace('T', ' ').replace('Z', '');
  const corrections = await correctionEvidence(db, asOfUtc);
  // R1 SR01：旧库（未应用 054）不读取趟表，保持既有整单口径；已迁移库冻结趟级有效日证据。
  const tripDates = (await p52Ready(db)) ? await tripDateEvidence(db, asOfUtc) : [];
  return {
    database: String(head!.name),
    corrections,
    tripDates,
    watermarks: {
      journalMaxId: Number(head!.maximum ?? 0),
      dateCorrectionCount: corrections.length,
      dateCorrectionMaxId:
        corrections
          .map((row) => row.id)
          .sort()
          .at(-1) ?? null,
      asOf,
    },
  };
}
async function correctionEvidence(db: Database, asOfUtc: string): Promise<DateCorrectionEvidence[]> {
  const rows = await db.all(
    `SELECT id,document_kind,document_id,after_date,revision,created_at
    FROM document_date_corrections WHERE created_at<=? ORDER BY document_kind,document_id,revision`,
    [asOfUtc],
  );
  return rows.map((row) => ({
    id: String(row.id),
    documentKind: String(row.document_kind),
    documentId: String(row.document_id),
    afterDate: String(row.after_date),
    revision: Number(row.revision),
    createdAt: String(row.created_at),
  }));
}
async function tripDateEvidence(db: Database, asOfUtc: string): Promise<TripDateEvidence[]> {
  const trips = await db.all(
    `SELECT t.id AS tripId,t.order_id AS orderId,sh.operation_id AS operationId,
       t.business_date AS businessDate,t.closed_at AS closedAt,
       (SELECT c.after_date FROM outbound_trip_date_corrections c
         WHERE c.trip_id=t.id AND c.created_at<=? ORDER BY c.seq DESC LIMIT 1) AS afterDate
     FROM outbound_trips t JOIN outbound_shipments sh ON sh.trip_id=t.id
     WHERE t.status='confirmed' AND sh.operation_id IS NOT NULL
       AND t.closed_at IS NOT NULL AND t.closed_at<=?
     ORDER BY t.id`,
    [asOfUtc, asOfUtc],
  );
  return trips.map((row) => ({
    tripId: String(row.tripId),
    orderId: String(row.orderId),
    operationId: String(row.operationId),
    businessDate: row.businessDate == null ? null : String(row.businessDate),
    closedAt: String(row.closedAt),
    afterDate: row.afterDate == null ? null : String(row.afterDate),
  }));
}
export function snapshotLocalTime(snapshot: ReportSnapshot): string {
  return new Date(Date.parse(snapshot.watermarks.asOf) + 8 * 3600000)
    .toISOString()
    .replace('T', ' ')
    .replace('Z', '000');
}
