import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import request from 'supertest';
import { fixture, actor } from './fixture.ts';
import { handoffPlan, handoffLine, prepareHandoff } from './handoff-fixture.ts';
import { startHandoff } from '../src/features/handoff/start.ts';
import { registerRecords } from '../src/features/handoff/records.ts';
import { handoffDetail, handoffOverview } from '../src/features/handoff/read.ts';
import { bindRecords } from '../src/features/handoff/bind.ts';
import { confirmHandoff } from '../src/features/handoff/confirm.ts';
import { publicationGate, noteLegacyClient } from '../src/features/catalog/gate.ts';
import { recordFact } from '../src/features/scan/service.ts';
import { hash } from '../src/shared/hash.ts';
import {
  handoffDetailSchema,
  handoffOverviewSchema,
  handoffRecordSchema,
  listTime,
  scanContextInputSchema,
} from '@wms/contracts';
import { assertHandoffReady } from '../src/db/handoff-readiness.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';

const origin = 'http://127.0.0.1:5173';

test('B1c2 60条交接批量绑定、丢响应核验、幂等重传、旧请求重新阻断', async () => {
  const { db, dispose } = await fixture();
  try {
    const { header, records, facts } = await prepareHandoff(db);
    await startHandoff(db, header, actor);
    const before = await db.all('SELECT * FROM scan_facts ORDER BY id');
    for (let i = 0; i < records.length; i += 3)
      await registerRecords(
        db,
        header.id,
        records.slice(i, i + 3).map((r) => ({
          planId: handoffPlan,
          rawPayload: r.payload,
          payloadSha: hash(r.payload),
          localState: r.state as 'pending' | 'failed',
        })),
      );
    const initial = await handoffDetail(db, header.id);
    assert.equal(initial.summary.received, 2);
    assert.equal(initial.summary.missingContext, 58);
    assert.equal(initial.summary.manifestValid, true);
    await assert.rejects(confirmHandoff(db, header.id, actor), /58 条/);
    await assert.rejects(bindRecords(db, header.id, [facts[0]!.id], 'DEMO-001-L1', actor), /原单内/);
    await bindRecords(
      db,
      header.id,
      initial.items.filter((r) => !r.context).map((r) => r.factId),
      handoffLine,
      actor,
    );
    await bindRecords(
      db,
      header.id,
      initial.items.filter((r) => !r.context).map((r) => r.factId),
      handoffLine,
      actor,
    );
    for (const fact of facts) {
      const row = await db.get('SELECT context_json FROM pda_handoff_records WHERE handoff_id=? AND fact_id=?', [
        header.id,
        fact.id,
      ]);
      const context = scanContextInputSchema.parse(JSON.parse(String(row!.context_json)));
      await recordFact(db, { planId: handoffPlan, fact, context, actor });
      await recordFact(db, { planId: handoffPlan, fact, context, actor });
    }
    assert.deepEqual(
      (await db.all('SELECT * FROM scan_facts ORDER BY id')).filter((r) => before.some((x) => x.id === r.id)),
      before,
    );
    assert.equal((await handoffDetail(db, header.id)).summary.received, 60);
    await confirmHandoff(db, header.id, actor);
    await confirmHandoff(db, header.id, actor);
    const r = records[0]!;
    const replay = {
      planId: handoffPlan,
      rawPayload: r.payload,
      payloadSha: hash(r.payload),
      localState: 'pending' as const,
    };
    await registerRecords(db, header.id, [replay]);
    await assert.rejects(
      registerRecords(db, header.id, [
        { ...replay, context: { outboundLineId: 'other', sourceSpec: null, resolvedAt: null } },
      ]),
      /不可覆盖/,
    );
    assert.equal((await handoffDetail(db, header.id)).summary.registered, 60);
    console.log('B1C2_HANDOFF sealed_replay=accepted changed_context=refused registered=60');
    assert.equal((await publicationGate(db, true)).allowed, true);
    await noteLegacyClient(db, `device:${header.deviceId}`);
    assert.equal((await publicationGate(db, true)).allowed, false);
    assert.equal((await handoffOverview(db)).clients.length, 1);
    console.log(
      'B1C2_HANDOFF pending=55 failed=5 lost_response_confirmed=2 manifest=60/60 batch_binding=58/58 received=60/60 duplicates=0 old_protocol_reblocks=true',
    );
  } finally {
    await dispose();
  }
});

