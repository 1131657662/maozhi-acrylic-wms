import { expect, type Locator } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';

const shortText = '腈纶';
const longText = '合成验收：' + '腈纶仓储批次规格'.repeat(5) + '（全文结束）';
const samples = [
  { kind: 'inbound', key: 'receiptNo', query: 'keyword=WL-RK-' },
  { kind: 'outbound', key: 'orderNo', query: 'keyword=WL-CK-' },
  { kind: 'stock', key: 'productName', query: 'product=WL-P' },
];

async function dimensions(text: Locator) {
  return text.evaluate((element) => ({ content: element.scrollWidth, visible: element.clientWidth }));
}

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

for (const { kind, key, query } of samples) {
  test(`${kind}：实际截断才展示全文，不产生原生 title`, async ({ page }, info) => {
    await page.route(`**/api/v1/web/lists/${kind}?**`, async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.data.items[0][key] = longText;
      json.data.items[1][key] = shortText;
      await route.fulfill({ response, json });
    });
    await Promise.all([
      page.waitForResponse((response) => response.url().includes(`/api/v1/web/lists/${kind}?`) && response.ok()),
      page.goto(`/${kind}?${query}`),
    ]);
    const cells = page.getByTestId(`${kind}-list`).locator(`td[data-export-field="${key}"]`);
    const long = cells.filter({ hasText: longText });
    const short = cells.filter({ hasText: shortText }).filter({ has: page.getByText(shortText, { exact: true }) });
    const bubble = page.getByRole('tooltip');
    for (const [width, height] of [
      [1440, 960],
      [1280, 800],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(short).toBeVisible();
      for (const cell of [long, short]) {
        expect(await cell.getAttribute('title')).toBeNull();
        await expect(cell.locator('[title]')).toHaveCount(0);
      }
      const clipped = long.getByText(longText, { exact: true });
      const entire = short.getByText(shortText, { exact: true });
      const clippedBox = await dimensions(clipped),
        entireBox = await dimensions(entire);
      expect(clippedBox.content).toBeGreaterThan(clippedBox.visible);
      expect(entireBox.content).toBeLessThanOrEqual(entireBox.visible);
      await clipped.hover();
      await expect(bubble).toHaveText(longText);
      await expect(page.locator('.ant-tooltip:visible')).toHaveCount(1);
      await page.screenshot({ path: info.outputPath(`${kind}-${width}.png`) });
      await entire.hover();
      await expect(bubble).toHaveCount(0);
      await clipped.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(clipped).toBeFocused();
      await expect(bubble).toHaveText(longText);
      await clipped.evaluate((element) => {
        element.style.maxWidth = 'none';
        element.style.width = `${element.scrollWidth}px`;
      });
      await expect(bubble).toHaveCount(0);
      await clipped.evaluate((element) => {
        element.style.maxWidth = '100%';
        element.style.removeProperty('width');
      });
      await entire.focus();
      await expect(bubble).toHaveCount(0);
      await entire.blur();
      console.log(JSON.stringify({ kind, width, clippedBox, entireBox, nativeTitles: 0 }));
    }
  });
}

test('图标操作可用鼠标与键盘读取同一说明', async ({ page }, info) => {
  await page.goto('/inbound/new');
  await expect(page.getByText(/预计单号 RK-/)).toBeVisible();
  const label = '复制第 1 行';
  const copy = page.getByRole('button', { name: label, exact: true });
  expect(await copy.getAttribute('title')).toBeNull();
  await copy.hover();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toHaveText(label);
  await page.mouse.move(0, 0);
  await expect(tooltip).toHaveCount(0);
  await copy.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(copy).toBeFocused();
  await expect(tooltip).toHaveText(label);
  await page.screenshot({ path: info.outputPath('inbound-copy-focus.png') });
});
