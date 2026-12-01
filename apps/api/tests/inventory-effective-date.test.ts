import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { shanghaiToday } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { adjustment } from './inventory-fixture.ts';
import { counted, postCommand } from './stocktake-fixture.ts';
import { newPlan, newReceipt } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { confirmShipment } from '../src/features/shipments/create.ts';
import { lifecyclePreview } from '../src/features/document-lifecycle/preview.ts';
import { executeLifecycle } from '../src/features/document-lifecycle/execute.ts';
import { adjustStock } from '../src/features/stock/adjust.ts';
import { postStocktake } from '../src/features/stocktake/post.ts';
import type { Database } from '../src/db/mysql.ts';

function previousMonthEnd(today: string): string {
  return new Date(Date.parse(`${today.slice(0, 7)}-01`) - 86_400_000).toISOString().slice(0, 10);
}

async function journals(db: Database) {
  return db.all(
    `SELECT j.id,j.operation_id,o.operation_type AS operation_type,j.effective_date,j.effective_date_source,
    j.packages_delta,j.tonnes_delta
    FROM stock_journal j LEFT JOIN inventory_operations o ON o.id=j.operation_id ORDER BY j.id`,
  );
}

test('P3-0a 入库按单据业务日期归属，跨月确认不回填到确认日；P3-0c 撤销缺省归原业务日', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today);
    assert.notEqual(businessDate.slice(0, 7), today.slice(0, 7), '夹具必须跨月');
    const receipt = await createInbound(db, { ...newReceipt(), businessDate }, randomUUID(), actor);
    await confirmInbound(db, receipt.id, randomUUID(), actor);
    const confirmed = await journals(db);
    assert.equal(confirmed.length, 1);
    assert.equal(confirmed[0]!.effective_date, businessDate);
    assert.equal(confirmed[0]!.effective_date_source, 'business_date');

    const preview = await lifecyclePreview(db, { kind: 'inbound', id: receipt.id });
    await executeLifecycle(db, {
      kind: 'inbound',
      action: 'reverse',
      id: receipt.id,
      key: randomUUID(),
      actor,
      input: { reason: '隔离验收：跨月确认后撤销', expectedToken: preview.token },
    });
    const reversed = await journals(db);
    assert.equal(reversed.length, 2);
    assert.equal(reversed[0]!.effective_date, businessDate, '撤销不得移动原确认流水归属日');
    assert.equal(reversed[1]!.effective_date, businessDate, 'P3-0c：撤销缺省归原单据业务日，不用今天');
    assert.notEqual(reversed[1]!.effective_date, today);
    assert.equal(reversed[1]!.effective_date_source, 'business_date');
    assert.equal(
      reversed.reduce((sum, row) => sum + Number(row.packages_delta), 0),
      0,
      '撤销只新增反向流水，包数净额为 0',
    );
    console.log(
      `P3A_INBOUND business_date=${businessDate} confirm_day=${today} reverse_effective=${reversed[1]!.effective_date} quantities_net=0`,
    );
  } finally {
    await dispose();
  }
});

test('P3-0a 出库确认按本次发货批次业务日期，部分发货可各自归日', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today);
    const plan = await createOutboundPlan(
      db,
      {
        ...newPlan(),
        businessDate,
        lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000 }],
      },
      randomUUID(),
      actor,
    );
    const first = await getOrder(db, plan.id);
    await confirmShipment(db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: first.revision,
        digest: first.digest,
        businessDate,
        lines: [{ lineId: first.lines[0]!.id, actualPackages: 1, actualWeightGrams: 302500 }],
      },
    });
    const second = await getOrder(db, plan.id);
    await confirmShipment(db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: second.revision,
        digest: second.digest,
        businessDate: today,
        lines: [{ lineId: second.lines[0]!.id, actualPackages: 1, actualWeightGrams: 302500 }],
      },
    });
    const rows = await journals(db);
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => row.effective_date),
      [businessDate, today],
    );
    assert(rows.every((row) => row.effective_date_source === 'business_date'));
    console.log(`P3A_OUTBOUND shipments=${rows.length} effective=${rows.map((row) => row.effective_date).join('/')}`);
  } finally {
    await dispose();
  }
});

test('P3-0a 库存调整与盘点回写按操作上海日，且不改变原确认流水', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today);
    const receipt = await createInbound(db, { ...newReceipt(), businessDate }, randomUUID(), actor);
    await confirmInbound(db, receipt.id, randomUUID(), actor);
    const before = await journals(db);
    assert.equal(before[0]!.effective_date, businessDate);

    await adjustStock(db, { ...adjustment(), expected: { packages: 7, weightGrams: 2102500 } }, randomUUID(), actor);
    const preview = await counted(db);
    await postStocktake(db, postCommand(preview));
    const rows = await journals(db);
    const adjustmentRow = rows.find((row) => row.operation_type === 'stock.adjust');
    const stocktakeRow = rows.find((row) => row.operation_type === 'stocktake.post');
    assert.ok(adjustmentRow && stocktakeRow);
    assert.equal(adjustmentRow.effective_date, today);
    assert.equal(adjustmentRow.effective_date_source, 'operation');
    assert.equal(stocktakeRow.effective_date, today);
    assert.equal(stocktakeRow.effective_date_source, 'operation');
    assert.equal(rows[0]!.effective_date, businessDate, '调整/盘点不得移动已确认入库流水');
    console.log(`P3A_ADJUST_STOCKTAKE effective=${today} original_still=${businessDate}`);
  } finally {
    await dispose();
  }
});
