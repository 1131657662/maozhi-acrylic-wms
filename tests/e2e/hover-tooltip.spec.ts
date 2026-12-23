import { expect, type Locator } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { COLUMN_WIDTH } from '../../apps/web/src/components/BusinessList/column-settings';

const shortText = '腈纶';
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
    // The outbound sample must fit when the user widens the column (maximum 600px).
    const longText = '合成验收：' + '腈纶仓储批次规格'.repeat(kind === 'outbound' ? 3 : 5) + '（全文结束）';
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
      if (kind === 'outbound') {
        const after = await dimensions(clipped);
        expect(after.content).toBeGreaterThan(after.visible);
        await expect(bubble).toHaveCount(1);
        await expect(bubble).toHaveText(longText);
        await expect(clipped).toHaveAccessibleDescription(longText);
        await expect(entire).not.toHaveAttribute('aria-describedby', /.+/);
        const handle = page.getByTestId(`resize-${key}`);
        // Keep the link focused to check dismissal on resize independently of blur.
        const steps = Math.ceil((after.content - after.visible) / COLUMN_WIDTH.keyboardStep) + 1;
        for (let i = 0; i < steps; i++) await handle.dispatchEvent('keydown', { key: 'ArrowRight' });
        await expect(clipped).toBeFocused();
      }
      await expect.poll(async () => {
        const box = await dimensions(clipped);
        return box.content <= box.visible;
      }).toBe(true);
      await expect(bubble).toHaveCount(0);
      await clipped.evaluate((element) => {
        element.style.maxWidth = '100%';
        element.style.removeProperty('width');
      });
      await entire.focus();
      await expect(bubble).toHaveCount(0);
      await entire.blur();
      if (kind === 'outbound') {
        await page.getByTestId(`resize-${key}`).press('Home');
        await page.getByTestId(`resize-${key}`).blur();
        await page.mouse.move(0, 0);
      }
      console.log(JSON.stringify({ kind, width, clippedBox, entireBox, nativeTitles: 0 }));
    }
  });
}

test('表格滚动容器运行时原生条隐藏并由共享 overlay 绘制（token、4px、可访问性、cap）', async ({ page }) => {
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const body = page.getByTestId('inbound-list').locator('.ant-table-body');
  await expect(body).toBeVisible();
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        body.evaluate((element) => {
          const id = (element as HTMLElement).dataset.wmsScrollbarId ?? '';
          return [...document.querySelectorAll<HTMLElement>(`.wms-scrollbar[data-wms-scrollbar-for="${id}"]`)]
            .filter((bar) => bar.dataset.active === 'true').length;
        }),
      )
      .toBe(2);
    const metrics = await body.evaluate((element) => {
      const style = getComputedStyle(element);
      const id = (element as HTMLElement).dataset.wmsScrollbarId ?? '';
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden';
      document.body.appendChild(probe);
      const probeWidth = probe.offsetWidth - probe.clientWidth;
      probe.remove();
      const bars = [...document.querySelectorAll<HTMLElement>(`.wms-scrollbar[data-wms-scrollbar-for="${id}"]`)]
        .filter((bar) => bar.dataset.active === 'true')
        .map((bar) => {
          const thumb = bar.querySelector<HTMLElement>('.wms-scrollbar__thumb')!;
          const track = bar.querySelector<HTMLElement>('.wms-scrollbar__track')!;
          const thumbRect = thumb.getBoundingClientRect();
          const trackRect = track.getBoundingClientRect();
          return {
            axis: bar.dataset.wmsScrollbarAxis,
            mode: bar.dataset.mode,
            visible: bar.dataset.visible,
            ariaHidden: bar.getAttribute('aria-hidden'),
            tabIndex: bar.tabIndex,
            thumbThickness: bar.dataset.wmsScrollbarAxis === 'vertical' ? thumbRect.width : thumbRect.height,
            thumbLength: bar.dataset.wmsScrollbarAxis === 'vertical' ? thumbRect.height : thumbRect.width,
            trackLength: bar.dataset.wmsScrollbarAxis === 'vertical' ? trackRect.height : trackRect.width,
            thumbColor: getComputedStyle(thumb).backgroundColor,
            trackColor: getComputedStyle(track).backgroundColor,
            thumbRadius: getComputedStyle(thumb).borderRadius,
          };
        });
      return {
        scrollbarWidth: style.scrollbarWidth,
        paddingRight: style.paddingRight,
        vbar: element.offsetWidth - element.clientWidth,
        hbar: element.offsetHeight - element.clientHeight,
        verticalOverflow: element.scrollHeight > element.clientHeight,
        horizontalOverflow: element.scrollWidth > element.clientWidth,
        probeWidth,
        bars,
      };
    });
    expect(metrics.verticalOverflow).toBe(true);
    expect(metrics.horizontalOverflow).toBe(true);
    expect(metrics.scrollbarWidth).toBe('none');
    expect(metrics.vbar).toBe(0);
    expect(metrics.hbar).toBe(0);
    expect(metrics.paddingRight).toBe('0px');
    expect(metrics.bars).toHaveLength(2);
    for (const bar of metrics.bars) {
      expect(bar.ariaHidden).toBe('true');
      expect(bar.tabIndex).toBe(-1);
      expect(bar.thumbThickness).toBe(4);
      expect(bar.thumbLength).toBeGreaterThanOrEqual(32);
      expect(bar.thumbLength).toBeLessThanOrEqual(bar.trackLength * 0.4 + 1);
      expect(bar.thumbRadius).toBe('8px');
      expect(bar.thumbColor).toContain(metrics.probeWidth > 0 ? '/ 0.4)' : '/ 0.3)');
      expect(bar.trackColor).toContain('/ 0)');
      expect(bar.mode).toBe(metrics.probeWidth > 0 ? 'always' : 'scroll');
      if (metrics.probeWidth > 0) expect(bar.visible).toBe('true');
      else expect(bar.visible).toBe('false');
    }
    console.log(`SCROLLBAR_TABLE ${JSON.stringify({ width, height, ...metrics })}`);
  }
});

test('库存概览刷新为纯图标按钮：Tooltip 与可访问名称一致，focus 显示、Esc 关闭', async ({ page }) => {
  await page.goto('/stock');
  await expect(page.getByTestId('stock-overview')).toBeVisible();
  const refresh = page.getByRole('button', { name: '刷新', exact: true });
  await expect(refresh).toBeVisible();
  expect(await refresh.getAttribute('title')).toBeNull();
  const tooltip = page.getByRole('tooltip');
  await refresh.hover();
  await expect(tooltip).toHaveText('刷新');
  await page.mouse.move(0, 0);
  await expect(tooltip).toHaveCount(0);
  await refresh.focus();
  await expect(tooltip).toHaveText('刷新');
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
});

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