test('007 非空交接表拒绝down：历史迁移保护独立于当前读模型', async () => {
  const { db, dispose } = await fixture('007_pda_handoff');
  try {
    const version = await db.get('SELECT content_sha256 FROM catalog_versions WHERE version_id=1');
    // Populate the historical 007 schema independently of the current write service (requires 015).
    const id = randomUUID();
    await db.run(`INSERT INTO pda_handoffs
      (id,device_id,app_version,expected_count,manifest_sha,catalog_version,catalog_sha,created_at)
      VALUES(?,'migration-device','test',0,?,1,?,UTC_TIMESTAMP(3))`, [id, '0'.repeat(64), String(version?.content_sha256)]);
    await db.run(`INSERT INTO catalog_client_activity(client_key,last_seen_at)
      VALUES('device:migration-device',UTC_TIMESTAMP(3))`);
    await db.run(`INSERT INTO pda_handoff_clients VALUES(?,'device:migration-device',0,UTC_TIMESTAMP(3))`, [id]);
    await assert.rejects(migrateDown(db), (error: Error) => {
      console.log('B1C2_DOWN_ACTUAL', error.message);
      return /pda_handoff_clients 含有数据/.test(error.message);
    });
  } finally {
    await dispose();
  }
});
test('B1c2 007空表down/up；清单写入中途失败整批回滚；PDA不能确认交接或出库', async () => {
  const empty = await createTestDatabase('007_pda_handoff');
  try {
    await assertHandoffReady(empty.db);
    await migrateDown(empty.db);
    await assert.rejects(assertHandoffReady(empty.db), /拒绝启动写服务/);
    await migrateUp(empty.db, '007_pda_handoff');
    await assertHandoffReady(empty.db);
    console.log('B1C2_MIGRATION 007 empty_down_up=success');
  } finally {
    await empty.dispose();
  }
  const { db, app, dispose } = await fixture();
  try {
    const { header, records } = await prepareHandoff(db);
    await startHandoff(db, header, actor);
    await assert.rejects(
      registerRecords(
        db,
        header.id,
        records.slice(0, 2).map((r, i) => ({
          planId: handoffPlan,
          rawPayload: r.payload,
          payloadSha: i === 0 ? hash(r.payload) : '0'.repeat(64),
          localState: 'pending',
        })),
      ),
      /摘要不符/,
    );
    assert.equal((await handoffDetail(db, header.id)).summary.registered, 0);
    for (const channel of ['pda', 'miniapp']) {
      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ username: 'owner', password: 'test-only-password', channel });
      for (const endpoint of [
        `/catalog/handoffs/${header.id}/confirm`,
        '/stock/adjustments',
        `/outbound/${handoffPlan}/confirm`,
      ])
        await request(app)
          .post(`/api/v1${endpoint}`)
          .auth(login.body.data.token, { type: 'bearer' })
          .send({})
          .expect(403);
    }
    console.log('B1C2_HANDOFF rollback_registered=0 pda_miniapp_confirm_adjust=403');
  } finally {
    await dispose();
  }
});

