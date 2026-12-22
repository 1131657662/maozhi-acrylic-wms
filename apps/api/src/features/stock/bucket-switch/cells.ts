import type {
  BucketSwitchBlocker,
  BucketSwitchCell,
  BucketSwitchCellList,
  BucketSwitchCellQuery,
  BucketSwitchPreview,
  BucketSwitchPreviewInput,
  BucketSwitchRunRef,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { decimalToGrams } from '../../../db/weight.ts';
import { bucketSwitchReady } from '../../../db/schema-support.ts';
import { AppError } from '../../../shared/errors.ts';
import { resolveCandidates } from './candidates.ts';
import {
  blocker,
  loadLiveCell,
  notLiveMessage,
  previewCell,
  stocktakePaused,
  watermarkOf,
  type CellKey,
} from './shared.ts';

export async function requireSwitchReady(db: Database): Promise<void> {
  if (!(await bucketSwitchReady(db)))
    throw new AppError('BUCKET_SWITCH_UNSUPPORTED', '当前系统版本暂不支持库存计量方式切换，请联系系统维护人员。', 409);
}

function encodeCursor(cell: { warehouseCode: string; ownerCode: string; productCode: string }): string {
  return Buffer.from(JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]), 'utf8').toString(
    'base64url',
  );
}
function decodeCursor(value: string | undefined): [string, string, string] | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 3 || parsed.some((item) => typeof item !== 'string'))
      throw new Error('bad cursor');
    return parsed as [string, string, string];
  } catch {
    throw new AppError('BUCKET_SWITCH_CURSOR_INVALID', '分页游标无效，请刷新后重试', 422);
  }
}

interface CellListRow {
  warehouse_code: string;
  warehouse_name: string | null;
  owner_code: string;
  owner_name: string | null;
  product_code: string;
  product_name: string;
  product_model: string | null;
  packages: number;
  weight_tonnes: string;
  product_id: string;
}

export async function listSwitchCells(db: Database, query: BucketSwitchCellQuery): Promise<BucketSwitchCellList> {
  await requireSwitchReady(db);
  const cursor = decodeCursor(query.cursor);
  const where: string[] = [
    's.source_del_flag=0',
    '(s.packages>0 OR s.weight_tonnes>0)',
    'p.inventory_eligible=1',
    'p.active=1',
    'p.source_del_flag=0',
  ];
  const values: (string | number)[] = [];
  if (query.warehouseCode) {
    where.push('s.warehouse_code=?');
    values.push(query.warehouseCode);
  }
  if (query.ownerCode) {
    where.push('s.owner_code=?');
    values.push(query.ownerCode);
  }
  if (query.productKeyword) {
    where.push('(s.product_code LIKE ? OR p.name LIKE ? OR p.model LIKE ?)');
    const like = `%${query.productKeyword}%`;
    values.push(like, like, like);
  }
  if (cursor) {
    where.push('(s.warehouse_code,s.owner_code,s.product_code)>(?,?,?)');
    values.push(...cursor);
  }
  const rows = (await db.all(
    `SELECT s.warehouse_code,w.name AS warehouse_name,s.owner_code,ow.name AS owner_name,
      s.product_code,p.name AS product_name,p.model AS product_model,p.id AS product_id,
      s.packages,s.weight_tonnes
     FROM stock_aggregate s
     JOIN master_products p ON p.code=s.product_code
     LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
     LEFT JOIN master_owners ow ON ow.code=s.owner_code
     WHERE ${where.join(' AND ')}
     ORDER BY s.warehouse_code,s.owner_code,s.product_code LIMIT ?`,
    [...values, query.limit + 1],
  )) as unknown as CellListRow[];
  const page = rows.slice(0, query.limit);
  const nextCursor = rows.length > query.limit ? encodeCursor(mapCellKey(page.at(-1)!)) : null;
  if (!page.length) return { items: [], nextCursor: null };
  const buckets = new Set(
    (
      await db.all(
        `SELECT DISTINCT warehouse_code,owner_code,product_id FROM stock_buckets
         WHERE product_id IN (${page.map(() => '?').join(',')})`,
        page.map((row) => row.product_id),
      )
    ).map((row) => `${String(row.warehouse_code)}\u0000${String(row.owner_code)}\u0000${String(row.product_id)}`),
  );
  const runs = new Map(
    (
      await db.all(
        `SELECT r.id,r.warehouse_code,r.owner_code,p.code AS product_code
         FROM stock_bucket_switch_runs r JOIN master_products p ON p.id=r.product_id
         WHERE r.status='shadow'`,
      )
    ).map((row) => [`${String(row.warehouse_code)}\u0000${String(row.owner_code)}\u0000${String(row.product_code)}`, String(row.id)]),
  );
  const paused = new Set(
    (await db.all('SELECT active_warehouse FROM stocktake_windows')).map((row) => String(row.active_warehouse)),
  );
  const journalStats = new Map(
    (
      await db.all(
        `SELECT j.warehouse_code,j.owner_code,j.product_code,COUNT(*) AS total,
          SUM(o.operation_type='inbound.confirm') AS confirmed,
          SUM(o.operation_type<>'inbound.confirm' OR o.operation_type IS NULL) AS other
         FROM stock_journal j LEFT JOIN inventory_operations o ON o.id=j.operation_id
         WHERE j.inventory_layer='aggregate' AND j.source_del_flag=0
           AND j.product_code IN (${page.map(() => '?').join(',')})
         GROUP BY j.warehouse_code,j.owner_code,j.product_code`,
        page.map((row) => row.product_code),
      )
    ).map((row) => [
      `${String(row.warehouse_code)}\u0000${String(row.owner_code)}\u0000${String(row.product_code)}`,
      { total: Number(row.total), other: Number(row.other) },
    ]),
  );
  return {
    items: page.map((row) => {
      const key = `${row.warehouse_code}\u0000${row.owner_code}\u0000${row.product_id}`;
      const hasBuckets = buckets.has(key);
      const runId = runs.get(`${row.warehouse_code}\u0000${row.owner_code}\u0000${row.product_code}`);
      const stats = journalStats.get(`${row.warehouse_code}\u0000${row.owner_code}\u0000${row.product_code}`);
      const blockers: string[] = [];
      if (hasBuckets) blockers.push('已有按件重登记的库存，请按单件重量分别填写实盘件数。');
      else if (!stats?.total)
        blockers.push('没有可追溯的按包数和吨数登记的入库流水，不能按记录重建；请按单件重量分别填写实盘件数。');
      else if (stats.other > 0)
        blockers.push('存在不能自动重建的库存变动（出库/更正/盘点/调整等）；请按单件重量分别填写实盘件数。');
      return {
        warehouseCode: row.warehouse_code,
        warehouseName: row.warehouse_name ?? row.warehouse_code,
        ownerCode: row.owner_code,
        ownerName: row.owner_name ?? row.owner_code,
        productCode: row.product_code,
        productName: row.product_name,
        productModel: row.product_model,
        packages: Number(row.packages),
        weightGrams: decimalToGrams(row.weight_tonnes),
        canRebuild: !hasBuckets && Boolean(stats?.total) && stats?.other === 0,
        rebuildBlockers: blockers,
        run: runId ? { id: runId, status: 'shadow' } : null,
        stocktakePaused: paused.has(row.warehouse_code),
      } satisfies BucketSwitchCell;
    }),
    nextCursor,
  };
}

