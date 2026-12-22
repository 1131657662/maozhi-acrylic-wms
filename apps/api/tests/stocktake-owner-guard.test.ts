import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { saveReading } from '../src/features/stocktake/save-reading.ts';
import { stocktakePreview } from '../src/features/stocktake/preview.ts';
import { postStocktake } from '../src/features/stocktake/post.ts';
import { createDiscovery } from '../src/features/stocktake/discovery-command.ts';
import type { Database } from '../src/db/mysql.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';

// G1 (P1_1 §3.6, P1-3 派发合同第 1 项): opening G0 is only allowed while stocktake rejects cells
// whose stock belongs to more than one owner, before create / continue counting / preview / post.
async function addOwner(db: Database, code: string, name: string) {
  await db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
    VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    [code, name],
  );
}

async function addProduct(db: Database, code: string, name: string, ownerCode?: string) {
  await db.run(
    `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible,owner_code)
    VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1,COALESCE(?, (SELECT code FROM master_owners WHERE is_default=1)))`,
    [code, name, ownerCode ?? null],
  );
}

async function addStock(db: Database, owner: string, product: string, packages: number, tonnes: string) {
  await insertStockCell(db, { warehouseCode: 'DEMO-WH', ownerCode: owner, productCode: product, packages, tonnes });
}

test('G1 创建盘点：同仓同商品两个有库存货主 → 422 并提示商品与货主', async () => {
  const { db, dispose } = await fixture();
  try {
    await addOwner(db, 'S9001', '第二货主');
    await addStock(db, 'S9001', 'ACR-032', 1, '0.3000');
    await assert.rejects(
      createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor),
      (error: Error & { code?: string; status?: number; data?: { products?: unknown[]; total?: number } }) => {
        assert.equal(error.code, 'STOCKTAKE_OWNER_AMBIGUOUS');
        assert.equal(error.status, 422);
        assert.match(error.message, /ACR-032|腈纶原料/);
        assert.match(error.message, /合成货主/);
        assert.match(error.message, /第二货主/);
        const products = error.data?.products as { productCode: string; owners: { name: string }[] }[];
        assert.equal(products.length, 1);
        assert.equal(products[0]!.productCode, 'ACR-032');
        assert.equal(products[0]!.owners.length, 2);
        return true;
      },
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stocktakes'))?.n), 0);
  } finally {
    await dispose();
  }
});

test('G1 继续录入/预览/回写：快照后出现第二货主库存时全部 422，零写入', async () => {
  const { db, dispose } = await fixture();
  try {
    const take = await createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor);
    const reading = {
      id: take.id,
      productCode: 'ACR-032',
      input: { expectedRevision: 0, actual: { packages: 6, weightGrams: 1800000 } },
      key: randomUUID(),
      actor,
    };
    assert.equal((await saveReading(db, reading)).actual?.packages, 6);
    await addOwner(db, 'S9001', '第二货主');
    await addStock(db, 'S9001', 'ACR-032', 1, '0.3000');
    // Continue counting the same cell is rejected before writing another reading.
    await assert.rejects(
      saveReading(db, { ...reading, key: randomUUID(), input: { ...reading.input, expectedRevision: 1 } }),
      /多个货主/,
    );
    await assert.rejects(stocktakePreview(db, take.id), /多个货主/);
    await assert.rejects(
      postStocktake(db, {
        id: take.id,
        input: { expectedToken: '0'.repeat(64), reason: 'G1 回写拦截', acknowledgeSnapshotBasis: true },
        key: randomUUID(),
        actor,
      }),
      /多个货主/,
    );
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM inventory_operations WHERE operation_type='stocktake.post'"))?.n), 0);
    assert.equal((await db.get('SELECT status FROM stocktakes WHERE id=?', [take.id]))?.status, 'counting');
  } finally {
    await dispose();
  }
});

test('G1 正向：同仓不同商品各属一个货主可盘点，回写按商品各自货主记账', async () => {
  const { db, dispose } = await fixture();
  try {
    await addOwner(db, 'S9001', '第二货主');
    // R1-F01：商品主档货主必须与库存货主一致（S9001），否则属于库存与商品货主冲突、按新规则阻断。
    await addProduct(db, 'G1-P2', '第二货主商品', 'S9001');
    await addStock(db, 'S9001', 'G1-P2', 2, '0.6000');
    const take = await createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor);
    const lines = await db.all(
      'SELECT product_code,packages,weight_tonnes FROM stocktake_snapshots WHERE stocktake_id=? ORDER BY product_code',
      [take.id],
    );
    assert.deepEqual(
      lines.map((row) => [row.product_code, Number(row.packages)]),
      [
        ['ACR-032', 6],
        ['G1-P2', 2],
      ],
    );
    for (const [productCode, actual] of [
      ['ACR-032', { packages: 5, weightGrams: 1523100 }],
      ['G1-P2', { packages: 3, weightGrams: 900000 }],
    ] as const)
      await saveReading(db, {
        id: take.id,
        productCode,
        input: { expectedRevision: 0, actual },
        key: randomUUID(),
        actor,
      });
    const preview = await stocktakePreview(db, take.id);
    assert.deepEqual(preview.blockers, []);
    const after = await postStocktake(db, {
      id: take.id,
      input: { expectedToken: preview.token, reason: 'G1 正向：按唯一货主回写', acknowledgeSnapshotBasis: false },
      key: randomUUID(),
      actor,
    });
    assert.equal(after.status, 'completed');
    assert.equal(
      Number(
        (await db.get("SELECT packages FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND owner_code='DEMO-SUPPLIER' AND product_code='ACR-032'"))
          ?.packages,
      ),
      5,
    );
    assert.equal(
      Number(
        (await db.get("SELECT packages FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND owner_code='S9001' AND product_code='G1-P2'"))
          ?.packages,
      ),
      3,
    );
    assert.equal(
      Number(
        (await db.get("SELECT COUNT(*) AS n FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND owner_code='DEMO-SUPPLIER' AND product_code='G1-P2'"))?.n,
      ),
      0,
    );
    const journals = await db.all(
      `SELECT owner_code,product_code FROM stock_journal WHERE operation_id=? ORDER BY product_code`,
      [after.operationId],
    );
    assert.deepEqual(
      journals.map((row) => [row.product_code, row.owner_code]),
      [
        ['ACR-032', 'DEMO-SUPPLIER'],
        ['G1-P2', 'S9001'],
      ],
    );
  } finally {
    await dispose();
  }
});

test('G1 发现行：该商品存在多个货主库存行（均为零）→ 422，不猜货主', async () => {
  const { db, dispose } = await fixture();
  try {
    await addOwner(db, 'S9001', '第二货主');
    await addProduct(db, 'G1-P3', '发现候选商品');
    await addStock(db, 'DEMO-SUPPLIER', 'G1-P3', 0, '0.0000');
    await addStock(db, 'S9001', 'G1-P3', 0, '0.0000');
    const take = await createStocktake(db, { warehouseCode: 'DEMO-WH', productCodes: ['ACR-032'] }, randomUUID(), actor);
    await assert.rejects(
      createDiscovery(db, {
        id: take.id,
        input: { productCode: 'G1-P3', packages: 1, weightGrams: 300000, reason: 'G1 发现行歧义' },
        key: randomUUID(),
        actor,
      }),
      /多个货主/,
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stocktake_discovery_lines'))?.n), 0);
  } finally {
    await dispose();
  }
});
