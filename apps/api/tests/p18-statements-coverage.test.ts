import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  detailSchema,
  statementCoverageSchema,
  statementGenerateResponseSchema,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { loginWeb, operatorPassword } from './account-fixture.ts';

const origin = 'http://127.0.0.1:5173';
const ownerCode = 'DEMO-SUPPLIER';

async function setup() {
  const c = await fixture();
  await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
  const web = await loginWeb(c.app, 'owner', 'test-only-password');
  const send = (path: string, body: object = {}, key = randomUUID()) =>
    web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  await web
    .post('/api/v1/accounts')
    .set('Origin', origin)
    .send({ username: 'wh1', displayName: '仓管一', password: operatorPassword })
    .expect(200);
  const operator = await loginWeb(c.app, 'wh1', operatorPassword);
  return { ...c, web, operator, send };
}

async function generate(
  c: Awaited<ReturnType<typeof setup>>,
  body: Record<string, unknown>,
) {
  return statementGenerateResponseSchema.parse(
    (await c.send('/statements/generate', body).expect(200)).body.data,
  );
}

async function createInboundFact(
  c: Awaited<ReturnType<typeof setup>>,
  options: { businessDate: string; packages: number; grams: number },
) {
  const created = await c
    .send('/inbound', {
      ownerCode,
      warehouseCode: 'DEMO-WH',
      businessDate: options.businessDate,
      backdateConfirmed: true,
      lines: [{ productCode: 'ACR-032', packages: options.packages, weightGrams: options.grams }],
    })
    .expect(200);
  const receipt = created.body.data as { id: string };
  await c.send(`/inbound/${receipt.id}/confirm`).expect(200);
}

async function createOutboundFact(
  c: Awaited<ReturnType<typeof setup>>,
  options: { businessDate: string; packages: number; grams: number },
) {
  const created = await c
    .send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode,
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P18-COV',
      businessDate: options.businessDate,
      lines: [
        {
          productCode: 'ACR-032',
          plannedPackages: options.packages,
          plannedWeightGrams: options.grams,
        },
      ],
    })
    .expect(200);
  const order = detailSchema.parse(created.body.data);
  const confirmed = await c.send(`/outbound/${order.id}/confirm`, {
    revision: order.revision,
    digest: order.digest,
    businessDate: options.businessDate,
    lines: [
      { lineId: order.lines[0]!.id, actualPackages: options.packages, actualWeightGrams: options.grams },
    ],
  });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
}

type Agent = Awaited<ReturnType<typeof loginWeb>>;

async function coverage(
  c: Awaited<ReturnType<typeof setup>>,
  period: string,
  agent: Agent = c.web,
) {
  return statementCoverageSchema.parse(
    (
      await agent
        .get('/api/v1/statements/coverage')
        .query({ period })
        .expect(200)
    ).body.data,
  );
}

function codes(group: { owners: { code: string }[] }): string[] {
  return group.owners.map((owner) => owner.code);
}

function assertSortedUnique(data: ReturnType<typeof statementCoverageSchema.parse>) {
  for (const group of [data.ownersWithData, data.generated, data.pending, data.zeroLine]) {
    const list = codes(group);
    assert.equal(group.count, list.length, 'count 与 owners 数量一致');
    assert.deepEqual(list, [...list].sort(), 'owners 按 code 升序');
    assert.equal(new Set(list).size, list.length, 'owners 不重复');
  }
}

async function tableCounts(c: Awaited<ReturnType<typeof setup>>) {
  const tables = [
    'monthly_statement_documents',
    'monthly_statements',
    'monthly_statement_lines',
    'monthly_statement_changes',
    'stock_journal',
    'inventory_operations',
    'inbound_receipts',
    'outbound_orders',
    'operation_log',
  ] as const;
  const result: Record<string, number> = {};
  for (const table of tables)
    result[table] = Number((await c.db.get(`SELECT COUNT(*) AS n FROM ${table}`))?.n ?? 0);
  return result;
}

