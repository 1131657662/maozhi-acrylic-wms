import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ANALYSIS, shanghaiToday } from '@wms/contracts';
import { numberingFixture, newReceipt } from './numbering-fixture.ts';
import { actor } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { analysis, clearAnalysisCache } from '../src/features/analysis/cache.ts';
import { readAnalysis } from '../src/features/analysis/read.ts';
import type { Database } from '../src/db/mysql.ts';
import { p52Ready, stockReadTable } from '../src/db/schema-support.ts';

test('analysis coalesces and clones, keys by range/basis, expires and invalidates after writes', async (t) => {
  const c = await numberingFixture(),
    query = { fromDay: shanghaiToday(), toDay: shanghaiToday(), basis: 'posted' as const };
  try {
    const spy = t.mock.method(c.db, 'readSnapshot');
    const [a, b] = await Promise.all([analysis(c.db, query), analysis(c.db, query)]);
    assert.equal(spy.mock.callCount(), 1);
    a.heatmap.data!.days[0]!.throughputGrams = 123;
    assert.equal(b.heatmap.data!.days[0]!.throughputGrams, null);
    await analysis(c.db, { ...query, basis: 'restated' });
    await analysis(c.db, { ...query, fromDay: query.fromDay.slice(0, 7) + '-01' });
    assert.equal(spy.mock.callCount(), query.fromDay.endsWith('-01') ? 2 : 3);
    const receipt = await createInbound(c.db, newReceipt(), randomUUID(), actor);
    await confirmInbound(c.db, receipt.id, randomUUID(), actor);
    assert.equal((await analysis(c.db, query)).comparison.data!.current.inboundGrams, 302500);
    const calls = spy.mock.callCount(),
      now = Date.now();
    const time = t.mock.method(Date, 'now', () => now + ANALYSIS.ttlMs + 1);
    await analysis(c.db, query);
    assert.equal(spy.mock.callCount(), calls + 1);
    time.mock.restore();
    clearAnalysisCache(c.db);
    const original = c.db.readSnapshot.bind(c.db);
    const race = t.mock.method(c.db, 'readSnapshot', async <T>(read: (db: Database) => Promise<T>) => {
      const data = await original(read);
      c.db.readCacheClock.version++;
      return data;
    });
    await analysis(c.db, query);
    await analysis(c.db, query);
    assert.equal(race.mock.callCount(), 2);
  } finally {
    await c.dispose();
  }
});

test('analysis executes a fixed number of batch reads in one snapshot', async () => {
  const c = await numberingFixture(),
    query = { fromDay: shanghaiToday(), toDay: shanghaiToday(), basis: 'posted' as const };
  try {
    // 051/054 的表名/能力探测按 readCacheClock.version 缓存；预热到快照外，快照内只统计业务查询。
    // R1 SR01/F09：在既有 12 条业务查询之外，readAnalysis 经 reportSnapshot 冻结趟级有效日证据，
    // 必须新增 1 条 tripDateEvidence 业务查询（54 迁移的 5 个 SHOW TABLES 属于预热后的缓存探针，不计业务读取）。
    await stockReadTable(c.db);
    await p52Ready(c.db);
    const sql: string[] = [];
    await c.db.readSnapshot(async (tx) => {
      const all = tx.all.bind(tx);
      tx.all = async (query, values) => {
        sql.push(query);
        return all(query, values);
      };
      await readAnalysis(tx, query);
    });
    // P3-3b2b-2：新增层/桶结构探测（SHOW）与桶余额锚点各一次常数查询（并行投影会各自探测一次层列）；
    // R1 SR01/F09 追加 1 条趟级有效日证据查询 → 12 + 1 = 13。
    assert.equal(sql.length, 13);
    assert.equal(
      sql.filter((statement) => statement.includes('outbound_trip_date_corrections') && statement.includes('AS tripId')).length,
      1,
      'R1 SR01/F09：快照内必须且只多出 1 条 tripDateEvidence 查询',
    );
    assert.ok(!sql.some((statement) => /FROM (inbound_lines|outbound_lines)\b/.test(statement)));
  } finally {
    await c.dispose();
  }
});

test('analysis waits for independent reads before rolling back a failed snapshot', async (t) => {
  const c = await numberingFixture();
  let movementFinished = false,
    rollbackAfterReads = false;
  try {
    await assert.rejects(
      c.db.readSnapshot(async (tx) => {
        const all = tx.all.bind(tx),
          run = tx.run.bind(tx);
        t.mock.method(tx, 'all', async (sql: string, values?: Parameters<Database['all']>[1]) => {
          if (sql.includes('s.packages_delta,s.tonnes_delta,s.source_row_json')) throw new Error('projection failure');
          const rows = await all(sql, values);
          if (sql.includes('history AS')) movementFinished = true;
          return rows;
        });
        t.mock.method(tx, 'run', async (sql: string, values?: Parameters<Database['run']>[1]) => {
          if (sql === 'ROLLBACK') rollbackAfterReads = movementFinished;
          return run(sql, values);
        });
        return readAnalysis(tx, { fromDay: shanghaiToday(), toDay: shanghaiToday(), basis: 'posted' });
      }),
      /projection failure/,
    );
    assert.ok(rollbackAfterReads);
  } finally {
    await c.dispose();
  }
});
