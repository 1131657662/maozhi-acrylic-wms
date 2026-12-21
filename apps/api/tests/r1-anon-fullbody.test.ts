import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import type { LargeBodyGate } from '../src/middleware/body-limits.ts';

const origin = 'http://127.0.0.1:5173';
const BODY_BYTES = 9 * 1024 * 1024;

async function startServer() {
  const c = await fixture();
  const server = c.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  const gate = c.app.locals.largeBodyGate as LargeBodyGate;
  const dispose = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await c.dispose();
  };
  return { ...c, server, port, gate, dispose };
}

function rawFullBody(
  port: number,
  path: string,
  body: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string; elapsedMs: number }> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let settled = false;
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(body, 'utf8')),
          ...headers,
        },
      },
      (res) => {
        let text = '';
        res.on('data', (chunk) => {
          text += chunk;
        });
        res.on('end', () => {
          if (settled) return;
          settled = true;
          resolve({ status: res.statusCode ?? 0, body: text, elapsedMs: Date.now() - started });
        });
        res.on('error', (error) => {
          if (!settled) {
            settled = true;
            reject(error);
          }
        });
      },
    );
    req.on('error', (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    req.end(body);
  });
}

test('R43-F1 匿名完整 9MiB body（supertest 与 raw）稳定 401，不 ECONNRESET，parsedLarge=0/RSS 受控', async () => {
  const c = await startServer();
  try {
    const big = 'x'.repeat(BODY_BYTES);
    const payload = { payload: big };
    const serialized = JSON.stringify(payload);
    assert.ok(Buffer.byteLength(serialized, 'utf8') > BODY_BYTES);
    const before = process.memoryUsage();
    let peakRss = before.rss;
    const sampler = setInterval(() => {
      peakRss = Math.max(peakRss, process.memoryUsage().rss);
    }, 10);
    sampler.unref();
    try {
      // 1) supertest 完整 9MiB JSON（原先抛 read ECONNRESET 的同一形状）：必须拿到稳定 401。
      const superConfirm = await request(c.server)
        .post(`/api/v1/outbound/${randomUUID()}/confirm`)
        .set('Origin', origin)
        .send(payload);
      assert.equal(superConfirm.status, 401);
      assert.equal(superConfirm.body.code, 'UNAUTHORIZED');
      const superCorrection = await request(c.server)
        .post(`/api/v1/inbound/${randomUUID()}/corrections`)
        .set('Origin', origin)
        .send(payload);
      assert.equal(superCorrection.status, 401);
      assert.equal(superCorrection.body.code, 'UNAUTHORIZED');

      // 2) raw http 完整 9MiB body（req.end(完整字符串)）：必须 resolve 到 401，不能 error/ECONNRESET。
      for (const path of [`/api/v1/outbound/${randomUUID()}/confirm`, `/api/v1/inbound/${randomUUID()}/corrections`]) {
        const raw = await rawFullBody(c.port, path, serialized, { Origin: origin });
        assert.equal(raw.status, 401, `${path}: ${raw.body.slice(0, 200)}`);
        const parsed = JSON.parse(raw.body) as { code: string };
        assert.equal(parsed.code, 'UNAUTHORIZED');
        assert.ok(raw.elapsedMs < 3000, `${path} elapsed=${raw.elapsedMs}ms`);
      }

      // 3) 认证但错源（完整 9MiB body）：仍应可靠 403，且同样不解析。
      const login = await request(c.server)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
        .expect(200);
      const rawCookie = String(login.headers['set-cookie']?.[0] ?? '');
      const cookie = rawCookie.split(';')[0] ?? rawCookie;
      const wrongOrigin = await rawFullBody(
        c.port,
        `/api/v1/outbound/${randomUUID()}/confirm`,
        serialized,
        { Origin: 'http://evil.example', Cookie: cookie },
      );
      assert.equal(wrongOrigin.status, 403, wrongOrigin.body.slice(0, 200));
      assert.equal((JSON.parse(wrongOrigin.body) as { code: string }).code, 'ORIGIN_NOT_ALLOWED');

      const stats = c.gate.snapshot();
      assert.equal(stats.parsedLarge, 0, '匿名/未授权完整大 body 未进入 JSON 解析');
      assert.equal(stats.parsedSmall, 0);
      assert.equal(stats.peakActive, 0);
      assert.equal(stats.rejectedBusy, 0);
      assert.equal(stats.active, 0);
      assert.equal(stats.queued, 0);
    } finally {
      clearInterval(sampler);
    }
    const after = process.memoryUsage();
    const rssDelta = peakRss - before.rss;
    // 测试客户端自身持有 9MiB 字符串/JSON；服务端仅流式丢弃，不应出现 ~9MiB×N 的解析副本。
    assert.ok(rssDelta < 128 * 1024 * 1024, `rssDelta=${rssDelta}`);
    console.log(
      'R43F1_ANON_FULLBODY',
      JSON.stringify({
        bodyBytes: Buffer.byteLength(serialized, 'utf8'),
        superStatus: 401,
        rawStatus: 401,
        wrongOriginStatus: 403,
        gate: c.gate.snapshot(),
        memory: { rssBefore: before.rss, rssPeak: peakRss, rssDelta, heapUsedAfter: after.heapUsed },
      }),
    );
  } finally {
    await c.dispose();
  }
});
