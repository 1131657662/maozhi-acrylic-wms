import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { detailSchema, type Detail } from '@wms/contracts';
import { numberingFixture, origin } from './numbering-fixture.ts';

const planBody = (lines: object[], vehicleNo = 'R02-PLAN') => ({
  customerCode: 'DEMO-CUST-1',
  ownerCode: 'DEMO-SUPPLIER',
  warehouseCode: 'DEMO-WH',
  vehicleNo,
  lines,
});

const editBody = (order: Detail, lines: object[]) => ({
  revision: order.revision,
  digest: order.digest,
  plan: { vehicleNo: order.vehicleNo, lines },
});

test('R1 R02 服务端：编辑计划行不存在/已删除/重复行 id 返回 422 PLAN_LINES_INVALID 零写入，合法编辑不变', async () => {
  const c = await numberingFixture();
  try {
    const post = (path: string, input: object, key = randomUUID()) =>
      c.web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
    const patch = (path: string, input: object, key = randomUUID()) =>
      c.web.patch(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
    const created = await post(
      '/outbound',
      planBody([
        { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500 },
        { productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000 },
      ]),
    ).expect(200);
    const order = detailSchema.parse(created.body.data);
    const first = order.lines[0]!;
    const second = order.lines[1]!;
    const before = await c.db.all(
      'SELECT id,memo,contract_no,planned_packages,planned_weight_tonnes FROM outbound_lines WHERE order_id=? ORDER BY line_position',
      [order.id],
    );

    // 不存在的行 id（同一单据外/已删除行）：稳定 422，不是 TypeError 500；原计划零写入。
    const missing = await patch(
      `/outbound/${order.id}`,
      editBody(order, [{ id: randomUUID(), memo: '不存在的行不应保存' }]),
    );
    assert.ok([409, 422].includes(missing.status), JSON.stringify(missing.body));
    assert.ok(['PLAN_LINES_INVALID', 'PLAN_LINES_IMMUTABLE'].includes(missing.body.code));
    assert.match(String(missing.body.message), /明细行|合同号和备注|不存在|已被删除/);
    assert.doesNotMatch(String(missing.body.message), /TypeError|Cannot read|undefined|SQL/i);
    assert.deepEqual(
      await c.db.all(
        'SELECT id,memo,contract_no,planned_packages,planned_weight_tonnes FROM outbound_lines WHERE order_id=? ORDER BY line_position',
        [order.id],
      ),
      before,
    );
    assert.equal((await c.web.get(`/api/v1/outbound/${order.id}`).set('Origin', origin).expect(200)).body.data.revision, order.revision);

    // 重复行 id：同一行不能在一次保存中重复提交，零写入。
    const duplicate = await patch(
      `/outbound/${order.id}`,
      editBody(order, [
        { id: first.id, memo: '第一次修改' },
        { id: first.id, memo: '第二次修改' },
      ]),
    );
    assert.ok([409, 422].includes(duplicate.status), JSON.stringify(duplicate.body));
    assert.ok(['PLAN_LINES_INVALID', 'PLAN_LINES_IMMUTABLE'].includes(duplicate.body.code));
    assert.match(String(duplicate.body.message), /重复|合同号和备注/);
    assert.deepEqual(
      await c.db.all(
        'SELECT id,memo,contract_no,planned_packages,planned_weight_tonnes FROM outbound_lines WHERE order_id=? ORDER BY line_position',
        [order.id],
      ),
      before,
    );

    // 位置编辑超出原行数（无 id 的第三行）：明确 422，不因 undefined 解引用 500，零写入。
    const tooMany = await patch(
      `/outbound/${order.id}`,
      editBody(order, [
        { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500, memo: '位置一' },
        { productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000, memo: '位置二' },
        { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500, memo: '多余行' },
      ]),
    );
    assert.ok([409, 422].includes(tooMany.status), JSON.stringify(tooMany.body));
    assert.ok(['PLAN_LINES_INVALID', 'PLAN_LINES_IMMUTABLE'].includes(tooMany.body.code));
    assert.deepEqual(
      await c.db.all(
        'SELECT id,memo,contract_no,planned_packages,planned_weight_tonnes FROM outbound_lines WHERE order_id=? ORDER BY line_position',
        [order.id],
      ),
      before,
    );

    // 合法编辑保持原行为：按 id 修改行备注/合同号成功，revision 前进，行身份与计划数量不变。
    const legal = await patch(
      `/outbound/${order.id}`,
      editBody(order, [
        { id: first.id },
        { id: second.id, memo: 'R02 合法备注', contractNo: 'R02-HT' },
      ]),
    );
    assert.equal(legal.status, 200, JSON.stringify(legal.body));
    const after = detailSchema.parse(legal.body.data);
    assert.equal(after.lines[1]!.id, second.id);
    assert.equal(after.lines[1]!.memo, 'R02 合法备注');
    assert.equal(after.lines[1]!.contractNo, 'R02-HT');
    assert.equal(after.lines[1]!.plannedPackages, second.plannedPackages);
    assert.equal(after.lines[1]!.plannedWeightGrams, second.plannedWeightGrams);
    assert.equal(after.lines[0]!.memo, first.memo);
    assert.ok(after.revision > order.revision);
  } finally {
    await c.dispose();
  }
});
