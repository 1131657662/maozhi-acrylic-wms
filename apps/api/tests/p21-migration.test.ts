import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema } from '@wms/contracts';
import { fixture } from './fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { p51Ready, p61Ready } from '../src/db/schema-support.ts';

async function setup(through: string) {
  const c = await fixture(through);
  await c.db.run(
    "UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'",
  );
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, input: object, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', key).send(input);
  const create = async (planContainerNo?: string) => {
    const created = await send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P21-MIG',
      ...(planContainerNo === undefined ? {} : { containerNo: planContainerNo }),
      lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 }],
    }).expect(200);
    return detailSchema.parse(created.body.data);
  };
  return { ...c, web, send, create };
}

const versions = (order: { revision: number; digest: string }) => ({
  revision: order.revision,
  digest: order.digest,
});

test('P21 061 迁移：up 加可空列/零回填/无唯一无索引；down 空值可退、有柜号值拒绝；再 up 恢复', async () => {
  const c = await setup('060_display_scheme');
  try {
    // 旧库（060）：061 未应用，p51Ready=true / p61Ready=false。
    assert.equal(await p51Ready(c.db), true);
    assert.equal(await p61Ready(c.db), false);
    const order = await c.create('PLAN-061');
    assert.equal(order.containerNo, 'PLAN-061');
    const started = await c.send(`/outbound/${order.id}/trips`, versions(order)).expect(200);
    const tripId = String(started.body.data.current.id);
    assert.equal(started.body.data.current.containerNo, null);
    const detail = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    await c
      .send(`/outbound/${order.id}/confirm`, {
        ...versions(detail),
        tripId,
        lines: [{ lineId: detail.lines[0]!.id, actualPackages: 4, actualWeightGrams: 1200000 }],
      })
      .expect(200);
    const fingerprintBefore = {
      trips: await c.db.all('SELECT id,order_id,trip_no,status,vehicle_no FROM outbound_trips ORDER BY trip_no'),
      shipments: await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments'),
      stock: await c.db.all('SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
      journal: await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'),
    };

    await migrateUp(c.db);
    assert.equal(await p61Ready(c.db), true);
    assert.equal(
      (await c.db.get("SELECT MAX(id) AS latest FROM schema_migrations WHERE state='applied'"))?.latest,
      '068_correction_net_zero',
    );
    const column = await c.db.get(
      `SELECT COLUMN_NAME AS name,COLUMN_TYPE AS type,IS_NULLABLE AS nullable,COLUMN_DEFAULT AS defaultValue
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='outbound_trips' AND COLUMN_NAME='container_no'`,
    );
    assert.equal(column?.type, 'varchar(64)');
    assert.equal(column?.nullable, 'YES');
    assert.equal(column?.defaultValue, null);
    assert.equal(
      (await c.db.all("SHOW INDEX FROM outbound_trips WHERE Column_name='container_no'")).length,
      0,
    );
    assert.equal(
      await c.db.get(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='outbound_shipments' AND COLUMN_NAME='container_no'`,
      ),
      undefined,
    );
    // 零回填：既有 confirmed 趟次（含 053 结构）保持 NULL；表头计划柜号不被复制；数据/库存/流水指纹不变。
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips WHERE container_no IS NOT NULL'))?.n),
      0,
    );
    assert.equal(
      (await c.db.get('SELECT container_no FROM outbound_orders WHERE id=?', [order.id]))?.container_no,
      'PLAN-061',
    );
    assert.deepEqual(
      await c.db.all('SELECT id,order_id,trip_no,status,vehicle_no FROM outbound_trips ORDER BY trip_no'),
      fingerprintBefore.trips,
    );
    assert.deepEqual(
      await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments'),
      fingerprintBefore.shipments,
    );
    assert.deepEqual(
      await c.db.all('SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
      fingerprintBefore.stock,
    );
    assert.deepEqual(await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'), fingerprintBefore.journal);

    // down（空柜号）：列回退，其它数据不损坏；再 up 恢复且仍为空。
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_no'"), undefined);
    assert.equal(
      await c.db.get("SELECT id FROM schema_migrations WHERE id='061_outbound_trip_container_no'"),
      undefined,
    );
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips'))?.n),
      fingerprintBefore.trips.length,
    );
    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_no'"));
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips WHERE container_no IS NOT NULL'))?.n),
      0,
    );

    // 写入非空柜号后 down 被守卫拒绝，列/数据保留；清空后可回退。
    const fresh = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    const second = await c
      .send(`/outbound/${order.id}/trips`, { ...versions(fresh), containerNo: '  T-061  ' })
      .expect(200);
    const secondId = String(second.body.data.current.id);
    assert.equal(second.body.data.current.containerNo, 'T-061');
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await assert.rejects(migrateDown(c.db), /拒绝回退：出库趟次已有柜号数据，禁止删除/);
    assert.ok(await c.db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_no'"));
    assert.equal(
      (await c.db.get('SELECT container_no FROM outbound_trips WHERE id=?', [secondId]))?.container_no,
      'T-061',
    );
    const afterBlock = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    await c
      .send(`/outbound/${order.id}/trips/${secondId}`, { ...versions(afterBlock), containerNo: null }, 'patch')
      .expect(200);
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_no'"), undefined);

    // up preflight：列已存在（手工半应用）时 fail closed，不重复 ADD。
    await c.db.run('ALTER TABLE outbound_trips ADD COLUMN container_no VARCHAR(64) NULL');
    await assert.rejects(migrateUp(c.db), /拒绝迁移 061：outbound_trips\.container_no 已存在，请检查迁移状态/);
    await c.db.run('ALTER TABLE outbound_trips DROP COLUMN container_no');
    console.log('P21_061 up/down/reup=ok zero_backfill=ok no_index=ok no_shipments_col=ok guard=blocked preflight=blocked');
  } finally {
    await c.dispose();
  }
});

test('P21 061 旧库（无 053）p61Ready 先判 p51Ready：不 SHOW COLUMNS、不抛错；列表 trips=[]/摘要 null', async () => {
  const c = await setup('052_p50_ledger_disposition');
  try {
    // 未 053：outbound_trips 不存在；p61Ready 必须安全返回 false（不抛缺表错误）。
    assert.equal(await p51Ready(c.db), false);
    assert.equal(await p61Ready(c.db), false);
    const order = await c.create('PLAN-052');
    const list = await c.web.get('/api/v1/web/lists/outbound').query({ keyword: order.orderNo }).expect(200);
    assert.equal(list.body.data.items.length, 1);
    const row = list.body.data.items[0];
    assert.deepEqual(row.trips, []);
    assert.equal(row.tripVehicleSummary, null);
    assert.equal(row.tripContainerSummary, null);
    assert.equal(row.containerNo, 'PLAN-052');
    const inbound = await c.web.get('/api/v1/web/lists/inbound').expect(200);
    assert.equal(inbound.status, 200);
    const trips = await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(409);
    assert.equal(trips.body.code, 'SCHEMA_NOT_MIGRATED');
    console.log('P21_061_OLD053 p61Ready=false no_throw=true trips=[] summaries=null trips_api=409');
  } finally {
    await c.dispose();
  }
});
