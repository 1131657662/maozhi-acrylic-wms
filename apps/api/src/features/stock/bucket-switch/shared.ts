import type {
  BucketSwitchBlocker,
  BucketSwitchCandidateRow,
  BucketSwitchRun,
  BucketSwitchRunDetail,
} from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { decimalToGrams } from '../../../db/weight.ts';
import { AppError, ensure } from '../../../shared/errors.ts';

/** 切换目标 cell：只取 stock 的 source_del_flag=0 行；商品必须启用且有库存资格。 */
export interface LiveCell {
  warehouseCode: string;
  warehouseName: string;
  ownerCode: string;
  ownerName: string;
  productId: string;
  productCode: string;
  productName: string;
  productModel: string | null;
  packages: number;
  weightGrams: number;
}

export interface CellKey {
  warehouseCode: string;
  ownerCode: string;
  productCode: string;
}

export function bucketKey(value: {
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
}): string {
  return `${value.batchId ?? ''}\u0000${value.grade ?? ''}\u0000${value.pieceWeightGrams}`;
}

export function blocker(code: string, message: string): BucketSwitchBlocker {
  return { code, message };
}

/**
 * 锁顺序与写入路径一致：商品 FOR SHARE → stock cell FOR UPDATE → 仓库/货主名称。
 * 只接受 live cell；del=1 历史快照没有对应行，永远不参与。
 */
export async function loadLiveCell(db: Database, key: CellKey, lock = false): Promise<LiveCell> {
  const product = await db.get(
    `SELECT id,name,model,owner_code,active,inventory_eligible,source_del_flag
     FROM master_products WHERE code=? ${lock ? 'FOR SHARE' : ''}`,
    [key.productCode],
  );
  ensure(product && Number(product.inventory_eligible) === 1, 'PRODUCT_NOT_INVENTORY', '商品没有库存资格；条码目录不参与入账');
  ensure(
    Number(product!.active) === 1 && Number(product!.source_del_flag) === 0,
    'MASTER_DATA_INACTIVE',
    '商品不存在或已停用',
  );
  ensure(
    String(product!.owner_code) === key.ownerCode,
    'BUCKET_OWNER_MISMATCH',
    '商品不属于所选货主，不能切换该库存',
  );
  const stock = await db.get(
    `SELECT packages,weight_tonnes FROM stock_aggregate
     WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0 ${lock ? 'FOR UPDATE' : ''}`,
    [key.warehouseCode, key.ownerCode, key.productCode],
  );
  if (!stock) throw new AppError('BUCKET_SWITCH_NOT_LIVE', notLiveMessage(), 422);
  const names = await db.get(
    `SELECT (SELECT name FROM master_warehouses WHERE code=?) AS warehouse_name,
            (SELECT name FROM master_owners WHERE code=?) AS owner_name`,
    [key.warehouseCode, key.ownerCode],
  );
  return {
    ...key,
    warehouseName: String(names?.warehouse_name ?? key.warehouseCode),
    ownerName: String(names?.owner_name ?? key.ownerCode),
    productId: String(product!.id),
    productName: String(product!.name),
    productModel: product!.model == null ? null : String(product!.model),
    packages: Number(stock.packages),
    weightGrams: decimalToGrams(stock.weight_tonnes),
  };
}

export function notLiveMessage(): string {
  return '目标库存不能切换：仅支持仍有在库余额、按包数和吨数登记的库存（历史来源记录不参与）。';
}

/** 只读预览：cell 不存在时返回 null，由调用方给出业务错误。 */
export async function previewCell(db: Database, key: CellKey): Promise<LiveCell | null> {
  try {
    return await loadLiveCell(db, key);
  } catch (error) {
    if (error instanceof AppError && error.code === 'BUCKET_SWITCH_NOT_LIVE') return null;
    throw error;
  }
}

