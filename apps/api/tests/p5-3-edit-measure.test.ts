import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { createOutboundPlan, editOutboundPlan } from '../src/features/outbound/plans.ts';
import { saveOwnerCapability } from '../src/features/owner-capability/service.ts';
import type { Database } from '../src/db/mysql.ts';
import type { Actor } from '../src/shared/audit.ts';

const owner = 'DEMO-SUPPLIER';
function config(allowedModes: ('package_tonne' | 'piece_weight')[], defaultMode: 'package_tonne' | 'piece_weight') {
  return {
    schemaVersion: 1,
    product: { fields: [], search: { resultFields: ['name', 'model'] } },
    measure: { defaultMode, allowedModes, productOverrides: [] },
    siteWork: { defaultPickMode: 'manual' },
    catalog: {
      enabled: true,
      format: 'whitespace_txt_v1',
      columns: { spec: 1, barcode: 2, weight: 3, productCode: null },
      weightUnit: 'kg',
      barcodeMode: 'full_exact',
    },
  };
}
async function save(db: Database, baseRevision: number, allowed: ('package_tonne' | 'piece_weight')[]) {
  return saveOwnerCapability(db, {
    ownerCode: owner,
    input: { config: config(allowed, 'package_tonne'), baseRevision },
    key: randomUUID(),
    actor,
  });
}
async function plan(db: Database, who: Actor = actor) {
  return createOutboundPlan(
    db,
    {
      customerCode: 'DEMO-CUST-1',
      ownerCode: owner,
      warehouseCode: 'DEMO-WH',
      vehicleNo: `P53-EDIT-${randomUUID().slice(0, 6)}`,
      lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300000 }],
    },
    randomUUID(),
    who,
  );
}
function edit(db: Database, order: Awaited<ReturnType<typeof plan>>, measureMode: 'package_tonne' | 'piece_weight') {
  return editOutboundPlan(
    db,
    order.id,
    {
      revision: order.revision,
      digest: order.digest,
      plan: { vehicleNo: order.vehicleNo, lines: [{ id: order.lines[0]!.id, measureMode }] },
    },
    randomUUID(),
    actor,
  );
}
async function mode(db: Database, orderId: string) {
  return String((await db.get('SELECT measure_mode FROM outbound_lines WHERE order_id=?', [orderId]))?.measure_mode);
}

test('P5-3 计划行编辑按单据绑定版本执行 measure allowed；无绑定旧单不阻断', async () => {
  const c = await fixture();
  try {
    // 无绑定旧单：显式改模式不阻断（legacy 兼容）。
    const legacyOrder = await plan(c.db);
    await edit(c.db, legacyOrder, 'piece_weight');
    assert.equal(await mode(c.db, legacyOrder.id), 'piece_weight');

    // v1 允许两项；建单绑定 v1，随后 v2 收紧为仅包吨，v1 单据显式件重仍允许。
    const v1 = await save(c.db, 0, ['package_tonne', 'piece_weight']);
    assert.equal(v1.version.versionNo, 1);
    const v1Order = await plan(c.db);
    assert.equal(
      String((await c.db.get('SELECT capability_version_id FROM outbound_orders WHERE id=?', [v1Order.id]))?.capability_version_id),
      v1.version.id,
    );
    const v2 = await save(c.db, 1, ['package_tonne']);
    assert.equal(v2.version.versionNo, 2);
    await edit(c.db, v1Order, 'piece_weight');
    assert.equal(await mode(c.db, v1Order.id), 'piece_weight');

    // v2 单据绑定 v2：显式件重 422，落库模式不变。
    const v2Order = await plan(c.db);
    assert.equal(
      String((await c.db.get('SELECT capability_version_id FROM outbound_orders WHERE id=?', [v2Order.id]))?.capability_version_id),
      v2.version.id,
    );
    await assert.rejects(edit(c.db, v2Order, 'piece_weight'), { code: 'MEASURE_MODE_NOT_ALLOWED', status: 422 });
    assert.equal(await mode(c.db, v2Order.id), 'package_tonne');

    // v3 放宽回两项后新建单据绑定 v3，编辑件重恢复允许。
    const v3 = await save(c.db, 2, ['package_tonne', 'piece_weight']);
    const v3Order = await plan(c.db);
    assert.equal(
      String((await c.db.get('SELECT capability_version_id FROM outbound_orders WHERE id=?', [v3Order.id]))?.capability_version_id),
      v3.version.id,
    );
    await edit(c.db, v3Order, 'piece_weight');
    assert.equal(await mode(c.db, v3Order.id), 'piece_weight');
    // 未提交模式的旧行保持原值（只改备注不触发 allowed）。
    await editOutboundPlan(
      c.db,
      v2Order.id,
      {
        revision: v2Order.revision,
        digest: v2Order.digest,
        plan: { vehicleNo: v2Order.vehicleNo, memo: '只改备注' },
      },
      randomUUID(),
      actor,
    );
    assert.equal(await mode(c.db, v2Order.id), 'package_tonne');
    console.log('P53_EDIT_MEASURE legacy=allowed bound_v1=allowed bound_v2=422 bound_v3=allowed');
  } finally {
    await c.dispose();
  }
});
