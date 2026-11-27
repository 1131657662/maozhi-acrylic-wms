import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RESTORE } from '@wms/contracts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { installProbe, measurement, probe } from '../../../scripts/b6b/probe.ts';
import { sqlIdentifier, tableFingerprint } from '../src/features/maintenance/baseline-tables.ts';
import type { Database } from '../src/db/mysql.ts';

const PAGE = RESTORE.fingerprintPage;
type Fixture = Awaited<ReturnType<typeof createTestDatabase>>;

interface Reference {
  rows: number;
  content: string;
}

// 测试内的旧读法副本：与改前的 LIMIT ? OFFSET ? 分页逐字节对照。
async function offsetReference(db: Database, name: string, primary: string[]): Promise<Reference> {
  const hash = createHash('sha256');
  let rows = 0;
  while (true) {
    const page = await db.all(
      `SELECT * FROM ${sqlIdentifier(name)} ORDER BY ${primary.map(sqlIdentifier).join(',')} LIMIT ? OFFSET ?`,
      [PAGE, rows],
    );
    for (const row of page) hash.update(JSON.stringify(row) + '\n');
    rows += page.length;
    if (page.length < PAGE) break;
  }
  return { rows, content: hash.digest('hex') };
}

// 独立参照：不分页全表读取，避免新旧分页实现共享同一错误。
async function fullScanReference(db: Database, name: string, primary: string[]): Promise<Reference> {
  const rows = await db.all(
    `SELECT * FROM ${sqlIdentifier(name)} ORDER BY ${primary.map(sqlIdentifier).join(',')}`,
  );
  const hash = createHash('sha256');
  for (const row of rows) hash.update(JSON.stringify(row) + '\n');
  return { rows: rows.length, content: hash.digest('hex') };
}

async function expectParity(db: Database, name: string, primary: string[]): Promise<void> {
  const actual = await tableFingerprint(db, name);
  const offset = await offsetReference(db, name, primary);
  const full = await fullScanReference(db, name, primary);
  assert.equal(actual.rows, offset.rows, `${name} 行数应与旧 OFFSET 分页一致`);
  assert.equal(actual.content, offset.content, `${name} 内容哈希应与旧 OFFSET 分页逐字节一致`);
  assert.equal(actual.content, full.content, `${name} 内容哈希应与全表扫描一致`);
}

async function insertMany(
  db: Database,
  table: string,
  columns: string[],
  rows: (string | number | null)[][],
): Promise<void> {
  for (let index = 0; index < rows.length; index += 100) {
    const chunk = rows.slice(index, index + 100);
    const placeholder = `(${columns.map(() => '?').join(',')})`;
    await db.run(
      `INSERT INTO ${sqlIdentifier(table)} (${columns.map(sqlIdentifier).join(',')}) VALUES ${chunk.map(() => placeholder).join(',')}`,
      chunk.flat(),
    );
  }
}

