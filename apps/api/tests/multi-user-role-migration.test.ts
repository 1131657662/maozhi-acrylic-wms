import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';

test('041 up 回填存量 admin、ENUM 拒绝非法角色、down 在有 operator/停用数据时拒绝', async () => {
  const c = await createTestDatabase('040_accounting_periods');
  try {
    await c.db.run("INSERT INTO owner(username,password_hash) VALUES('owner','hash-owner')");
    await c.db.run("INSERT INTO owner(username,password_hash) VALUES('legacy','hash-legacy')");
    assert.equal((await c.db.all("SHOW COLUMNS FROM owner LIKE 'role'")).length, 0);
    assert.equal((await c.db.all("SHOW COLUMNS FROM owner LIKE 'disabled_at'")).length, 0);

    await migrateUp(c.db, '041_owner_roles');
    const columns = await c.db.all('SELECT username,role,disabled_at FROM owner ORDER BY username');
    assert.deepEqual(
      columns.map((row) => ({ username: row.username, role: row.role, disabled: row.disabled_at == null })),
      [
        { username: 'legacy', role: 'admin', disabled: true },
        { username: 'owner', role: 'admin', disabled: true },
      ],
    );
    // 角色枚举约束：不存在第三种角色。
    await assert.rejects(c.db.run("UPDATE owner SET role='root' WHERE username='owner'"), /role/);

    // 有仓管员角色时拒绝回退，角色列与迁移记录都保留。
    await c.db.run("UPDATE owner SET role='operator' WHERE username='legacy'");
    await assert.rejects(migrateDown(c.db), /拒绝回退：已存在仓管员账号角色/);
    assert.equal((await c.db.all("SHOW COLUMNS FROM owner LIKE 'role'")).length, 1);
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='041_owner_roles'"))?.state,
      'applied',
    );

    // 有停用账号时同样拒绝回退。
    await c.db.run("UPDATE owner SET role='admin',disabled_at=UTC_TIMESTAMP(3) WHERE username='legacy'");
    await assert.rejects(migrateDown(c.db), /拒绝回退：已存在停用账号/);
    assert.equal((await c.db.all("SHOW COLUMNS FROM owner LIKE 'disabled_at'")).length, 1);

    // 全部账号恢复为启用管理员后才允许回退：回退只删两列，不删账号行。
    await c.db.run('UPDATE owner SET disabled_at=NULL');
    const before = await c.db.all('SELECT username,password_hash FROM owner ORDER BY username');
    await migrateDown(c.db).catch((error: unknown) => {
      // 041 回退完成后运行器继续回退更早迁移，可能被更早的数据守卫拦下；这不影响 041 的验证。
      assert.match(String(error), /拒绝回退/);
    });
    assert.equal((await c.db.all("SHOW COLUMNS FROM owner LIKE 'role'")).length, 0);
    assert.equal((await c.db.all("SHOW COLUMNS FROM owner LIKE 'disabled_at'")).length, 0);
    assert.equal(await c.db.get("SELECT id FROM schema_migrations WHERE id='041_owner_roles'"), undefined);
    assert.deepEqual(await c.db.all('SELECT username,password_hash FROM owner ORDER BY username'), before);
    console.log('041_MIGRATION backfill=admin enum=checked operator_down=refused disabled_down=refused down=kept_accounts');
  } finally {
    await c.dispose();
  }
});

test('041 空库 down/up 结构一致，up 守卫拒绝列已存在的半迁移状态', async () => {
  const c = await createTestDatabase('040_accounting_periods');
  try {
    // 保留一条账号行，001 的 down 守卫会拒绝删表，便于在同一库上验证 down/up 结构一致。
    await c.db.run("INSERT INTO owner(username,password_hash) VALUES('owner','hash-owner')");
    await migrateUp(c.db, '041_owner_roles');
    const structure = await c.db.get('SHOW CREATE TABLE owner');
    await migrateDown(c.db).catch((error: unknown) => {
      // 041 回退完成后运行器继续回退更早迁移，会在 001「owner 含有数据」处停下；这不影响 041 的验证。
      assert.match(String(error), /拒绝回退/);
    });
    assert.equal((await c.db.all("SHOW COLUMNS FROM owner LIKE 'role'")).length, 0);
    await migrateUp(c.db);
    assert.deepEqual(await c.db.get('SHOW CREATE TABLE owner'), structure);
    // 列已存在但迁移记录缺失时，up 守卫拒绝重复迁移（模拟手工半迁移后的重跑）。
    await c.db.run("DELETE FROM schema_migrations WHERE id='041_owner_roles'");
    await assert.rejects(migrateUp(c.db, '041_owner_roles'), /拒绝迁移 041：owner 角色列已存在/);
    console.log('041_MIGRATION empty_down_up_structure=equal up_guard=refused');
  } finally {
    await c.dispose();
  }
});
