import { test, expect } from '@playwright/test';
import { calendarCell, drawn, legend, observeHeatmap } from './heatmap-canvas';
import { origin, path, serveDashboard, snapshot } from './heatmap-offline-fixture';

test.beforeEach(async ({ page }) => {
  await observeHeatmap(page);
});

test('outbound-only days use solid throughput bands and show signed net tonnes', async ({ page }) => {
  await serveDashboard(page, () => snapshot([-3_000_000]));
  await page.goto(origin + path);
  await expect.poll(() => legend(page)).toEqual(['(0, 3] 吨']);
  const day = await calendarCell(page, 0);
  expect(day.colors).toBe(1);
  await day.hover();
  await expect
    .poll(async () => (await drawn(page)).filter((text) => /^(吞吐量：|入库：|出库：|净额：)/.test(text)))
    .toEqual(['吞吐量：3.0000 吨', '入库：0.0000 吨', '出库：-3.0000 吨', '净额：-3.0000 吨']);
});

test('mixed window: ordered legend, merged quantiles, unknown stripes and solid zero are rendered', async ({
  page,
}) => {
  const values = [null, null, 0, 1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 0].map((value) =>
    value === null ? null : value * 1_000_000,
  );
  await serveDashboard(page, () => snapshot(values));
  await page.goto(origin + path);
  await expect.poll(() => legend(page)).toEqual(['零', '(0, 1] 吨', '(1, 2] 吨', '(2, 4] 吨', '(4, 6] 吨', '未知']);
  await expect.poll(() => drawn(page)).toContain('相对强度，按当前窗口分布 · 本窗口分位点重合，合并为 4 档');
  const unknown = await calendarCell(page, 0);
  expect(unknown.colors).toBeGreaterThan(1);
  expect((await calendarCell(page, 2)).colors).toBe(1);
  await unknown.hover();
  await expect.poll(() => drawn(page)).toContain('未知：系统可核验起点之前的日期不可核验');
  expect((await drawn(page)).filter((text) => /^(吞吐量：|入库：|出库：|净额：)/.test(text))).toEqual([]);
  await (await calendarCell(page, 3)).hover();
  await expect.poll(() => drawn(page)).toContain('吞吐量：1.0000 吨');
});

test('equal inbound and outbound remain visible even when the net amount is zero', async ({ page }) => {
  const data = snapshot([0]);
  Object.assign(data.heatmap.data!.days[0]!, {
    inboundGrams: 5_000_000,
    outboundGrams: -5_000_000,
    throughputGrams: 10_000_000,
    netGrams: 0,
  });
  await serveDashboard(page, () => data);
  await page.goto(origin + path);
  await expect.poll(() => legend(page)).toEqual(['零', '(0, 10] 吨']);
  await (await calendarCell(page, 0)).hover();
  await expect.poll(() => drawn(page)).toContain('吞吐量：10.0000 吨');
  await expect.poll(() => drawn(page)).toContain('净额：0.0000 吨');
});

for (const [state, value, reason] of [
  ['empty', 0, '本期间无收发'],
  ['unverifiable', null, '系统可核验起点之前的日期不可核验'],
  ['error', -1, '获取热力数据失败'],
] as const) {
  test(`${state}: reason is visible without a calendar or legend`, async ({ page }) => {
    const data = snapshot([value]);
    if (state === 'error') Object.assign(data.heatmap, { verification: 'failed', reason });
    await serveDashboard(page, () => data);
    await page.goto(origin + path);
    const chart = page.getByTestId('analysis-近 183 日收发热力').getByTestId('chart');
    await expect(chart).toHaveAttribute('data-state', state);
    await expect(chart).toContainText(reason);
    await expect(chart.locator('canvas')).toHaveCount(0);
    expect(await legend(page)).toEqual([]);
  });
}

test('no cache shows an error; failed background refresh preserves cached calendar and retry restores it', async ({
  page,
}) => {
  let result: ReturnType<typeof snapshot> | null = null;
  await serveDashboard(page, () => result);
  await page.clock.install();
  await page.goto(origin + path);
  const retry = page.getByRole('button', { name: '重试' });
  await expect(retry).toBeVisible();
  await expect(page.getByTestId('analysis-content')).toHaveCount(0);
  result = snapshot([-3_000_000]);
  await retry.click();
  await expect.poll(() => legend(page)).toEqual(['(0, 3] 吨']);
  result = null;
  await page.clock.fastForward(31_000);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
  });
  await expect(retry).toBeVisible();
  const chart = page.getByTestId('analysis-近 183 日收发热力').getByTestId('chart');
  await expect(chart).toHaveAttribute('data-state', 'ready');
  await expect(chart.locator('canvas').first()).toBeVisible();
  result = snapshot([0]);
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(chart).toContainText('本期间无收发');
});
