import { expect, type Page } from '@playwright/test';
import { join } from 'node:path';
import { test } from './list-test';
import { mockProduct, searchOptions, searchPopup, selectDemoOwner } from './master-search-helpers';

async function samplePages(page: Page) {
  await page.route('**/api/v1/master/products?**', async route => {
    const params = new URL(route.request().url()).searchParams;
    const number = Number(params.get('page'));
    const word = params.get('q');
    const total = word === '无此商品' ? 0 : word === '精确' ? 1 : 45;
    const start = (number - 1) * 20;
    const items = Array.from({ length: Math.min(20, total - start) }, (_, index) => {
      const suffix = String(start + index + 1).padStart(2, '0');
      return mockProduct('JL-' + suffix, { name: '腈纶短纤 ' + suffix, model: '规格 M' + suffix });
    });
    await route.fulfill({ json: { code: 'OK', message: '', data: { page: number, pageSize: 20, items, total } } });
  });
}
async function capture(page: Page, state: string) {
  const evidence = process.env.MASTER_DROPDOWN_EVIDENCE;
  if (evidence) await page.screenshot({ path: join(evidence, page.viewportSize()!.width + '-' + state + '.png'), animations: 'disabled' });
}
for (const viewport of [{ width: 1440, height: 960 }, { width: 1280, height: 800 }]) {
  test('主数据面板宽度、单页、多页、空态与复制 ' + viewport.width, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize(viewport);
    await samplePages(page);
    await page.goto('/inbound/new');
    await selectDemoOwner(page);
    const input = page.getByLabel('商品', { exact: true });
    const trigger = page.locator('.receipt-line .ant-select');
    const popup = searchPopup(page);
    const rows = searchOptions(page);
    await input.click();
    await expect(popup.getByText('输入编码或名称可搜索')).toBeVisible();
    await expect(rows).toHaveCount(20);
    expect((await popup.boundingBox())!.width).toBeCloseTo((await trigger.boundingBox())!.width, 0);
    await input.fill('腈纶');
    await expect(popup.getByText('1/3', { exact: true })).toBeVisible();
    await expect(popup.getByRole('separator')).toHaveCount(2);
    const previous = popup.getByRole('button', { name: '上一页资料' });
    const next = popup.getByRole('button', { name: '下一页资料' });
    await expect(previous).toBeDisabled();
    await expect(rows.first().locator('.master-select-option')).toHaveCSS('column-gap', '8px');
    await expect(rows.first().locator('.master-select-name')).toHaveCSS('font-size', '14px');
    await expect(rows.first().locator('.master-select-code')).toHaveCSS('font-size', '12px');
    await expect(popup.locator('.master-select-pages')).toHaveCSS('font-size', '12px');
    await expect(popup.locator('.master-select-pages')).toHaveCSS('user-select', 'none');
    await expect(popup.getByRole('separator').first()).toHaveCSS('margin-top', '6px');
    await expect(popup.getByRole('separator').last()).toHaveCSS('margin-bottom', '6px');
    await capture(page, 'multi');
    await input.press('Escape');
    // R1-01：Escape 后等下拉真正隐藏（open=false → popupRender inert 生效）再做 footer 按钮不可聚焦断言；
    // 整轮负载下 React 状态提交晚于立即求值会误判为按钮可聚焦。
    await expect(popup).toBeHidden();
    expect(await page.locator('.master-select-footer button').evaluateAll(buttons => buttons.every(button => {
      (button as HTMLButtonElement).focus();
      return document.activeElement !== button;
    }))).toBe(true);
    await input.click();
    await input.fill('腈纶');
    await expect(next).toBeEnabled();
    const holder = popup.locator('.ant-select-dropdown-list-holder');
    const footer = popup.locator('.master-select-footer');
    const top = (await footer.boundingBox())!.y;
    await holder.evaluate(element => { element.scrollTop = element.scrollHeight; });
    expect(await holder.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect((await footer.boundingBox())!.y).toBe(top);
    await next.click();
    await expect(rows.first()).toContainText('JL-21');
    await expect(input).toHaveValue('腈纶');
    expect(await holder.evaluate(element => element.scrollTop)).toBe(0);
    await next.click();
    await expect(rows.first()).toContainText('JL-41');
    await expect(next).toBeDisabled();
    await previous.click();
    await expect(popup.getByText('2/3', { exact: true })).toBeVisible();
    await input.fill('精确');
    await expect(rows).toHaveCount(1);
    await expect(previous).toHaveCount(0);
    await expect(next).toHaveCount(0);
    await expect(popup.getByRole('separator')).toHaveCount(1);
    await input.hover();
    const copy = rows.getByRole('button', { name: '复制编码', exact: true });
    await expect(copy).toHaveCSS('opacity', '0');
    const name = rows.locator('.master-select-name');
    const geometry = await name.boundingBox();
    expect((await rows.boundingBox())!.height).toBe(36);
    await capture(page, 'single');
    await name.hover();
    await expect(copy).toHaveCSS('opacity', '1');
    expect(await name.boundingBox()).toEqual(geometry);
    await copy.click();
    await expect(rows.getByRole('button', { name: '编码已复制' })).toBeVisible();
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(rows).toHaveAttribute('aria-selected', 'false');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('JL-01');
    await capture(page, 'copy');
    await input.hover();
    await expect(rows.getByRole('button')).toHaveAttribute('tabindex', '-1');
    await input.press('F2');
    await expect(rows.getByRole('button')).toBeFocused();
    await expect(rows.getByRole('button')).toHaveCSS('opacity', '1');
    await page.evaluate(() => navigator.clipboard.writeText(''));
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('JL-01');
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await input.fill('无此商品');
    await expect(popup.getByText('暂无匹配商品')).toBeVisible();
    await expect(popup.getByRole('separator')).toHaveCount(1);
    await expect(next).toHaveCount(0);
    await capture(page, 'empty');
    await popup.getByRole('button', { name: '新建商品档案' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
}
