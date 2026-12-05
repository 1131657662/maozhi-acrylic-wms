import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Database } from '../src/db/mysql.ts';
import { fixture } from './fixture.ts';

export const origin = 'http://127.0.0.1:5173';
/** 种子库存：DEMO-WH / DEMO-SUPPLIER / ACR-032 = 6 包 / 1.8000 吨（无历史流水）。 */
export const cell = { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032' };
export const expected = { packages: 6, weightGrams: 1_800_000 };
export const countCandidates = [{ batchId: null, grade: null, pieceWeightGrams: 300_000, pieces: 6 }];

// 050（P3-1）后写入路径使用 stock_aggregate；切换 API 需要最新 schema。
export async function switchFixture(through?: string) {
  const c = await fixture(through);
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const get = (path: string) => web.get(`/api/v1${path}`).set('Origin', origin);
  const post = (path: string, body: object, key = randomUUID()) =>
    web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  return { ...c, web, get, post };
}

export type SwitchFixture = Awaited<ReturnType<typeof switchFixture>>;

export function createRunBody(overrides: Record<string, unknown> = {}) {
  return {
    ...cell,
    sourceType: 'count',
    candidates: countCandidates,
    expectedPackages: expected.packages,
    expectedWeightGrams: expected.weightGrams,
    reason: 'P3-3b2b-3 验收：按实盘建影子',
    ...overrides,
  };
}

export async function createRun(c: SwitchFixture, overrides: Record<string, unknown> = {}) {
  const response = await c.post('/stock/bucket-switch/runs', createRunBody(overrides)).expect(200);
  return response.body.data as {
    run: { id: string; status: string; expectedPackages: number; expectedWeightGrams: number; watermark: number };
    shadowRows: Array<{ pieceWeightGrams: number; pieces: number }>;
  };
}

export async function stockOf(db: Database) {
  const row = await db.get(
    `SELECT packages,weight_tonnes FROM stock_aggregate
     WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0`,
    [cell.warehouseCode, cell.ownerCode, cell.productCode],
  );
  return { packages: Number(row?.packages ?? 0), tonnes: String(row?.weight_tonnes ?? '0.0000') };
}

export async function productId(db: Database): Promise<string> {
  return String((await db.get("SELECT id FROM master_products WHERE code='ACR-032'"))?.id);
}

export async function journalCount(db: Database): Promise<number> {
  return Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n ?? 0);
}

/** 模拟绕过主闸的聚合层写入（只用于 backstop 负例）：delta 0，只推进水位，不改余额。 */
export async function advanceWatermark(db: Database): Promise<void> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
     VALUES(?,'stock.adjust',?,'验收：推进水位','owner',UTC_TIMESTAMP(3))`,
    [id, `${cell.warehouseCode}/${cell.productCode}`],
  );
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,inventory_layer,
      packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
      effective_date,effective_date_source,created_at)
     VALUES(?,?,?,?,'aggregate',0,'0.0000',6,6,'1.8000','1.8000',
       DATE(UTC_TIMESTAMP(3) + INTERVAL 8 HOUR),'operation',UTC_TIMESTAMP(3))`,
    [id, cell.warehouseCode, cell.ownerCode, cell.productCode],
  );
}
