import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './list-test';

async function expectLeftAlignedReadouts(content: Locator) {
  const offsets = await content.locator('.wms-workbench-kpi-readout').evaluateAll((groups) =>
    groups.map((group) => {
      const left = group.firstElementChild!.getBoundingClientRect().left;
      return {
        fromContent: left - group.getBoundingClientRect().left,
        fromCard: left - group.closest('.ant-card')!.getBoundingClientRect().left,
      };
    }),
  );
  expect(offsets).toHaveLength(4);
  for (const offset of offsets) expect(Math.abs(offset.fromContent)).toBeLessThanOrEqual(1);
  const insets = offsets.map((offset) => offset.fromCard);
  expect(Math.max(...insets) - Math.min(...insets)).toBeLessThanOrEqual(1);
}

/** P13.4：每卡固定三行（标签 / 数值+迷你线 / 一行上下文），不出现只剩说明的空卡。 */
async function expectThreeRows(page: Page) {
  for (const kind of ['inbound', 'outbound', 'pending', 'stocktake'] as const) {
    const card = page.getByTestId(`workbench-${kind}`);
    await expect(card.locator('.wb-kpi-label')).toHaveCount(1);
    await expect(card.locator('.wb-kpi-main')).toHaveCount(1);
    await expect(card.locator('.wb-kpi-context')).toHaveCount(1);
    const context = await card.locator('.wb-kpi-context').evaluate((node) => {
      const style = getComputedStyle(node);
      return { height: node.getBoundingClientRect().height, line: parseFloat(style.lineHeight) };
    });
    expect(context.height, kind).toBeLessThanOrEqual(context.line + 1);
  }
}

for (const [width, height] of [
  [1280, 800],
  [1440, 960],
] as const) {
  test(`工作台 ${width}：侧栏恢复原宽，四指标三行等宽且长吨数完整同行`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.route('**/api/v1/web/dashboard', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.data.today.data.inbound.grams.value = 2_143_314_200;
      await route.fulfill({ response, json: body });
    });
    await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/me' && response.ok()),
      page.goto('/'),
    ]);
    const side = page.locator('aside.ant-layout-sider');
    const toggle = side.locator('.sidebar-collapse-control');
    await expect(side).toHaveCSS('width', width === 1280 ? '64px' : '208px');
    if (width === 1280) {
      // t6：≤1280 默认折叠 64px；显式展开后保持 208px 再核对四卡布局（不直接写存储）。
      await toggle.click();
      await expect(side).toHaveCSS('width', '208px');
    } else {
      await toggle.click();
      await expect(side).toHaveCSS('width', '64px');
      await toggle.click();
      await expect(side).toHaveCSS('width', '208px');
    }
    const content = page.getByTestId('workbench-content');
    const inbound = page.getByTestId('workbench-inbound');
    const value = inbound.getByText('2143.31', { exact: true });
    const unit = inbound.getByText('吨', { exact: true });
    // P13.4：主数 28/36、600；单位 12/20、400。
    await expect(value).toHaveCSS('font-size', '28px');
    await expect(value).toHaveCSS('line-height', '36px');
    await expect(value).toHaveCSS('font-weight', '600');
    await expect(unit).toHaveCSS('font-size', '12px');
    await expect(unit).toHaveCSS('line-height', '20px');
    await expect(unit).toHaveCSS('font-weight', '400');
    await expectLeftAlignedReadouts(content);
    await expectThreeRows(page);
    const numberBox = (await value.boundingBox())!;
    const unitBox = (await unit.boundingBox())!;
    const card = (await inbound.boundingBox())!;
    expect(numberBox.x).toBeGreaterThanOrEqual(card.x);
    // 长吨数（2,143.31）不换行、不缩字：单行高度不超过一行 36px 行高。
    expect(numberBox.height).toBeLessThanOrEqual(40);
    expect(unitBox.x - numberBox.x - numberBox.width).toBeCloseTo(4, 0);
    expect(unitBox.x + unitBox.width).toBeLessThanOrEqual(card.x + card.width);
    expect(unitBox.y).toBeGreaterThanOrEqual(numberBox.y);
    expect(unitBox.y + unitBox.height).toBeLessThanOrEqual(numberBox.y + numberBox.height);
    // 迷你线在数值右侧同一行（不是独立一行）。
    const sparkBox = (await inbound.locator('.wb-spark').boundingBox())!;
    expect(sparkBox.x).toBeGreaterThan(numberBox.x + numberBox.width);
    expect(sparkBox.y).toBeGreaterThanOrEqual(numberBox.y);
    expect(sparkBox.y + sparkBox.height).toBeLessThanOrEqual(numberBox.y + numberBox.height + 6);
    // 四列同排等宽、等高（±2）、首末卡贴内容区两端、数字带 ≤112px。
    const cards = await content
      .locator('.wms-workbench-kpis .ant-card')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
    const bounds = (await content.boundingBox())!;
    expect(cards).toHaveLength(4);
    for (const box of cards) {
      expect(box.y).toBe(cards[0]!.y);
      expect(Math.abs(box.height - cards[0]!.height)).toBeLessThanOrEqual(2);
      expect(Math.abs(box.width - cards[0]!.width)).toBeLessThanOrEqual(1);
      expect(box.height).toBeLessThanOrEqual(112);
    }
    expect(cards[0]!.x).toBeCloseTo(bounds.x, 0);
    expect(cards[3]!.right).toBeCloseTo(bounds.x + bounds.width, 0);
    // 类型 chips 在本视口首屏可见（P13 队列取代 2×2 分组链接）。
    const todos = page.getByTestId('workbench-todos');
    for (const name of [/进行中盘点/, /已扫码超时/])
      await expect(todos.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
  });
}
