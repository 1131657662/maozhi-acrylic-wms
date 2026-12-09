import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { batchPreviewResponseSchema } from '@wms/contracts';
import { numberingFixture, newReceipt, origin } from './numbering-fixture.ts';
import { businessTableFingerprints, prepared } from './lifecycle-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { lifecyclePreview } from '../src/features/document-lifecycle/preview.ts';
import { actor } from './fixture.ts';

test('P8-L batch-preview 一次返回逐单资格/数量/原业务日/原因，且只读', async () => {
  const context = await numberingFixture();
  try {
    const first = await prepared(context.db, 'inbound');
    const pending = await createInbound(context.db, newReceipt(), randomUUID(), actor);
    const before = await businessTableFingerprints(context.db);
    const response = await context.web
      .post('/api/v1/web/lifecycle/batch-preview')
      .set('Origin', origin)
      .send({ kind: 'inbound', ids: [first.id, pending.id, 'missing-doc'] })
      .expect(200);
    const data = batchPreviewResponseSchema.parse(response.body.data);
    assert.equal(data.kind, 'inbound');
    assert.equal(data.total, 3);
    const confirmed = data.items[0]!;
    assert.equal(confirmed.allowed, true);
    assert.match(confirmed.token, /^[a-f0-9]{64}$/);
    assert.equal(confirmed.status, 'confirmed');
    assert.equal(confirmed.packages, 1);
    assert.equal(confirmed.weightGrams, 302500);
    assert.deepEqual(confirmed.blockers, []);
    const single = await lifecyclePreview(context.db, first);
    assert.equal(confirmed.token, single.token);
    assert.deepEqual(confirmed.originalEffectiveDates, single.originalEffectiveDates);
    const pendingItem = data.items[1]!;
    assert.equal(pendingItem.id, pending.id);
    assert.equal(pendingItem.status, 'pending');
    assert.equal(pendingItem.allowed, false);
    assert.ok(pendingItem.blockers.some((blocker) => blocker.code === 'INVALID_TRANSITION'));
    const missing = data.items[2]!;
    assert.equal(missing.id, 'missing-doc');
    assert.equal(missing.number, '未知单据');
    assert.equal(missing.status, null);
    assert.equal(missing.allowed, false);
    assert.equal(missing.token, '');
    assert.equal(missing.blockers[0]?.code, 'NOT_FOUND');
    assert.match(missing.blockers[0]?.message ?? '', /不存在/);
    assert.deepEqual(await businessTableFingerprints(context.db), before);

    const duplicates = batchPreviewResponseSchema.parse(
      (
        await context.web
          .post('/api/v1/web/lifecycle/batch-preview')
          .set('Origin', origin)
          .send({ kind: 'inbound', ids: [first.id, first.id] })
          .expect(200)
      ).body.data,
    );
    assert.equal(duplicates.total, 1);
    assert.equal(duplicates.items[0]?.id, first.id);
    console.log('P8L_BATCH_PREVIEW items=3 allowed=1 blocked=2 duplicate_ids=1 zero_writes=true');
  } finally {
    await context.dispose();
  }
});

test('P8-L batch-preview 支持出库、1–50 边界与 admin-only', async () => {
  const context = await numberingFixture();
  try {
    const outbound = await prepared(context.db, 'outbound');
    const preview = batchPreviewResponseSchema.parse(
      (
        await context.web
          .post('/api/v1/web/lifecycle/batch-preview')
          .set('Origin', origin)
          .send({ kind: 'outbound', ids: [outbound.id] })
          .expect(200)
      ).body.data,
    );
    assert.equal(preview.total, 1);
    assert.equal(preview.items[0]?.allowed, true);
    assert.ok((preview.items[0]?.packages ?? 0) > 0);
    assert.ok((preview.items[0]?.weightGrams ?? 0) > 0);

    for (const ids of [[], Array.from({ length: 51 }, (_, index) => `missing-${index}`), ['bad id!']])
      await context.web
        .post('/api/v1/web/lifecycle/batch-preview')
        .set('Origin', origin)
        .send({ kind: 'inbound', ids })
        .expect(422);
    const fifty = batchPreviewResponseSchema.parse(
      (
        await context.web
          .post('/api/v1/web/lifecycle/batch-preview')
          .set('Origin', origin)
          .send({ kind: 'inbound', ids: Array.from({ length: 50 }, (_, index) => `missing-${index}`) })
          .expect(200)
      ).body.data,
    );
    assert.equal(fifty.total, 50);

    await context.web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'p8op', displayName: 'P8 仓管员', password: 'Operator12345', role: 'operator' })
      .expect(200);
    await context.web.post('/api/v1/auth/logout').expect(200);
    await context.web
      .post('/api/v1/auth/login')
      .send({ username: 'p8op', password: 'Operator12345', channel: 'web' })
      .expect(200);
    await context.web
      .post('/api/v1/web/lifecycle/batch-preview')
      .set('Origin', origin)
      .send({ kind: 'inbound', ids: [outbound.id] })
      .expect(403);
    console.log('P8L_BATCH_PREVIEW outbound=1 limits=1/50/51 invalid=422 operator=403');
  } finally {
    await context.dispose();
  }
});
