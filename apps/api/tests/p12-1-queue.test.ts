import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, fact } from './fixture.ts';
import { recordFact } from '../src/features/scan/service.ts';

const ownerActor = { username: 'owner', traceId: 'p12-queue-owner' };
const otherActor = { username: 'wh1', traceId: 'p12-queue-other' };

test('P12-1 队列账号归属：同账号重传幂等；异账号同 UUID 409 零写入；不提供改归属', async () => {
  const c = await fixture();
  try {
    await c.db.run("INSERT INTO owner(username,password_hash,role) VALUES('wh1','unused','operator')");
    const command = { planId: 'DEMO-001', fact: fact(), actor: ownerActor };
    await recordFact(c.db, command);
    const before = await c.db.get(
      "SELECT COUNT(*) AS n,MAX(recorded_by) AS recordedBy FROM scan_facts WHERE plan_id='DEMO-001'",
    );
    assert.equal(Number(before?.n), 1);
    assert.equal(before?.recordedBy, 'owner');
    const original = await c.db.get('SELECT * FROM scan_facts WHERE id=?', [command.fact.id]);

    // 原账号同 UUID 同正文：幂等返回，不新建、不改正文、不改归属。
    await recordFact(c.db, command);
    const afterRetry = await c.db.get('SELECT * FROM scan_facts WHERE id=?', [command.fact.id]);
    assert.deepEqual(afterRetry, original);

    // 其他账号同 UUID：明确 409，零写入；旧队列保留原归属。
    await assert.rejects(recordFact(c.db, { ...command, actor: otherActor }), (error: unknown) => {
      const candidate = error as { code?: string; status?: number };
      assert.equal(candidate.code, 'SCAN_FACT_OWNER_MISMATCH');
      assert.equal(candidate.status, 409);
      return true;
    });
    const afterConflict = await c.db.get('SELECT * FROM scan_facts WHERE id=?', [command.fact.id]);
    assert.deepEqual(afterConflict, original);
    assert.equal(
      Number(
        (await c.db.get("SELECT COUNT(*) AS n FROM scan_facts WHERE plan_id='DEMO-001'"))?.n,
      ),
      1,
    );
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM scan_facts WHERE recorded_by='wh1'"))?.n),
      0,
    );
    console.log('P12_1_QUEUE same_actor_idempotent=ok other_actor=409 zero_write=ok no_reassign_api=ok');
  } finally {
    await c.dispose();
  }
});
