import { expect, type Page, type Locator } from '@playwright/test';

async function box(locator: Locator) {
  await expect(locator).toBeVisible();
  return (await locator.boundingBox())!;
}

async function equalColumns(row: Locator, expected: number) {
  const cells = await row.locator(':scope > div').evaluateAll((items) =>
    items.map((item) => {
      const { width, top } = item.getBoundingClientRect();
      return { width, top };
    }),
  );
  expect(cells).toHaveLength(expected);
  for (const cell of cells) {
    expect(cell.top).toBe(cells[0].top);
    expect(Math.abs(cell.width - cells[0].width)).toBeLessThanOrEqual(1);
  }
}

export async function assertDetailGeometry(page: Page, parent: string, width: number, state: string) {
  const arrow = page.getByRole('link', { name: '返回' + parent });
  await arrow.hover();
  const tip = page.getByRole('tooltip', { name: '返回' + parent });
  const popup = tip.locator('xpath=ancestor::*[contains(@class,"ant-tooltip-placement-")][1]');
  await expect(popup).toHaveClass(/ant-tooltip-placement-bottom(?:\s|$)/);
  const title = await box(page.locator('.object-heading h1'));
  const back = await box(arrow);
  const gap = title.x - back.x - back.width;
  expect(gap).toBeGreaterThanOrEqual(8);
  const overlay = await box(popup);
  for (const node of await page.locator('.object-heading h1,.object-heading .ant-tag').all()) {
    const b = await box(node);
    expect(overlay.y).toBeGreaterThanOrEqual(b.y + b.height);
  }
  const badge = page.getByTestId('header-unread-badge').locator('.ant-badge');
  const bell = await box(badge.locator('svg'));
  const count = await box(badge.locator('sup'));
  expect(count.x + count.width / 2).toBeGreaterThanOrEqual(bell.x + bell.width - 3);
  expect(count.y + count.height / 2).toBeLessThanOrEqual(bell.y + 3);
  // P8-D：入库摘要为 6 项（缺失项不渲染）；P21 在车号后新增柜号（空值为 —、不过滤），该夹具可见 5 项。
  // 出库 `.object-facts` 末尾 dl 仍为 3 项发货指标（车号/柜号摘要位于前一个 facts dl，不在此计数内）。
  await equalColumns(page.locator('.object-facts dl').last(), parent === '入库记录' ? 5 : 3);
  if (parent === '入库记录') {
    await expect(page.getByTestId('object-audit-timeline')).toContainText('暂无操作记录');
    const crumb = await box(page.locator('.app-header-breadcrumbs > :first-child'));
    console.log('HEADER_GEOMETRY', JSON.stringify({ width, state, crumbX: crumb.x, titleX: title.x, gap }));
    await page.screenshot({
      path: `.local/evidence/app-header-detail-fixes/detail-${width}-${state}.png`,
      animations: 'disabled',
    });
  }
}
