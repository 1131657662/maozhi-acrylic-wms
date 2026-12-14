import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { publicStocktakeListSchema, stocktakeQuerySchema } from '@wms/contracts';
import type { Database } from '../src/db/mysql.ts';
import { fixture, actor } from './fixture.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { saveReading } from '../src/features/stocktake/save-reading.ts';
import { voidStocktake } from '../src/features/stocktake/void.ts';
import { getStocktake, listStocktakes } from '../src/features/stocktake/read-model.ts';
import { publicStocktakeList } from '../src/features/stocktake/public-read.ts';

/**
 * 只读降级夹具：按语句命中注入单点失败，验证「总数未知/摘要失败」契约。
 * 其余语句仍走真实连接，页面行与整单统计保持可读。
 */
function failingDatabase(db: Database, fail: (method: 'get' | 'all', sql: string) => boolean): Database {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'get' || prop === 'all') {
        const method = prop;
        return async (sql: string, values: readonly unknown[] = []) => {
          if (fail(method, sql)) throw new Error('P17 injected read failure');
          return method === 'get' ? target.get(sql, values as never) : target.all(sql, values as never);
        };
      }
      const value = Reflect.get(target, prop, target) as unknown;
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  }) as Database;
}

test('P17-S1 盘点列表：进行中摘要不受筛选影响、计数失败不猜总数、作废摘要只读可得', async () => {
  const { db, dispose } = await fixture();
  try {
    const take = await createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor);
    // 筛选「已完成」不隐藏仍在进行的仓库。
    const filtered = await publicStocktakeList(db, stocktakeQuerySchema.parse({ status: 'completed' }));
    assert.equal(filtered.items.length, 0);
    assert.equal(filtered.total, 0);
    assert.equal(filtered.countStatus, 'ok');
    assert.equal(filtered.inProgressSummary.status, 'ok');
    assert.equal(filtered.inProgressSummary.items.length, 1);
    const item = filtered.inProgressSummary.items[0]!;
    assert.equal(item.id, take.id);
    assert.equal(item.number, take.number);
    assert.equal(item.warehouseName, take.warehouseName);
    assert.equal(item.inventoryLayer, 'aggregate');
    assert.equal(item.mode, 'open');
    assert.equal(item.lineCount, 1);
    assert.equal(item.recordedCount, 0);
    assert.equal(item.unrecordedCount, 1);
    assert.equal(item.changedCount, 0);
    assert.equal(item.overdue, false);
    assert.ok(item.pausedHours >= 0 && item.pausedHours < 1);

    // >24h 警示取服务端时点与开始时间。
    await db.run('UPDATE stocktakes SET snapshot_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 25 HOUR) WHERE id=?', [
      take.id,
    ]);
    const aged = await publicStocktakeList(db, stocktakeQuerySchema.parse({ status: 'completed' }));
    assert.equal(aged.inProgressSummary.items[0]!.overdue, true);
    assert.ok(aged.inProgressSummary.items[0]!.pausedHours >= 24.9);

    await saveReading(db, {
      id: take.id,
      productCode: 'ACR-032',
      input: { expectedRevision: 0, actual: { packages: 5, weightGrams: 1523100 } },
      key: randomUUID(),
      actor,
    });
    const recorded = await publicStocktakeList(db, stocktakeQuerySchema.parse({}));
    assert.deepEqual(
      [
        recorded.inProgressSummary.items[0]!.recordedCount,
        recorded.inProgressSummary.items[0]!.unrecordedCount,
        recorded.inProgressSummary.items[0]!.changedCount,
      ],
      [1, 0, 1],
    );

    // 终态只读作废摘要：原因/时间/人从作废审计读取，不改库存。
    await voidStocktake(db, {
      id: take.id,
      input: { expectedRevision: 1, reason: 'P17 摘要核对' },
      key: randomUUID(),
      actor,
    });
    const voidedHeader = await getStocktake(db, take.id);
    assert.equal(voidedHeader.status, 'voided');
    assert.equal(voidedHeader.voidedBy, 'owner');
    assert.equal(voidedHeader.closeReason, 'P17 摘要核对');
    assert.ok(voidedHeader.closedAt);
    assert.equal(voidedHeader.unrecordedCount, 0);
    const voidedList = publicStocktakeListSchema.parse(
      await publicStocktakeList(db, stocktakeQuerySchema.parse({ status: 'voided' })),
    );
    assert.equal(voidedList.total, 1);
    assert.equal(voidedList.inProgressSummary.items.length, 0);
    const row = voidedList.items[0]!;
    if (row.visibility !== 'visible') assert.fail('终态盘点应为可见');
    assert.equal(row.voidedBy, 'owner');
    assert.equal(row.closeReason, 'P17 摘要核对');

    const next = await createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor);
    // 列表筛选补库存层/状态。
    const counting = await listStocktakes(db, stocktakeQuerySchema.parse({ status: 'counting' }));
    assert.equal(counting.total, 1);
    assert.equal(counting.items[0]!.id, next.id);
    assert.equal((await listStocktakes(db, stocktakeQuerySchema.parse({ inventoryLayer: 'aggregate' }))).total, 2);
    assert.equal((await listStocktakes(db, stocktakeQuerySchema.parse({ inventoryLayer: 'bucket' }))).total, 0);

    // 计数失败：省略 total、标记 unavailable，本页仍返回。
    const countBroken = failingDatabase(
      db,
      (method, sql) => method === 'get' && /^SELECT COUNT\(\*\) AS n FROM stocktakes t\b/.test(sql),
    );
    const countFailed = await listStocktakes(countBroken, stocktakeQuerySchema.parse({}));
    assert.equal(countFailed.countStatus, 'unavailable');
    assert.equal('total' in countFailed, false, '不得用本页行数伪装总数');
    assert.equal(countFailed.items.length, 2);
    assert.equal(countFailed.inProgressSummary.status, 'ok');
    assert.equal(countFailed.inProgressSummary.items.length, 1);

    // 摘要失败不阻断列表。
    const summaryBroken = failingDatabase(db, (method, sql) => method === 'all' && /t\.status='counting'/.test(sql));
    const summaryFailed = await listStocktakes(summaryBroken, stocktakeQuerySchema.parse({}));
    assert.equal(summaryFailed.countStatus, 'ok');
    assert.equal(summaryFailed.inProgressSummary.status, 'unavailable');
    assert.deepEqual(summaryFailed.inProgressSummary.items, []);
    assert.equal(summaryFailed.items.length, 2);

    const healthy = publicStocktakeListSchema.parse(
      await publicStocktakeList(db, stocktakeQuerySchema.parse({})),
    );
    assert.equal(healthy.countStatus, 'ok');
    assert.equal(healthy.total, 2);
    assert.equal(healthy.inProgressSummary.items.length, 1);
    console.log(
      'P17_S1 summary_filtered_out=visible paused_25h=overdue count_failed=unavailable+no_total summary_failed=list_ok voided_by=owner',
    );
  } finally {
    await dispose();
  }
});
