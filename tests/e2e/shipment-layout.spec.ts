import { expect } from '@playwright/test';
import { shipmentListSchema } from '@wms/contracts';
import { test } from './list-test';
import { shipmentOrder, inputShipment } from './shipment-ui-helpers';

test('AF-054 商品列保持宽度与省略提示，窄屏仅表内横向滚动', async ({ page }) => {
  const order = await shipmentOrder(page, true);
  const name = '腈纶纤维长商品名称用于验证表格单行省略与完整提示'.repeat(3);
  const extras = '合同号：AF054-长合同编号-20261112 · 行备注：这是一条用于验证第二行省略与完整提示的较长备注';
  await page.route(`**/api/v1/outbound/${order.id}/shipments`, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const data = shipmentListSchema.parse(body.data);
    Object.assign(data.lines[0]!, {
      productName: name,
      contractNo: 'AF054-长合同编号-20261112',
      memo: '这是一条用于验证第二行省略与完整提示的较长备注',
    });
    await route.fulfill({ response, json: { ...body, data } });
  });
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 40, '12');
  const table = page.getByTestId('actual-lines');
  const products = table.locator('tbody tr[data-row-key] td:first-child');
  await expect(products.nth(0).locator('.ellipsis')).toHaveCount(2);
  await expect(products.nth(1).locator('.ellipsis')).toHaveCount(1);
  await expect(products.nth(1)).not.toContainText('历史未记录');
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    const scroll = table.locator('.ant-table-content');
    await scroll.evaluate((element) => {
      element.scrollLeft = 0;
    });
    const widths = await table
      .locator('thead th')
      .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().width));
    expect(widths[0]).toBeGreaterThanOrEqual(200);
    widths
      .slice(1)
      .forEach((value, index) => expect(value).toBeCloseTo([140, 140, 140, 170, 130, 180][index]!, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // P8：明细表总宽 1100，1280 下需要表内横向滚动；先把表滚到最右再验证差异列完整可读。
    await scroll.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    const difference = table.locator('tbody tr[data-row-key]').first().locator('td:last-child');
    await expect(difference).toHaveCSS('white-space', 'nowrap');
    await expect(difference.locator('.ant-typography > span')).toHaveText(['−60 包', '−18.0000 吨（欠发）']);
    const differenceFits = await difference.evaluate((cell) => {
      const bounds = cell.getBoundingClientRect();
      const viewport = cell.closest('.ant-table-content')!.getBoundingClientRect();
      const lines = [...cell.querySelectorAll('.ant-typography > span')].map((line) => {
        const range = document.createRange();
        range.selectNodeContents(line);
        return range.getBoundingClientRect();
      });
      return {
        fits: lines.every(
          (line) =>
            line.left >= Math.max(bounds.left, viewport.left) && line.right <= Math.min(bounds.right, viewport.right),
        ),
        twoLines: lines[1]!.top >= lines[0]!.bottom,
        lineRight: lines.map((line) => line.right),
        viewportRight: viewport.right,
        cellWidth: bounds.width,
      };
    });
    console.log('AF054_DIFF_BOUNDS', JSON.stringify({ width, ...differenceFits }));
    expect(differenceFits.fits).toBe(true);
    expect(differenceFits.twoLines).toBe(true);
    await page.getByRole('heading').first().hover();
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    for (const [index, content] of [name, extras].entries()) {
      const text = products.first().locator('.ellipsis').nth(index);
      await expect(text).toHaveCSS('white-space', 'nowrap');
      await text.hover();
      await expect(page.getByRole('tooltip', { name: content, exact: true })).toHaveText(content);
      await page.getByRole('heading').first().hover();
      await expect(page.getByRole('tooltip')).toHaveCount(0);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await scroll.screenshot({
      path: `.local/evidence/b5c-3-af054-retest-table-${width}.png`,
      scale: 'css',
      animations: 'disabled',
    });
    await scroll.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({
      path: `.local/evidence/b5c-3-af054-right-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    console.log('AF054_LAYOUT', JSON.stringify({ width, columnWidths: widths, pageOverflow: false }));
  }
  // This viewport leaves less than the table's 950px minimum inside the detail page.
  await page.setViewportSize({ width: 1200, height: 960 });
  const scroll = table.locator('.ant-table-content');
  expect(await products.first().evaluate((cell) => cell.getBoundingClientRect().width)).toBeGreaterThanOrEqual(200);
  expect(await scroll.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await scroll.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  expect(await scroll.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
