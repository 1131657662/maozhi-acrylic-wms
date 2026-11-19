import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from './list-test';

for (const width of [1440, 1280]) {
  test(`入库四卡与吸底区在 ${width} 宽度对齐，车号区分已有与将新建`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    const plate = `沪A${randomUUID().slice(0, 8).toUpperCase()}`;
    const added = await page.request.post('/api/v1/master/vehicles', {
      headers: { Origin: 'http://127.0.0.1:5174' },
      data: { plate },
    });
    expect(added.ok()).toBe(true);
    await page.goto('/inbound/new');
    const cards = page.locator('section.receipt-section');
    await expect(cards.locator('h2')).toHaveText(['基本信息', '往来与仓库', '运输', '商品明细']);
    const input = page.getByLabel('车号', { exact: true });
    await input.fill(plate.toLowerCase());
    await expect(cards.nth(2).getByText('已有', { exact: true })).toBeVisible();
    await input.press('Escape');
    await input.fill(`${plate}9`);
    await expect(cards.nth(2).getByText('将新建车牌', { exact: true })).toBeVisible();
    await expect(cards.last().getByText('本单登记合计（未入账）')).toBeVisible();
    const sizes = await cards.evaluateAll((elements) =>
      elements.map((element, index) => {
        const style = getComputedStyle(element);
        return {
          padding: style.padding,
          radius: style.borderRadius,
          gap: index
            ? Math.round(element.getBoundingClientRect().top - elements[index - 1]!.getBoundingClientRect().bottom)
            : 0,
        };
      }),
    );
    expect(sizes).toEqual([0, 16, 16, 16].map((gap) => ({ padding: '24px', radius: '12px', gap })));
    expect(
      await page
        .locator('.receipt-fields')
        .first()
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
    ).toBe(width === 1440 ? 2 : 1);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const totals = await cards.last().locator('.receipt-totals').boundingBox();
    const quantities = page.locator('.receipt-line-fields').first().locator(':scope > *');
    const summaries = cards.last().locator('.receipt-totals span');
    for (const [index, field] of [1, 2].entries()) {
      expect((await summaries.nth(index).boundingBox())!.x).toBe((await quantities.nth(field).boundingBox())!.x);
    }
    const footer = await page.locator('.receipt-submit').boundingBox();
    expect(totals!.y + totals!.height).toBeLessThanOrEqual(footer!.y);
  });
}

test('工作台车号单据链接进入实际入库详情', async ({ page }) => {
  const plate = `A${randomUUID().slice(0, 8)}`;
  await page.goto('/inbound/new');
  for (const [label, code] of [
    ['供应商', 'DEMO-SUPPLIER'],
    ['仓库', 'DEMO-WH'],
    ['商品', 'ACR-032'],
  ] as const) {
    await page.getByLabel(label, { exact: true }).fill(code);
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: code })
      .first()
      .click();
  }
  await page.getByLabel('包数', { exact: true }).fill('2');
  await page.getByLabel('本次总重量（吨）').fill('0.2000');
  await page.getByLabel('车号', { exact: true }).fill(plate);
  await expect(page.getByText('将新建车牌', { exact: true })).toBeVisible();
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/v1/inbound',
    ),
    page.getByRole('button', { name: '创建待确认入库单', exact: true }).click(),
  ]);
  expect(response.ok()).toBe(true);
  const receipt = (await response.json()).data;
  expect(receipt.vehicleNo).toBe(plate);
  await expect(page).toHaveURL(`/inbound/${receipt.id}`);
  await page.goto('/');
  const link = page
    .locator('.ant-card')
    .filter({ has: page.getByText('今日车号关联单据', { exact: true }) })
    .getByRole('link', { name: receipt.receiptNo, exact: true });
  await expect(link).toHaveAttribute('href', `/inbound/${receipt.id}`);
  await link.click();
  await expect(page).toHaveURL(`/inbound/${receipt.id}`);
});
