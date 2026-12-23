import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from './list-test';

for (const width of [1440, 1366, 1280, 2560]) {
  test(`入库两卡与明细表在 ${width} 宽度对齐，车号区分已有与将新建`, async ({ page }) => {
    const height = width === 1280 ? 800 : width === 1366 ? 768 : width === 2560 ? 1440 : 960;
    await page.setViewportSize({ width, height });
    const plate = `沪A${randomUUID().slice(0, 8).toUpperCase()}`;
    const added = await page.request.post('/api/v1/master/vehicles', {
      headers: { Origin: E2E_WEB_ORIGIN },
      data: { plate },
    });
    expect(added.ok()).toBe(true);
    await page.goto('/inbound/new');
    const cards = page.locator('section.receipt-section');
    // P15-C B 顺序：① 往来方与运输 → ② 商品明细 → ③ 补充信息（折叠区没有 h2）。
    await expect(cards.locator('h2')).toHaveText(['货主与运输信息', '商品明细']);
    await expect(cards.first().locator('label')).toHaveText([
      '货主',
      '仓库',
      '送货人',
      '车号（选填）',
      '柜号（选填）',
    ]);
    await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'false');
    const input = page.getByLabel('车号（选填）', { exact: true });
    await input.fill(plate.toLowerCase());
    await expect(cards.first().getByText('已有', { exact: true })).toBeVisible();
    await input.press('Escape');
    await input.fill(`${plate}9`);
    await expect(cards.first().getByText('将新建车号', { exact: true })).toBeVisible();
    await expect(page.locator('.receipt-submit').getByText('本单登记合计（未入账）')).toBeVisible();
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
    // P15-C：三张卡（往来方/明细/补充信息）共用卡片圆角；卡片间距收到 8px，补充信息卡片纵向更薄。
    // 矮视口（≤850，对应 1366×768 / 1280×800）走紧凑模式：卡片纵向内边距收到 8px。
    const vertical = height <= 850 ? '8px' : '16px';
    expect(sizes).toEqual([
      { padding: `${vertical} 24px`, radius: '12px', gap: 0 },
      { padding: `${vertical} 24px`, radius: '12px', gap: 8 },
      { padding: '8px 24px', radius: '12px', gap: 8 },
    ]);
    // P15_SPEC §2.3：1440 三列、1280 两列。
    expect(
      await page
        .locator('.receipt-parties .receipt-fields')
        .first()
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
    ).toBe(width <= 1280 ? 2 : 3);
    await input.press('Escape');
    await page.evaluate(() => window.scrollTo(0, 0));
    const viewport = page.locator('.receipt-table-scroll');
    // P15_SPEC §2.3：1280 明细表不再需要 80px 表内横滚（表宽随容器收缩）。
    expect(await viewport.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(false);
    const editor = (await page.locator('.receipt-editor').boundingBox())!;
    expect(editor.width).toBeLessThanOrEqual(1400);
    const table = page.getByRole('table', {name: '商品明细'});
    await expect(table.getByRole('columnheader')).toHaveText(['序号','商品','包数','本次总重量（吨）','行备注','操作']);
    if (width === 1440 || width === 1366) {
      const header = (await table.getByRole('row').first().boundingBox())!;
      const firstRow = (await table.getByRole('row').nth(1).boundingBox())!;
      const submit = (await page.locator('.receipt-submit').boundingBox())!;
      expect(header.y).toBeGreaterThanOrEqual(0);
      expect(firstRow.y).toBeGreaterThanOrEqual(header.y + header.height);
      expect(firstRow.y + firstRow.height).toBeLessThanOrEqual(Math.min(submit.y, page.viewportSize()!.height));
      expect(firstRow.height).toBeCloseTo(56, 0);
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator('.receipt-totals')).toHaveCount(1);
    await expect(page.getByLabel('单据备注（选填）')).toHaveAttribute('rows','2');
    // P15-C：业务日期与单据类型已收进补充信息，首屏不再出现日期/类型控件。
    await expect(cards.first().locator('.ant-picker')).toHaveCount(0);
    await page.getByRole('button', { name: /^补充信息/ }).click();
    await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'true');
    const supplement = page.locator('.receipt-supplement');
    const date = supplement.locator('.ant-picker');
    const type = supplement.locator('.ant-select').first();
    const boxes = [(await date.boundingBox())!, (await type.boundingBox())!];
    expect(boxes[0]!.height).toBe(32);
    expect(boxes[1]!.height).toBe(32);
    expect(boxes[0]!.y).toBeCloseTo(boxes[1]!.y,0);
    // 矮视口下标签与控件同行，控件宽度 = 本列宽 - 标签宽（业务日期标签多一个说明图标）；
    // 因此改为断言「两列等宽且两个控件都占满本列剩余宽度」（取代旧的等宽断言）。
    const cells = await supplement
      .locator('.ant-form-item')
      .evaluateAll((items) =>
        items.slice(0, 2).map((item) => {
          const rect = item.getBoundingClientRect();
          return { width: Math.round(rect.width), right: Math.round(rect.right) };
        }),
      );
    expect(Math.abs(cells[0]!.width - cells[1]!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(boxes[0]!.x + boxes[0]!.width - cells[0]!.right)).toBeLessThanOrEqual(4);
    expect(Math.abs(boxes[1]!.x + boxes[1]!.width - cells[1]!.right)).toBeLessThanOrEqual(4);
    await page.evaluate(() => window.scrollTo(0,0));
    if (process.env.INBOUND_VIEWPORT_EVIDENCE) {
      const row = (await table.getByRole('row').nth(1).boundingBox())!;
      const footer = (await page.locator('.receipt-submit').boundingBox())!;
      console.log('INBOUND_VIEWPORT', JSON.stringify({ width, height: page.viewportSize()!.height, editorWidth: editor.width,
        firstRowBottom: row.y + row.height, footerTop: footer.y, dateWidth: boxes[0]!.width, typeWidth: boxes[1]!.width,
        pageWidth: await page.evaluate(() => document.documentElement.scrollWidth),
        table: await viewport.evaluate(el => [el.clientWidth, el.scrollWidth]) }));
      await page.screenshot({path: '.local/evidence/inbound-lines-and-copy/after-' + width + '.png', animations: 'disabled'});
    }
  });
}

