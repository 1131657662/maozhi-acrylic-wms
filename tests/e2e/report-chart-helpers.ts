import { expect, type Page } from '@playwright/test';
import { e2eDatabase } from './inventory-helpers';
import { seedB3cFixtures } from '../../scripts/report-derived-fixtures';

export const chartReports = [
  { kind: 'stock-summary', query: 'fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P', cards: 5 },
  { kind: 'aging', query: 'fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=2026-03-03&product=B3C-FIFO', cards: 4 },
] as const;
export async function seedChartEvidence() {
  const db = e2eDatabase();
  try {
    const row = await db.get("SELECT COUNT(*) AS count FROM stock_aggregate WHERE product_code='B3C-DAY'");
    if (Number(row?.count ?? 0) === 0) await seedB3cFixtures(db);
  } finally {
    await db.close();
  }
}
export function reportResponse(
  page: Page,
  kind: string,
  basis = 'posted',
  range?: { fromDay: string; toDay: string },
) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith(`/web/reports/${kind}`) &&
      url.searchParams.get('basis') === basis &&
      (!range ||
        (url.searchParams.get('fromDay') === range.fromDay && url.searchParams.get('toDay') === range.toDay))
    );
  });
}
export async function openChart(page: Page, report: (typeof chartReports)[number]) {
  const pending = reportResponse(page, report.kind);
  await page.goto(`/reports/${report.kind}?scope=inventory&basis=posted&${report.query}`);
  const response = await pending;
  expect(response.status()).toBe(200);
  // P18：收发存趋势默认折叠，展开后才绘制；库龄完整五档直接绘制。
  if (report.kind === 'stock-summary')
    await page.getByRole('button', { name: '展开趋势' }).click();
  if (report.kind === 'stock-summary')
    await expect(page.getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  else await expect(page.getByTestId('report-aging-five')).toBeVisible();
  return (await response.json()).data;
}
export async function setReportRange(page: Page, fromDay: string, toDay: string) {
  const inputs = page.locator('.ant-picker-range input');
  // RangePicker 是受控组件：先显式聚焦/展开再填值，避免 fill 与表单初始化/重渲染竞态把起点回退成旧默认值。
  await inputs.nth(0).click();
  await inputs.nth(0).fill(fromDay);
  await inputs.nth(0).press('Tab');
  await inputs.nth(1).click();
  await inputs.nth(1).fill(toDay);
  await inputs.nth(1).press('Tab');
  await page.keyboard.press('Escape');
  await expect(inputs.nth(0)).toHaveValue(fromDay);
  await expect(inputs.nth(1)).toHaveValue(toDay);
  await page.getByRole('button', { name: /查\s*询/ }).click();
}
