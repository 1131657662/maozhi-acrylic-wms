import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { BUCKET_COMMAND_GUARD, isLargeBucketCommandBody, shouldDeferJsonParsing } from '@wms/contracts';
import { fixture } from './fixture.ts';
import type { LargeBodyGate } from '../src/middleware/body-limits.ts';

const origin = 'http://127.0.0.1:5173';

async function startServer() {
  const c = await fixture();
  const server = c.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  const web = request.agent(server);
  await web
    .post('/api/v1/auth/login')
    .set('Origin', origin)
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const gate = c.app.locals.largeBodyGate as LargeBodyGate;
  const dispose = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await c.dispose();
  };
  return { ...c, server, port, web, gate, dispose };
}

/** 只发送头和少量前缀、不发送完整个体：若服务端在解析前拒绝，应立刻返回 401 而不是等待/解析。 */
function rawPrefixLargeRequest(
  port: number,
  path: string,
  headers: Record<string, string>,
  declaredBytes: number,
): Promise<{ status: number; body: string; elapsedMs: number }> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let settled = false;
    const finish = (status: number, body: string) => {
      if (settled) return;
      settled = true;
      req.destroy();
      resolve({ status, body, elapsedMs: Date.now() - started });
    };
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(declaredBytes),
          Connection: 'close',
          ...headers,
        },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => finish(res.statusCode ?? 0, body));
        res.on('error', (error) => {
          if (!settled) reject(error);
        });
      },
    );
    req.on('error', (error) => {
      if (!settled) reject(error);
    });
    req.write('{"lines":[');
    // 故意不调用 req.end()：只有服务端在读取/解析完整个体前拒绝才能及时结束。
  });
}

test('R1-ER-02 合同：仅 bucketCommand 延迟解析；大请求阈值/未知长度纳入闸门，默认不降 192MiB', () => {
  assert.equal(BUCKET_COMMAND_GUARD.maxConcurrentLarge, 1);
  assert.equal(BUCKET_COMMAND_GUARD.maxQueuedLarge, 1);
  assert.equal(BUCKET_COMMAND_GUARD.largeBodyThresholdBytes, 64 * 1024);
  for (const path of [
    '/api/v1/outbound/o1/confirm',
    '/api/v1/outbound/o1/shipments',
    '/api/v1/outbound/o1/corrections',
    '/api/v1/inbound/i1/corrections',
    '/outbound/o1/confirm',
  ])
    assert.equal(shouldDeferJsonParsing('POST', path), true, path);
  for (const [method, path] of [
    ['POST', '/api/v1/inbound'],
    ['POST', '/api/v1/outbound'],
    ['PATCH', '/api/v1/outbound/o1'],
    ['POST', '/api/v1/outbound/o1/plan-changes'],
    ['POST', '/api/v1/outbound/o1/scan-records/batch'],
    ['POST', '/api/v1/web/exports'],
    ['POST', '/api/v1/outbound/o1/work-sessions'],
    ['GET', '/api/v1/outbound/o1/confirm'],
  ] as const)
    assert.equal(shouldDeferJsonParsing(method, path), false, `${method} ${path}`);
  assert.equal(isLargeBucketCommandBody(String(64 * 1024)), false);
  assert.equal(isLargeBucketCommandBody(String(64 * 1024 + 1)), true);
  assert.equal(isLargeBucketCommandBody(undefined), true, '未知长度按潜在大请求纳入闸门');
  assert.equal(isLargeBucketCommandBody(String(100), 'chunked'), true, 'chunked 不可绕过闸门');
  assert.equal(isLargeBucketCommandBody('not-a-number'), true);
});

test('R1-ER-02 匿名 bucketCommand 大请求在解析前 401 拒绝，不进入 192MiB JSON 解析/不占用大内存', async () => {
  const c = await startServer();
  try {
    const declared = 150 * 1024 * 1024;
    const before = process.memoryUsage();
    const elapsed: number[] = [];
    for (const path of [`/api/v1/outbound/${randomUUID()}/confirm`, `/api/v1/inbound/${randomUUID()}/corrections`]) {
      const result = await rawPrefixLargeRequest(c.port, path, { Origin: origin }, declared);
      elapsed.push(result.elapsedMs);
      assert.equal(result.status, 401, `${path}: ${result.status} ${result.body}`);
      const parsed = JSON.parse(result.body) as { code: string; message: string };
      assert.equal(parsed.code, 'UNAUTHORIZED');
      assert.ok(result.elapsedMs < 2000, `${path} elapsed=${result.elapsedMs}ms`);
      const stats = c.gate.snapshot();
      assert.equal(stats.active, 0);
      assert.equal(stats.queued, 0);
      assert.equal(stats.parsedLarge, 0, '匿名请求未进入解析');
      assert.equal(stats.parsedSmall, 0, '匿名请求未进入解析（小请求同样认证前不解析）');
      assert.equal(stats.rejectedBusy, 0);
    }
    const after = process.memoryUsage();
    assert.ok(after.rss - before.rss < 48 * 1024 * 1024, '匿名大请求未造成大体内存分配');
    console.log(
      'ER02_ANON_REJECT',
      JSON.stringify({
        declaredBytes: declared,
        status: 401,
        elapsedMs: elapsed,
        gate: c.gate.snapshot(),
        rssDelta: after.rss - before.rss,
      }),
    );
  } finally {
    await c.dispose();
  }
});

