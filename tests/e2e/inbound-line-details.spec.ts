import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, type Locator } from '@playwright/test';
import { test } from './list-test';

test('入库三个下拉内建档，商品回填发起行', async ({ page }) => {
  await page.goto('/inbound/new');
  const popup = page.locator('.ant-select-dropdown:visible');
  for (const label of ['货主', '仓库']) {
    const create = page.getByRole('button', { name: '新建' + label + '档案', exact: true });
    await expect(create).toHaveCount(0);
    await page.getByLabel(label, { exact: true }).click();
    await popup.getByRole('button', { name: '新建' + label + '档案', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /^取\s*消$/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await popup.locator('.ant-select-item-option').filter({ hasText: '合成货主' }).first().click();
  const rows = page.locator('.receipt-line');
  await rows.first().getByRole('combobox').fill('ACR-032');
  await popup.locator('.ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByRole('button', { name: '添加商品' }).click();
  const product = rows.nth(1).getByRole('combobox');
  await product.fill('待新建-' + randomUUID());
  await expect(popup.getByText('暂无匹配商品')).toBeVisible();
  await product.press('Tab');
  const create = popup.getByRole('button', { name: '新建商品档案', exact: true });
  await expect(create).toBeFocused();
  await create.press('Enter');
  const drawer = page.getByRole('dialog');
  // P2-1：商品按「货主 + 品名 + 规格」建档，界面不再填写内部编码（新商品 code 即 UUID，不展示）。
  // P8-F：从行内新建商品时预填并锁定当前货主，保存后自动选中。
  await expect(drawer.getByLabel('货主', { exact: true })).toBeDisabled();
  await expect(
    drawer.locator('.ant-form-item').filter({ hasText: '货主' }).first().locator('.ant-select-content'),
  ).toContainText('合成货主');
  await drawer.getByLabel('品名', { exact: true }).fill('明细建档样本');
  await drawer.getByLabel('规格', { exact: true }).fill('1.5dtex * 38mm');
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(rows.first()).toContainText('ACR-032');
  await expect(rows.nth(1)).toContainText('明细建档样本');
  // 内部 UUID 编码不上屏：只看选择器可见内容（行内无障碍播报节点不算界面文案）。
  const selectedLabel = rows.nth(1).locator('.ant-select-content').first();
  await expect(selectedLabel).toContainText('明细建档样本');
  expect(await selectedLabel.innerText()).not.toMatch(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  );
});

async function checkNumericField(input: Locator, placeholder: string) {
  await expect(input).toHaveAttribute('placeholder', placeholder);
  const width = async () => (await input.boundingBox())!.width;
  const initial = await width();
  await input.hover();
  expect(await width()).toBe(initial);
  await input.focus();
  expect(await width()).toBe(initial);
  await input.blur();
  expect(await width()).toBe(initial);
  const fits = await input.evaluate((element: HTMLInputElement) => {
    const style = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = style.font;
    return context.measureText(element.placeholder).width <= element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });
  expect(fits).toBe(true);
}

for (const viewport of [{ width: 1440, height: 960 }, { width: 1280, height: 800 }]) {
  test('明细列宽、数字占位与下拉入口 ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/inbound/new');
    // P5-0：商品下拉必须先选货主才可用。
    await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '合成货主' }).first().click();
    const row = page.locator('.receipt-line');
    await row.scrollIntoViewIfNeeded();
    await expect(row.locator('[aria-label="plus"], .ant-input-number-actions, .ant-input-number-handler-wrap')).toHaveCount(0);
    await checkNumericField(row.getByLabel('包数', { exact: true }), '件数');
    await checkNumericField(row.getByLabel('本次总重量（吨）'), '0.0000');
    const bounds = (cells: Locator) => cells.evaluateAll(elements => elements.map(element => {
      const { x, width } = element.getBoundingClientRect();
      return { x, width };
    }));
    const columns = await bounds(page.getByRole('columnheader'));
    expect(await bounds(row.locator(':scope > *'))).toEqual(columns);
    expect(columns.map(column => column.width)).toEqual([56, expect.any(Number), 120, 150, expect.any(Number), 72]);
    expect(columns[1]!.width).toBeGreaterThanOrEqual(240);
    expect(columns[4]!.width).toBeGreaterThanOrEqual(160);
    for (let index = 1; index < columns.length; index++) {
      expect(columns[index]!.x - columns[index - 1]!.x - columns[index - 1]!.width).toBe(8);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    await row.getByRole('combobox').click();
    await expect(page.getByRole('button', { name: '新建商品档案', exact: true })).toBeVisible();
    if (process.env.INBOUND_LINE_DETAILS_EVIDENCE) {
      await page.screenshot({ path: join(process.env.INBOUND_LINE_DETAILS_EVIDENCE, 'inbound-' + viewport.width + '.png'), animations: 'disabled' });
    }
  });
}

test('数字框拒绝带符号和指数的粘贴，接受普通数字', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/inbound/new');
  for (const [label, valid] of [['包数', '3'], ['本次总重量（吨）', '0.4321']] as const) {
    const input = page.getByLabel(label, { exact: true });
    await input.focus();
    await page.evaluate(value => navigator.clipboard.writeText(value), valid);
    await input.press('Control+v');
    await expect(input).toHaveValue(valid);
    for (const forbidden of ['1e2', '1E2', '+4', '-4']) {
      await input.press('Control+a');
      await page.evaluate(value => navigator.clipboard.writeText(value), forbidden);
      await input.press('Control+v');
      await expect(input).toHaveValue(valid);
    }
  }
});
