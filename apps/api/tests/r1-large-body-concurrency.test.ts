import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { BUCKET_COMMAND_GUARD } from '@wms/contracts';
import { fixture } from './fixture.ts';
import type { LargeBodyGate } from '../src/middleware/body-limits.ts';

const origin = 'http://127.0.0.1:5173';

async function startServer() {
  const c = await fixture();
  const server = c.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  const login = await request(server)
    .post('/api/v1/auth/login')
    .set('Origin', origin)
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const rawCookie = String(login.headers['set-cookie']?.[0] ?? '');
  const cookie = rawCookie.split(';')[0] ?? rawCookie;
  assert.match(cookie, /^wms_session=/);
  const gate = c.app.locals.largeBodyGate as LargeBodyGate;
  const dispose = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await c.dispose();
  };
  return { ...c, server, port, cookie, gate, dispose };
}

test('R1-ER-02 并发闸门：3×已认证大 bucketCommand 同时到达，至多 1 个解析/持有+1 排队，超出立即 429 RATE_LIMITED', async () => {
  const c = await startServer();
  try {
    const order = (
      await request(c.server)
        .post('/api/v1/outbound')
        .set('Origin', origin)
        .set('Cookie', c.cookie)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerCode: 'DEMO-CUST-1',
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          vehicleNo: 'ER02-CONCURRENT',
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

    // 10,000 个完整实际身份桶（独立 UUID/等级/件重），契约合法、体积 > 闸门阈值；库存不存在→解析后业务 409。
    const groups = Array.from({ length: 10_000 }, (_, index) => ({
      batchId: `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`,
      grade: `等${index}`,
      amounts: [[300000, 1]],
    }));
    const body = {
      revision: order.revision,
      digest: order.digest,
      lines: [
        {
          lineId: order.lines[0]!.id,
          actualPackages: 10_000,
          actualWeightGrams: 3_000_000_000,
          overageReason: 'R1-ER-02 并发闸门验证',
          bucketGroups: groups,
        },
      ],
    };
    const payloadBytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
    assert.ok(payloadBytes > BUCKET_COMMAND_GUARD.largeBodyThresholdBytes, `payloadBytes=${payloadBytes}`);
    c.gate.resetStats();
    const memoryBefore = process.memoryUsage();
    let peakObservedRss = memoryBefore.rss;
    const sampler = setInterval(() => {
      peakObservedRss = Math.max(peakObservedRss, process.memoryUsage().rss);
    }, 15);
    sampler.unref();
    const started = Date.now();
    const responses = await Promise.all(
      Array.from({ length: 3 }, () =>
        request(c.server)
          .post(`/api/v1/outbound/${order.id}/confirm`)
          .set('Origin', origin)
          .set('Cookie', c.cookie)
          .set('Idempotency-Key', randomUUID())
          .send(body)
          .then((response) => ({ status: response.status, body: response.body, elapsedMs: Date.now() - started })),
      ),
    );
    clearInterval(sampler);
    const totalMs = Date.now() - started;
    const stats = c.gate.snapshot();
    const statuses = responses.map((item) => item.status).sort((a, b) => a - b);
    assert.deepEqual(statuses, [409, 409, 429], JSON.stringify(responses.map((r) => [r.status, r.body?.code])));
    const busy = responses.find((item) => item.status === 429)!;
    assert.equal(busy.body.code, 'RATE_LIMITED');
    assert.equal(busy.body.message, '当前正在处理其他大体积提交，本次提交未执行，请稍后重试。');
    // 解析并发/持有受限：同时仅 1 个 active；3 个中 2 个真实解析并业务拒绝，1 个在解析前被拒；队列峰值 1。
    assert.equal(stats.peakActive, 1);
    assert.equal(stats.peakQueued, 1);
    assert.equal(stats.parsedLarge, 2);
    assert.equal(stats.parsedSmall, 0);
    assert.equal(stats.rejectedBusy, 1);
    assert.equal(stats.timedOut, 0);
    assert.equal(stats.released, 2);
    assert.equal(stats.active, 0);
    assert.equal(stats.queued, 0);
    const memoryAfter = process.memoryUsage();
    const rssDelta = peakObservedRss - memoryBefore.rss;
    // 只允许一个 10k 桶大对象在解析/持有（不出现 3 份同时解析的峰值）；给 GC/运行时波动留余量。
    assert.ok(rssDelta < 320 * 1024 * 1024, `rssDelta=${rssDelta}`);
    console.log(
      'ER02_CONCURRENCY',
      JSON.stringify({
        payloadBytes,
        requests: 3,
        statuses,
        elapsedMs: totalMs,
        perRequest: responses.map((item) => ({ status: item.status, code: item.body?.code, elapsedMs: item.elapsedMs })),
        gate: stats,
        memory: { rssBefore: memoryBefore.rss, rssPeak: peakObservedRss, rssDelta, heapUsedAfter: memoryAfter.heapUsed },
        policy: BUCKET_COMMAND_GUARD,
      }),
    );
  } finally {
    await c.dispose();
  }
});
