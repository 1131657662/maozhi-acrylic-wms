import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ZodError } from 'zod';
import {
  STOCK_ROW_SCOPE_MAX_LENGTH,
  stockBucketListSchema,
  stockBucketQuerySchema,
  stockRowScopeSchema,
  type StockBucketRow,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { bucketPredicate } from '../src/features/stock/buckets.ts';
import type { Database } from '../src/db/mysql.ts';

/**
 * P25 T1 / A07：GET /stock/buckets 只读 rowScope（严格 JSON 对象字符串）。
 * 覆盖精确等值、批号子串碰撞 A vs AB、批号/等级空值（b.batch_id IS NULL）、跨仓/货主/商品/件重、
 * 停用货主显式范围、分页/排序/汇总同范围、旧筛选项 AND 与旧行为回归、422 矩阵与只读无写。
 */

const T = { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-032' } as const;

type ExpectedBucket = [batchNo: string | null, grade: string | null, pieceWeightGrams: number, pieces: number];

/** 目标范围（DEMO-WH / DEMO-SUPPLIER / ACR-032）的全部实桶；最后一条是「缺批次主档但 batch_id 非空」的孤儿桶。 */
const T_ALL: ExpectedBucket[] = [
  ['A', '合格品', 300000, 2],
  ['AB', '合格品', 300000, 1],
  ['A', '一等品', 300000, 4],
  ['A', null, 300000, 8],
  [null, null, 300000, 16],
  ['A', '合格品', 250000, 32],
  ['AB', '一等品', 250000, 5],
  [null, null, 200000, 65],
  [null, null, 300000, 7],
];
const T_BATCH_A: ExpectedBucket[] = [
  ['A', '合格品', 300000, 2],
  ['A', '一等品', 300000, 4],
  ['A', null, 300000, 8],
  ['A', '合格品', 250000, 32],
];
const T_BATCH_AB: ExpectedBucket[] = [
  ['AB', '合格品', 300000, 1],
  ['AB', '一等品', 250000, 5],
];
/** 桶自身无批号：不含「batch_id 非空但 LEFT JOIN 缺批次主档」的孤儿桶。 */
const T_BATCH_NULL: ExpectedBucket[] = [
  [null, null, 300000, 16],
  [null, null, 200000, 65],
];
const T_GRADE_OK: ExpectedBucket[] = [
  ['A', '合格品', 300000, 2],
  ['AB', '合格品', 300000, 1],
  ['A', '合格品', 250000, 32],
];
const T_GRADE_NULL: ExpectedBucket[] = [
  ['A', null, 300000, 8],
  [null, null, 300000, 16],
  [null, null, 200000, 65],
  [null, null, 300000, 7],
];
const T_A_OK: ExpectedBucket[] = [
  ['A', '合格品', 300000, 2],
  ['A', '合格品', 250000, 32],
];
const T_A_GRADE_NULL: ExpectedBucket[] = [['A', null, 300000, 8]];
const T_WEIGHT_250: ExpectedBucket[] = [
  ['A', '合格品', 250000, 32],
  ['AB', '一等品', 250000, 5],
];
const T_WEIGHT_300: ExpectedBucket[] = [
  ['A', '合格品', 300000, 2],
  ['AB', '合格品', 300000, 1],
  ['A', '一等品', 300000, 4],
  ['A', null, 300000, 8],
  [null, null, 300000, 16],
  [null, null, 300000, 7],
];

/** 与响应行一一对应的可比较签名（批号/等级/克重/件数；孤儿桶批号响应为 null 但件数 7 可区分）。 */
function signs(items: StockBucketRow[]): string[] {
  return items.map((row) => JSON.stringify([row.batchNo, row.grade, row.pieceWeightGrams, row.pieces]));
}
function expectedSigns(expected: ExpectedBucket[]): string[] {
  return expected.map((row) => JSON.stringify(row));
}
function summaryOf(expected: ExpectedBucket[]) {
  return {
    pieces: expected.reduce((sum, row) => sum + row[3], 0),
    weightGrams: expected.reduce((sum, row) => sum + row[2] * row[3], 0),
  };
}
function sorted(values: string[]): string[] {
  return [...values].sort();
}

/** 非法 rowScope 原始字符串矩阵：契约（ZodError）与 HTTP（422 VALIDATION_ERROR）共用。 */
const INVALID_ROW_SCOPES: Array<[label: string, raw: string]> = [
  ['非法 JSON', '{"warehouseCode":"DEMO-WH"'],
  ['空串', ''],
  ['纯空白', '   '],
  ['JSON 数组', '[]'],
  ['JSON null', 'null'],
  ['JSON 字符串', '"ACR-032"'],
  ['未知键', JSON.stringify({ ...T, note: 'x' })],
  ['缺 warehouseCode', JSON.stringify({ ownerCode: T.ownerCode, productCode: T.productCode })],
  ['缺 ownerCode', JSON.stringify({ warehouseCode: T.warehouseCode, productCode: T.productCode })],
  ['缺 productCode', JSON.stringify({ warehouseCode: T.warehouseCode, ownerCode: T.ownerCode })],
  ['warehouseCode 空串', JSON.stringify({ ...T, warehouseCode: '' })],
  ['warehouseCode 纯空白', JSON.stringify({ ...T, warehouseCode: '   ' })],
  ['ownerCode 空串', JSON.stringify({ ...T, ownerCode: '' })],
  ['productCode 空串', JSON.stringify({ ...T, productCode: '' })],
  ['warehouseCode 类型错误', JSON.stringify({ ...T, warehouseCode: 1 })],
  ['ownerCode 类型错误', JSON.stringify({ ...T, ownerCode: null })],
  ['productCode 类型错误', JSON.stringify({ ...T, productCode: true })],
  ['batchNo 空串', JSON.stringify({ ...T, batchNo: '' })],
  ['batchNo 纯空白', JSON.stringify({ ...T, batchNo: '  ' })],
  ['batchNo 类型错误', JSON.stringify({ ...T, batchNo: 12 })],
  ['grade 空串', JSON.stringify({ ...T, grade: '' })],
  ['grade 纯空白', JSON.stringify({ ...T, grade: '  ' })],
  ['grade 类型错误', JSON.stringify({ ...T, grade: false })],
  ['pieceWeightGrams 字符串', JSON.stringify({ ...T, pieceWeightGrams: '300000' })],
  ['pieceWeightGrams 非整数', JSON.stringify({ ...T, pieceWeightGrams: 300000.5 })],
  ['pieceWeightGrams null', JSON.stringify({ ...T, pieceWeightGrams: null })],
  ['pieceWeightGrams 低于下限', JSON.stringify({ ...T, pieceWeightGrams: 99 })],
  ['pieceWeightGrams 高于上限', JSON.stringify({ ...T, pieceWeightGrams: 10_000_000_000 })],
  ['warehouseCode 超长', JSON.stringify({ ...T, warehouseCode: 'W'.repeat(81) })],
  ['ownerCode 超长', JSON.stringify({ ...T, ownerCode: 'O'.repeat(81) })],
  ['productCode 超长', JSON.stringify({ ...T, productCode: 'P'.repeat(81) })],
  ['batchNo 超长', JSON.stringify({ ...T, batchNo: 'B'.repeat(65) })],
  ['grade 超长', JSON.stringify({ ...T, grade: 'G'.repeat(33) })],
  ['整段超过最大长度', JSON.stringify(T) + ' '.repeat(STOCK_ROW_SCOPE_MAX_LENGTH)],
];

test('P25 rowScope 契约：严格对象、缺席/null/有值语义与非法输入矩阵（纯 schema）', () => {
  // 未传 rowScope：缺省与旧查询完全一致。
  const defaults = stockBucketQuerySchema.parse({});
  assert.equal(defaults.rowScope, undefined);
  assert.equal(defaults.page, 1);
  assert.equal(defaults.pageSize, 50);
  assert.equal(defaults.sortBy, 'warehouseCode');
  assert.equal(defaults.direction, 'asc');
  assert.equal(defaults.warehouse, '');
  assert.equal(defaults.product, '');
  assert.equal(defaults.batchNo, '');
  assert.equal(defaults.grade, '');

  // 仅必填三维：batchNo/grade/pieceWeightGrams 缺席=不限（键不存在，不是 null）。
  const minimal = stockBucketQuerySchema.parse({ rowScope: JSON.stringify(T) });
  assert.deepEqual(minimal.rowScope, T);
  assert.equal(Object.hasOwn(minimal.rowScope!, 'batchNo'), false);
  assert.equal(Object.hasOwn(minimal.rowScope!, 'grade'), false);
  assert.equal(Object.hasOwn(minimal.rowScope!, 'pieceWeightGrams'), false);

  // 显式 null 保留为 null（区分于缺席）；有值保留原值；件重为整数克。
  const fullRaw = { ...T, batchNo: null, grade: null, pieceWeightGrams: 300000 };
  const full = stockBucketQuerySchema.parse({ rowScope: JSON.stringify(fullRaw) });
  assert.deepEqual(full.rowScope, fullRaw);
  assert.ok(Object.hasOwn(full.rowScope!, 'batchNo'));
  assert.ok(Object.hasOwn(full.rowScope!, 'grade'));
  assert.equal(full.rowScope!.batchNo, null);
  assert.equal(full.rowScope!.grade, null);

  const valued = stockRowScopeSchema.parse({ ...T, batchNo: 'A', grade: '合格品', pieceWeightGrams: 250000 });
  assert.deepEqual(valued, { ...T, batchNo: 'A', grade: '合格品', pieceWeightGrams: 250000 });

  // 下界/上界件重可接受；空批号/空等级用显式 null。
  assert.equal(stockRowScopeSchema.parse({ ...T, pieceWeightGrams: 100 }).pieceWeightGrams, 100);
  assert.equal(stockRowScopeSchema.parse({ ...T, pieceWeightGrams: 9_999_999_999 }).pieceWeightGrams, 9_999_999_999);

  for (const [label, raw] of INVALID_ROW_SCOPES) {
    assert.throws(() => stockBucketQuerySchema.parse({ rowScope: raw }), ZodError, label);
  }
  // 非字符串查询值（重复参数数组、嵌套对象、数字、布尔）也不得被接受。
  for (const nonString of [[JSON.stringify(T), JSON.stringify(T)], { ...T }, 12, true]) {
    assert.throws(() => stockBucketQuerySchema.parse({ rowScope: nonString }), ZodError, '非字符串 rowScope');
  }
});

test('P25 rowScope 谓词：空值按桶自身列、全部参数化，并与旧货主范围正确叠加', () => {
  const nullScope = stockBucketQuerySchema.parse({
    rowScope: JSON.stringify({ ...T, batchNo: null, grade: null, pieceWeightGrams: 300000 }),
  });
  const nullPredicate = bucketPredicate(nullScope, null);
  assert.match(nullPredicate.sql, /b\.warehouse_code=\? AND b\.owner_code=\? AND p\.code=\?/);
  assert.match(nullPredicate.sql, /AND b\.batch_id IS NULL/);
  assert.doesNotMatch(nullPredicate.sql, /pb\.batch_no IS NULL/);
  assert.match(nullPredicate.sql, /AND b\.grade IS NULL/);
  assert.match(nullPredicate.sql, /AND b\.piece_weight_grams=\?/);
  // rowScope.ownerCode 是显式货主范围：不再叠加默认「仅启用货主」，停用货主也能按精确范围查。
  assert.doesNotMatch(nullPredicate.sql, /master_owners WHERE active=1/);
  assert.doesNotMatch(nullPredicate.sql, /DEMO-WH|DEMO-SUPPLIER|ACR-032/);
  assert.deepEqual(nullPredicate.values, ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', 300000]);

  // 有值批号/等级用精确等值，不是包含 LIKE。
  const exactPredicate = bucketPredicate(
    stockBucketQuerySchema.parse({ rowScope: JSON.stringify({ ...T, batchNo: 'A', grade: '合格品' }) }),
    null,
  );
  assert.match(exactPredicate.sql, /AND pb\.batch_no=\?/);
  assert.doesNotMatch(exactPredicate.sql, /pb\.batch_no LIKE/);
  assert.match(exactPredicate.sql, /AND b\.grade=\?/);
  assert.deepEqual(exactPredicate.values, ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', 'A', '合格品']);

  // 缺席=不限：不生成批号/等级/件重条件。
  const barePredicate = bucketPredicate(stockBucketQuerySchema.parse({ rowScope: JSON.stringify(T) }), null);
  assert.doesNotMatch(barePredicate.sql, /batch_no|b\.grade|piece_weight_grams/);
  assert.deepEqual(barePredicate.values, ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032']);

  // 未传 rowScope：旧默认货主范围、旧 batchNo 包含语义及 grade/件重等值保持。
  const legacy = bucketPredicate(stockBucketQuerySchema.parse({}), null);
  assert.match(legacy.sql, /b\.owner_code IN \(SELECT code FROM master_owners WHERE active=1\)/);
  assert.deepEqual(legacy.values, []);
  const legacyFiltered = bucketPredicate(
    stockBucketQuerySchema.parse({ batchNo: 'A', grade: '合格品', pieceWeightGrams: 300000 }),
    null,
  );
  assert.match(legacyFiltered.sql, /pb\.batch_no LIKE \? ESCAPE '!'/);
  assert.match(legacyFiltered.sql, /AND b\.grade=\?/);
  assert.match(legacyFiltered.sql, /AND b\.piece_weight_grams=\?/);
  assert.deepEqual(legacyFiltered.values, ['%A%', '合格品', 300000]);

  // 旧显式 owner 与 rowScope 并存：两个货主条件都下推（AND）。
  const bothOwners = bucketPredicate(stockBucketQuerySchema.parse({ owner: 'SYN-O2', rowScope: JSON.stringify(T) }), [
    'SYN-O2',
  ]);
  assert.match(bothOwners.sql, /AND b\.owner_code IN \(\?\)/);
  assert.match(bothOwners.sql, /AND b\.warehouse_code=\? AND b\.owner_code=\? AND p\.code=\?/);
  // 占位符顺序：rowScope 三列在前，旧 owner IN 在后，值与 SQL 一一对应。
  assert.deepEqual(bothOwners.values, ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', 'SYN-O2']);
  assert.ok(bothOwners.sql.indexOf('AND b.warehouse_code=?') < bothOwners.sql.indexOf('AND b.owner_code IN (?)'));
});

async function productId(db: Database, code: string): Promise<string> {
  return String((await db.get('SELECT id FROM master_products WHERE code=?', [code]))?.id);
}

async function addBatch(db: Database, ownerCode: string, ownerProductId: string, batchNo: string): Promise<string> {
  await db.run(
    `INSERT INTO product_batches(owner_code,product_id,batch_no,created_at,updated_at)
     VALUES(?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [ownerCode, ownerProductId, batchNo],
  );
  return String(
    (
      await db.get('SELECT id FROM product_batches WHERE owner_code=? AND product_id=? AND batch_no=?', [
        ownerCode,
        ownerProductId,
        batchNo,
      ])
    )?.id,
  );
}

async function addBucket(
  db: Database,
  input: {
    warehouseCode?: string;
    ownerCode: string;
    productId: string;
    batchId?: string | null;
    grade?: string | null;
    pieceWeightGrams: number;
    pieces: number;
    shadowRunId?: string;
  },
): Promise<void> {
  await db.run(
    `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,
      is_shadow,switch_run_id,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [
      input.warehouseCode ?? 'DEMO-WH',
      input.ownerCode,
      input.productId,
      input.batchId ?? null,
      input.grade ?? null,
      input.pieceWeightGrams,
      input.pieces,
      input.shadowRunId ? 1 : 0,
      input.shadowRunId ?? null,
    ],
  );
}

async function stockWriteSnapshot(db: Database): Promise<Record<string, number>> {
  const row = await db.get(`SELECT
    (SELECT COUNT(*) FROM stock_buckets) AS buckets,
    (SELECT COALESCE(SUM(pieces),0) FROM stock_buckets) AS bucketPieces,
    (SELECT COUNT(*) FROM stock_journal) AS journal,
    (SELECT COUNT(*) FROM inventory_operations) AS operations,
    (SELECT COUNT(*) FROM operation_log) AS audit,
    (SELECT COUNT(*) FROM stock_aggregate) AS aggregate`);
  return Object.fromEntries(Object.entries(row ?? {}).map(([key, value]) => [key, Number(value)]));
}

/** 准备跨仓/跨货主/跨商品/停用货主/不计库存商品/影子桶与孤儿桶数据集，全部写入独立临时测试库。 */
async function seedScopedBuckets(db: Database): Promise<{ orphanBatchId: string }> {
  await db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag) VALUES
      ('SYN-O2','合成货主二',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0),
      ('SYN-OFF','合成停用货主',0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
  );
  await db.run(
    `INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag)
     VALUES('SYN-W2','合成二仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
  );
  await db.run(
    `INSERT INTO master_products(code,owner_code,name,model,inventory_eligible,active,created_at,updated_at,
      source_kind,source_del_flag) VALUES
      ('SYN-P2','SYN-O2','合成货主二商品','M-O2',1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0),
      ('SYN-P3','DEMO-SUPPLIER','合成同货主他品','M-P3',1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0),
      ('SYN-OFF-P','SYN-OFF','合成停用货主商品','M-OFF',1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0),
      ('SYN-INELIG','DEMO-SUPPLIER','合成不计库存商品','M-NO',0,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0)`,
  );
  const defaultProduct = await productId(db, 'ACR-032');
  const product2 = await productId(db, 'SYN-P2');
  const product3 = await productId(db, 'SYN-P3');
  const productOff = await productId(db, 'SYN-OFF-P');
  const productIneligible = await productId(db, 'SYN-INELIG');

  const batchA = await addBatch(db, 'DEMO-SUPPLIER', defaultProduct, 'A');
  const batchAB = await addBatch(db, 'DEMO-SUPPLIER', defaultProduct, 'AB');
  const batchO2 = await addBatch(db, 'SYN-O2', product2, 'O2-B');
  const batchP3 = await addBatch(db, 'DEMO-SUPPLIER', product3, 'A');
  const batchOff = await addBatch(db, 'SYN-OFF', productOff, 'OFF-B');
  const batchIneligible = await addBatch(db, 'DEMO-SUPPLIER', productIneligible, 'A');

  // 目标范围：A/AB 批号子串碰撞、有/无等级、有/无批号、三种件重、足够的件数用于分页排序。
  await addBucket(db, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: batchA, grade: '合格品', pieceWeightGrams: 300000, pieces: 2 });
  await addBucket(db, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: batchAB, grade: '合格品', pieceWeightGrams: 300000, pieces: 1 });
  await addBucket(db, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: batchA, grade: '一等品', pieceWeightGrams: 300000, pieces: 4 });
  await addBucket(db, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: batchA, grade: null, pieceWeightGrams: 300000, pieces: 8 });
  await addBucket(db, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 16 });
  await addBucket(db, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: batchA, grade: '合格品', pieceWeightGrams: 250000, pieces: 32 });
  await addBucket(db, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: batchAB, grade: '一等品', pieceWeightGrams: 250000, pieces: 5 });
  await addBucket(db, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: null, grade: null, pieceWeightGrams: 200000, pieces: 65 });

  // 孤儿桶：batch_id 非空指向不存在的批次主档（LEFT JOIN 后 pb.batch_no 为 NULL）。
  // 仅用于验证 `batchNo:null` 必须按 `b.batch_id IS NULL`，不能被误算成无批号；
  // 在独立临时测试库内临时关闭外键检查插入，插入后立即恢复，既不影响被测代码也不连接其他库。
  const orphanBatchId = randomUUID();
  await db.withConnection(async (conn) => {
    await conn.run('SET FOREIGN_KEY_CHECKS=0');
    try {
      await addBucket(conn, { ownerCode: T.ownerCode, productId: defaultProduct, batchId: orphanBatchId, grade: null, pieceWeightGrams: 300000, pieces: 7 });
    } finally {
      await conn.run('SET FOREIGN_KEY_CHECKS=1');
    }
  });

  // 干扰行：跨仓、跨货主、跨商品、停用货主、不计库存商品、影子桶。
  await addBucket(db, { warehouseCode: 'SYN-W2', ownerCode: 'DEMO-SUPPLIER', productId: defaultProduct, batchId: batchA, grade: '合格品', pieceWeightGrams: 300000, pieces: 100 });
  await addBucket(db, { ownerCode: 'SYN-O2', productId: product2, batchId: batchO2, grade: '合格品', pieceWeightGrams: 300000, pieces: 100 });
  await addBucket(db, { ownerCode: 'DEMO-SUPPLIER', productId: product3, batchId: batchP3, grade: '合格品', pieceWeightGrams: 300000, pieces: 100 });
  await addBucket(db, { ownerCode: 'SYN-OFF', productId: productOff, batchId: batchOff, grade: '合格品', pieceWeightGrams: 300000, pieces: 100 });
  await addBucket(db, { ownerCode: 'DEMO-SUPPLIER', productId: productIneligible, batchId: batchIneligible, grade: '合格品', pieceWeightGrams: 300000, pieces: 100 });
  const runId = randomUUID();
  await db.run(
    `INSERT INTO stock_bucket_switch_runs(id,warehouse_code,owner_code,product_id,expected_packages,expected_tonnes,
      journal_watermark,status,created_by,created_at)
     VALUES(?,?,?,?,0,0,0,'shadow','owner',UTC_TIMESTAMP(3))`,
    [runId, 'DEMO-WH', 'DEMO-SUPPLIER', defaultProduct],
  );
  await addBucket(db, { ownerCode: 'DEMO-SUPPLIER', productId: defaultProduct, batchId: batchA, grade: '合格品', pieceWeightGrams: 350000, pieces: 100, shadowRunId: runId });

  return { orphanBatchId };
}

test('P25 GET /stock/buckets rowScope 精确行范围（API 行为与只读回归）', async (t) => {
  const context = await fixture();
  try {
    const { db } = context;
    const { orphanBatchId } = await seedScopedBuckets(db);
    const web = request.agent(context.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const before = await stockWriteSnapshot(db);

    const getBuckets = async (rowScope: unknown, extra: Record<string, string | number> = {}) => {
      const search = new URLSearchParams();
      for (const [key, value] of Object.entries(extra)) search.set(key, String(value));
      if (rowScope !== undefined) search.set('rowScope', typeof rowScope === 'string' ? rowScope : (JSON.stringify(rowScope) ?? ''));
      const response = await web.get(`/api/v1/stock/buckets?${search.toString()}`).expect(200);
      return stockBucketListSchema.parse(response.body.data);
    };

    await t.test('必填三维精确、跨仓/货主/商品、停用货主显式范围、旧行为回归', async () => {
      // 目标范围：仅本仓+本货主+本商品的非影子合格库存桶（含孤儿桶；批号/等级缺席=不限）。
      const all = await getBuckets(T, { pageSize: 200 });
      assert.equal(all.total, T_ALL.length);
      assert.equal(all.items.length, T_ALL.length);
      assert.equal(all.page, 1);
      assert.equal(all.pageSize, 200);
      assert.deepEqual(sorted(signs(all.items)), sorted(expectedSigns(T_ALL)));
      assert.deepEqual(all.summary, summaryOf(T_ALL));
      assert.ok(all.items.every((row) => row.warehouseCode === T.warehouseCode && row.ownerCode === T.ownerCode && row.productCode === T.productCode && row.productName.length > 0));
      const orphan = all.items.find((row) => row.batchId === orphanBatchId);
      assert.ok(orphan, 'LEFT JOIN 缺批次主档的桶在 batchNo 缺席（不限）时仍属于本行范围');
      assert.equal(orphan.batchNo, null);
      assert.equal(orphan.grade, null);
      assert.equal(orphan.pieceWeightGrams, 300000);
      assert.equal(orphan.pieces, 7);
      assert.ok(!all.items.some((row) => row.pieceWeightGrams === 350000), 'is_shadow=1 的影子桶不得进入只读实桶范围');

      // 跨仓：只返回同货主同商品在另一仓的那一行。
      const otherWarehouse = await getBuckets({ warehouseCode: 'SYN-W2', ownerCode: T.ownerCode, productCode: T.productCode }, { pageSize: 200 });
      assert.equal(otherWarehouse.total, 1);
      assert.deepEqual(signs(otherWarehouse.items), expectedSigns([['A', '合格品', 300000, 100]]));
      assert.equal(otherWarehouse.items[0]!.warehouseCode, 'SYN-W2');
      assert.deepEqual(otherWarehouse.summary, { pieces: 100, weightGrams: 30_000_000 });

      // 跨货主：同仓同批号样式也不得混入；精确 ownerCode 命中目标货主。
      const otherOwner = await getBuckets({ warehouseCode: 'DEMO-WH', ownerCode: 'SYN-O2', productCode: 'SYN-P2' }, { pageSize: 200 });
      assert.equal(otherOwner.total, 1);
      assert.deepEqual(signs(otherOwner.items), expectedSigns([['O2-B', '合格品', 300000, 100]]));
      assert.equal(otherOwner.items[0]!.ownerCode, 'SYN-O2');
      assert.equal(otherOwner.items[0]!.productCode, 'SYN-P2');

      // 跨商品：同货主同仓、批号同为 A 的其他商品不得混入。
      const otherProduct = await getBuckets({ warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'SYN-P3' }, { pageSize: 200 });
      assert.equal(otherProduct.total, 1);
      assert.deepEqual(signs(otherProduct.items), expectedSigns([['A', '合格品', 300000, 100]]));
      assert.equal(otherProduct.items[0]!.productCode, 'SYN-P3');

      // 停用货主：rowScope.ownerCode 即显式货主范围，不因默认「仅启用货主」被隐藏。
      const inactive = await getBuckets({ warehouseCode: 'DEMO-WH', ownerCode: 'SYN-OFF', productCode: 'SYN-OFF-P' }, { pageSize: 200 });
      assert.equal(inactive.total, 1);
      assert.deepEqual(signs(inactive.items), expectedSigns([['OFF-B', '合格品', 300000, 100]]));
      assert.equal(inactive.items[0]!.ownerCode, 'SYN-OFF');
      assert.equal(inactive.items[0]!.ownerName, '合成停用货主');
      assert.deepEqual(inactive.summary, { pieces: 100, weightGrams: 30_000_000 });

      // 有效库存资格保留：inventory_eligible=0 的商品即使有桶也不返回。
      const ineligible = await getBuckets({ warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'SYN-INELIG' }, { pageSize: 200 });
      assert.equal(ineligible.total, 0);
      assert.deepEqual(ineligible.items, []);
      assert.deepEqual(ineligible.summary, { pieces: 0, weightGrams: 0 });

      // 旧行为回归：未传 rowScope 时默认范围仍只含启用货主 + 有效库存资格 + 非影子桶。
      const legacyDefault = await getBuckets(undefined, { pageSize: 200 });
      assert.equal(legacyDefault.total, 12);
      assert.equal(legacyDefault.items.length, 12);
      assert.deepEqual(legacyDefault.summary, { pieces: 440, weightGrams: 123_650_000 });
      assert.ok(!legacyDefault.items.some((row) => row.ownerCode === 'SYN-OFF'));
      assert.ok(!legacyDefault.items.some((row) => row.productCode === 'SYN-INELIG'));
      assert.ok(!legacyDefault.items.some((row) => row.pieceWeightGrams === 350000));
      assert.ok(legacyDefault.items.some((row) => row.warehouseCode === 'SYN-W2'));
      assert.ok(legacyDefault.items.some((row) => row.ownerCode === 'SYN-O2'));

      // 旧显式 owner 参数仍可查停用货主；旧批号仍为包含匹配（A 同时命中 A 与 AB）。
      const legacyInactive = await getBuckets(undefined, { owner: 'SYN-OFF', productCode: 'SYN-OFF-P', pageSize: 200 });
      assert.equal(legacyInactive.total, 1);
      assert.equal(legacyInactive.items[0]!.ownerCode, 'SYN-OFF');
      const legacyContains = await getBuckets(undefined, { owner: 'DEMO-SUPPLIER', warehouseCodes: 'DEMO-WH', productCode: 'ACR-032', batchNo: 'A', pageSize: 200 });
      assert.equal(legacyContains.total, 6);
      assert.deepEqual(sorted([...new Set(legacyContains.items.map((row) => String(row.batchNo)))]), ['A', 'AB']);
      const legacyScoped = await getBuckets(undefined, { owner: 'DEMO-SUPPLIER', warehouseCodes: 'DEMO-WH', productCode: 'ACR-032', pageSize: 200 });
      assert.equal(legacyScoped.total, T_ALL.length);
      assert.deepEqual(sorted(signs(legacyScoped.items)), sorted(expectedSigns(T_ALL)));
      assert.deepEqual(legacyScoped.summary, summaryOf(T_ALL));
    });

    await t.test('批号精确 vs 子串碰撞、批号/等级空值语义、件重与五维 AND', async () => {
      // rowScope.batchNo 精确：A 不命中 AB，AB 不命中 A；旧包含语义只在未传 rowScope 时存在。
      const batchA = await getBuckets({ ...T, batchNo: 'A' }, { pageSize: 200 });
      assert.equal(batchA.total, 4);
      assert.deepEqual(sorted(signs(batchA.items)), sorted(expectedSigns(T_BATCH_A)));
      assert.deepEqual(batchA.summary, summaryOf(T_BATCH_A));
      assert.ok(batchA.items.every((row) => row.batchNo === 'A'));
      assert.ok(!batchA.items.some((row) => row.batchNo === 'AB'));

      const batchAB = await getBuckets({ ...T, batchNo: 'AB' }, { pageSize: 200 });
      assert.equal(batchAB.total, 2);
      assert.deepEqual(sorted(signs(batchAB.items)), sorted(expectedSigns(T_BATCH_AB)));
      assert.deepEqual(batchAB.summary, summaryOf(T_BATCH_AB));
      assert.ok(batchAB.items.every((row) => row.batchNo === 'AB'));
      assert.ok(!batchAB.items.some((row) => row.batchNo === 'A'));

      // batchNo:null 仅认 b.batch_id IS NULL：孤儿桶（batch_id 非空、pb 缺主档）不得混入。
      const noBatch = await getBuckets({ ...T, batchNo: null }, { pageSize: 200 });
      assert.equal(noBatch.total, 2);
      assert.deepEqual(sorted(signs(noBatch.items)), sorted(expectedSigns(T_BATCH_NULL)));
      assert.deepEqual(noBatch.summary, summaryOf(T_BATCH_NULL));
      assert.ok(noBatch.items.every((row) => row.batchId === null && row.batchNo === null));
      assert.ok(!noBatch.items.some((row) => row.batchId === orphanBatchId));

      // grade 有值精确；grade:null 仅 b.grade IS NULL（有批号但未分级 + 无批号无等级 + 孤儿桶）。
      const gradeOk = await getBuckets({ ...T, grade: '合格品' }, { pageSize: 200 });
      assert.equal(gradeOk.total, 3);
      assert.deepEqual(sorted(signs(gradeOk.items)), sorted(expectedSigns(T_GRADE_OK)));
      assert.deepEqual(gradeOk.summary, summaryOf(T_GRADE_OK));
      assert.ok(gradeOk.items.every((row) => row.grade === '合格品'));

      const noGrade = await getBuckets({ ...T, grade: null }, { pageSize: 200 });
      assert.equal(noGrade.total, 4);
      assert.deepEqual(sorted(signs(noGrade.items)), sorted(expectedSigns(T_GRADE_NULL)));
      assert.deepEqual(noGrade.summary, summaryOf(T_GRADE_NULL));
      assert.ok(noGrade.items.every((row) => row.grade === null));
      assert.ok(noGrade.items.some((row) => row.batchId === orphanBatchId));

      // 组合 AND：精确批号 + 等级、精确批号 + 空等级、件重精确、全维度。
      const batchAGradeOk = await getBuckets({ ...T, batchNo: 'A', grade: '合格品' }, { pageSize: 200 });
      assert.equal(batchAGradeOk.total, 2);
      assert.deepEqual(sorted(signs(batchAGradeOk.items)), sorted(expectedSigns(T_A_OK)));
      assert.deepEqual(batchAGradeOk.summary, summaryOf(T_A_OK));

      const batchANullGrade = await getBuckets({ ...T, batchNo: 'A', grade: null }, { pageSize: 200 });
      assert.equal(batchANullGrade.total, 1);
      assert.deepEqual(signs(batchANullGrade.items), expectedSigns(T_A_GRADE_NULL));
      assert.deepEqual(batchANullGrade.summary, summaryOf(T_A_GRADE_NULL));

      const weight250 = await getBuckets({ ...T, pieceWeightGrams: 250000 }, { pageSize: 200 });
      assert.equal(weight250.total, 2);
      assert.deepEqual(sorted(signs(weight250.items)), sorted(expectedSigns(T_WEIGHT_250)));
      assert.deepEqual(weight250.summary, summaryOf(T_WEIGHT_250));
      assert.ok(weight250.items.every((row) => row.pieceWeightGrams === 250000));

      const weight300 = await getBuckets({ ...T, pieceWeightGrams: 300000 }, { pageSize: 200 });
      assert.equal(weight300.total, T_WEIGHT_300.length);
      assert.deepEqual(sorted(signs(weight300.items)), sorted(expectedSigns(T_WEIGHT_300)));
      assert.deepEqual(weight300.summary, summaryOf(T_WEIGHT_300));

      const fullScope = await getBuckets({ ...T, batchNo: 'AB', grade: '一等品', pieceWeightGrams: 250000 }, { pageSize: 200 });
      assert.equal(fullScope.total, 1);
      assert.deepEqual(signs(fullScope.items), expectedSigns([['AB', '一等品', 250000, 5]]));
      assert.deepEqual(fullScope.summary, { pieces: 5, weightGrams: 1_250_000 });

      // 空批号 + 空等级 + 精确件重：只应命中真正的无批号无等级桶，孤儿桶再次排除。
      const allNullDimensions = await getBuckets({ ...T, batchNo: null, grade: null, pieceWeightGrams: 300000 }, { pageSize: 200 });
      assert.equal(allNullDimensions.total, 1);
      assert.deepEqual(signs(allNullDimensions.items), expectedSigns([[null, null, 300000, 16]]));
      assert.deepEqual(allNullDimensions.summary, { pieces: 16, weightGrams: 4_800_000 });

      // 范围内无匹配：合法空结果（0 行/0 汇总），不是 422 或上一范围数据。
      const none = await getBuckets({ ...T, pieceWeightGrams: 999900 }, { pageSize: 200 });
      assert.equal(none.total, 0);
      assert.deepEqual(none.items, []);
      assert.deepEqual(none.summary, { pieces: 0, weightGrams: 0 });
      assert.equal(none.page, 1);
      assert.equal(none.pageSize, 200);
    });

    await t.test('分页、排序、total 与 summary 始终覆盖同一 rowScope', async () => {
      const scope = { ...T, batchNo: 'A' };
      const full = await getBuckets(scope, { pageSize: 200, sortBy: 'pieces', direction: 'desc' });
      assert.equal(full.total, 4);
      assert.deepEqual(full.items.map((row) => row.pieces), [32, 8, 4, 2]);
      assert.deepEqual(full.summary, summaryOf(T_BATCH_A));
      assert.equal(full.summary.pieces, 46);
      assert.equal(full.summary.weightGrams, 12_200_000);

      const page1 = await getBuckets(scope, { pageSize: 2, page: 1, sortBy: 'pieces', direction: 'desc' });
      const page2 = await getBuckets(scope, { pageSize: 2, page: 2, sortBy: 'pieces', direction: 'desc' });
      const page3 = await getBuckets(scope, { pageSize: 2, page: 3, sortBy: 'pieces', direction: 'desc' });
      assert.deepEqual(page1.items.map((row) => row.pieces), [32, 8]);
      assert.deepEqual(page2.items.map((row) => row.pieces), [4, 2]);
      assert.deepEqual(page3.items, []);
      assert.equal(page1.page, 1);
      assert.equal(page2.page, 2);
      assert.equal(page3.page, 3);
      for (const page of [page1, page2, page3]) {
        assert.equal(page.total, 4);
        assert.equal(page.pageSize, 2);
        assert.deepEqual(page.summary, full.summary);
        assert.ok(page.items.every((row) => row.batchNo === 'A' && row.warehouseCode === T.warehouseCode && row.ownerCode === T.ownerCode && row.productCode === T.productCode));
      }
      // 拼接第 1、2 页 = 全量同序结果；第 3 页越界为空但 total/summary 不变。
      assert.deepEqual([...page1.items, ...page2.items].map((row) => row.id), full.items.map((row) => row.id));

      const asc = await getBuckets(scope, { pageSize: 200, sortBy: 'pieces', direction: 'asc' });
      assert.deepEqual(asc.items.map((row) => row.pieces), [2, 4, 8, 32]);
      assert.equal(asc.total, full.total);
      assert.deepEqual(asc.summary, full.summary);

      // 换排序字段：件重升序且仍只覆盖该 rowScope。
      const byWeight = await getBuckets(scope, { pageSize: 200, sortBy: 'pieceWeightGrams', direction: 'asc' });
      assert.equal(byWeight.total, 4);
      assert.deepEqual(byWeight.summary, full.summary);
      assert.deepEqual(byWeight.items.map((row) => row.pieceWeightGrams), [250000, 300000, 300000, 300000]);
      assert.ok(byWeight.items.every((row) => row.batchNo === 'A' && row.warehouseCode === 'DEMO-WH' && row.ownerCode === 'DEMO-SUPPLIER' && row.productCode === 'ACR-032'));
      assert.equal(byWeight.items[0]!.pieces, 32);

      // 未传批号（更宽范围）的分页：total/summary 均是整个 rowScope 范围而非当前页。
      const wideFull = await getBuckets(T, { pageSize: 200, sortBy: 'pieces', direction: 'desc' });
      const widePage = await getBuckets(T, { pageSize: 2, page: 1, sortBy: 'pieces', direction: 'desc' });
      assert.equal(wideFull.total, T_ALL.length);
      assert.equal(widePage.total, T_ALL.length);
      assert.equal(widePage.items.length, 2);
      assert.deepEqual(widePage.summary, summaryOf(T_ALL));
      assert.deepEqual(widePage.summary, wideFull.summary);
      assert.deepEqual(widePage.items.map((row) => row.id), wideFull.items.slice(0, 2).map((row) => row.id));
    });

    await t.test('旧筛选项与 rowScope 并存时全部 AND，旧参数自身行为不变', async () => {
      // rowScope 精确 A 与旧 batchNo 包含 AB 同时成立 → 空集（AND 而非 OR/覆盖）。
      const contradiction = await getBuckets({ ...T, batchNo: 'A' }, { batchNo: 'AB', pageSize: 200 });
      assert.equal(contradiction.total, 0);
      assert.deepEqual(contradiction.items, []);
      assert.deepEqual(contradiction.summary, { pieces: 0, weightGrams: 0 });

      // rowScope 等级 合格品 与旧 batchNo 包含 AB → 只交集 #（AB,合格品,300000,1）。
      const intersect = await getBuckets({ ...T, grade: '合格品' }, { batchNo: 'AB', pageSize: 200 });
      assert.equal(intersect.total, 1);
      assert.deepEqual(signs(intersect.items), expectedSigns([['AB', '合格品', 300000, 1]]));
      assert.deepEqual(intersect.summary, { pieces: 1, weightGrams: 300_000 });

      // 旧 grade / pieceWeightGrams 等值筛选与 rowScope 最小范围 AND。
      const legacyGrade = await getBuckets(T, { grade: '一等品', pageSize: 200 });
      const yiPin: ExpectedBucket[] = [
        ['A', '一等品', 300000, 4],
        ['AB', '一等品', 250000, 5],
      ];
      assert.equal(legacyGrade.total, 2);
      assert.deepEqual(sorted(signs(legacyGrade.items)), sorted(expectedSigns(yiPin)));
      assert.deepEqual(legacyGrade.summary, summaryOf(yiPin));

      const legacyWeight = await getBuckets(T, { pieceWeightGrams: 250000, pageSize: 200 });
      assert.equal(legacyWeight.total, 2);
      assert.deepEqual(sorted(signs(legacyWeight.items)), sorted(expectedSigns(T_WEIGHT_250)));
      assert.deepEqual(legacyWeight.summary, summaryOf(T_WEIGHT_250));

      // 旧 warehouseCodes / owner / productCode 与 rowScope 冲突时交集为空。
      const crossWarehouse = await getBuckets(T, { warehouseCodes: 'SYN-W2', pageSize: 200 });
      assert.equal(crossWarehouse.total, 0);
      const crossOwner = await getBuckets(T, { owner: 'SYN-O2', pageSize: 200 });
      assert.equal(crossOwner.total, 0);
      const crossProduct = await getBuckets(T, { productCode: 'SYN-P3', pageSize: 200 });
      assert.equal(crossProduct.total, 0);

      // 旧模糊 text 筛选（warehouse/product）同样与 rowScope 为 AND。
      const fuzzyMismatch = await getBuckets(T, { warehouse: '合成二仓', product: '同货主他品', pageSize: 200 });
      assert.equal(fuzzyMismatch.total, 0);
      const fuzzyMatch = await getBuckets(T, { warehouse: '合成仓库', product: '腈纶原料', pageSize: 200 });
      assert.equal(fuzzyMatch.total, T_ALL.length);
      assert.deepEqual(sorted(signs(fuzzyMatch.items)), sorted(expectedSigns(T_ALL)));

      // 无 rowScope 的旧筛选（grade 等值、批号包含）保持原结果。
      const legacyOnly = await getBuckets(undefined, { owner: 'DEMO-SUPPLIER', warehouseCodes: 'DEMO-WH', productCode: 'ACR-032', grade: '一等品', pageSize: 200 });
      assert.equal(legacyOnly.total, 2);
      assert.deepEqual(sorted(signs(legacyOnly.items)), sorted(expectedSigns(yiPin)));
      assert.deepEqual(legacyOnly.summary, summaryOf(yiPin));
    });

    await t.test('rowScope 非法输入一律 422（与现有查询校验一致），不返回部分结果、不回显输入', async () => {
      for (const [label, raw] of INVALID_ROW_SCOPES) {
        const response = await web.get('/api/v1/stock/buckets').query({ rowScope: raw });
        assert.equal(response.status, 422, label);
        assert.equal(response.body.code, 'VALIDATION_ERROR', label);
        assert.equal(response.body.message, '提交内容或格式不正确', label);
        assert.ok(Array.isArray(response.body.data?.fields) && response.body.data.fields.length > 0, label);
        assert.equal(response.body.data?.items, undefined, label);
        assert.equal(response.body.data?.total, undefined, label);
        assert.equal(response.body.data?.summary, undefined, label);
        assert.ok(!JSON.stringify(response.body).includes('DEMO-SUPPLIER'), `${label}：错误响应不得回显输入内容`);
      }

      // 重复 rowScope 参数（数组）→ 422，不取第一个。
      const encoded = encodeURIComponent(JSON.stringify(T));
      const repeated = await web.get(`/api/v1/stock/buckets?rowScope=${encoded}&rowScope=${encoded}`);
      assert.equal(repeated.status, 422);
      assert.equal(repeated.body.code, 'VALIDATION_ERROR');
      assert.equal(repeated.body.data?.items, undefined);

      // 与现有查询校验一致：旧未知参数 / 越界 pageSize 同为 422 VALIDATION_ERROR。
      const legacyUnknown = await web.get('/api/v1/stock/buckets?unknownParam=1');
      assert.equal(legacyUnknown.status, 422);
      assert.equal(legacyUnknown.body.code, 'VALIDATION_ERROR');
      assert.equal(legacyUnknown.body.message, '提交内容或格式不正确');
      const legacyRange = await web.get('/api/v1/stock/buckets?pageSize=0');
      assert.equal(legacyRange.status, 422);
      assert.equal(legacyRange.body.code, 'VALIDATION_ERROR');

      // 422 不产生任何部分结果：同一请求拆掉非法 rowScope 后正常返回，且范围外数据未泄露。
      const stillWorks = await getBuckets(T, { pageSize: 200 });
      assert.equal(stillWorks.total, T_ALL.length);
    });

    await t.test('GET 查询（含合法/非法 rowScope）不写库存、流水、操作或审计', async () => {
      assert.deepEqual(await stockWriteSnapshot(db), before);
    });
  } finally {
    await context.dispose();
  }
});
