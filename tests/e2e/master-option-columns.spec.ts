import { expect, type Locator, type Page } from '@playwright/test';
import { join } from 'node:path';
import { test } from './list-test';
import { masterPage, mockProduct, searchOptions, searchPopup, selectDemoOwner } from './master-search-helpers';

const longName = '腈纶短纤维原色高收缩试纺批次'.repeat(6);
const longModel = '细旦抗起球规格 3.33dtex × 64mm '.repeat(5);
const samples = [
  ['products', '商品', '短纤', '/inbound/new'],
  ['owners', '货主', '华东纤维厂', '/inbound/new'],
  ['warehouses', '仓库', '成品一库', '/inbound/new'],
  ['customers', '客户', '江南纺织厂', '/outbound/new'],
  ['vehicles', '车牌', '浙B12345', '/outbound/new'],
  ['categories', '商品分类', '腈纶短纤', '/inbound/new'],
] as const;

type Sample = typeof samples[number];
async function openSample(page: Page, [catalog, label, name, url]: Sample) {
  if (catalog === 'vehicles') {
    const items = [name, '浙B12346'].map((plate, i) => ({
      id: i ? '928250d3-38e6-4941-8411-aee355df328e' : '08666621-36c5-46f9-a757-509b2ea09c38',
      plate, normalizedPlate: plate, driver: i ? null : '陈师傅', active: true, source: 'manual', useCount: 1, lastUsedAt: null,
    }));
    await page.route('**/api/v1/master/vehicles?**', route => route.fulfill({
      json: { code: 'OK', message: '', data: { items, page: 1, pageSize: 20, total: items.length } },
    }));
  } else {
    const ownerContact =
      catalog === 'owners' ? { contact: '陈敏', phone: '13800000000', address: '上海市合成路 1 号' } : {};
    await page.route('**/api/v1/master/' + catalog + '?**', route => masterPage(route, [
      mockProduct('123', { name, model: catalog === 'products' ? longModel : null, ...ownerContact }),
      mockProduct('124', { name: catalog === 'products' ? longName : name + '二部', model: null, ...ownerContact }),
    ]));
  }
  await page.goto(url);
  if (catalog === 'products' || catalog === 'categories') await selectDemoOwner(page);
  if (catalog === 'categories') {
    await page.getByLabel('商品', { exact: true }).click();
    await searchPopup(page).getByRole('button', { name: '新建商品档案' }).click();
    await page.getByRole('dialog').evaluate(async dialog => {
      await Promise.allSettled(dialog.getAnimations({ subtree: true }).map(animation => animation.finished));
    });
  }
  const input = page.getByLabel(label, { exact: true });
  if (catalog === 'vehicles') await input.fill('浙B');
  else await input.click();
  await expect(searchOptions(page)).toHaveCount(2);
  return input;
}

async function tracks(row: Locator) {
  return row.locator('.master-select-option > *').evaluateAll(cells => cells.map(cell => {
    const { x, width } = cell.getBoundingClientRect();
    return { x, width };
  }));
}

async function checkClipping(page: Page, cell: Locator, clipped: boolean) {
  const text = cell.locator('.ellipsis');
  expect(await text.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(clipped);
  await text.hover();
  if (clipped) await expect(page.getByRole('tooltip').filter({ hasText: await text.innerText() })).toBeVisible();
  else await expect(text).not.toHaveAttribute('aria-describedby', /.+/);
}

for (const width of [1440, 1280]) {
  for (const sample of samples) {
    const [catalog, label, name] = sample;
    test(`候选四列 ${label} ${width}`, async ({ page, context }) => {
      test.setTimeout(60000);
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
      const input = await openSample(page, sample);
      const hideCode = catalog === 'owners';
      const rows = searchOptions(page);
      const first = rows.first();
      await expect(first.locator('.master-select-name')).toHaveText(name);
      await expect(first.locator('.master-select-code')).toHaveText(catalog === 'vehicles' || hideCode ? '' : '123');
      const model =
        catalog === 'vehicles'
          ? '陈师傅'
          : catalog === 'products'
            ? longModel.trimEnd()
            : catalog === 'owners'
              ? '陈敏 · 上海市合成路 1 号'
              : '';
      await expect(first.locator('.master-select-model')).toHaveText(model);
      await expect(rows.last().locator('.master-select-model')).toHaveText(catalog === 'owners' ? model : '');
      const cells = await tracks(first);
      expect(cells).toHaveLength(hideCode ? 3 : 4);
      expect(cells[0]!.width).toBeGreaterThan(cells[2]!.width);
      expect(cells[2]!.width).toBeGreaterThan(0);
      expect(cells[1]!.width).toBe(80);
      if (!hideCode) expect(cells[3]!.width).toBe(28);
      cells.slice(1).forEach((cell, i) => expect(cell.x).toBeGreaterThanOrEqual(cells[i]!.x + cells[i]!.width));
      expect(await tracks(rows.last())).toEqual(cells);
      await expect(first).toHaveCSS('height', '36px');
      await expect(first.locator('.master-select-code')).toHaveCSS('font-variant-numeric', 'tabular-nums');
      await expect(first.locator('.master-select-model')).toHaveCSS('text-align', 'right');
      if (catalog === 'products') {
        await checkClipping(page, first.locator('.master-select-name'), false);
        await checkClipping(page, first.locator('.master-select-model'), true);
        await checkClipping(page, rows.last().locator('.master-select-name'), true);
      }
      await page.mouse.move(0, 0);
      await expect(page.getByRole('tooltip')).toHaveCount(0);
      if (hideCode) {
        await expect(first.getByRole('button', { name: '复制编码' })).toHaveCount(0);
        expect(await tracks(first)).toEqual(cells);
      } else {
        const copy = first.getByRole('button', { name: catalog === 'vehicles' ? '复制车牌' : '复制编码' });
        await expect(copy).toHaveCSS('width', '28px');
        // The drawer can reposition its popup as it opens. Re-aim at the actual row after it settles.
        await expect(async () => {
          await first.locator('.master-select-name').hover();
          await expect(copy).toHaveCSS('opacity', '1', { timeout: 500 });
        }).toPass({ timeout: 5000 });
        expect(await tracks(first)).toEqual(cells);
        if (catalog === 'vehicles') {
          await input.press('F2');
          await expect(copy).toBeFocused();
          await page.keyboard.press('Enter');
          await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(name);
          await expect(input).toHaveValue('浙B');
          await expect(input).toHaveAttribute('aria-expanded', 'true');
          await page.keyboard.press('Escape');
          await expect(input).toBeFocused();
          await expect(searchPopup(page)).toHaveCount(0);
        }
      }
      const folder = process.env.MASTER_OPTION_EVIDENCE;
      if (folder) await page.screenshot({ path: join(folder, `${catalog}-${width}.png`), animations: 'disabled' });
    });
  }
}
