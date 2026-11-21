import { expect } from '@playwright/test';
import { test } from './list-test';
import { shipmentOrder } from './shipment-ui-helpers';
import { e2eDatabase } from './inventory-helpers';

for (const [state, label] of Object.entries({
  open: '计划中',
  partially_shipped: '部分发货',
  confirmed: '已出库',
  short_closed: '已短关',
  cancelled: '已撤销',
  voided: '已作废（未入账）',
  audited: '历史单据',
})) {
  test('U07 普通详情状态 ' + label, async ({ page }) => {
    const order = await shipmentOrder(page);
    const db = e2eDatabase();
    try {
      await db.run('UPDATE outbound_orders SET status=? WHERE id=?', [state, order.id]);
    } finally {
      await db.close();
    }
    await page.goto('/outbound/' + order.id);
    await expect(page.getByTestId('status-tag')).toHaveText(label);
    await expect(page.getByTestId('shipment-metrics')).toBeVisible();
    await expect(page.getByTestId('date-correction-panel')).toBeVisible();
    const editable = ['open', 'partially_shipped'].includes(state);
    await expect(page.getByRole('button', { name: '编辑计划' })).toHaveCount(editable ? 1 : 0);
    await expect(page.getByRole('button', { name: /^(本次发货|继续发货)$/ })).toHaveCount(editable ? 1 : 0);
    await expect(page.getByRole('button', { name: /^短\s*关$/ })).toHaveCount(state === 'partially_shipped' ? 1 : 0);
    await expect(page.getByRole('button', { name: '数量更正' })).toHaveCount(
      ['partially_shipped', 'confirmed', 'short_closed'].includes(state) ? 1 : 0,
    );
    await expect(page.getByRole('button', { name: /打\s*印/ })).toHaveCount(1);
    await expect(page.getByRole('button', { name: '打印送货单' })).toBeDisabled();
    if (['cancelled', 'voided', 'audited'].includes(state)) {
      await expect(page.getByText(state === 'audited' ? '历史只读回执' : '只读回执', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /核对撤销误确认|核对并作废|清点工作台/ })).toHaveCount(0);
    }
    await expect(page.locator('#outbound-receipt > :last-child')).toHaveAttribute(
      'data-testid',
      'object-audit-timeline',
    );
  });
}
