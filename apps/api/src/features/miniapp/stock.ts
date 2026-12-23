import { createHash } from 'node:crypto';
import {
  MINIAPP_STOCK_SNAPSHOT_LIMITS,
  SNAPSHOT_MISSING_TEXT,
  miniappStockSchema,
  miniappStockSnapshotSchema,
  miniappStockWarehousesSchema,
  type MiniappStock,
  type MiniappStockQuery,
  type MiniappStockSnapshot,
  type MiniappStockSnapshotLabelMatch,
  type MiniappStockSnapshotQuery,
  type MiniappStockSnapshotVersionPayload,
  type MiniappStockWarehouses,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams, decimalToGrams } from '../../db/weight.ts';
import { stockReadTable } from '../../db/schema-support.ts';
import { contains, textFilter, type Predicate } from '../web-lists/query.ts';
import {
  loadMiniappFieldPresentationContext,
  projectStockAggregateRow,
  projectStockBucketRow,
} from './custom-field-projection.ts';

const MODEL = "COALESCE(NULLIF(p.model,''),p.source_model)";

/**
 * P13-WX R3（§9.2）：小程序只读双层库存投影（仅读，不写库存/流水）。
 *
 * - 聚合层 `aggregate`：与 Web 库存列表同源（`stockReadTable`：stock_aggregate，旧库回退 stock），
 *   按仓库×货主×商品返回 packages / weightGrams；`inventory_eligible=1`、`source_del_flag=0`。
 * - 实桶层 `buckets`：`stock_buckets` 且 `is_shadow=0 AND pieces>0`（排除影子桶与零库存桶，
 *   与 Web 库存列表桶层同口径；`/stock/buckets` 桶调整列表的含零行口径不变），
 *   按仓库×货主×商品×批次×等级×件重返回 pieces / weightGrams（pieces×pieceWeightGrams）。
 * - 两层各自独立分页、计数、汇总（同一筛选、同一快照），不混层相加、不重复计算；
 *   同商品可以同时出现在两层（聚合层按包/吨库存 + 件重实桶层库存是两类真实来源）。
 */