/** 该 cell 的 aggregate 层水位（del=0；桶层与 del=1 不参与）。 */
export async function watermarkOf(db: Database, key: CellKey): Promise<number> {
  const row = await db.get(
    `SELECT COALESCE(MAX(id),0) AS n FROM stock_journal
     WHERE warehouse_code=? AND owner_code=? AND product_code=?
       AND inventory_layer='aggregate' AND source_del_flag=0`,
    [key.warehouseCode, key.ownerCode, key.productCode],
  );
  return Number(row?.n ?? 0);
}

export async function shadowTotals(
  db: Database,
  runId: string,
): Promise<{ pieces: number; weightGrams: number }> {
  const row = await db.get(
    `SELECT COALESCE(SUM(pieces),0) AS pieces,COALESCE(SUM(pieces*piece_weight_grams),0) AS grams
     FROM stock_buckets WHERE switch_run_id=? AND is_shadow=1`,
    [runId],
  );
  return { pieces: Number(row?.pieces ?? 0), weightGrams: Number(row?.grams ?? 0) };
}

export async function stocktakePaused(db: Database, warehouse: string): Promise<boolean> {
  return Boolean(await db.get('SELECT 1 AS hit FROM stocktake_windows WHERE active_warehouse=?', [warehouse]));
}

export const RUN_SELECT = `SELECT r.*,w.name AS warehouse_name,ow.name AS owner_name,
  p.code AS product_code,p.name AS product_name,p.model AS product_model,
  (SELECT COALESCE(SUM(b.pieces),0) FROM stock_buckets b WHERE b.switch_run_id=r.id AND b.is_shadow=1) AS shadow_pieces,
  (SELECT COALESCE(SUM(b.pieces*b.piece_weight_grams),0) FROM stock_buckets b
    WHERE b.switch_run_id=r.id AND b.is_shadow=1) AS shadow_grams
  FROM stock_bucket_switch_runs r
  JOIN master_products p ON p.id=r.product_id
  LEFT JOIN master_warehouses w ON w.code=r.warehouse_code
  LEFT JOIN master_owners ow ON ow.code=r.owner_code`;

export function mapRun(row: Row): BucketSwitchRun {
  return {
    id: String(row.id),
    status: String(row.status) as BucketSwitchRun['status'],
    warehouseCode: String(row.warehouse_code),
    warehouseName: String(row.warehouse_name ?? row.warehouse_code),
    ownerCode: String(row.owner_code),
    ownerName: String(row.owner_name ?? row.owner_code),
    productCode: String(row.product_code),
    productName: String(row.product_name),
    productModel: row.product_model == null ? null : String(row.product_model),
    expectedPackages: Number(row.expected_packages),
    expectedWeightGrams: decimalToGrams(row.expected_tonnes),
    watermark: Number(row.journal_watermark),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    promotedAt: row.promoted_at == null ? null : String(row.promoted_at),
    reopenedFromRunId: row.reopened_from_run_id == null ? null : String(row.reopened_from_run_id),
    supersededByRunId: row.superseded_by_run_id == null ? null : String(row.superseded_by_run_id),
    supersededAt: row.superseded_at == null ? null : String(row.superseded_at),
    supersededBy: row.superseded_by == null ? null : String(row.superseded_by),
    shadow: { pieces: Number(row.shadow_pieces ?? 0), weightGrams: Number(row.shadow_grams ?? 0) },
  };
}

export async function readRun(db: Database, id: string): Promise<BucketSwitchRun | null> {
  const row = await db.get(`${RUN_SELECT} WHERE r.id=?`, [id]);
  return row ? mapRun(row) : null;
}

export async function readRunOrThrow(db: Database, id: string): Promise<BucketSwitchRun> {
  const run = await readRun(db, id);
  if (!run) throw new AppError('BUCKET_SWITCH_RUN_NOT_FOUND', '切换运行不存在', 404);
  return run;
}

