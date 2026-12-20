import type { AnalysisQuery } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { historicalPostedLocal, ledgerFields, ledgerFrom, validReportTime } from '../reports/sql.ts';
import { normalizeEvent } from '../reports/normalize.ts';
import { snapshotLocalTime, type ReportSnapshot } from '../reports/snapshot.ts';
import { ownerScopeCte, type OwnerScope } from '../master-data/owner-filter.ts';
import { p52Ready, stockJournalLayersReady } from '../../db/schema-support.ts';
import { layerDeltaColumns } from '../stock/balance.ts';

const compactable = `s.source_id IS NOT NULL AND s.operation_id IS NULL AND s.correction_id IS NULL
  AND (s.source_order_no IS NULL OR s.source_order_no='') AND s.inbound_receipt_id IS NULL AND s.order_id IS NULL`;
const validPosted = validReportTime('reportLocalTime');
const validBusiness = validReportTime("CONCAT(businessDay,' 00:00:00')");

// Reduce additive history before joining. FIFO and balance-chain evidence stay in the report projection.
// MySQL's unbounded LIMIT prevents condition pushdown from re-parsing each raw JSON timestamp for validation.
// P3-3b2b-2：桶行聚合 delta 恒 0，按件数×具体件重折算为层内等价包/克后再参与看板汇总。
const source = (scope: OwnerScope, layered: boolean, tripDatesReady: boolean) => {
  const linkedFields = ledgerFields(layered).replace(/,\s*c\.original_operation_id AS originalOperationId$/, '');
  const converted = layerDeltaColumns(
    {
      layer: 'inventoryLayer',
      pieces: 'piecesDelta',
      grams: 'pieceWeightGrams',
      packages: 'packages_delta',
      tonnes: 'tonnes_delta',
    },
    layered,
  );
  const packages = converted.packages,
    tonnes = converted.tonnes;
  return `WITH owner_scope AS (${ownerScopeCte(scope).sql}), history AS (
  SELECT CAST(${historicalPostedLocal} AS CHAR(32)) COLLATE utf8mb4_0900_bin AS reportLocalTime,
    s.product_code AS productCode,s.source_business_type,MIN(s.id) AS id,
    SUM(s.packages_delta) AS packages_delta,SUM(s.tonnes_delta) AS tonnes_delta
  FROM stock_journal s
  WHERE s.source_del_flag=0 AND s.id<=? AND (${compactable})
    AND s.owner_code IN (SELECT code FROM owner_scope)
  GROUP BY reportLocalTime,s.product_code,s.source_business_type
  LIMIT 18446744073709551615
), linked AS (
  SELECT /*+ NO_BNL(p,w,o) */ STRAIGHT_JOIN ${linkedFields} ${ledgerFrom(layered)}
  WHERE s.source_del_flag=0 AND s.id<=? AND NOT (${compactable})
    AND s.owner_code IN (SELECT code FROM owner_scope)
), converted AS (
  SELECT id,reportLocalTime,productCode,documentPartyCode,documentId,documentSource,documentBusinessDate,journalEffectiveDate,
    operation_id,operation_type,source_business_type,source_id,correctionInboundId,correctionOutboundId,
    ${packages} AS packages_delta,
    ${tonnes} AS tonnes_delta
  FROM linked
), movements AS (
  SELECT history.id,reportLocalTime,productCode,NULL AS documentPartyCode,NULL AS documentId,
    NULL AS businessDay,NULL AS journalEffectiveDate,NULL AS operation_id,NULL AS operation_type,source_business_type,'historical' AS source_id,
    NULL AS correctionInboundId,NULL AS correctionOutboundId,packages_delta,tonnes_delta
  FROM history JOIN master_products p ON p.code=history.productCode AND p.inventory_eligible=1
  UNION ALL
  SELECT id,reportLocalTime,productCode,
    COALESCE(documentPartyCode,JSON_VALUE(documentSource,'$.customer_code' NULL ON EMPTY NULL ON ERROR),
      JSON_VALUE(documentSource,'$.supplier_code' NULL ON EMPTY NULL ON ERROR)),documentId,
    COALESCE(documentBusinessDate,JSON_VALUE(documentSource,'$.inbound_date' NULL ON EMPTY NULL ON ERROR),
      JSON_VALUE(documentSource,'$.outbound_date' NULL ON EMPTY NULL ON ERROR)),
    journalEffectiveDate,operation_id,operation_type,source_business_type,source_id,correctionInboundId,correctionOutboundId,packages_delta,tonnes_delta
  FROM converted
), dated AS (
  SELECT *,CASE WHEN ${validPosted} THEN reportLocalTime ELSE NULL END AS posted,
    CASE WHEN ${validBusiness} THEN businessDay ELSE NULL END AS business,
    CASE WHEN COALESCE(operation_type,source_business_type) IN ('inbound','inbound.confirm','inbound.reverse')
      OR (operation_type='stock.correct' AND correctionInboundId IS NOT NULL) THEN 'inbound' ELSE 'outbound' END AS family
  FROM movements
), corrections AS (
  SELECT document_kind,document_id,after_date,
    ROW_NUMBER() OVER (PARTITION BY document_kind,document_id ORDER BY revision DESC) AS position
  FROM document_date_corrections WHERE created_at<=?
)${
    tripDatesReady
      ? `, trip_dates AS (
  SELECT sh.operation_id AS operation_id,
    COALESCE(
      (SELECT c.after_date FROM outbound_trip_date_corrections c
        WHERE c.trip_id=t.id AND c.created_at<=? ORDER BY c.seq DESC LIMIT 1),
      (SELECT dc.after_date FROM document_date_corrections dc
        WHERE dc.document_kind='outbound' AND dc.document_id=t.order_id
          AND t.closed_at IS NOT NULL AND t.closed_at<=dc.created_at AND dc.created_at<=?
        ORDER BY dc.revision DESC LIMIT 1),
      t.business_date) AS effectiveDay
  FROM outbound_trips t JOIN outbound_shipments sh ON sh.trip_id=t.id
  WHERE sh.operation_id IS NOT NULL AND t.status='confirmed'
    AND t.closed_at IS NOT NULL AND t.closed_at<=?
)`
      : ''
  }, daily AS (
  SELECT d.*,CASE WHEN ?='posted' THEN LEFT(posted,10)
    WHEN ${
      tripDatesReady
        ? "d.operation_type='outbound.confirm' AND td.effectiveDay IS NOT NULL THEN td.effectiveDay"
        : 'FALSE THEN NULL'
    }
    WHEN d.family='outbound' AND d.operation_type IN ('stock.correct','outbound.reverse')
      AND d.journalEffectiveDate IS NOT NULL THEN d.journalEffectiveDate
    WHEN business IS NOT NULL THEN COALESCE(c.after_date,business) ELSE NULL END AS day
  FROM dated d LEFT JOIN corrections c ON c.document_kind=d.family AND c.document_id=d.documentId AND c.position=1${
    tripDatesReady ? ' LEFT JOIN trip_dates td ON td.operation_id=d.operation_id' : ''
  }
  WHERE (posted IS NULL OR posted<=?)
)`;
};

