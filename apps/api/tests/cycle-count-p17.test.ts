import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { CycleCountQuery } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { createCycleCount } from '../src/features/cycle-count/create.ts';
import { cycleCountDue } from '../src/features/cycle-count/due.ts';
import { cycleCountLines, getCycleCount, listCycleCounts } from '../src/features/cycle-count/read-model.ts';
import { saveCycleReading } from '../src/features/cycle-count/readings.ts';
import { cycleCountPreview } from '../src/features/cycle-count/preview.ts';
import { postCycleCount } from '../src/features/cycle-count/post.ts';
import { voidCycleCount } from '../src/features/cycle-count/void.ts';

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const id = () => randomUUID();
type CycleFilters = Omit<Partial<CycleCountQuery>, 'page' | 'pageSize'>;
const query = ({ keyword = '', ...extra }: CycleFilters = {}): CycleCountQuery => ({
  page: 1,
  pageSize: 20,
  keyword,
  ...extra,
});

async function createTake(
  db: Awaited<ReturnType<typeof fixture>>['db'],
  cycleType: 'weekly' | 'monthly' | 'quarterly',
  businessDate: string,
) {
  return createCycleCount(
    db,
    { warehouseCode: 'DEMO-WH', cycleType, scopeKind: 'products', productCodes: ['ACR-032'], businessDate },
    id(),
    actor,
  );
}

test('P17-D2 循环日程三态与在办单并存：在办不删除日程，完成才推进到期', async () => {
  const { db, dispose } = await fixture();
  try {
    const initial = await cycleCountDue(db);
    assert.equal(initial.items.length, 1);
    const first = initial.items[0]!;
    assert.equal(first.warehouseCode, 'DEMO-WH');
    assert.equal(first.lastCountedOn, null);
    assert.equal(first.nextDueOn, null, '未安排');
    assert.equal(first.overdue, false);
    assert.equal(first.cycleType, null);

    const counting = await createTake(db, 'monthly', today);
    const whileCounting = await cycleCountDue(db);
    assert.deepEqual(whileCounting.items, initial.items, '在办单不改变日程三态，也不从日程删除');
    const listed = await listCycleCounts(db, query({ status: 'counting' }));
    assert.equal(listed.total, 1);
    assert.equal(listed.items[0]!.id, counting.id);
    assert.equal(listed.items[0]!.unrecordedCount, 1);

    const line = (await cycleCountLines(db, counting.id, query())).items[0]!;
    await saveCycleReading(db, {
      id: counting.id,
      input: {
        ownerCode: line.ownerCode,
        productCode: line.productCode,
        actual: { packages: 6, weightGrams: 1_800_000 },
        expectedRevision: 0,
      },
      key: id(),
      actor,
    });
    const preview = await cycleCountPreview(db, counting.id);
    await postCycleCount(db, {
      id: counting.id,
      input: { expectedToken: preview.token, expectedRevision: preview.cycleCount.revision, reason: 'P17 日程核对' },
      key: id(),
      actor,
    });
    const completedDue = await cycleCountDue(db);
    const afterComplete = completedDue.items[0]!;
    assert.equal(afterComplete.lastCountedOn, today);
    assert.ok(afterComplete.nextDueOn);
    assert.equal(afterComplete.cycleType, 'monthly');
    assert.equal(afterComplete.overdue, false, '未到期');

    const second = await createTake(db, 'weekly', today);
    const withActive = await cycleCountDue(db);
    assert.deepEqual(withActive.items, completedDue.items, '在办单不覆盖已完成单的到期状态');
    assert.equal((await getCycleCount(db, second.id)).status, 'counting');

    // 到期态：只由最近已完成单的 nextDueOn 与今天比较。
    await db.run('UPDATE cycle_counts SET next_due_on=DATE_SUB(CURDATE(),INTERVAL 1 DAY) WHERE id=?', [counting.id]);
    const overdueDue = await cycleCountDue(db);
    assert.equal(overdueDue.items[0]!.overdue, true, '已到期');
    console.log('P17_D2 due_null=unscheduled due_future=not_overdue due_past=overdue active_count_not_removed=true');
  } finally {
    await dispose();
  }
});

test('P17-D2 循环列表补层/周期/日期/单号筛选，详情统计恒为整单', async () => {
  const { db, dispose } = await fixture();
  try {
    const weekly = await createTake(db, 'weekly', '2026-01-01');
    await voidCycleCount(db, {
      id: weekly.id,
      input: { expectedRevision: 0, reason: 'P17 筛选核对' },
      key: id(),
      actor,
    });
    const monthly = await createTake(db, 'monthly', today);
    assert.equal((await listCycleCounts(db, query())).total, 2);
    assert.equal((await listCycleCounts(db, query({ status: 'voided' }))).total, 1);
    assert.equal((await listCycleCounts(db, query({ status: 'counting' }))).total, 1);
    assert.equal((await listCycleCounts(db, query({ cycleType: 'weekly' }))).total, 1);
    assert.equal((await listCycleCounts(db, query({ cycleType: 'monthly' }))).total, 1);
    assert.equal((await listCycleCounts(db, query({ dateFrom: today }))).total, 1);
    assert.equal((await listCycleCounts(db, query({ dateTo: '2026-01-01' }))).total, 1);
    assert.equal((await listCycleCounts(db, query({ keyword: monthly.number.slice(-6) }))).total, 1);
    assert.equal((await listCycleCounts(db, query({ inventoryLayer: 'aggregate' }))).total, 2);
    assert.equal((await listCycleCounts(db, query({ inventoryLayer: 'bucket' }))).total, 0);
    const header = await getCycleCount(db, monthly.id);
    assert.deepEqual(
      [header.lineCount, header.recordedCount, header.unrecordedCount, header.changedCount],
      [1, 0, 1, 0],
    );
    console.log('P17_D2 filters=status/layer/cycle/date/keyword whole_stats=1/0/1/0');
  } finally {
    await dispose();
  }
});