test('R1-ER-02 已登录但非 Web 渠道/错源请求在解析前拒绝（403），不进入 bucketCommand 解析', async () => {
  const c = await startServer();
  try {
    // 错源：认证通过后渠道/同源校验先于解析拒绝，匿名大请求无法借道；此处用真实小体验证闸门未触发。
    const wrongOrigin = await c.web
      .post(`/api/v1/outbound/${randomUUID()}/confirm`)
      .set('Origin', 'http://evil.example')
      .send('{}');
    assert.equal(wrongOrigin.status, 403);
    assert.equal(wrongOrigin.body.code, 'ORIGIN_NOT_ALLOWED');
    assert.equal(c.gate.snapshot().parsedLarge, 0);
    assert.equal(c.gate.snapshot().parsedSmall, 0);

    // 非 Web 渠道会话：直接构造 pda 通道 token（fixture 的 owner 账号支持 pda 登录），POST bucketCommand 应 403。
    const pdaLogin = await request(c.server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ username: 'owner', password: 'test-only-password', channel: 'pda' });
    if (pdaLogin.status === 200 && pdaLogin.body?.data?.token) {
      const pdaLarge = await request(c.server)
        .post(`/api/v1/outbound/${randomUUID()}/confirm`)
        .set('Authorization', `Bearer ${pdaLogin.body.data.token}`)
        .set('Origin', origin)
        .set('Content-Type', 'application/json')
        .send({ payload: 'x'.repeat(128 * 1024) });
      assert.equal(pdaLarge.status, 403);
      assert.equal(pdaLarge.body.code, 'CLIENT_NOT_ALLOWED');
      assert.equal(c.gate.snapshot().parsedLarge, 0);
    }
  } finally {
    await c.dispose();
  }
});