export async function movementGroups(
  db: Database,
  query: AnalysisQuery,
  snapshot: ReportSnapshot,
  scope: OwnerScope = null,
) {
  const owner = ownerScopeCte(scope),
    layered = await stockJournalLayersReady(db),
    tripDatesReady = await p52Ready(db);
  const asOfUtc = snapshot.watermarks.asOf.replace('T', ' ').replace('Z', '');
  const rows = await db.all(
    `${source(scope, layered, tripDatesReady)}, grouped AS (
    SELECT MIN(id) AS id,CONCAT(day,' 00:00:00') AS reportLocalTime,productCode,documentPartyCode,
      operation_type,source_business_type,IF(source_id IS NULL,NULL,'historical') AS source_id,
      IF(correctionInboundId IS NULL,NULL,'inbound') AS correctionInboundId,
      IF(correctionOutboundId IS NULL,NULL,'outbound') AS correctionOutboundId,
      SUM(packages_delta) AS packages_delta,SUM(tonnes_delta) AS tonnes_delta,
      CAST(0 AS DECIMAL(18,4)) AS correctionOffsetTonnes, MIN(LEFT(posted,10)) AS firstPostedDay
    FROM daily GROUP BY day,productCode,documentPartyCode,operation_type,source_business_type,
      IF(source_id IS NULL,NULL,'historical'),IF(correctionInboundId IS NULL,NULL,'inbound'),
      IF(correctionOutboundId IS NULL,NULL,'outbound'))
    SELECT grouped.*, meta.configuredDate FROM
      (SELECT (SELECT value FROM app_meta WHERE meta_key='go_live_date') AS configuredDate) meta
      LEFT JOIN grouped ON TRUE`,
    [
      ...owner.values,
      snapshot.watermarks.journalMaxId,
      snapshot.watermarks.journalMaxId,
      asOfUtc,
      ...(tripDatesReady ? [asOfUtc, asOfUtc, asOfUtc] : []),
      query.basis,
      snapshotLocalTime(snapshot),
    ],
  );
  let firstPostedDay: string | null = null;
  for (const { firstPostedDay: day } of rows) {
    if (typeof day === 'string' && (firstPostedDay === null || day < firstPostedDay)) firstPostedDay = day;
  }
  return {
    events: rows.filter((row) => row.id != null).map(normalizeEvent),
    configuredDate: rows[0]?.configuredDate,
    firstPostedDay,
  };
}