export async function shadowRows(db: Database, runId: string): Promise<BucketSwitchCandidateRow[]> {
  const rows = await db.all(
    `SELECT b.batch_id,b.grade,b.piece_weight_grams,b.pieces,pb.batch_no
     FROM stock_buckets b LEFT JOIN product_batches pb ON pb.id=b.batch_id
     WHERE b.switch_run_id=? AND b.is_shadow=1
     ORDER BY b.batch_key,b.grade_key,b.piece_weight_grams`,
    [runId],
  );
  return rows.map((row) => candidateRow(row));
}

export function candidateRow(row: Row, pieces = Number(row.pieces)): BucketSwitchCandidateRow {
  const grams = Number(row.piece_weight_grams);
  return {
    batchId: row.batch_id == null ? null : String(row.batch_id),
    batchNo: row.batch_no == null ? null : String(row.batch_no),
    grade: row.grade == null ? null : String(row.grade),
    pieceWeightGrams: grams,
    pieces,
    weightGrams: pieces * grams,
  };
}

const ACTION_LABELS: Record<string, string> = {
  'stock.bucket_switch.create': '准备将按包记录的库存改为按单件重量记录',
  'stock.bucket_switch.promote': '确认将按包记录的库存改为按单件重量记录',
  'stock.bucket_switch.abort': '中止库存计量方式变更（按包改为按单件重量）',
  'stock.bucket_switch.supersede': '接手库存计量方式变更（按包改为按单件重量）',
};

export async function readRunDetail(db: Database, id: string): Promise<BucketSwitchRunDetail> {
  const run = await readRunOrThrow(db, id);
  const events = await db.all(
    `SELECT action,actor,created_at,JSON_VALUE(after_json,'$.reason') AS reason
     FROM operation_log WHERE target_id=? AND action LIKE 'stock.bucket_switch.%'
     ORDER BY id DESC LIMIT 20`,
    [id],
  );
  return {
    run,
    shadowRows: await shadowRows(db, id),
    events: events.map((row) => ({
      action: ACTION_LABELS[String(row.action)] ?? '库存切换',
      actor: String(row.actor),
      createdAt: String(row.created_at),
      reason: row.reason == null ? null : String(row.reason),
    })),
  };
}

/** 切换审计证据：cell 身份 + expected + 水位 + 影子键/件数摘要（F3）。 */
export interface SwitchEvidence {
  status: string;
  cell: {
    warehouseCode: string;
    warehouseName: string;
    ownerCode: string;
    ownerName: string;
    productCode: string;
    productName: string;
    productModel: string | null;
  };
  expectedPackages: number;
  expectedWeightGrams: number;
  watermark: number;
  shadowPieces: number;
  shadowWeightGrams: number;
  shadowKeys: BucketSwitchCandidateRow[];
}

export function evidenceFromDetail(detail: BucketSwitchRunDetail): SwitchEvidence {
  const run = detail.run;
  return {
    status: run.status,
    cell: {
      warehouseCode: run.warehouseCode,
      warehouseName: run.warehouseName,
      ownerCode: run.ownerCode,
      ownerName: run.ownerName,
      productCode: run.productCode,
      productName: run.productName,
      productModel: run.productModel,
    },
    expectedPackages: run.expectedPackages,
    expectedWeightGrams: run.expectedWeightGrams,
    watermark: run.watermark,
    shadowPieces: run.shadow.pieces,
    shadowWeightGrams: run.shadow.weightGrams,
    shadowKeys: detail.shadowRows,
  };
}

export function emptyEvidence(cell: LiveCell): SwitchEvidence {
  return {
    status: 'none',
    cell: {
      warehouseCode: cell.warehouseCode,
      warehouseName: cell.warehouseName,
      ownerCode: cell.ownerCode,
      ownerName: cell.ownerName,
      productCode: cell.productCode,
      productName: cell.productName,
      productModel: cell.productModel,
    },
    expectedPackages: 0,
    expectedWeightGrams: 0,
    watermark: 0,
    shadowPieces: 0,
    shadowWeightGrams: 0,
    shadowKeys: [],
  };
}
