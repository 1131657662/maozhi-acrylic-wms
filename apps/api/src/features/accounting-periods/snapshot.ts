import { randomUUID } from 'node:crypto';
import { periodLastDay } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import type { Actor } from '../../shared/audit.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';

export interface SnapshotInput {
  period: string;
  version: number;
  at: string;
  actor: Actor;
}
export interface SnapshotCreated {
  id: string;
  version: number;
  lineCount: number;
  totalPackages: number;
  totalWeightGrams: number;
}

/**
 * 关账快照 = 该期间末日（含）为止的库存净额，口径与 P3-0b 截止库存一致：
 * 只读 stock_journal 的 effective_date、只算可入账商品、零余额行不落行、负数保留。
 * 快照按仓/货主/商品冻结包吨，只增不改；重开不删除，再关账生成新版本。
 */
export async function createPeriodSnapshot(db: Database, input: SnapshotInput): Promise<SnapshotCreated> {
  const layered = await stockJournalLayersReady(db);
  const rows = await db.all(
    `SELECT j.warehouse_code AS warehouseCode,j.owner_code AS ownerCode,j.product_code AS productCode,
      SUM(${layered ? "CASE WHEN j.inventory_layer='bucket' THEN j.pieces_delta ELSE j.packages_delta END" : 'j.packages_delta'}) AS packages,
      SUM(${layered ? "CASE WHEN j.inventory_layer='bucket' THEN ROUND(j.pieces_delta*j.piece_weight_grams/1000000,4) ELSE j.tonnes_delta END" : 'j.tonnes_delta'}) AS tonnes
      FROM stock_journal j
      JOIN master_products p ON p.code=j.product_code AND p.inventory_eligible=1
      WHERE j.source_del_flag=0 AND j.effective_date<=?
      GROUP BY j.warehouse_code,j.owner_code,j.product_code
      HAVING packages<>0 OR tonnes<>0
      ORDER BY j.warehouse_code,j.owner_code,j.product_code`,
    [periodLastDay(input.period)],
  );
  const lines = rows.map((row) => ({
    warehouseCode: String(row.warehouseCode),
    ownerCode: String(row.ownerCode),
    productCode: String(row.productCode),
    packages: Number(row.packages),
    tonnes: String(row.tonnes),
  }));
  const totalPackages = lines.reduce((sum, line) => sum + line.packages, 0);
  const totalTonnes = sumTonnes(lines.map((line) => line.tonnes));
  const id = randomUUID();
  await db.run(
    `INSERT INTO accounting_period_snapshots
    (id,period,snapshot_version,snapshot_at,closed_at,closed_by,line_count,total_packages,total_weight_tonnes)
    VALUES(?,?,?,?,?,?,?,?,?)`,
    [id, input.period, input.version, input.at, input.at, input.actor.username, lines.length, totalPackages, totalTonnes],
  );
  for (let index = 0; index < lines.length; index += 500) {
    const chunk = lines.slice(index, index + 500);
    await db.run(
      `INSERT INTO accounting_period_snapshot_lines
      (snapshot_id,warehouse_code,owner_code,product_code,packages,weight_tonnes)
      VALUES ${chunk.map(() => '(?,?,?,?,?,?)').join(',')}`,
      chunk.flatMap((line) => [id, line.warehouseCode, line.ownerCode, line.productCode, line.packages, line.tonnes]),
    );
  }
  return {
    id,
    version: input.version,
    lineCount: lines.length,
    totalPackages,
    totalWeightGrams: decimalSumToGrams(totalTonnes),
  };
}

/** 四位小数吨数合计：DECIMAL(18,4) 字符串逐行相加，避免二进制浮点误差。 */
function sumTonnes(values: string[]): string {
  const total = values.reduce((sum, value) => sum + BigInt(value.replace('.', '')), 0n);
  const negative = total < 0n;
  const digits = (negative ? -total : total).toString().padStart(5, '0');
  return `${negative ? '-' : ''}${digits.slice(0, -4)}.${digits.slice(-4)}`;
}
