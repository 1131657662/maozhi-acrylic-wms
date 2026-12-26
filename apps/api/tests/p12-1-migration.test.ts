import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';

const upSql = readFileSync(new URL('../migrations/059_account_wechat_binding.up.sql', import.meta.url), 'utf8');
const stamp = '2026-12-11 00:00:00.000';

async function insertBinding(
  db: Awaited<ReturnType<typeof fixture>>['db'],
  input: {
    ownerId?: string;
    appid?: string;
    openidHash?: string | null;
    status?: 'active' | 'revoked';
    unboundAt?: string | null;
  } = {},
): Promise<string> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO account_wechat_binding(id,owner_id,appid,openid_hash,status,bound_at,last_login_at,
      unbound_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,NULL,?,?,?)`,
    [
      id,
      input.ownerId ?? 'owner',
      input.appid ?? 'wx-test',
      input.openidHash === undefined ? 'a'.repeat(64) : input.openidHash,
      input.status ?? 'active',
      stamp,
      input.unboundAt === undefined ? (input.status === 'revoked' ? stamp : null) : input.unboundAt,
      stamp,
      stamp,
    ],
  );
  return id;
}

test('P12-1 059 在完整迁移链中：校验和稳定、重复 up 幂等、不触库存/流水/单据结构与数据', async () => {
  const c = await createTestDatabase();
  try {
    const row = await c.db.get("SELECT checksum,state FROM schema_migrations WHERE id='059_account_wechat_binding'");
    assert.equal(row?.state, 'applied');
    const checksum = createHash('sha256').update(upSql.replace(/\r\n/g, '\n')).digest('hex');
    assert.equal(row?.checksum, checksum);
    await migrateUp(c.db);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM schema_migrations WHERE id='059_account_wechat_binding'"))?.n),
      1,
    );
    assert.doesNotMatch(
      upSql,
      /ALTER\s+TABLE\s+(stock|stock_aggregate|stock_buckets|stock_journal|outbound_orders|outbound_lines|inbound_receipts|inbound_lines|owner|sessions|scan_facts)\b/i,
    );
    assert.doesNotMatch(upSql, /\bDELETE\s+FROM\b/i);
    console.log('P12_059_CHAIN checksum=stable up_idempotent=ok inventory_untouched=ok');
  } finally {
    await c.dispose();
  }
});

test('P12-1 059 down/再 up 只影响绑定表：既有库存/流水/单据/账号与会话保持原样', async () => {
  const c = await fixture();
  const fingerprint = async () => ({
    stock: await c.db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await c.db.get(
      `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages,
        COALESCE(SUM(tonnes_delta),0) AS tonnes FROM stock_journal`,
    ),
    outbound: await c.db.get('SELECT COUNT(*) AS rows_ FROM outbound_orders'),
    inbound: await c.db.get('SELECT COUNT(*) AS rows_ FROM inbound_receipts'),
    owners: await c.db.all('SELECT username,role,disabled_at,auth_epoch FROM owner ORDER BY username'),
    sessions: await c.db.get('SELECT COUNT(*) AS rows_ FROM sessions'),
  });
  try {
    const before = await fingerprint();
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(c.db); // 060 P19 通用显示方案（空表、无重量来源）
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'account_wechat_binding'"), undefined);
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='058_master_config'"));
    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'account_wechat_binding'"));
    assert.deepEqual(await fingerprint(), before);
    console.log('P12_059_DOWN_UP down=ok reup=ok business_fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});

test('P12-1 059 down 守卫：存在 active 或 revoked 绑定行都拒绝删除绑定证据', async () => {
  const c = await fixture();
  try {
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(c.db); // 060 P19 通用显示方案（空表、无重量来源）
    await insertBinding(c.db);
    await assert.rejects(migrateDown(c.db), /account_wechat_binding 含有数据/);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'account_wechat_binding'"));
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='059_account_wechat_binding'"))?.state,
      'applied',
    );
    await c.db.run(
      `UPDATE account_wechat_binding SET status='revoked',openid_hash=NULL,unbound_at=UTC_TIMESTAMP(3)`,
    );
    await assert.rejects(migrateDown(c.db), /account_wechat_binding 含有数据/);
    console.log('P12_059_DOWN_GUARD active=blocked revoked=blocked evidence=kept');
  } finally {
    await c.dispose();
  }
});

test('P12-1 059 表结构：active/revoked 状态约束、owner+appid 唯一、appid+openid_hash 唯一、owner 外键', async () => {
  const c = await fixture();
  try {
    await c.db.run("INSERT INTO owner(username,password_hash) VALUES('p12-other','x')");
    await insertBinding(c.db);
    await assert.rejects(
      insertBinding(c.db, { ownerId: 'p12-other' }),
      /Duplicate entry/i,
      '一个 OpenID 只能绑一个账号',
    );
    await assert.rejects(
      insertBinding(c.db, { openidHash: 'b'.repeat(64) }),
      /Duplicate entry/i,
      '一个账号同一 appid 只有一行',
    );
    await assert.rejects(
      insertBinding(c.db, { ownerId: 'p12-other', openidHash: null }),
      /check constraint/i,
      'active 必须有 openid_hash 且 unbound_at 为空',
    );
    await assert.rejects(
      insertBinding(c.db, { ownerId: 'p12-other', openidHash: 'c'.repeat(64), status: 'revoked' }),
      /check constraint/i,
      'revoked 不得保留 openid_hash',
    );
    await assert.rejects(
      insertBinding(c.db, { ownerId: 'p12-other', openidHash: null, status: 'revoked', unboundAt: null }),
      /check constraint/i,
      'revoked 必须有 unbound_at',
    );
    await insertBinding(c.db, { ownerId: 'p12-other', openidHash: null, status: 'revoked' });
    await assert.rejects(
      insertBinding(c.db, {
        ownerId: 'p12-missing',
        appid: 'wx-other',
        openidHash: 'd'.repeat(64),
      }),
      /foreign key/i,
    );
    const active = await c.db.get("SELECT status,openid_hash,unbound_at FROM account_wechat_binding WHERE owner_id='owner'");
    assert.equal(active?.status, 'active');
    assert.equal(active?.openid_hash, 'a'.repeat(64));
    assert.equal(active?.unbound_at, null);
    const revoked = await c.db.get(
      "SELECT openid_hash,unbound_at FROM account_wechat_binding WHERE owner_id='p12-other'",
    );
    assert.equal(revoked?.openid_hash, null);
    assert.notEqual(revoked?.unbound_at, null);
    console.log('P12_059_SCHEMA state_checks=ok owner_appid_uq=ok appid_hash_uq=ok fk=ok');
  } finally {
    await c.dispose();
  }
});

test('P12-1 059 up 预检：表已存在但无迁移记录时拒绝覆盖', async () => {
  const c = await createTestDatabase('058_master_config');
  try {
    assert.equal(await c.db.get("SHOW TABLES LIKE 'account_wechat_binding'"), undefined);
    await c.db.run('CREATE TABLE account_wechat_binding (id CHAR(36) PRIMARY KEY) ENGINE=InnoDB');
    await assert.rejects(migrateUp(c.db), /account_wechat_binding 已存在/);
    assert.equal(
      await c.db.get("SELECT id FROM schema_migrations WHERE id='059_account_wechat_binding'"),
      undefined,
    );
    console.log('P12_059_UP_PREFLIGHT existing_table=refused migration_not_recorded=ok');
  } finally {
    await c.dispose();
  }
});
