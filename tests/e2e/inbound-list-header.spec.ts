import { expect, type Page } from '@playwright/test';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { e2eDatabase } from './inventory-helpers';
import { test } from './list-test';

const url = '/inbound?keyword=WL-RK-&pageSize=200&sortBy=receiptNo&direction=asc';
const totals = (page: Page) => page.getByTestId('inbound-page-totals');
const rows = (page: Page) => page.getByTestId('inbound-list').locator('tbody tr[data-row-key]');
const description = '入库单按登记时间倒序排列；核对明细后确认入账，才计入库存。';
const technical = '包数、总重量独立记录；创建后待确认，确认入账后才计入库存';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

async function checkRowSum(page: Page, count: number) {
  await expect(rows(page)).toHaveCount(count);
  const result = await rows(page).evaluateAll((entries) =>
    entries.reduce(
      (sum, row) => ({
        packages: sum.packages + Number(row.querySelector('[data-export-field="packages"]')!.textContent),
        grams:
          sum.grams + Math.round(Number(row.querySelector('[data-export-field="weightGrams"]')!.textContent) * 1000000),
      }),
      { packages: 0, grams: 0 },
    ),
  );
  const label = `本页 ${result.packages} 包 · ${(result.grams / 1000000).toFixed(4)} 吨`;
  await expect(totals(page)).toHaveText(label);
  return label;
}

test('入库本页合计只取显示行，等待与空页不同，跨页选择不影响合计', async ({ page }) => {
  const first = Promise.withResolvers<void>(),
    second = Promise.withResolvers<void>();
  await page.route('**/api/v1/web/lists/inbound?**', async (route) => {
    const number = new URL(route.request().url()).searchParams.get('page');
    await (number === '2' ? second.promise : first.promise);
    await route.continue();
  });
  try {
    await page.goto(url);
    await expect(totals(page)).toHaveText('—');
    first.resolve();
    const firstSum = await checkRowSum(page, 200);
    await rows(page).first().getByRole('checkbox').check();
    await page.locator('li[title="2"]').click();
    await expect(totals(page)).toHaveText('—');
    second.resolve();
    expect(await checkRowSum(page, 40)).not.toBe(firstSum);
    await expect(page.getByText('已选 1 条', { exact: true })).toBeVisible();
    await rows(page).first().getByRole('checkbox').check();
    await expect(page.getByText('已选 2 条', { exact: true })).toBeVisible();
    await page.getByRole('searchbox').fill('NO-LIST-HEADER-MATCH');
    await page.getByRole('searchbox').press('Enter');
    await expect(page.getByText('暂无匹配单据')).toBeVisible();
    await expect(totals(page)).toHaveText('本页 0 包 · 0.0000 吨');
  } finally {
    first.resolve();
    second.resolve();
  }
});

test('入库页头一句描述 + 技术口径 ⓘ，未选/已选双宽不挤压', async ({ page }) => {
  await page.goto('/inbound?keyword=WL-RK-000001');
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText(description, { exact: true })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: technical })).toHaveCount(0);
  const info = page.getByRole('img', { name: '入库计量与入账说明' });
  await expect(info).toBeVisible();
  await info.hover();
  await expect(page.getByRole('tooltip')).toHaveText(technical);
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await info.focus();
  await expect(page.getByRole('tooltip')).toHaveText(technical);
  await info.blur();
  await rows(page).first().getByRole('checkbox').check();
  const resultTitle = page.getByText('已选 1 条', { exact: true });
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    for (const label of [resultTitle, totals(page)]) {
      expect(
        await label.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getClientRects().length;
        }),
      ).toBe(1);
    }
    await expect(totals(page)).toHaveCSS('font-variant-numeric', 'tabular-nums');
    const totalBox = (await totals(page).boundingBox())!;
    const actions = [
      page.getByRole('button', { name: /(批量)?导\s*出/ }),
      page.getByRole('img', { name: 'reload', exact: true }),
    ];
    for (const action of actions) {
      await action.click({ trial: true });
      const box = (await action.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(totalBox.x + totalBox.width <= box.x || totalBox.y >= box.y + box.height).toBe(true);
    }
    const exportBox = (await actions[0]!.boundingBox())!;
    const refreshBox = (await actions[1]!.boundingBox())!;
    expect(refreshBox.y).toBeGreaterThanOrEqual(exportBox.y);
    expect(refreshBox.y + refreshBox.height).toBeLessThanOrEqual(exportBox.y + exportBox.height);
    await page.screenshot({ path: `.local/evidence/inbound-list-header/header-${width}.png`, animations: 'disabled' });
  }
  const before = page.url(),
    writes: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' || req.method() === 'PATCH' || req.method() === 'PUT') writes.push(req.url());
  });
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText(description, { exact: true })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: technical })).toHaveCount(0);
  await rows(page).first().getByRole('link', { name: 'WL-RK-000001', exact: true }).click();
  await page.getByRole('link', { name: '返回入库记录' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText(description, { exact: true })).toBeVisible();
  expect(page.url()).toBe(before);
  expect(writes).toEqual([]);
});