export async function readMiniappStock(db: Database, query: MiniappStockQuery): Promise<MiniappStock> {
  return db.readSnapshot(async (tx) => {
    const asOf = isoDate((await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf'))?.asOf);
    const aggregate = await aggregateLayer(tx, query);
    const buckets = await bucketLayer(tx, query);
    return miniappStockSchema.parse({ asOf, aggregate, buckets });
  });
}

/**
 * P13-WX S2FS（§13.7.1/§13.7.2）：库存一致快照 `GET /api/v1/miniapp/stock/snapshot`（仅 miniapp 会话）。
 *
 * 在**一个** `db.readSnapshot`（REPEATABLE READ / READ ONLY）内取：
 * - aggregate 层：与 `/miniapp/stock` 同源同口径的按包/吨聚合行 + 全量 summary；
 * - buckets 层：与 `/miniapp/stock` 同源同口径的正库存实桶行 + 全量 summary；
 * - labelMatch（仅带 `label`/`pieceWeightGrams` 时）：在同一快照 buckets 层上叠加标签/件重条件的
 *   已知匹配行 + 全量 summary；
 * 每层固定上限 200 行（`MINIAPP_STOCK_SNAPSHOT_LIMITS`）。任一层 total 超限 → 该层 complete=false；
 * 顶层 complete=false 时**所有 items 一律返回 []**（绝不返回截断部分行）；total/summary 仍是全量真实值。
 * `snapshotVersion` 为递归键排序 JSON（不含 asOf/snapshotVersion）的 SHA-256，规范可独立复算。
 * 只读；不写任何库存/流水/审计；旧 `/miniapp/stock`、`/stock/buckets` 语义不变。
 */
export async function readMiniappStockSnapshot(
  db: Database,
  query: MiniappStockSnapshotQuery,
): Promise<MiniappStockSnapshot> {
  return db.readSnapshot(async (tx) => {
    const asOf = isoDate((await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf'))?.asOf);
    const table = await stockReadTable(tx);
    const aggregate = await aggregateSnapshotLayer(tx, table, query);
    const buckets = await bucketSnapshotLayer(tx, query);
    const labelRequested = query.label !== '' || query.pieceWeightGrams !== undefined;
    const labelMatch = labelRequested ? await labelMatchLayer(tx, query) : null;
    const complete = aggregate.complete && buckets.complete && (labelMatch === null || labelMatch.complete);
    // 顶层不完整：一律不返回任何行（避免把部分行误当完整快照）；total/summary/各层 complete 保留说明原因。
    const layers: MiniappStockSnapshotVersionPayload = {
      complete,
      limits: {
        aggregateRows: MINIAPP_STOCK_SNAPSHOT_LIMITS.maxAggregateRows,
        bucketRows: MINIAPP_STOCK_SNAPSHOT_LIMITS.maxBucketRows,
        labelRows: MINIAPP_STOCK_SNAPSHOT_LIMITS.maxLabelRows,
      },
      aggregate: complete ? aggregate : { ...aggregate, items: [] },
      buckets: complete ? buckets : { ...buckets, items: [] },
      labelMatch:
        labelMatch === null ? null : complete ? labelMatch : { ...labelMatch, items: [] },
    };
    return miniappStockSnapshotSchema.parse({
      asOf,
      snapshotVersion: miniappStockSnapshotVersion(layers),
      ...layers,
    });
  });
}

/** 递归键排序 JSON（对象键字典序、数组保序）；`snapshotVersion` 的规范输入。 */
export function canonicalMiniappSnapshotJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((item) => canonicalMiniappSnapshotJson(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalMiniappSnapshotJson(record[key])}`)
    .join(',')}}`;
}

/** `snapshotVersion = 'sha256:' + hex(sha256(规范 JSON({complete,limits,aggregate,buckets,labelMatch})))`。 */
export function miniappStockSnapshotVersion(payload: MiniappStockSnapshotVersionPayload): string {
  const digest = createHash('sha256').update(canonicalMiniappSnapshotJson(payload), 'utf8').digest('hex');
  return `sha256:${digest}`;
}

/**
 * P13-WX S2：小程序按仓双层只读汇总 `GET /api/v1/miniapp/stock/warehouses`（仅 miniapp 会话）。
 * - 与 `/miniapp/stock` 同源同口径；两层分别汇总、绝不相加；
 * - 顶层 aggregate/buckets 为全部仓库服务端总计（非前端相加）；
 * - 只列出至少一层为非零库存的仓库，按仓库编码排序。
 */
export async function readMiniappStockWarehouses(db: Database): Promise<MiniappStockWarehouses> {
  return db.readSnapshot(async (tx) => {
    const asOf = isoDate((await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf'))?.asOf);
    const table = await stockReadTable(tx);
    const aggregateFrom = `FROM ${table} s
      JOIN master_products p ON p.code=s.product_code
      LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
      WHERE s.source_del_flag=0 AND p.inventory_eligible=1`;
    const bucketFrom = `FROM stock_buckets b
      JOIN master_products p ON p.id=b.product_id
      LEFT JOIN master_warehouses w ON w.code=b.warehouse_code
      WHERE b.is_shadow=0 AND b.pieces>0 AND p.inventory_eligible=1`;
    const aggregateTotal = await tx.get(
      `SELECT COALESCE(SUM(s.packages),0) AS packages,
        CAST(COALESCE(SUM(s.weight_tonnes),0) AS CHAR) AS weightTonnes,
        COUNT(DISTINCT s.product_code) AS productCount ${aggregateFrom}`,
    );
    const bucketTotal = await tx.get(
      `SELECT COALESCE(SUM(b.pieces),0) AS pieces,
        COALESCE(SUM(b.pieces*b.piece_weight_grams),0) AS weightGrams,
        COUNT(DISTINCT p.code) AS productCount ${bucketFrom}`,
    );
    const aggregateRows = await tx.all(
      `SELECT s.warehouse_code AS warehouseCode,COALESCE(w.name,s.warehouse_code) AS warehouseName,
        COALESCE(SUM(s.packages),0) AS packages,
        CAST(COALESCE(SUM(s.weight_tonnes),0) AS CHAR) AS weightTonnes,
        COUNT(DISTINCT s.product_code) AS productCount ${aggregateFrom}
       GROUP BY s.warehouse_code,w.name ORDER BY s.warehouse_code`,
    );
    const bucketRows = await tx.all(
      `SELECT b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
        COALESCE(SUM(b.pieces),0) AS pieces,
        COALESCE(SUM(b.pieces*b.piece_weight_grams),0) AS weightGrams,
        COUNT(DISTINCT p.code) AS productCount ${bucketFrom}
       GROUP BY b.warehouse_code,w.name ORDER BY b.warehouse_code`,
    );
    type WarehouseEntry = {
      warehouseCode: string;
      warehouseName: string;
      aggregate: { packages: number; weightGrams: number; productCount: number };
      buckets: { pieces: number; weightGrams: number; productCount: number };
    };
    const merged = new Map<string, WarehouseEntry>();
    for (const row of aggregateRows) {
      const warehouseCode = String(row.warehouseCode);
      merged.set(warehouseCode, {
        warehouseCode,
        warehouseName: String(row.warehouseName),
        aggregate: {
          packages: Number(row.packages),
          weightGrams: decimalSumToGrams(String(row.weightTonnes ?? '0.0000')),
          productCount: Number(row.productCount),
        },
        buckets: { pieces: 0, weightGrams: 0, productCount: 0 },
      });
    }
    for (const row of bucketRows) {
      const warehouseCode = String(row.warehouseCode);
      const existing = merged.get(warehouseCode) ?? {
        warehouseCode,
        warehouseName: String(row.warehouseName),
        aggregate: { packages: 0, weightGrams: 0, productCount: 0 },
        buckets: { pieces: 0, weightGrams: 0, productCount: 0 },
      };
      existing.buckets = {
        pieces: Number(row.pieces),
        weightGrams: Number(row.weightGrams),
        productCount: Number(row.productCount),
      };
      merged.set(warehouseCode, existing);
    }
    const warehouses = [...merged.values()]
      .filter(
        (entry) =>
          entry.aggregate.packages !== 0 ||
          entry.aggregate.weightGrams !== 0 ||
          entry.buckets.pieces !== 0 ||
          entry.buckets.weightGrams !== 0,
      )
      .sort((left, right) => left.warehouseCode.localeCompare(right.warehouseCode));
    return miniappStockWarehousesSchema.parse({
      asOf,
      aggregate: {
        packages: Number(aggregateTotal?.packages ?? 0),
        weightGrams: decimalSumToGrams(String(aggregateTotal?.weightTonnes ?? '0.0000')),
        productCount: Number(aggregateTotal?.productCount ?? 0),
      },
      buckets: {
        pieces: Number(bucketTotal?.pieces ?? 0),
        weightGrams: Number(bucketTotal?.weightGrams ?? 0),
        productCount: Number(bucketTotal?.productCount ?? 0),
      },
      warehouses,
    });
  });
}

function ownerPredicate(parts: Predicate, column: string, owner: string[] | undefined): void {
  if (!owner?.length) return;
  parts.sql += ` AND ${column} IN (${owner.map(() => '?').join(',')})`;
  parts.values.push(...owner);
}

function exactPredicate(parts: Predicate, column: string, value: string): void {
  if (!value) return;
  parts.sql += ` AND ${column}=?`;
  parts.values.push(value);
}

const AGGREGATE_FROM = (table: string) => `FROM ${table} s
  JOIN master_products p ON p.code=s.product_code
  LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
  LEFT JOIN master_owners o ON o.code=s.owner_code
  WHERE s.source_del_flag=0 AND p.inventory_eligible=1`;
const BUCKET_FROM = `FROM stock_buckets b
  JOIN master_products p ON p.id=b.product_id
  LEFT JOIN master_warehouses w ON w.code=b.warehouse_code
  LEFT JOIN master_owners o ON o.code=b.owner_code
  LEFT JOIN product_batches pb ON pb.id=b.batch_id
  WHERE b.is_shadow=0 AND b.pieces>0 AND p.inventory_eligible=1`;
const AGGREGATE_ORDER = 'ORDER BY s.warehouse_code,s.owner_code,s.product_code';
const BUCKET_ORDER = 'ORDER BY b.warehouse_code,b.owner_code,b.product_id,b.batch_key,b.grade_key,b.piece_weight_grams';

function aggregatePredicates(query: MiniappStockSnapshotQuery): Predicate {
  const parts: Predicate = { sql: '', values: [] };
  ownerPredicate(parts, 's.owner_code', query.owner);
  exactPredicate(parts, 's.owner_code', query.ownerCode);
  textFilter(parts, ['s.warehouse_code', 'w.name'], query.warehouse);
  exactPredicate(parts, 's.warehouse_code', query.warehouseCode);
  textFilter(parts, ['p.code', 'p.name'], query.product);
  exactPredicate(parts, 'p.code', query.productCode);
  textFilter(parts, ['o.name', 'w.name', 'p.code', 'p.name', MODEL], query.keyword);
  return parts;
}

function bucketPredicates(query: MiniappStockSnapshotQuery, withLabel: boolean): Predicate {
  const parts: Predicate = { sql: '', values: [] };
  ownerPredicate(parts, 'b.owner_code', query.owner);
  exactPredicate(parts, 'b.owner_code', query.ownerCode);
  textFilter(parts, ['b.warehouse_code', 'w.name'], query.warehouse);
  exactPredicate(parts, 'b.warehouse_code', query.warehouseCode);
  textFilter(parts, ['p.code', 'p.name'], query.product);
  exactPredicate(parts, 'p.code', query.productCode);
  textFilter(parts, ['o.name', 'w.name', 'p.code', 'p.name', MODEL, 'pb.batch_no'], query.keyword);
  if (withLabel) {
    if (query.label) {
      // 按标签找货：批号/等级单框，忽略大小写包含（与 /stock/buckets label 同口径）。
      const pattern = contains(query.label.toLowerCase());
      parts.sql += " AND (LOWER(COALESCE(pb.batch_no,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(b.grade,'')) LIKE ? ESCAPE '!')";
      parts.values.push(pattern, pattern);
    }
    if (query.pieceWeightGrams !== undefined) {
      parts.sql += ' AND b.piece_weight_grams=?';
      parts.values.push(query.pieceWeightGrams);
    }
  }
  return parts;
}

function aggregateRowItem(row: Row) {
  const warehouseCode = String(row.warehouseCode);
  const ownerCode = String(row.ownerCode);
  const productCode = String(row.productCode);
  return {
    layer: 'aggregate' as const,
    key: JSON.stringify(['aggregate', warehouseCode, ownerCode, productCode]),
    warehouseCode,
    warehouseName: String(row.warehouseName),
    ownerCode,
    ownerName: String(row.ownerName),
    productCode,
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    packages: Number(row.packages),
    weightGrams: decimalToGrams(String(row.weightTonnes)),
  };
}

function bucketRowItem(row: Row) {
  const warehouseCode = String(row.warehouseCode);
  const ownerCode = String(row.ownerCode);
  const productCode = String(row.productCode);
  const batchNo = row.batchNo == null ? null : String(row.batchNo);
  const grade = row.grade == null || row.grade === '' ? null : String(row.grade);
  const pieceWeightGrams = Number(row.pieceWeightGrams);
  return {
    layer: 'bucket' as const,
    key: JSON.stringify(['bucket', warehouseCode, ownerCode, productCode, batchNo, grade, pieceWeightGrams]),
    warehouseCode,
    warehouseName: String(row.warehouseName),
    ownerCode,
    ownerName: String(row.ownerName),
    productCode,
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    batchNo,
    grade,
    pieceWeightGrams,
    pieces: Number(row.pieces),
    weightGrams: Number(row.weightGrams),
  };
}

async function projectAggregateRows(db: Database, rows: Row[]) {
  if (!rows.length) return [];
  const context = await loadMiniappFieldPresentationContext(db, {
    ownerCodes: rows.map((row) => String(row.ownerCode)),
    productIds: rows.map((row) => (row.productId == null ? null : String(row.productId))),
  });
  return rows.map((row) => {
    const base = aggregateRowItem(row);
    return {
      ...base,
      ...projectStockAggregateRow(context, {
        ownerCode: base.ownerCode,
        productId: row.productId == null ? null : String(row.productId),
      }),
    };
  });
}

async function projectBucketRows(db: Database, rows: Row[]) {
  if (!rows.length) return [];
  const context = await loadMiniappFieldPresentationContext(db, {
    ownerCodes: rows.map((row) => String(row.ownerCode)),
    productIds: rows.map((row) => (row.productId == null ? null : String(row.productId))),
    batchIds: rows.map((row) => (row.batchId == null ? null : String(row.batchId))),
  });
  return rows.map((row) => {
    const base = bucketRowItem(row);
    return {
      ...base,
      ...projectStockBucketRow(context, {
        ownerCode: base.ownerCode,
        productId: row.productId == null ? null : String(row.productId),
        batchId: row.batchId == null ? null : String(row.batchId),
      }),
    };
  });
}

async function aggregateSnapshotLayer(db: Database, table: string, query: MiniappStockSnapshotQuery) {
  const from = AGGREGATE_FROM(table);
  const parts = aggregatePredicates(query);
  const stats = await db.get(
    `SELECT COUNT(*) AS total,COALESCE(SUM(s.packages),0) AS packages,
      CAST(COALESCE(SUM(s.weight_tonnes),0) AS CHAR) AS weightTonnes,
      COUNT(DISTINCT s.product_code) AS productCount
     ${from}${parts.sql}`,
    parts.values,
  );
  const total = Number(stats?.total ?? 0);
  const max = MINIAPP_STOCK_SNAPSHOT_LIMITS.maxAggregateRows;
  let complete = total <= max;
  let items: Awaited<ReturnType<typeof projectAggregateRows>> = [];
  if (complete && total > 0) {
    const rows = await db.all(
      `SELECT s.warehouse_code AS warehouseCode,COALESCE(w.name,s.warehouse_code) AS warehouseName,
        s.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
        s.product_code AS productCode,p.id AS productId,p.name AS productName,${MODEL} AS productModel,
        s.packages AS packages,s.weight_tonnes AS weightTonnes
       ${from}${parts.sql}
       ${AGGREGATE_ORDER} LIMIT ?`,
      [...parts.values, max + 1],
    );
    if (rows.length > max) {
      // 读取过程中/统计不一致：按不完整处理，绝不返回截断行。
      complete = false;
    } else {
      items = await projectAggregateRows(db, rows);
    }
  }
  return {
    items,
    total,
    complete,
    summary: {
      packages: Number(stats?.packages ?? 0),
      weightGrams: decimalSumToGrams(String(stats?.weightTonnes ?? '0.0000')),
      productCount: Number(stats?.productCount ?? 0),
    },
  };
}

async function bucketSnapshotLayer(db: Database, query: MiniappStockSnapshotQuery) {
  const parts = bucketPredicates(query, false);
  const stats = await db.get(
    `SELECT COUNT(*) AS total,COALESCE(SUM(b.pieces),0) AS pieces,
      COALESCE(SUM(b.pieces*b.piece_weight_grams),0) AS weightGrams,
      COUNT(DISTINCT p.code) AS productCount
     ${BUCKET_FROM}${parts.sql}`,
    parts.values,
  );
  const total = Number(stats?.total ?? 0);
  const max = MINIAPP_STOCK_SNAPSHOT_LIMITS.maxBucketRows;
  let complete = total <= max;
  let items: Awaited<ReturnType<typeof projectBucketRows>> = [];
  if (complete && total > 0) {
    const rows = await db.all(
      `SELECT b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
        b.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
        p.code AS productCode,p.id AS productId,p.name AS productName,${MODEL} AS productModel,
        pb.batch_no AS batchNo,NULLIF(b.grade,'') AS grade,b.piece_weight_grams AS pieceWeightGrams,
        b.pieces AS pieces,b.pieces*b.piece_weight_grams AS weightGrams,b.batch_id AS batchId
       ${BUCKET_FROM}${parts.sql}
       ${BUCKET_ORDER} LIMIT ?`,
      [...parts.values, max + 1],
    );
    if (rows.length > max) {
      complete = false;
    } else {
      items = await projectBucketRows(db, rows);
    }
  }
  return {
    items,
    total,
    complete,
    summary: {
      pieces: Number(stats?.pieces ?? 0),
      weightGrams: Number(stats?.weightGrams ?? 0),
      productCount: Number(stats?.productCount ?? 0),
    },
  };
}

async function labelMatchLayer(db: Database, query: MiniappStockSnapshotQuery): Promise<MiniappStockSnapshotLabelMatch> {
  const parts = bucketPredicates(query, true);
  const stats = await db.get(
    `SELECT COUNT(*) AS total,COALESCE(SUM(b.pieces),0) AS pieces,
      COALESCE(SUM(b.pieces*b.piece_weight_grams),0) AS weightGrams,
      COUNT(DISTINCT p.code) AS productCount
     ${BUCKET_FROM}${parts.sql}`,
    parts.values,
  );
  const total = Number(stats?.total ?? 0);
  const max = MINIAPP_STOCK_SNAPSHOT_LIMITS.maxLabelRows;
  let complete = total <= max;
  let items: Awaited<ReturnType<typeof projectBucketRows>> = [];
  if (complete && total > 0) {
    const rows = await db.all(
      `SELECT b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
        b.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
        p.code AS productCode,p.id AS productId,p.name AS productName,${MODEL} AS productModel,
        pb.batch_no AS batchNo,NULLIF(b.grade,'') AS grade,b.piece_weight_grams AS pieceWeightGrams,
        b.pieces AS pieces,b.pieces*b.piece_weight_grams AS weightGrams,b.batch_id AS batchId
       ${BUCKET_FROM}${parts.sql}
       ${BUCKET_ORDER} LIMIT ?`,
      [...parts.values, max + 1],
    );
    if (rows.length > max) {
      complete = false;
    } else {
      items = await projectBucketRows(db, rows);
    }
  }
  return {
    label: query.label ? query.label : null,
    pieceWeightGrams: query.pieceWeightGrams ?? null,
    items,
    total,
    complete,
    summary: {
      pieces: Number(stats?.pieces ?? 0),
      weightGrams: Number(stats?.weightGrams ?? 0),
      productCount: Number(stats?.productCount ?? 0),
    },
  };
}

async function aggregateLayer(db: Database, query: MiniappStockQuery) {
  const table = await stockReadTable(db);
  const from = `FROM ${table} s
    JOIN master_products p ON p.code=s.product_code
    LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
    LEFT JOIN master_owners o ON o.code=s.owner_code
    WHERE s.source_del_flag=0 AND p.inventory_eligible=1`;
  const parts: Predicate = { sql: '', values: [] };
  ownerPredicate(parts, 's.owner_code', query.owner);
  textFilter(parts, ['s.warehouse_code', 'w.name'], query.warehouse);
  textFilter(parts, ['p.code', 'p.name'], query.product);
  textFilter(parts, ['o.name', 'w.name', 'p.code', 'p.name', MODEL], query.keyword);
  const offset = (query.page - 1) * query.pageSize;
  const rows = await db.all(
    `SELECT s.warehouse_code AS warehouseCode,COALESCE(w.name,s.warehouse_code) AS warehouseName,
      s.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
      s.product_code AS productCode,p.id AS productId,p.name AS productName,${MODEL} AS productModel,
      s.packages AS packages,s.weight_tonnes AS weightTonnes
     ${from}${parts.sql}
     ORDER BY s.warehouse_code,s.owner_code,s.product_code LIMIT ? OFFSET ?`,
    [...parts.values, query.pageSize, offset],
  );
  const stats = await db.get(
    `SELECT COUNT(*) AS total,COALESCE(SUM(s.packages),0) AS packages,
      CAST(COALESCE(SUM(s.weight_tonnes),0) AS CHAR) AS weightTonnes,
      COUNT(DISTINCT s.product_code) AS productCount
     ${from}${parts.sql}`,
    parts.values,
  );
  const items = await projectAggregateRows(db, rows);
  return {
    items,
    total: Number(stats?.total ?? 0),
    page: query.page,
    pageSize: query.pageSize,
    summary: {
      packages: Number(stats?.packages ?? 0),
      weightGrams: decimalSumToGrams(String(stats?.weightTonnes ?? '0.0000')),
      productCount: Number(stats?.productCount ?? 0),
    },
  };
}

async function bucketLayer(db: Database, query: MiniappStockQuery) {
  const from = `FROM stock_buckets b
    JOIN master_products p ON p.id=b.product_id
    LEFT JOIN master_warehouses w ON w.code=b.warehouse_code
    LEFT JOIN master_owners o ON o.code=b.owner_code
    LEFT JOIN product_batches pb ON pb.id=b.batch_id
    WHERE b.is_shadow=0 AND b.pieces>0 AND p.inventory_eligible=1`;
  const parts: Predicate = { sql: '', values: [] };
  ownerPredicate(parts, 'b.owner_code', query.owner);
  textFilter(parts, ['b.warehouse_code', 'w.name'], query.warehouse);
  textFilter(parts, ['p.code', 'p.name'], query.product);
  textFilter(parts, ['o.name', 'w.name', 'p.code', 'p.name', MODEL, 'pb.batch_no'], query.keyword);
  const offset = (query.page - 1) * query.pageSize;
  const rows = await db.all(
    `SELECT b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
      b.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
      p.code AS productCode,p.id AS productId,p.name AS productName,${MODEL} AS productModel,
      pb.batch_no AS batchNo,NULLIF(b.grade,'') AS grade,b.piece_weight_grams AS pieceWeightGrams,
      b.pieces AS pieces,b.pieces*b.piece_weight_grams AS weightGrams,b.batch_id AS batchId
     ${from}${parts.sql}
     ORDER BY b.warehouse_code,b.owner_code,b.product_id,b.batch_key,b.grade_key,b.piece_weight_grams
     LIMIT ? OFFSET ?`,
    [...parts.values, query.pageSize, offset],
  );
  const stats = await db.get(
    `SELECT COUNT(*) AS total,COALESCE(SUM(b.pieces),0) AS pieces,
      COALESCE(SUM(b.pieces*b.piece_weight_grams),0) AS weightGrams,
      COUNT(DISTINCT p.code) AS productCount
     ${from}${parts.sql}`,
    parts.values,
  );
  const items = await projectBucketRows(db, rows);
  return {
    items,
    total: Number(stats?.total ?? 0),
    page: query.page,
    pageSize: query.pageSize,
    summary: {
      pieces: Number(stats?.pieces ?? 0),
      weightGrams: Number(stats?.weightGrams ?? 0),
      productCount: Number(stats?.productCount ?? 0),
    },
  };
}