test('R1-ER-02 已认证合法大载荷：单行 10,000 个实际库存桶 bucketGroups 经闸门与 192MiB 解析真实确认成功', async () => {
  const c = await startServer();
  try {
    const product = (await c.db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    const productId = String(product.id);
    // 直接准备隔离测试库存桶：10,000 个不同具体件重（100g 精度）各 1 件、无批次/等级。
    const weights = Array.from({ length: 10_000 }, (_, index) => (index + 1) * 100);
    const totalGrams = weights.reduce((sum, weight) => sum + weight, 0);
    await c.db.transaction(async (tx) => {
      for (let start = 0; start < weights.length; start += 500) {
        const batch = weights.slice(start, start + 500);
        await tx.run(
          `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
           VALUES ${batch.map(() => "('DEMO-WH','DEMO-SUPPLIER',?,NULL,NULL,?,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))").join(',')}`,
          batch.flatMap((weight) => [productId, weight]),
        );
      }
      await tx.run(
        `UPDATE stock_aggregate SET packages=100000,weight_tonnes='6000.0000'
         WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032'`,
      );
    });
    const order = (
      await c.web
        .post('/api/v1/outbound')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerCode: 'DEMO-CUST-1',
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          vehicleNo: 'ER02-LARGE',
          lines: [
            {
              productCode: 'ACR-032',
              plannedPackages: 1,
              plannedWeightGrams: 100,
              measureMode: 'piece_weight',
            },
          ],
        })
        .expect(200)
    ).body.data as { id: string; revision: number; digest: string; lines: Array<{ id: string }> };
    const body = {
      revision: order.revision,
      digest: order.digest,
      lines: [
        {
          lineId: order.lines[0]!.id,
          actualPackages: 10_000,
          actualWeightGrams: totalGrams,
          overageReason: 'R1-ER-02 授权大载荷验收（10,000 个实际桶）',
          bucketGroups: [
            {
              batchId: null,
              grade: null,
              amounts: weights.map((weight) => [weight, 1]),
            },
          ],
        },
      ],
    };
    const payloadBytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
    assert.ok(payloadBytes > BUCKET_COMMAND_GUARD.largeBodyThresholdBytes, `payloadBytes=${payloadBytes}`);
    const before = c.gate.snapshot();
    const started = Date.now();
    const response = await c.web
      .post(`/api/v1/outbound/${order.id}/confirm`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(body);
    const elapsedMs = Date.now() - started;
    assert.equal(response.status, 200, JSON.stringify(response.body).slice(0, 500));
    assert.equal(response.body.data.status, 'confirmed');
    const stats = c.gate.snapshot();
    assert.equal(stats.parsedLarge, before.parsedLarge + 1);
    assert.equal(stats.peakActive, 1);
    assert.equal(stats.released, before.released + 1);
    assert.equal(stats.active, 0);
    const remaining = await c.db.get(
      `SELECT COALESCE(SUM(pieces),0) AS pieces, COUNT(*) AS n FROM stock_buckets
       WHERE warehouse_code='DEMO-WH' AND owner_code='DEMO-SUPPLIER' AND product_id=? AND batch_id IS NULL AND grade IS NULL`,
      [productId],
    );
    assert.equal(Number(remaining?.pieces), 0);
    assert.equal(Number(remaining?.n), 10_000);
    const journal = await c.db.get(
      "SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=? AND inventory_layer='bucket'",
      [order.id],
    );
    assert.equal(Number(journal?.n), 10_000);
    console.log(
      'ER02_AUTH_LARGE_10K',
      JSON.stringify({ payloadBytes, status: 200, elapsedMs, gate: stats }),
    );

    // 代表性上限形状：50 行 × 每行 10,000 个完整实际身份桶（约 46MB，远超旧 8MiB 暂定值）。
    // 授权后必须通过认证/闸门/192MiB JSON 解析与完整 D3 结构校验，再由库存业务守卫（缺桶 409）拒绝，不能 413/429。
    const fiftyLines = Array.from({ length: 50 }, () => ({
      productCode: 'ACR-032',
      plannedPackages: 1,
      plannedWeightGrams: 100,
      measureMode: 'piece_weight' as const,
    }));
    const wideOrder = (
      await c.web
        .post('/api/v1/outbound')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerCode: 'DEMO-CUST-1',
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          vehicleNo: 'ER02-WIDE',
          lines: fiftyLines,
        })
        .expect(200)
    ).body.data as { id: string; revision: number; digest: string; lines: Array<{ id: string }> };
    assert.equal(wideOrder.lines.length, 50);
    const fiftyGroups = Array.from({ length: 10_000 }, (_, index) => ({
      batchId: `10000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`,
      grade: `宽${index}`,
      amounts: [[300000, 1]],
    }));
    const wideBody = {
      revision: wideOrder.revision,
      digest: wideOrder.digest,
      lines: wideOrder.lines.map((line) => ({
        lineId: line.id,
        actualPackages: 10_000,
        actualWeightGrams: 3_000_000_000,
        overageReason: 'R1-ER-02 50行×10,000桶代表性上限载荷',
        bucketGroups: fiftyGroups,
      })),
    };
    const wideBytes = Buffer.byteLength(JSON.stringify(wideBody), 'utf8');
    assert.ok(wideBytes > 32 * 1024 * 1024, `wideBytes=${wideBytes}`);
    const wideBefore = c.gate.snapshot();
    const wideStarted = Date.now();
    const wideResponse = await c.web
      .post(`/api/v1/outbound/${wideOrder.id}/confirm`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(wideBody);
    const wideElapsedMs = Date.now() - wideStarted;
    assert.equal(wideResponse.status, 409, JSON.stringify(wideResponse.body).slice(0, 300));
    assert.equal(wideResponse.body.code, 'BUCKET_ROW_MISSING');
    const wideStats = c.gate.snapshot();
    assert.equal(wideStats.parsedLarge, wideBefore.parsedLarge + 1);
    assert.equal(wideStats.peakActive, 1);
    assert.equal(wideStats.active, 0);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [wideOrder.id]))?.n),
      0,
    );
    console.log(
      'ER02_AUTH_LARGE_50X10K',
      JSON.stringify({ payloadBytes: wideBytes, status: wideResponse.status, code: wideResponse.body.code, elapsedMs: wideElapsedMs, gate: wideStats }),
    );
  } finally {
    await c.dispose();
  }
});
