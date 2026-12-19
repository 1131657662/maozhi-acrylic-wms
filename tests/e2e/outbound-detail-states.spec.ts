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
  voided: '已作废',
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
    const progress = {
      open: '待发货',
      partially_shipped: '部分已发',
      confirmed: '已发清',
      short_closed: '已终结',
      voided: '未出库',
    }[state];
    const raw = page.getByLabel('原始状态：' + label, { exact: true });
    await raw.focus();
    await expect(page.getByRole('tooltip')).toHaveText('原始状态：' + label);
    const tag = page.getByTestId('outbound-progress');
    if (progress) {
      await expect(tag).toHaveText(progress);
      await tag.focus();
      await expect(tag).toHaveAccessibleName('出库状态：' + progress);
    } else await expect(tag).toHaveCount(0);
    await expect(page.getByTestId('shipment-metrics')).toBeVisible();
    await expect(page.getByTestId('date-correction-panel')).toBeVisible();
    const editable = ['open', 'partially_shipped'].includes(state);
    await expect(page.getByRole('link', { name: '编辑计划' })).toHaveCount(editable ? 1 : 0);
    await expect(page.getByRole('button', { name: /^(开始本次发货|继续发货)$/ })).toHaveCount(editable ? 1 : 0);
    // P8-D：短关/数量更正收进「更多」，默认不渲染在页面上，也不与吸底主操作并排。
    const actionable = ['open', 'partially_shipped', 'confirmed', 'short_closed'].includes(state);
    await expect(page.getByTestId('document-bottom-actions').getByRole('button', { name: '更多' })).toHaveCount(
      actionable ? 1 : 0,
    );
    await expect(page.getByRole('button', { name: /^短\s*关$/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '数量更正' })).toHaveCount(0);
    if (state === 'partially_shipped') {
      await page.getByTestId('document-bottom-actions').getByRole('button', { name: '更多' }).click();
      await expect(page.locator('.ant-popover:visible').getByRole('button', { name: /^短\s*关$/ })).toBeVisible();
      await page.keyboard.press('Escape');
    }
    // B9：详情页头是单据打印入口；历史只读单据不出现纸单入口；原「打印送货单」占位已由按趟入口替代。
    if (state === 'audited') {
      await expect(page.getByTestId('outbound-detail-print')).toHaveCount(0);
    } else {
      const detailPrint = page.getByTestId('outbound-detail-print');
      await expect(detailPrint).toHaveCount(1);
      await expect(detailPrint).toHaveAttribute('aria-disabled', 'true');
    }
    await expect(page.getByRole('button', { name: '打印送货单' })).toHaveCount(0);
    if (['cancelled', 'voided', 'audited'].includes(state)) {
      await expect(page.getByText(state === 'audited' ? '历史只读回执' : '只读回执', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /核对撤销误确认|核对并作废|清点工作台/ })).toHaveCount(0);
    }
    await expect(page.locator('.object-sections > :last-child')).toHaveAttribute(
      'data-testid',
      'object-audit-timeline',
    );
  });
}