test('P18 对账单覆盖：已生成/待生成/零行分开统计，无月单不等于无收发，排序去重只读', async () => {
  const c = await setup();
  try {
    const ownerName = String(
      (await c.db.get('SELECT name FROM master_owners WHERE code=?', [ownerCode]))?.name,
    );
    // 2026-08：先单货主生成零行月单，再补一笔有收发数据 → withData/generated/zeroLine 可同时出现。
    const zero = await generate(c, { period: '2026-08', ownerCode, mode: 'original' });
    assert.equal(zero.items[0]!.result, 'created');
    assert.equal(zero.items[0]!.version, 1);
    await createInboundFact(c, { businessDate: '2026-08-10', packages: 5, grams: 1_500_000 });
    // 2026-09：无收发，仅零行月单。
    await generate(c, { period: '2026-09', ownerCode, mode: 'original' });
    // 2026-10：有出库收发，但不生成月单 → 待生成（不是无收发）。
    await createOutboundFact(c, { businessDate: '2026-10-15', packages: 2, grams: 600_000 });
    // 2026-11：有入库收发且已生成非零月单。
    await createInboundFact(c, { businessDate: '2026-11-15', packages: 3, grams: 900_000 });
    await generate(c, { period: '2026-11', ownerCode, mode: 'original' });

    const activeTotal = Number(
      (
        await c.db.get(
          'SELECT COUNT(*) AS n FROM master_owners WHERE active=1 AND source_del_flag=0',
        )
      )?.n ?? 0,
    );

    const nov = await coverage(c, '2026-11');
    assert.equal(nov.period, '2026-11');
    assert.equal(nov.totalOwners, activeTotal);
    assert.deepEqual(nov.ownersWithData.owners, [{ code: ownerCode, name: ownerName }]);
    assert.deepEqual(nov.generated.owners, [{ code: ownerCode, name: ownerName }]);
    assert.equal(nov.pending.count, 0);
    assert.equal(nov.zeroLine.count, 0);
    assertSortedUnique(nov);

    const oct = await coverage(c, '2026-10');
    assert.ok(codes(oct.ownersWithData).includes(ownerCode));
    assert.equal(oct.generated.count, 0, '有收发但未生成月单');
    assert.deepEqual(codes(oct.pending), [ownerCode], '待生成不是无收发');
    assert.equal(oct.zeroLine.count, 0);
    assertSortedUnique(oct);

    const sep = await coverage(c, '2026-09');
    assert.equal(sep.ownersWithData.count, 0);
    assert.deepEqual(codes(sep.generated), [ownerCode]);
    assert.deepEqual(codes(sep.zeroLine), [ownerCode], '无收发也可存在零行月单');
    assert.equal(sep.pending.count, 0, '已有月单（零行）不再算待生成');
    assertSortedUnique(sep);

    const aug = await coverage(c, '2026-08');
    assert.deepEqual(codes(aug.ownersWithData), [ownerCode]);
    assert.deepEqual(codes(aug.generated), [ownerCode]);
    assert.deepEqual(codes(aug.zeroLine), [ownerCode], '最新版本零行与已有收发可同时成立');
    assert.equal(aug.pending.count, 0);
    assertSortedUnique(aug);

    // 权限：admin/operator 同权只读，返回一致；未登录 401；非法 period 422。
    const asOperator = await coverage(c, '2026-11', c.operator);
    assert.deepEqual(asOperator, nov);
    await c.api.get('/api/v1/statements/coverage').query({ period: '2026-11' }).expect(401);
    await c.web.get('/api/v1/statements/coverage').query({ period: '2026-13' }).expect(422);
    await c.web.get('/api/v1/statements/coverage').query({}).expect(422);

    // 只读：调用前后所有相关表计数不变（不生成、不写库存/审计）。
    const before = await tableCounts(c);
    await c.web.get('/api/v1/statements/coverage').query({ period: '2026-11' }).expect(200);
    await c.operator.get('/api/v1/statements/coverage').query({ period: '2026-10' }).expect(200);
    assert.deepEqual(await tableCounts(c), before);

    // 停用货主：其历史月单仍列入 generated/zeroLine，但不再计入启用货主数；
    // 使用非默认货主验证（默认货主受 owner_default_active_chk 约束必须启用）。
    const retired = 'P18-OLD';
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,is_default,source_del_flag,created_at,updated_at)
       VALUES(?,?,1,0,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [retired, '已停用货主'],
    );
    await generate(c, { period: '2026-07', ownerCode: retired, mode: 'original' });
    const beforeRetire = await coverage(c, '2026-07');
    assert.equal(beforeRetire.totalOwners, activeTotal + 1);
    assert.equal(beforeRetire.ownersWithData.count, 0);
    assert.deepEqual(codes(beforeRetire.generated), [retired]);
    assert.deepEqual(codes(beforeRetire.zeroLine), [retired]);
    await c.db.run('UPDATE master_owners SET active=0 WHERE code=?', [retired]);
    const afterRetire = await coverage(c, '2026-07');
    assert.equal(afterRetire.totalOwners, activeTotal);
    assert.equal(afterRetire.ownersWithData.count, 0);
    assert.deepEqual(codes(afterRetire.generated), [retired], '停用货主的历史月单仍可列出');
    assert.deepEqual(codes(afterRetire.zeroLine), [retired]);
    assert.equal(afterRetire.pending.count, 0);
    assertSortedUnique(afterRetire);
  } finally {
    await c.dispose();
  }
});
