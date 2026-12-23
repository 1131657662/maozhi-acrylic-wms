import { RESTORE, ownerBaselineSchema, type BackupBaseline, type OwnerBaseline } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { databaseTables, fingerprint, sqlIdentifier, tableFingerprint } from './baseline-tables.ts';
import { stockBucketsReady, stockReadTable } from '../../db/schema-support.ts';

export async function captureBaseline(db: Database): Promise<OwnerBaseline> {
  const names = await databaseTables(db),
    tables = [];
  for (const name of names) tables.push(await tableFingerprint(db, name));
  const inventory = await captureInventory(db);
  const migrations = await db.all('SELECT id,checksum,state FROM schema_migrations ORDER BY id');
  const documents = [...(await sampleDocuments(db, 'inbound')), ...(await sampleDocuments(db, 'outbound'))];
  return ownerBaselineSchema.parse({
    version: 3,
    capturedAt: new Date().toISOString(),
    tableCount: tables.length,
    tables,
    inventory,
    migrations,
    documents,
  });
}
async function captureInventory(db: Database) {
  const table = await stockReadTable(db);
  const totals = await db.get(
    `SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM ${table}`,
  );
  const cells = await db.all(
    `SELECT s.warehouse_code,s.owner_code,COALESCE(o.name,'') AS owner_name,s.product_code,
       s.source_del_flag,s.packages,s.weight_tonnes
     FROM ${table} s LEFT JOIN master_owners o ON o.code=s.owner_code
     ORDER BY s.warehouse_code,s.owner_code,s.product_code,s.source_del_flag`,
  );
  const bucketsReady = await stockBucketsReady(db);
  const buckets = bucketsReady
    ? await db.get(
        `SELECT COUNT(*) AS rows_,COALESCE(SUM(pieces),0) AS pieces,
        COALESCE(SUM(pieces*piece_weight_grams),0) AS weightGrams FROM stock_buckets WHERE is_shadow=0`,
      )
    : null;
  const bucketCells = bucketsReady
    ? await db.all(
        `SELECT b.warehouse_code,b.owner_code,COALESCE(o.name,'') AS owner_name,p.code AS product_code,
           COALESCE(SUM(b.pieces),0) AS pieces,
           COALESCE(SUM(b.pieces*b.piece_weight_grams),0) AS weight_grams
         FROM stock_buckets b
         JOIN master_products p ON p.id=b.product_id
         LEFT JOIN master_owners o ON o.code=b.owner_code
         WHERE b.is_shadow=0
         GROUP BY b.warehouse_code,b.owner_code,o.name,p.code
         ORDER BY b.warehouse_code,b.owner_code,p.code`,
      )
    : [];
  return {
    packages: String(totals?.packages),
    tonnes: String(totals?.tonnes),
    cells: cells.map((row) => ({
      warehouse: String(row.warehouse_code),
      ownerCode: String(row.owner_code),
      ownerName: ownerNameOf(row.owner_name),
      sourceDelFlag: row.source_del_flag,
      product: String(row.product_code),
      packages: String(row.packages),
      tonnes: String(row.weight_tonnes),
    })),
    bucketCells: bucketCells.map((row) => ({
      warehouse: String(row.warehouse_code),
      ownerCode: String(row.owner_code),
      ownerName: ownerNameOf(row.owner_name),
      product: String(row.product_code),
      pieces: Number(row.pieces ?? 0),
      weightGrams: Number(row.weight_grams ?? 0),
    })),
    ...(buckets
      ? {
          buckets: {
            rows: Number(buckets.rows_ ?? 0),
            pieces: Number(buckets.pieces ?? 0),
            weightGrams: Number(buckets.weightGrams ?? 0),
          },
        }
      : {}),
  };
}
function ownerNameOf(value: unknown): string {
  const name = String(value ?? '').trim();
  return name === '' ? '未记录货主' : name;
}
async function sampleDocuments(db: Database, kind: 'inbound' | 'outbound'): Promise<BackupBaseline['documents']> {
  const table = kind === 'inbound' ? 'inbound_receipts' : 'outbound_orders';
  const lineTable = kind === 'inbound' ? 'inbound_lines' : 'outbound_lines';
  const parent = kind === 'inbound' ? 'receipt_id' : 'order_id';
  const rows = await db.all(`SELECT * FROM ${sqlIdentifier(table)} ORDER BY id LIMIT ?`, [RESTORE.sampleDocuments]);
  const result: BackupBaseline['documents'] = [];
  for (const row of rows) {
    const lines = await db.all(
      `SELECT * FROM ${sqlIdentifier(lineTable)} WHERE ${sqlIdentifier(parent)}=? ORDER BY id`,
      [String(row.id)],
    );
    result.push({
      kind,
      number: String(row[kind === 'inbound' ? 'receipt_no' : 'order_no']),
      fingerprint: fingerprint({ row, lines }),
    });
  }
  return result;
}
