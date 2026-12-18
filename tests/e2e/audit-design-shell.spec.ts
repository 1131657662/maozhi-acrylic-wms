import { expect } from '@playwright/test';
import { test } from './list-test';
import { auditPageFixture } from './audit-page-fixture';

for (const width of [1440, 1280]) {
  test(`B6j-2 audit shells use tokens and retain empty/filter/export actions at ${width}`, async ({ page }) => {
    test.setTimeout(180000);
    const fixture = await auditPageFixture();
    await page.setViewportSize({ width, height: 960 });
    await page.goto(`/audit?keyword=${encodeURIComponent(fixture.marker)}`);
    // 冷启动作为首个 spec 时 Umi 仍在编译壳：先等 ProLayout 壳出现，避免把 Bundling 当页面失败。
    await expect(page.locator('aside.ant-layout-sider')).toBeVisible({ timeout: 120000 });
    await expect(page.getByTestId('audit-list').locator('tbody tr[data-row-key]')).toHaveCount(5);
    const title = page.getByRole('heading', { name: '操作记录', exact: true });
    await expect(title).toHaveCSS('font-size', '20px');
    await expect(title).toHaveCSS('font-weight', '600');
    await expect(title.locator('xpath=../span')).toHaveCSS('font-size', '16px');
    const filter = page.getByTestId('list-filters');
    await expect(filter).toHaveCSS('border-radius', '12px');
    await expect(filter.locator(':scope > .ant-card-body')).toHaveCSS('padding', '24px');
    const stats = page.getByTestId('audit-statistics');
    await expect(stats.locator('strong').first()).toHaveCSS('font-size', '28px');
    await expect(stats.locator('strong').first()).toHaveCSS('line-height', '36px');
    await expect(stats.locator('strong').first()).toHaveCSS('font-weight', '600');
    await expect(stats.getByRole('button', { name: '失败数', exact: true })).toHaveCSS('font-size', '12px');
    // P22 B 布局：统计 → 分类/紧凑筛选 → 结果，顺序在上、结果上移；分类条与常用条件保持可见。
    await expect(page.getByRole('tablist', { name: '操作分类' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: '关键字' })).toBeVisible();
    await expect(page.getByRole('button', { name: '高级筛选', exact: true })).toBeVisible();
    const statsBox = await stats.boundingBox();
    const filterBox = await filter.boundingBox();
    const resultsBox = await page.getByTestId('list-results').boundingBox();
    expect(statsBox && filterBox && resultsBox).toBeTruthy();
    expect(statsBox!.y).toBeLessThan(filterBox!.y);
    expect(filterBox!.y).toBeLessThan(resultsBox!.y);
    await expect(page.getByTestId('audit-list').getByTestId('design-status-tag').first().locator('svg')).toBeVisible();
    await page.getByText('时间线', { exact: true }).click();
    await expect(page.getByTestId('audit-timeline').locator('.ant-card')).toHaveCount(4);
    await expect(page.getByTestId('audit-timeline').getByRole('heading').first()).toHaveCSS('font-size', '16px');
    await page.getByRole('button', { name: '导出', exact: true }).click();
    await expect(page.getByTestId('audit-list')).toBeVisible();
    await expect(page.getByRole('radio', { name: '当前页 · 5 条' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click();
    await page.goto(`/audit?keyword=${encodeURIComponent(fixture.marker + '-无结果')}`);
    const empty = page.getByTestId('audit-list').getByRole('status').filter({ hasText: '该时间范围内没有操作记录' });
    await expect(empty).toContainText('该时间范围内没有操作记录');
    expect((await empty.boundingBox())!.height).toBeLessThanOrEqual(120);
    await empty.getByRole('button', { name: '调整筛选' }).click();
    await expect(page.locator('#audit-filters')).toBeVisible();
    await page.getByText('时间线', { exact: true }).click();
    await expect(page.getByTestId('audit-timeline').getByRole('status')).toContainText('该时间范围内没有操作记录');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