function mapCellKey(row: CellListRow): { warehouseCode: string; ownerCode: string; productCode: string } {
  return { warehouseCode: row.warehouse_code, ownerCode: row.owner_code, productCode: row.product_code };
}

async function shadowRunFor(db: Database, cell: CellKey): Promise<BucketSwitchRunRef | null> {
  const row = await db.get(
    `SELECT r.id FROM stock_bucket_switch_runs r JOIN master_products p ON p.id=r.product_id
     WHERE r.status='shadow' AND r.warehouse_code=? AND r.owner_code=? AND p.code=? LIMIT 1`,
    [cell.warehouseCode, cell.ownerCode, cell.productCode],
  );
  return row ? { id: String(row.id), status: 'shadow' } : null;
}

export async function previewSwitch(db: Database, input: BucketSwitchPreviewInput): Promise<BucketSwitchPreview> {
  await requireSwitchReady(db);
  const cell = await previewCell(db, input);
  if (!cell) throw new AppError('BUCKET_SWITCH_NOT_LIVE', notLiveMessage(), 422);
  if (cell.packages === 0 && cell.weightGrams === 0)
        throw new AppError('BUCKET_SWITCH_NOT_LIVE', '该库存余额为 0，没有可按包数和吨数登记的库存可切换。', 422);
  const watermark = await watermarkOf(db, cell);
  const paused = await stocktakePaused(db, cell.warehouseCode);
  const run = await shadowRunFor(db, cell);
  const resolved = await resolveCandidates(db, cell, input.sourceType, input.candidates);
  const totals = resolved.rows.reduce(
    (acc, row) => ({ pieces: acc.pieces + row.pieces, weightGrams: acc.weightGrams + row.weightGrams }),
    { pieces: 0, weightGrams: 0 },
  );
  const blockers: BucketSwitchBlocker[] = [...resolved.blockers];
      if (run)
        blockers.unshift(
          blocker('BUCKET_SWITCH_IN_PROGRESS', '该库存正在切换库存计量方式，请先完成、中止或继续处理这次切换。'),
        );
  if (paused) blockers.push(blocker('WAREHOUSE_STOCKTAKE_PAUSED', '该仓库正在盘点，暂停切换与提升'));
  return {
    cell: {
      warehouseCode: cell.warehouseCode,
      warehouseName: cell.warehouseName,
      ownerCode: cell.ownerCode,
      ownerName: cell.ownerName,
      productCode: cell.productCode,
      productName: cell.productName,
      productModel: cell.productModel,
      packages: cell.packages,
      weightGrams: cell.weightGrams,
    },
    watermark,
    sourceType: input.sourceType,
    candidates: resolved.rows,
    totals,
    reconciliation: {
      expectedPackages: cell.packages,
      expectedWeightGrams: cell.weightGrams,
      candidatePieces: totals.pieces,
      candidateWeightGrams: totals.weightGrams,
      packagesDiff: totals.pieces - cell.packages,
      weightGramsDiff: totals.weightGrams - cell.weightGrams,
      matches: totals.pieces === cell.packages && totals.weightGrams === cell.weightGrams,
    },
    blockers,
    run,
    stocktakePaused: paused,
  };
}

export async function loadCellForWrite(db: Database, key: CellKey) {
  return loadLiveCell(db, key, true);
}