test('P23 Wave 4 F-01：handoff 读取时间统一 ISO（lastSeen/confirmedAt/context.resolvedAt），Asia/Shanghai listTime 正确', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const headerId = randomUUID();
    const oldUtc = '2026-12-17 10:00:00.000';
    const isoUtc = '2026-12-17T10:00:00.000Z';
    await db.run(
      `INSERT INTO catalog_client_activity(client_key,legacy_requests,queue_verified,last_seen_at)
       VALUES('device:iso-time',2,0,?)`,
      [oldUtc],
    );
    await db.run(
      `INSERT INTO pda_handoffs(id,device_id,app_version,expected_count,manifest_sha,catalog_version,catalog_sha,created_at,confirmed_at)
       VALUES(?,?,?,?,?,?,?,?,?)`,
      [headerId, 'iso-time-device', 'test', 0, hash('[]'), 1, '0'.repeat(64), oldUtc, oldUtc],
    );
    // 直接读取（旧库/旧数据原始 UTC 文本）→ ISO 输出。
    const detail = await handoffDetail(db, headerId);
    assert.equal(detail.summary.confirmedAt, isoUtc);
    handoffDetailSchema.parse(detail);
    const overview = await handoffOverview(db);
    const device = overview.devices.find((item) => item.id === headerId);
    assert.equal(device?.confirmedAt, isoUtc);
    const client = overview.clients.find((item) => item.clientKey === 'device:iso-time');
    assert.equal(client?.lastSeen, isoUtc);
    handoffOverviewSchema.parse(overview);
    // 后端输出断言：ISO 交给 listTime（Asia/Shanghai）得到 UTC+8；旧无 Z 文本会显示 10:00。
    assert.equal(listTime(client!.lastSeen), '2026-12-17 18:00:00');
    assert.equal(listTime(device!.confirmedAt!), '2026-12-17 18:00:00');
    // context.resolvedAt 契约与 scanContextInputSchema 同口径（ISO；旧原始文本拒绝）。
    const recordBase = {
      factId: randomUUID(),
      planId: 'p',
      barcode: 'B',
      catalogVersion: 1,
      weightGrams: 100,
      localState: 'pending',
      received: false,
      payloadMatches: false,
    };
    handoffRecordSchema.parse({
      ...recordBase,
      context: { outboundLineId: 'L', sourceSpec: null, resolvedAt: isoUtc },
    });
    assert.throws(() =>
      handoffRecordSchema.parse({
        ...recordBase,
        context: { outboundLineId: 'L', sourceSpec: null, resolvedAt: oldUtc },
      }),
    );
    // HTTP（web 只读；权限/门禁未改）：同一 ISO 输出。
    const web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const httpOverview = await web.get('/api/v1/catalog/handoffs').set('Origin', origin).expect(200);
    const httpClient = httpOverview.body.data.clients.find(
      (item: { clientKey: string }) => item.clientKey === 'device:iso-time',
    );
    const httpDevice = httpOverview.body.data.devices.find((item: { id: string }) => item.id === headerId);
    assert.equal(httpClient.lastSeen, isoUtc);
    assert.equal(httpDevice.confirmedAt, isoUtc);
    const httpDetail = await web
      .get(`/api/v1/catalog/handoffs/${headerId}`)
      .set('Origin', origin)
      .expect(200);
    assert.equal(httpDetail.body.data.summary.confirmedAt, isoUtc);
    // 读取不改写库内原始文本（无写链变化）。
    const raw = await db.get(
      `SELECT a.last_seen_at,h.confirmed_at FROM catalog_client_activity a JOIN pda_handoffs h ON h.id=?
       WHERE a.client_key='device:iso-time'`,
      [headerId],
    );
    assert.equal(String(raw?.last_seen_at), oldUtc);
    assert.equal(String(raw?.confirmed_at), oldUtc);
    console.log('P23_HANDOFF_TIME_ISO_OK', JSON.stringify({ lastSeen: client!.lastSeen, confirmedAt: device!.confirmedAt }));
  } finally {
    await dispose();
  }
});

test('P23 Wave 4 F-01 旧库（未应用 056）handoff 时间同样 ISO 归一', async () => {
  const { db, dispose } = await fixture('055_p53_owner_capability');
  try {
    const oldUtc = '2026-12-18 01:02:03.004';
    await db.run(
      `INSERT INTO catalog_client_activity(client_key,legacy_requests,queue_verified,last_seen_at)
       VALUES('device:iso-old-db',1,0,?)`,
      [oldUtc],
    );
    const overview = await handoffOverview(db);
    const client = overview.clients.find((item) => item.clientKey === 'device:iso-old-db');
    assert.equal(client?.lastSeen, '2026-12-18T01:02:03.004Z');
    assert.equal(listTime(client!.lastSeen), '2026-12-18 09:02:03');
    handoffOverviewSchema.parse(overview);
  } finally {
    await dispose();
  }
});
