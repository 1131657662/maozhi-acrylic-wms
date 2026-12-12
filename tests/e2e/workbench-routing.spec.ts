import { expect } from '@playwright/test';
import type { Workbench } from '@wms/contracts';
import { test } from './list-test';

test('B7b root workbench and legacy outbound query/hash compatibility', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible();
  await page.goto('/?keyword=WL-CK-&status=open&page=2&pageSize=20#rows');
  await expect(page).toHaveURL('/outbound?keyword=WL-CK-&status=open&page=2&pageSize=20#rows');
  await expect(page.getByRole('heading', { name: '出库列表', exact: true })).toBeVisible();
  await page.goto('/outbound/new');
  await page.getByRole('button', { name: /取\s*消/, exact: true }).click();
  await expect(page).toHaveURL('/outbound');
});

test('B7b AuthGate preserves a legacy list destination through login', async ({ page, context }) => {
  await context.clearCookies();
  await page.goto('/?keyword=WL-CK-&page=2#rows');
  await expect(page).toHaveURL(/\/user\/login\?redirect=/);
  const target = new URL(page.url()).searchParams.get('redirect');
  expect(target).toBe('/outbound?keyword=WL-CK-&page=2#rows');
  await page.getByLabel('用户名', { exact: true }).fill('owner');
  await page.getByLabel('密码', { exact: true }).fill('e2e-only-password');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL('/outbound?keyword=WL-CK-&page=2#rows');
});

test('P13 队列 chips 只过滤本页，列表入口由 meta 行带正确筛选跳转', async ({ page }) => {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json(),
      data: Workbench = body.data,
      pending = data.pending.data!;
    const at = data.asOf;
    const item = (href: string, number: string, label: string, overdue = false) => ({
      href,
      number,
      label,
      at,
      warehouse: '成品仓',
      elapsedHours: overdue ? 170 : 4,
      overdue,
    });
    pending.stale.items = [item('/outbound/101', 'CK20261212-101', '计划中', true)];
    pending.stale.count.value = 8;
    pending.inbound.items = [item('/inbound/201', 'RK20261212-201', '待确认')];
    pending.inbound.count.value = 3;
    pending.outbound.items = [item('/outbound/102', 'CK20261212-102', '计划中')];
    pending.outbound.count.value = 2;
    pending.stocktake.items = [item('/stocktakes/301', 'PD20261212-301', '进行中')];
    pending.stocktake.count.value = 1;
    pending.missingScanTime.value = 0;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  const todos = page.getByTestId('workbench-todos');
  const rows = todos.locator('.wb-queue-row');
  await expect(rows).toHaveCount(4);
  // chips 只改本页过滤，不改 URL；分类行数按本页明细变化。
  const cases: [RegExp, number][] = [
    [/^已扫码超时/, 1],
    [/^待确认入库/, 1],
    [/^待发货/, 1],
    [/^进行中盘点/, 1],
    [/^全部/, 4],
  ];
  for (const [name, count] of cases) {
    await todos.getByRole('button', { name }).click();
    await expect(page).toHaveURL('/');
    await expect(rows).toHaveCount(count);
  }
  // meta 行是唯一列表入口：每类都带对应筛选参数。
  const entries: [RegExp, string, string][] = [
    [/^已扫码超时/, '查看全部 8 张', '/outbound?quickStatus=pending&stale=true'],
    [/^待确认入库/, '查看全部 3 张', '/inbound?postingState=pending&history=live'],
    [/^待发货/, '查看全部 2 张', '/outbound?quickStatus=pending'],
    [/^进行中盘点/, '在列表中查看', '/stocktakes?status=counting'],
  ];
  for (const [name, label, href] of entries) {
    await todos.getByRole('button', { name }).click();
    await expect(todos.locator('.wb-queue-meta').getByRole('link', { name: label, exact: true })).toHaveAttribute(
      'href',
      href,
    );
  }
  // 点 meta 入口才离开本页，进入对应列表。
  await todos.getByRole('button', { name: /^待发货/ }).click();
  await todos.locator('.wb-queue-meta').getByRole('link', { name: '查看全部 2 张', exact: true }).click();
  await expect(page).toHaveURL(/\/outbound\?quickStatus=pending/);
});
