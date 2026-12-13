import { expect, type Locator, type Page } from '@playwright/test';
import { detailSchema } from '@wms/contracts';
import { test } from './list-test';
import { post } from './inventory-helpers';
import { inputShipment, shipmentOrder } from './shipment-ui-helpers';

/**
 * P15-C：单据备注收进默认折叠的「补充信息」（P15_SPEC §2.1–2.2）；填该区字段前先展开。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

test('新建计划保留同商品两行并以两行合计进入详情', async ({ page }) => {
  await page.goto('/outbound/new');
  for (const [field, code] of [
    ['货主', 'DEMO-SUPPLIER'],
    ['客户', 'DEMO-CUST-1'],
    ['仓库', 'DEMO-WH'],
    ['商品', 'ACR-032'],
  ]) {
    await page.getByLabel(field!, { exact: true }).fill(code!);
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: field === '货主' ? '合成货主' : code })
      .first()
      .click();
  }
  await page.getByLabel('车牌', { exact: true }).fill('苏F80807');
  await page.getByLabel('计划包数', { exact: true }).fill('3');
  await page.getByLabel('计划吨数', { exact: true }).fill('0.4321');
  await page.getByRole('button', { name: '复制行' }).click();
  await page.getByLabel('计划包数', { exact: true }).nth(1).fill('5');
  await page.getByLabel('计划吨数', { exact: true }).nth(1).fill('1.2345');
  const totals = page.locator('.receipt-totals');
  for (const value of ['2 行', '8 包', '1.6666 吨']) await expect(totals).toContainText(value);
  const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/outbound') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '创建出库计划' }).click();
  const saved = detailSchema.parse((await (await response).json()).data);
  expect(saved.lines.map((l) => [l.productCode, l.plannedPackages, l.plannedWeightGrams])).toEqual([
    ['ACR-032', 3, 432100],
    ['ACR-032', 5, 1234500],
  ]);
  await expect(page).toHaveURL('/outbound/' + saved.id);
});

for (const width of [1440, 1280])
  test(`部分发货编辑 ${width} 原行余额、包吨下限及焦点`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
    const order = await shipmentOrder(page, true);
    const shipped = await post(page, '/outbound/' + order.id + '/shipments', {
      revision: order.revision,
      digest: order.digest,
      lines: [
        { lineId: order.lines[0]!.id, actualPackages: 0, actualWeightGrams: 0 },
        { lineId: order.lines[1]!.id, actualPackages: 6, actualWeightGrams: 1800000 },
      ],
    });
    expect(shipped.status()).toBe(200);
    await page.goto('/outbound/' + order.id + '/edit');
    const row = page.getByRole('table', { name: '计划明细' }).getByRole('row').last();
    // P15-C：逐行余额与下限合并为明细表下方的同一条跨行提示（P15_SPEC §5⑤/2.1）。
    const notice = page.locator('.plan-partial-notice');
    await expect(notice).toContainText('第 2 行计划 10 包 / 3.0000 吨');
    await expect(notice).toContainText('有效已发 6 包 / 1.8000 吨');
    await expect(notice).toContainText('待发 4 包 / 1.2000 吨');
    await expect(page.getByRole('button', { name: '添加商品' })).toHaveCount(0);
    const primary = page.getByRole('button', { name: '保存修改' });
    for (const [label, invalid, valid] of [
      ['计划包数', '5', '9'],
      ['计划吨数', '1.7', '2.5'],
    ] as const) {
      const field = row.getByLabel(label, { exact: true });
      await field.fill(invalid);
      // 低于有效已发：唯一主操作禁用，跨行提示转 error 并保持可见（不被吸底栏遮挡）。
      await expect(primary).toBeDisabled();
      await expect(notice).toContainText('计划数量低于有效已发，暂不能保存');
      await expect(notice).toContainText('第 2 行计划不得低于有效已发 6 包 / 1.8000 吨');
      const error = notice.getByText('第 2 行计划不得低于有效已发 6 包 / 1.8000 吨', { exact: true });
      // 跨行提示在明细表下方（两行明细时可能在首屏之下），滚到视口中部后再断言「可见且不被吸底栏遮挡」。
      await notice.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await expect(error).toBeInViewport({ ratio: 1 });
      const footer = await page.locator('.receipt-submit').boundingBox();
      const errorBox = await error.boundingBox();
      expect(errorBox!.y + errorBox!.height).toBeLessThanOrEqual(footer!.y);
      await expect(field).toBeInViewport({ ratio: 1 });
      if (label === '计划包数')
        await page.screenshot({ path: `.local/evidence/outbound-editor-c/edit-${width}.png`, animations: 'disabled' });
      await field.fill(valid);
      await expect(primary).toBeEnabled();
      await expect(notice).toContainText('按新计划试算（未提交本单）');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByRole('button', { name: '保存修改' }).click();
    await expect(page).toHaveURL('/outbound/' + order.id);
  });

test('终态直达编辑地址显示回执入口', async ({ page }) => {
  const order = await shipmentOrder(page);
  const done = await post(page, '/outbound/' + order.id + '/shipments', {
    revision: order.revision,
    digest: order.digest,
    lines: [{ lineId: order.lines[0]!.id, actualPackages: 100, actualWeightGrams: 30000000 }],
  });
  expect(done.status()).toBe(200);
  await page.goto('/outbound/' + order.id + '/edit');
  await expect(page.getByRole('link', { name: '返回计划详情' })).toHaveAttribute('href', '/outbound/' + order.id);
  await expect(page.getByRole('button', { name: '保存修改' })).toHaveCount(0);
});

test('混合差异在行内和复核弹窗按单位独立着色', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto('/outbound/' + order.id);
  await inputShipment(page, 99, '30.3');
  const check = async (area: Locator) => {
    const under = area.getByText('−1 包', { exact: true }),
      over = area.getByText('+0.3000 吨', { exact: true });
    await expect(under).toBeVisible();
    const color = (el: Locator) => el.evaluate((n) => getComputedStyle(n).color);
    expect(await color(under)).toBe(await color(area.getByText('包欠发', { exact: true })));
    expect(await color(over)).toBe(await color(area.getByText('吨溢发', { exact: true })));
    expect(await color(under)).not.toBe(await color(over));
    await expect(over).toHaveClass(/ant-typography-warning/);
    await expect(under).not.toHaveClass(/ant-typography-(warning|danger|secondary)/);
  };
  await check(page.getByTestId('actual-lines'));
  await page.getByRole('textbox', { name: '溢发原因 1' }).fill('本车增重');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await check(page.getByRole('dialog'));
});

test('编辑保存丢响应后轮询已更新，仍按原键原正文重试', async ({ page }) => {
  const order = await shipmentOrder(page);
  const path = '/api/v1/outbound/' + order.id;
  await page.goto('/outbound/' + order.id + '/edit');
  await openSupplement(page);
  await page.getByLabel('单据备注（选填）', { exact: true }).fill('本车计划已核对');
  const sent: { key: string | undefined; body: string | null }[] = [];
  let savedRevision = 0;
  await page.route('**' + path, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    sent.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    savedRevision = detailSchema.parse((await response.json()).data).revision;
    if (sent.length === 1) return route.abort('failed');
    await route.fulfill({ response });
  });
  const refreshed = page.waitForResponse(
    async (r) =>
      r.url().endsWith(path) &&
      r.request().method() === 'GET' &&
      savedRevision > 0 &&
      (await r.json()).data.revision === savedRevision,
  );
  await page.getByRole('button', { name: '保存修改' }).click();
  await refreshed;
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(page).toHaveURL('/outbound/' + order.id);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(savedRevision).toBe(order.revision + 1);
});
