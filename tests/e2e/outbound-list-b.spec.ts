import { expect } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
    const states = ['open', 'partially_shipped', 'confirmed', 'short_closed', 'cancelled', 'audited', 'submit', 'open'];
    for (const [i, status] of states.entries()) {
      await db.run(
        `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,source_id,created_at)
        VALUES(?,?,?,?,?,'合成货主',?,?,?,?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE status=VALUES(status)`,
        [
          'U05-' + i,
          'U05-' + i,
          '核对客户',
          'DEMO-CUST-1',
          'DEMO-SUPPLIER',
          'DEMO-WH',
          '核对车辆',
          status,
          i === 7 ? 'U05-H' : null,
        ],
      );
    }
  } finally {
    await db.close();
  }
});

for (const width of [1440, 1280])
  test('U05 ' + width + ' 数量、冻结区与勾选位置', async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/web/lists/outbound?') && res.ok()),
      page.goto('/outbound?keyword=WL-CK-&pageSize=20'),
    ]);
    const row = page.getByTestId('outbound-list').locator('tbody tr[data-row-key]').first();
    await expect(row).toBeVisible();
    const visibleFields =
      width === 1440
        ? ['customerName', 'plannedPackages', 'actualPackages', 'remainingPackages', 'status']
        : ['plannedPackages', 'status'];
    for (const key of visibleFields) {
      const cell = row.locator(`td[data-export-field="${key}"]`);
      expect(
        await cell.evaluate((node) => {
          const r = node.getBoundingClientRect();
          return [r.left + 2, r.right - 2].every((x) =>
            node.contains(document.elementFromPoint(x, r.top + r.height / 2)),
          );
        }),
        key,
      ).toBe(true);
    }
    const before = await row.boundingBox();
    expect(before!.height).toBe(44);
    await row.getByRole('checkbox').check();
    expect(await row.boundingBox()).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({ path: `.local/evidence/outbound-list-b/outbound-${width}.png`, animations: 'disabled' });
  });

test('U05 发货定位和列表返回全程只读', async ({ page }) => {
  const url = '/outbound?keyword=WL-CK-&status=open&pageSize=20&page=2';
  await page.goto(url);
  const link = page.getByTestId('outbound-list').getByRole('link', { name: '去发货' }).first();
  await expect(link).toBeVisible();
  const writes: string[] = [];
  page.on('request', (req) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method()))
      writes.push(req.method() + ' ' + new URL(req.url()).pathname);
  });
  await link.click();
  await expect(page.getByRole('region', { name: '本次实发' })).toBeFocused();
  await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toBeInViewport();
  await page.getByRole('link', { name: /返回出库列表/ }).click();
  await expect(page).toHaveURL(url);
  await expect(link).toBeVisible();
  expect(writes).toEqual([]);
});

test('U05 状态动作、历史来源与建单人缺证', async ({ page }) => {
  await page.goto('/outbound?keyword=U05-');
  const list = page.getByTestId('outbound-list');
  const row = (i: number) => list.locator(`tr[data-row-key="U05-${i}"]`);
  await list.getByRole('img', { name: 'setting', exact: true }).click();
  await page.locator('.ant-tree-list-holder').evaluateAll((nodes) =>
    nodes.forEach((node) => {
      node.scrollTop = node.scrollHeight;
    }),
  );
  await page.getByRole('treeitem').filter({ hasText: '建单人' }).locator('.ant-tree-checkbox').click();
  await page.getByRole('heading', { name: '出库列表', exact: true }).click();
  await expect(row(0).getByTestId('status-tag')).toHaveText('计划中');
  for (const i of [0, 1]) await expect(row(i).getByRole('link', { name: '去发货' })).toBeVisible();
  await row(2).getByRole('button', { name: /更多/ }).click();
  await expect(page.getByRole('menuitem', { name: '数量更正' })).toBeEnabled();
  await page.keyboard.press('Escape');
  for (const i of [3, 4, 5, 6, 7]) {
    const receipt = row(i).getByRole('link', { name: '查看回执' });
    await expect(receipt).toBeVisible();
    await expect(row(i).getByRole('link', { name: 'U05-' + i, exact: true })).toHaveAttribute(
      'href',
      (await receipt.getAttribute('href'))!,
    );
    await expect(row(i).getByRole('link', { name: '去发货' })).toHaveCount(0);
    await expect(row(i).getByRole('button', { name: /更多/ })).toHaveCount(0);
    await expect(row(i).locator('[data-export-field="createdBy"]')).toHaveText('未记录');
  }
  await row(4).getByRole('checkbox').check();
  await page.getByTestId('outbound-batch-actions').getByRole('status').hover();
  await expect(page.getByRole('tooltip').filter({ hasText: '单据已撤销' })).toBeVisible();
  await row(3).getByRole('cell', { name: '核对客户' }).dblclick();
  await expect(page.getByTestId('outbound-preview')).toBeVisible();
  await page.getByRole('dialog').getByRole('link', { name: '查看回执' }).click();
  await expect(page).toHaveURL(/U05-3#outbound-receipt$/);
  await page.getByRole('link', { name: /返回出库列表/ }).click();
  await row(4).press('Enter');
  await expect(page).toHaveURL(/U05-4#outbound-receipt$/);
  await page.getByRole('link', { name: /返回出库列表/ }).click();
  await row(7).getByRole('link', { name: '查看回执' }).click();
  await expect(page.getByText('历史只读回执', { exact: true })).toBeVisible();
  await expect(page.getByTestId('shipment-metrics')).toBeVisible();
  await expect(page.getByRole('button', { name: /本次发货|编辑计划|数量更正|核对并作废/ })).toHaveCount(0);
});