async function createFixtures(db: Database): Promise<void> {
  await db.run('CREATE TABLE f10_empty (id INT NOT NULL PRIMARY KEY, note VARCHAR(64) NULL)');
  await db.run('CREATE TABLE f10_single (id INT NOT NULL PRIMARY KEY, note VARCHAR(64) NULL)');
  await db.run('CREATE TABLE f10_exact (id INT NOT NULL PRIMARY KEY, note VARCHAR(64) NULL)');
  await db.run(
    'CREATE TABLE f10_multi (id INT NOT NULL PRIMARY KEY, note VARCHAR(64) NULL, amount DECIMAL(12,4) NULL)',
  );
  await db.run(
    'CREATE TABLE f10_text (id INT NOT NULL PRIMARY KEY, label VARCHAR(255) NULL, note TEXT NULL, amount DECIMAL(12,4) NULL, at DATETIME(3) NULL, flag TINYINT NULL)',
  );
  await db.run(
    'CREATE TABLE f10_composite (tenant VARCHAR(20) NOT NULL, code VARCHAR(20) NOT NULL, note TEXT NULL, amount DECIMAL(12,4) NULL, PRIMARY KEY (tenant, code))',
  );
  await db.run('CREATE TABLE f10_string_pk (code VARCHAR(30) NOT NULL PRIMARY KEY, note VARCHAR(64) NULL)');
  await db.run(
    'CREATE VIEW f10_view AS SELECT id,label,note FROM f10_text UNION ALL SELECT id,label,note FROM f10_text',
  );

  await insertMany(db, 'f10_single', ['id', 'note'], [
    [1, '单页'],
    [2, null],
    [3, 'last'],
  ]);
  await insertMany(
    db,
    'f10_exact',
    ['id', 'note'],
    Array.from({ length: PAGE }, (_, index) => [index + 1, index % 3 === 0 ? null : `整页 ${index + 1}`]),
  );
  await insertMany(
    db,
    'f10_multi',
    ['id', 'note', 'amount'],
    Array.from({ length: 1203 }, (_, index) => [
      index + 1,
      index % 5 === 0 ? null : `多页 ${index + 1}`,
      index % 7 === 0 ? null : ((index + 1) / 100).toFixed(4),
    ]),
  );
  await insertMany(db, 'f10_text', ['id', 'label', 'note', 'amount', 'at', 'flag'], [
    [1, '中文名称', '长文本'.repeat(500), '1234.5678', '2026-01-02 03:04:05.678', 1],
    [2, 'emoji😀腈纶', null, null, null, null],
    [3, '', '', '0.0000', '2026-11-27 00:00:00.000', 0],
    [4, '长'.repeat(255), 'line1\nline2\tend', '-0.0001', '1970-01-01 00:00:01.000', -1],
    [5, 'Ω≈ç√∫˜µ≤≥÷', '包含单引号\'和反斜杠\\以及双引号"', '99999999.9999', null, 127],
    [6, null, '尾随空格   ', '00000000.0001', '9999-12-31 23:59:59.999', -128],
  ]);
  await insertMany(
    db,
    'f10_composite',
    ['tenant', 'code', 'note', 'amount'],
    Array.from({ length: 1203 }, (_, index) => {
      const tenant = ['A', 'a', '甲', 'Ω'][index % 4]!;
      const code = `k${String(Math.floor(index / 4)).padStart(4, '0')}`;
      return [tenant, code, index % 6 === 0 ? null : `复合 ${index + 1}`, ((index + 1) / 10).toFixed(4)];
    }),
  );
  await insertMany(
    db,
    'f10_string_pk',
    ['code', 'note'],
    [
      ['A', '大写'],
      ['a', '小写'],
      ['甲', '中文'],
      ['乙', null],
      ['zz', '末位'],
      ...Array.from({ length: 600 }, (_, index) => [`c${String(index).padStart(4, '0')}`, `串 ${index}`]),
    ],
  );
}

describe('F10 基线指纹键集分页', () => {
  let c: Fixture;
  before(async () => {
    c = await createTestDatabase();
    await createFixtures(c.db);
  });
  after(async () => {
    await c.dispose();
  });

  it('空表与单页内容指纹一致', async () => {
    await expectParity(c.db, 'f10_empty', ['id']);
    await expectParity(c.db, 'f10_single', ['id']);
  });

  it('整页边界与多页非整页内容指纹一致', async () => {
    await expectParity(c.db, 'f10_exact', ['id']);
    await expectParity(c.db, 'f10_multi', ['id']);
  });

  it('中文、长文本、emoji、NULL 与特殊字符内容指纹一致', async () => {
    await expectParity(c.db, 'f10_text', ['id']);
  });

  it('复合主键内容指纹一致', async () => {
    await expectParity(c.db, 'f10_composite', ['tenant', 'code']);
  });

  it('字符串主键的大小写与中文内容指纹一致', async () => {
    await expectParity(c.db, 'f10_string_pk', ['code']);
  });

  it('视图无主键保留 OFFSET 兜底且内容指纹一致', async () => {
    await expectParity(c.db, 'f10_view', ['id', 'label', 'note']);
    const restore = installProbe();
    try {
      const sample = measurement();
      await probe.run(sample, () => tableFingerprint(c.db, 'f10_view'));
      const content = sample.queries.filter((query) => /^SELECT \* FROM `f10_view`/.test(query.sql));
      assert.ok(content.length > 0, '应读到视图内容查询');
      assert.ok(
        content.every((query) => /\bOFFSET\b/i.test(query.sql)),
        '视图无唯一非空主键，应保留原 OFFSET 读法',
      );
    } finally {
      restore();
    }
  });

  it('主键表不再使用 OFFSET 且每页读取不超过 500 行', async () => {
    const restore = installProbe();
    try {
      const sample = measurement();
      await probe.run(sample, () => tableFingerprint(c.db, 'f10_multi'));
      const content = sample.queries.filter((query) => /^SELECT \* FROM `f10_multi`/.test(query.sql));
      assert.equal(content.length, Math.ceil(1203 / PAGE), '内容查询次数应按 500 行分页');
      assert.ok(
        content.every((query) => !/\bOFFSET\b/i.test(query.sql)),
        `主键表不应再出现 OFFSET：${content.map((query) => query.sql).join(' | ')}`,
      );
      assert.ok(
        content.slice(1).every((query) => /\bWHERE\b/.test(query.sql) && />/.test(query.sql)),
        '后续页应使用主键键集条件',
      );
      assert.ok(
        content.every((query) => query.rows <= PAGE),
        '每页读取行数不应超过分页大小',
      );
    } finally {
      restore();
    }
  });
});