test('明细键盘增行、删除首行及重置均保留正确的确认边界', async ({ page }) => {
  await page.goto('/inbound/new');
  // P5-0：商品下拉必须先选货主才可用。
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '合成货主' })
    .first()
    .click();
  const field = (label: string) => page.getByLabel(label, {exact: true});
  await field('包数').fill('3');
  await field('行备注').press('Enter');
  await expect(field('商品').nth(1)).toBeFocused();
  await field('商品').nth(1).press('Tab');
  await expect(field('包数').nth(1)).toBeFocused();
  await field('包数').nth(1).fill('5');
  await page.getByRole('button', {name:'删除第 1 行'}).click();
  await expect(field('包数')).toHaveCount(2);
  await page.getByRole('button', {name:'确认删除'}).click();
  await expect(field('包数')).toHaveValue('5');
  await expect(page.getByRole('rowheader')).toHaveText(['1']);
  await expect(page.getByRole('button', {name:'删除第 1 行'})).toBeDisabled();
  await page.getByRole('button', {name:'重置表单'}).click();
  await page.getByRole('tooltip', { name: /清空本次登记/ }).getByRole('button', {name:/^取\s*消$/}).click();
  await expect(field('包数')).toHaveValue('5');
  await page.getByRole('button', {name:'重置表单'}).click();
  await page.getByRole('button', {name:'确认重置'}).click();
  await expect(field('包数')).toHaveValue('');
  await expect(page.locator('.receipt-submit')).toContainText('0.0000 吨');
});

test('工作台车号单据链接进入实际入库详情', async ({ page }) => {
  const plate = `A${randomUUID().slice(0, 8)}`;
  await page.goto('/inbound/new');
  for (const [label, code] of [
    ['货主', '合成货主'],
    ['仓库', 'DEMO-WH'],
    ['商品', 'ACR-032'],
  ] as const) {
    await page.getByLabel(label, { exact: true }).fill(code);
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: label === '货主' ? '合成货主' : code })
      .first()
      .click();
  }
  await page.getByLabel('包数', { exact: true }).fill('2');
  await page.getByLabel('本次总重量（吨）').fill('0.2000');
  await page.getByLabel('车号（选填）', { exact: true }).fill(plate);
  await expect(page.getByText('将新建车号', { exact: true })).toBeVisible();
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
  // P13：车号/目录/交接收进默认收起的「车号、目录与交接」折叠带，先展开再取该车的单据链接。
  const band = page.getByTestId('workbench-evidence-band');
  await expect(band.locator('.wb-vehicle-chip:visible')).toHaveCount(0);
  await page.getByText('车号、目录与交接', { exact: true }).click();
  const link = band
    .locator('.wb-evidence-block')
    .filter({ has: page.getByRole('heading', { name: '今日车号关联单据', exact: true }) })
    .getByRole('link', { name: receipt.receiptNo, exact: true });
  await expect(link).toHaveAttribute('href', `/inbound/${receipt.id}`);
  await link.click();
  await expect(page).toHaveURL(`/inbound/${receipt.id}`);
});
