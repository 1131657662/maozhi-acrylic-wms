import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture, actor, fact } from './fixture.ts';
import { addOwnerEntry, addV1Fixture } from './catalog-fixture.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { addScanRecord } from '../src/features/scan-workbench/record.ts';
import { recordFact } from '../src/features/scan/service.ts';
import { createWorkSession, addWorkItem } from '../src/features/work-list/commands.ts';
import { dashboardPending } from '../src/features/workbench/pending.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { newReceipt } from './numbering-fixture.ts';
import {
  discoveryFixture,
  addDiscovery,
  discoveryInput,
} from './stocktake-discovery-fixture.ts';
import { stocktakePreview } from '../src/features/stocktake/preview.ts';
import { postStocktake } from '../src/features/stocktake/post.ts';
import { postCommand } from './stocktake-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const ownerSql = `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
   VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`;
const productSql = `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible)
   VALUES(?,UUID(),?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1)`;
async function addOwner(db: Database, code: string, name: string) {
  await db.run(ownerSql, [code, name]);
}
async function addProduct(db: Database, code: string, ownerCode: string) {
  await db.run(productSql, [code, ownerCode, `腈纶 ${code}`]);
}
async function plan(db: Database, lines: Array<{ productCode: string; packages?: number; grams?: number }>) {
  return createOutboundPlan(
    db,
    {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P50-T3',
      lines: lines.map((line) => ({
        productCode: line.productCode,
        plannedPackages: line.packages ?? 10,
        plannedWeightGrams: line.grams ?? 3000000,
      })),
    },
    randomUUID(),
    actor,
  );
}
async function web(c: Awaited<ReturnType<typeof fixture>>) {
  const agent = request.agent(c.app);
  await agent
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return agent;
}
const rejectCode = (code: string) => (error: Error & { code?: string }) => {
  assert.equal(error.code, code);
  return true;
};

test('P5-0 归行：错商品/未进计划/跨货主分别拒绝且不写扫码事实', async () => {
  const c = await fixture();
  try {
    await addProduct(c.db, 'ACR-006', 'DEMO-SUPPLIER');
    await addV1Fixture(c.db, { barcode: 'P50-006-SAME', product: 'ACR-006', tonnes: '0.2500' });
    const order = await plan(c.db, [{ productCode: 'ACR-032' }]);
    const line = order.lines[0]!;

    await assert.rejects(
      addScanRecord(
        c.db,
        order.id,
        { barcode: 'P50-006-SAME', productCode: 'ACR-006', lineId: line.id, source: 'manual' },
        randomUUID(),
        actor,
      ),
      rejectCode('LINE_PRODUCT_MISMATCH'),
    );
    await assert.rejects(
      addScanRecord(
        c.db,
        order.id,
        { barcode: 'P50-006-SAME', productCode: 'ACR-006', source: 'manual' },
        randomUUID(),
        actor,
      ),
      rejectCode('LINE_NOT_IN_PLAN'),
    );

    await addOwner(c.db, 'S9001', '第二货主');
    await addProduct(c.db, 'ACR-009', 'S9001');
    await addOwnerEntry(c.db, 'S9001', { barcode: 'P50-OWNER-1', product: 'ACR-009', tonnes: '0.3000' });
    await assert.rejects(
      addScanRecord(
        c.db,
        order.id,
        { barcode: 'P50-OWNER-1', productCode: 'ACR-032', lineId: line.id, source: 'manual' },
        randomUUID(),
        actor,
      ),
      rejectCode('BARCODE_OTHER_OWNER'),
    );
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM scan_facts'))?.n), 0);
    console.log('P50_ATTRIBUTION line_product=422 not_in_plan=422 owner=422 facts=0');
  } finally {
    await c.dispose();
  }
});

test('P5-0 同包不双计：同一条码先归乙行再归甲行 422 PACKAGE_ALREADY_COUNTED', async () => {
  const c = await fixture();
  try {
    await addV1Fixture(c.db, { barcode: 'P50-PKG-1', product: 'ACR-032', tonnes: '0.3000' });
    const order = await plan(c.db, [{ productCode: 'ACR-032' }, { productCode: 'ACR-032' }]);
    const first = order.lines[0]!,
      second = order.lines[1]!;
    const recorded = await addScanRecord(
      c.db,
      order.id,
      { barcode: 'P50-PKG-1', productCode: 'ACR-032', lineId: second.id, source: 'manual' },
      randomUUID(),
      actor,
    );
    assert.equal(recorded.ok, true);
    await assert.rejects(
      addScanRecord(
        c.db,
        order.id,
        { barcode: 'P50-PKG-1', productCode: 'ACR-032', lineId: first.id, source: 'manual' },
        randomUUID(),
        actor,
      ),
      (error: Error & { code?: string; data?: { originalLineNo?: number } }) => {
        assert.equal(error.code, 'PACKAGE_ALREADY_COUNTED');
        assert.equal(error.data?.originalLineNo, 2);
        return true;
      },
    );
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM scan_facts'))?.n), 1);
    const context = await c.db.get(
      'SELECT ctx.outbound_line_id AS lineId FROM scan_fact_context ctx JOIN scan_facts f ON f.id=ctx.fact_id',
    );
    assert.equal(context?.lineId, second.id);
    console.log('P50_PACKAGE first=line2 again=line1 422 stored=1 original_line=2');
  } finally {
    await c.dispose();
  }
});

test('P5-0 作业项：fact 商品错行 422；同包跨行 422 PACKAGE_ALREADY_COUNTED', async () => {
  const c = await fixture();
  try {
    await addProduct(c.db, 'ACR-006', 'DEMO-SUPPLIER');
    await addV1Fixture(c.db, { barcode: 'P50-006-FACT', product: 'ACR-006', tonnes: '0.2500' });
    await addV1Fixture(c.db, { barcode: 'P50-032-FACT', product: 'ACR-032', tonnes: '0.3000' });
    const order = await plan(c.db, [
      { productCode: 'ACR-032' },
      { productCode: 'ACR-032' },
      { productCode: 'ACR-006' },
    ]);
    const [lineA, lineB, line006] = order.lines;
    const session = await createWorkSession(c.db, order.id, {}, randomUUID(), actor);
    const sessionId = session.list.session!.id;
    const factId = randomUUID();
    await recordFact(c.db, {
      planId: order.id,
      actor,
      fact: fact({ id: factId, barcode: 'P50-006-FACT', weightGrams: 250000 }),
      context: { outboundLineId: line006!.id, sourceSpec: '合成规格', resolvedAt: null },
    });
    await assert.rejects(
      addWorkItem(
        c.db,
        order.id,
        sessionId,
        {
          lineId: lineA!.id,
          barcode: 'P50-006-FACT',
          unitWeightGrams: null,
          pieceCount: 1,
          scanFactId: factId,
          entryMethod: 'scan',
          clientKey: null,
        },
        randomUUID(),
        actor,
      ),
      rejectCode('LINE_PRODUCT_MISMATCH'),
    );

    await addWorkItem(
      c.db,
      order.id,
      sessionId,
      {
        lineId: lineB!.id,
        barcode: 'P50-032-FACT',
        unitWeightGrams: null,
        pieceCount: 1,
        scanFactId: null,
        entryMethod: 'scan',
        clientKey: null,
      },
      randomUUID(),
      actor,
    );
    await assert.rejects(
      addWorkItem(
        c.db,
        order.id,
        sessionId,
        {
          lineId: lineA!.id,
          barcode: 'P50-032-FACT',
          unitWeightGrams: null,
          pieceCount: 1,
          scanFactId: null,
          entryMethod: 'scan',
          clientKey: null,
        },
        randomUUID(),
        actor,
      ),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, 'PACKAGE_ALREADY_COUNTED');
        return true;
      },
    );
    assert.equal(
      Number(
        (await c.db.get("SELECT COUNT(*) AS n FROM outbound_work_items WHERE status='active'"))?.n,
      ),
      1,
    );
    console.log('P50_WORK_ITEM fact_wrong_line=422 duplicate_package=422 active=1');
  } finally {
    await c.dispose();
  }
});

test('P5-0 工作台服务端口径：待发货/超时/入库 live 与列表 total 一致', async () => {
  const c = await fixture();
  try {
    await c.db.run("UPDATE outbound_orders SET status='partially_shipped' WHERE id='DEMO-002'");
    await c.db.run(
      "UPDATE outbound_orders SET status='open',source_id='P50-LEGACY' WHERE id='DEMO-003'",
    );
    await c.db.run(
      "UPDATE outbound_orders SET scan_closed_at='2026-01-01 00:00:00.000' WHERE id='DEMO-001'",
    );
    await createInbound(c.db, newReceipt(), randomUUID(), actor);
    const legacy = await createInbound(c.db, newReceipt(), randomUUID(), actor);
    await c.db.run("UPDATE inbound_receipts SET source_id='P50-LEGACY-RK' WHERE id=?", [legacy.id]);

    const now = new Date().toISOString();
    const pending = await dashboardPending(c.db, { from: now, to: now });
    assert.equal(pending.outbound.count.value, 2);
    assert.equal(pending.inbound.count.value, 1);
    assert.equal(pending.stale.count.value, 1);

    const agent = await web(c);
    const outbound = await agent
      .get('/api/v1/web/lists/outbound?quickStatus=pending&pageSize=20')
      .expect(200);
    assert.equal(outbound.body.data.total, 2);
    const stale = await agent
      .get('/api/v1/web/lists/outbound?quickStatus=pending&stale=true&pageSize=20')
      .expect(200);
    assert.equal(stale.body.data.total, 1);
    const inboundLive = await agent
      .get('/api/v1/web/lists/inbound?postingState=pending&history=live&pageSize=20')
      .expect(200);
    assert.equal(inboundLive.body.data.total, 1);
    const inboundAll = await agent
      .get('/api/v1/web/lists/inbound?postingState=pending&pageSize=20')
      .expect(200);
    assert.equal(inboundAll.body.data.total, 2);
    console.log('P50_WORKBENCH pending=2 stale=1 inbound_live=1 inbound_all=2 list_matches=true');
  } finally {
    await c.dispose();
  }
});

test('P5-0 盘盈归实际货主：非默认货主商品盘盈后库存行归该货主', async () => {
  const c = await discoveryFixture();
  try {
    await addOwner(c.db, 'S9002', '盘盈货主');
    await addProduct(c.db, 'DISC-002', 'S9002');
    const line = (await addDiscovery(c, { ...discoveryInput, productCode: 'DISC-002', packages: 2, weightGrams: 600000 }).expect(200))
      .body.data;
    assert.equal(line.ownerCode, 'S9002');
    assert.equal(line.ownerName, '盘盈货主');
    await postStocktake(c.db, postCommand(await stocktakePreview(c.db, c.take.id)));
    const row = await c.db.get(
      "SELECT owner_code,packages,weight_tonnes FROM stock_aggregate WHERE product_code='DISC-002'",
    );
    assert.deepEqual(row, { owner_code: 'S9002', packages: 2, weight_tonnes: '0.6000' });
    console.log('P50_DISCOVERY_OWNER owner=S9002 packages=2 stock_owner=S9002');
  } finally {
    await c.dispose();
  }
});
