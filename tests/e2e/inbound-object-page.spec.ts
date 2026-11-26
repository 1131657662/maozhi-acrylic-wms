import { expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test } from './list-test';
import { post } from './inventory-helpers';

test('审计摘要显示最新三条，查看全部包含第四条及其状态变化', async ({ page }) => {
  const response = await post(page, '/inbound', {
    supplierCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 300000 }],
  });
  expect(response.status()).toBe(200);
  const { id } = (await response.json()).data;
  const path = '/api/v1/web/lists/audit/objects/inbound/' + id;
  const source = await page.request.get(path);
  expect(source.ok()).toBe(true);
  const json = await source.json();
  const items = [4, 3, 2, 1].map((n) => ({
    ...json.data.items[0],
    id: 'event:' + n,
    summary: '第' + n + '次状态核对',
    createdAt: '2026-11-20T04:00:0' + n + '.000Z',
  }));
  await page.route('**' + path + '*', (r) =>
    r.fulfill({ json: { ...json, data: { items, total: 4, nextCursor: null } } }),
  );
  await page.goto('/inbound/' + id);
  const summary = page.getByTestId('object-audit-timeline');
  await expect(summary.getByRole('listitem')).toHaveCount(3);
  await expect(summary.getByRole('listitem').first()).toContainText(items[0].summary);
  await expect(summary.getByText(items[3].summary)).toHaveCount(0);
  await summary.getByRole('button', { name: '查看全部' }).click();
  const drawer = page.getByRole('dialog', { name: '操作记录' });
  await expect(drawer.getByRole('listitem')).toHaveCount(4);
  await expect(drawer.getByRole('listitem').last()).toContainText(items[3].summary);
});

test('对象页主读与分块读取各自重试，长明细滚动保留表头', async ({ page }) => {
  const response = await post(page, '/inbound', {
    supplierCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    lines: Array.from({ length: 24 }, (_, i) => ({
      productCode: 'ACR-032',
      packages: 1,
      weightGrams: 300000,
      memo: i === 0 ? '首行备注' : null,
    })),
  });
  expect(response.status()).toBe(200);
  const { id } = (await response.json()).data;
  const main = '/api/v1/inbound/' + id;
  const blocked = new Set([
    main,
    main + '/date-corrections',
    main + '/lifecycle',
    '/api/v1/web/lists/audit/objects/inbound/' + id,
  ]);
  const fail = () => ({ status: 503, json: { code: 'UNAVAILABLE', message: '暂时不可用' } });
  await page.route('**/api/v1/**', (route) =>
    blocked.has(new URL(route.request().url()).pathname) ? route.fulfill(fail()) : route.continue(),
  );
  await page.goto('/inbound/' + id);
  await expect(page.getByRole('link', { name: '返回入库记录' })).toBeVisible();
  await expect(page.locator('.receipt-object > .ant-alert').getByRole('button', { name: /重\s*试/ })).toBeVisible();
  blocked.delete(main);
  await page.getByRole('button', { name: /重\s*试/ }).click();
  const sections = page.locator('.object-sections'),
    table = page.getByRole('table', { name: '商品明细' });
  await page.getByTestId('date-correction-panel').locator('summary').click();
  await expect(sections.getByRole('button', { name: /重\s*试/ })).toHaveCount(3);
  await expect(table.getByRole('columnheader', { name: '行备注' })).toBeVisible();
  await expect(table.locator('tfoot')).toContainText('24 行');
  blocked.clear();
  for (let remaining = 3; remaining > 0; remaining--) {
    await sections
      .getByRole('button', { name: /重\s*试/ })
      .first()
      .click();
    await expect(sections.getByRole('button', { name: /重\s*试/ })).toHaveCount(remaining - 1);
  }
  await sections.getByRole('button', { name: '查看全部' }).click();
  const drawer = page.getByRole('dialog', { name: '操作记录' });
  await expect(drawer).toContainText('owner');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await table
    .locator('tbody tr')
    .nth(12)
    .evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const header = table.getByRole('columnheader').first();
  await expect(header).toBeInViewport({ ratio: 1 });
  expect(Math.abs((await header.boundingBox())!.y)).toBeLessThanOrEqual(1);
});

test('F15 入库详情标题左侧为 16px 线性图标且无底色', async ({ page }) => {
  const response = await post(page, '/inbound', {
    supplierCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 300000 }],
  });
  expect(response.status()).toBe(200);
  const { id } = (await response.json()).data;
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/inbound/' + id);
  const icon = page.locator('.object-heading > .anticon').first();
  await expect(icon).toBeVisible();
  await expect(icon.locator('svg')).toHaveCount(1);
  const style = await icon.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { fontSize: computed.fontSize, background: computed.backgroundColor, image: computed.backgroundImage };
  });
  expect(style.fontSize).toBe('16px');
  expect(style.background).toBe('rgba(0, 0, 0, 0)');
  expect(style.image).toBe('none');
  const title = page.locator('.object-heading h1');
  const iconBox = await icon.boundingBox();
  const titleBox = await title.boundingBox();
  expect(iconBox!.x).toBeLessThan(titleBox!.x);
  await mkdir('.local/evidence/f15', { recursive: true });
  await page.screenshot({
    path: '.local/evidence/f15/inbound-detail-title-1440.png',
    fullPage: true,
    animations: 'disabled',
  });
});
