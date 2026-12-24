import { expect, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { periodFirstDay, periodOf, shanghaiToday, shiftPeriod, type Workbench } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, post } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';

const evidence = path.resolve('.local/scrollbar-overlay');
const metricsFile = path.join(evidence, 'e2e-measurements.json');
const records: Record<string, unknown>[] = [];
test.setTimeout(180000);

async function saveMetric(name: string, value: unknown) {
  records.push({ name, value });
  await mkdir(evidence, { recursive: true });
  await writeFile(metricsFile, JSON.stringify(records, null, 2));
}

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
  await mkdir(evidence, { recursive: true });
});

async function targetMetrics(page: Page, selector: string, index = 0) {
  return page.locator(selector).nth(index).evaluate((element) => {
    const el = element as HTMLElement;
    const id = el.dataset.wmsScrollbarId ?? '';
    const bars = [...document.querySelectorAll<HTMLElement>(`.wms-scrollbar[data-wms-scrollbar-for="${id}"]`)]
      .filter((bar) => bar.dataset.active === 'true')
      .map((bar) => {
        const thumb = bar.querySelector<HTMLElement>('.wms-scrollbar__thumb')!;
        const track = bar.querySelector<HTMLElement>('.wms-scrollbar__track')!;
        const rect = bar.getBoundingClientRect();
        const thumbRect = thumb.getBoundingClientRect();
        const trackRect = track.getBoundingClientRect();
        return {
          axis: bar.dataset.wmsScrollbarAxis,
          mode: bar.dataset.mode,
          policy: bar.dataset.policy,
          visible: bar.dataset.visible,
          hovered: bar.dataset.hovered,
          dragging: bar.dataset.dragging,
          stuck: bar.dataset.stuck,
          ariaHidden: bar.getAttribute('aria-hidden'),
          tabIndex: bar.tabIndex,
          bar: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          track: { x: trackRect.x, y: trackRect.y, width: trackRect.width, height: trackRect.height },
          thumb: {
            x: thumbRect.x,
            y: thumbRect.y,
            width: thumbRect.width,
            height: thumbRect.height,
            color: getComputedStyle(thumb).backgroundColor,
            radius: getComputedStyle(thumb).borderRadius,
            transition: getComputedStyle(thumb).transitionDuration,
          },
          boxShadow: getComputedStyle(thumb).boxShadow,
          trackColor: getComputedStyle(track).backgroundColor,
        };
      });
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      id,
      tag: el.tagName.toLowerCase(),
      className: el.className,
      clientWidth: el.clientWidth,
      offsetWidth: el.offsetWidth,
      clientHeight: el.clientHeight,
      offsetHeight: el.offsetHeight,
      scrollWidth: el.scrollWidth,
      scrollHeight: el.scrollHeight,
      scrollTop: el.scrollTop,
      scrollLeft: el.scrollLeft,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      scrollbarWidth: style.scrollbarWidth,
      paddingRight: style.paddingRight,
      overflowX: style.overflowX,
      overflowY: style.overflowY,
      dataset: { ...el.dataset },
      bars,
    };
  });
}

async function rootMetrics(page: Page) {
  return page.evaluate(() => {
    const html = document.documentElement;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9999px;top:0;width:100px;height:100px;overflow:scroll;visibility:hidden';
    document.body.appendChild(probe);
    const probeWidth = probe.offsetWidth - probe.clientWidth;
    probe.remove();
    const id = html.dataset.wmsScrollbarId ?? '';
    const bars = [...document.querySelectorAll<HTMLElement>(`.wms-scrollbar[data-wms-scrollbar-for="${id}"]`)]
      .filter((bar) => bar.dataset.active === 'true')
      .map((bar) => {
        const thumb = bar.querySelector<HTMLElement>('.wms-scrollbar__thumb')!;
        const rect = bar.getBoundingClientRect();
        const thumbRect = thumb.getBoundingClientRect();
        return {
          axis: bar.dataset.wmsScrollbarAxis,
          mode: bar.dataset.mode,
          visible: bar.dataset.visible,
          bar: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          thumb: {
            x: thumbRect.x,
            y: thumbRect.y,
            width: thumbRect.width,
            height: thumbRect.height,
            color: getComputedStyle(thumb).backgroundColor,
          },
          thumbLengthRatio: bar.dataset.wmsScrollbarAxis === 'vertical' ? thumbRect.height / rect.height : thumbRect.width / rect.width,
        };
      });
    return {
      id,
      innerWidth,
      innerHeight,
      htmlScrollbarWidth: getComputedStyle(html).scrollbarWidth,
      htmlVbar: html.offsetWidth - html.clientWidth,
      htmlHbar: html.offsetHeight - html.clientHeight,
      documentOverflowX: html.scrollWidth - innerWidth,
      documentOverflowY: html.scrollHeight - innerHeight,
      rootPointerEvents: getComputedStyle(document.querySelector('.wms-scrollbar-root')!).pointerEvents,
      probeWidth,
      bars,
    };
  });
}

async function probeScrollbarWidth(page: Page): Promise<number> {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9999px;top:0;width:100px;height:100px;overflow:scroll;visibility:hidden';
    document.body.appendChild(probe);
    const width = probe.offsetWidth - probe.clientWidth;
    probe.remove();
    return width;
  });
}

async function fixedEndMetrics(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((element) => {
    const el = element as HTMLElement;
    const wrapper = (el.closest('.ant-table-wrapper') ?? el.closest('.ant-table') ?? document) as ParentNode;
    const headers = [...wrapper.querySelectorAll<HTMLElement>('thead th')];
    const firstRow = wrapper.querySelector<HTMLElement>('tbody tr[data-row-key]');
    const cells = firstRow ? [...firstRow.querySelectorAll<HTMLElement>('td')] : [];
    const fixedEnd = headers.flatMap((header, index) => {
      if (!header.classList.contains('ant-table-cell-fix-end')) return [];
      const body = cells[index];
      if (!body) return [];
      const headerRect = header.getBoundingClientRect();
      const bodyRect = body.getBoundingClientRect();
      return [
        {
          index,
          key: header.dataset.columnKey ?? null,
          header: { x: headerRect.x, right: headerRect.right, width: headerRect.width },
          body: { x: bodyRect.x, right: bodyRect.right, width: bodyRect.width },
          dx: headerRect.x - bodyRect.x,
          dRight: headerRect.right - bodyRect.right,
          dw: headerRect.width - bodyRect.width,
        },
      ];
    });
    return {
      scrollbarCells: wrapper.querySelectorAll('.ant-table-cell-scrollbar').length,
      headerCount: headers.length,
      cellCount: cells.length,
      fixedEnd,
    };
  });
}

test('overlay scrollbar: page + inbound table native width and bar geometry at 1440/1280', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const table = page.getByTestId('inbound-list').locator('.ant-table-body');
  await expect(table).toBeVisible();
  await expect(table).toHaveAttribute('data-wms-scrollbar', /^$/);
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.length).toBeGreaterThan(0);

  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await table.evaluate((el) => el.clientWidth)) > 0).toBe(true);
    const root = await rootMetrics(page);
    const body = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
    const nativeWidth = await table.evaluate((element) => {
      const el = element as HTMLElement;
      const hidden = el.clientWidth;
      // Table bodies are hidden from first paint (so antd measures a 0px scrollbar). Temporarily
      // restore the native bar with test-only inline/style overrides to measure the removed width.
      const nativeStyle = document.createElement('style');
      nativeStyle.textContent = '.ant-table-body::-webkit-scrollbar{display:revert !important}';
      document.head.appendChild(nativeStyle);
      el.style.setProperty('scrollbar-width', 'auto', 'important');
      el.getBoundingClientRect();
      const native = el.clientWidth;
      el.style.removeProperty('scrollbar-width');
      nativeStyle.remove();
      el.getBoundingClientRect();
      const restored = el.clientWidth;
      return { hidden, native, restored, gain: hidden - native };
    });
    const sidebar = await targetMetrics(page, '.ant-pro-sider .ant-layout-sider-children > div:has(> .ant-pro-sider-menu)');
    const align = await fixedEndMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
    await saveMetric(`inbound-${width}`, { root, body, nativeWidth, sidebar, align });
    console.log(`OVERLAY_INBOUND_${width} ${JSON.stringify({ root, body, nativeWidth, sidebar, align })}`);
    expect(root.htmlScrollbarWidth).toBe('none');
    expect(root.htmlVbar).toBe(0);
    expect(root.documentOverflowX).toBeLessThanOrEqual(1);
    const always = root.probeWidth > 0;
    if (always) {
      expect(root.bars.some((bar) => bar.axis === 'vertical' && bar.visible === 'true')).toBe(true);
      expect(nativeWidth.gain).toBeGreaterThan(0);
    } else {
      // Headless Chromium has zero-width classic scrollbars: the probe selects When scrolling.
      // At rest the overlay is present but hidden and no classic scrollbar width was reclaimed.
      expect(root.bars.length).toBeGreaterThan(0);
      expect(root.bars.every((bar) => bar.mode === 'scroll' && bar.visible === 'false')).toBe(true);
      expect(nativeWidth.gain).toBe(0);
      expect(nativeWidth.native).toBe(nativeWidth.hidden);
    }
    expect(body.scrollbarWidth).toBe('none');
    expect(body.offsetWidth - body.clientWidth).toBe(0);
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(nativeWidth.restored).toBe(nativeWidth.hidden);
    const vertical = body.bars.find((bar) => bar.axis === 'vertical')!;
    const horizontal = body.bars.find((bar) => bar.axis === 'horizontal')!;
    expect(vertical).toBeTruthy();
    expect(vertical.ariaHidden).toBe('true');
    expect(vertical.tabIndex).toBe(-1);
    expect(vertical.mode).toBe(always ? 'always' : 'scroll');
    expect(vertical.visible).toBe(always ? 'true' : 'false');
    expect(vertical.bar.width).toBe(16);
    expect(Math.abs(vertical.bar.x + vertical.bar.width - body.rect.x - body.rect.width)).toBeLessThanOrEqual(1);
    expect(vertical.thumb.width).toBe(4);
    expect(vertical.thumb.height).toBeGreaterThanOrEqual(32);
    expect(vertical.thumb.height).toBeLessThanOrEqual(vertical.track.height * 0.4 + 1);
    expect(body.paddingRight).toBe('0px');
    expect(body.rect.height).toBe(width === 1440 ? 440 : 308);
    expect(body.scrollWidth).toBe(2196);
    expect(align.scrollbarCells).toBe(0);
    expect(align.fixedEnd.length).toBeGreaterThanOrEqual(3);
    for (const column of align.fixedEnd) {
      expect(Math.abs(column.dx)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(column.dRight)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(column.dw)).toBeLessThanOrEqual(0.5);
    }
    expect(horizontal).toBeTruthy();
    expect(horizontal.bar.height).toBe(16);
    expect(horizontal.thumb.height).toBe(4);
    await page.screenshot({ path: path.join(evidence, `inbound-${width}.png`), fullPage: false });
  }
});

test('overlay interaction (Always): hover widens to 8px/50%, track 6%, drag and track paging use native scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const table = page.getByTestId('inbound-list').locator('.ant-table-body');
  await expect(table).toBeVisible();
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.length).toBe(2);
  const metrics = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  const vertical = metrics.bars.find((bar) => bar.axis === 'vertical')!;
  const horizontal = metrics.bars.find((bar) => bar.axis === 'horizontal')!;
  expect(vertical.thumb.width).toBe(4);
  expect(vertical.trackColor).toBe('color(srgb 0.12549 0.172549 0.211765 / 0)');
  // Hover the 16px hit zone (not the content center): 8px thumb at 50%, 8px track at 6%.
  await page.mouse.move(vertical.bar.x + 8, vertical.bar.y + vertical.bar.height / 2);
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!.hovered).toBe('true');
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!.thumb.width).toBe(8);
  const hovered = (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!;
  expect(hovered.thumb.color).toContain('/ 0.5)');
  expect(hovered.trackColor).toContain('/ 0.06)');
  expect(hovered.thumb.transition).toContain('0.15s');
  // Drag the thumb downwards; real scrollTop follows proportionally and drag ink is 60%.
  const thumbCenter = { x: hovered.thumb.x + hovered.thumb.width / 2, y: hovered.thumb.y + hovered.thumb.height / 2 };
  await page.mouse.move(thumbCenter.x, thumbCenter.y);
  await page.mouse.down();
  await page.mouse.move(thumbCenter.x, thumbCenter.y + 60, { steps: 8 });
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!.dragging).toBe('true');
  const dragging = (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!;
  expect(dragging.thumb.color).toContain('/ 0.6)');
  const afterDrag = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  expect(afterDrag.scrollTop).toBeGreaterThan(200);
  await page.mouse.up();
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!.dragging).toBe('false');
  // Native wheel still scrolls the table.
  const beforeWheel = (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).scrollTop;
  const box = (await table.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 180);
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).scrollTop).toBeGreaterThan(beforeWheel);
  // Clicking the horizontal track outside the thumb pages by ~90% of the view over ~260ms.
  await table.evaluate((element) => {
    (element as HTMLElement).scrollLeft = 0;
  });
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).scrollLeft).toBe(0);
  const fresh = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  const h = fresh.bars.find((bar) => bar.axis === 'horizontal')!;
  await page.mouse.click(h.bar.x + h.bar.width - 24, h.bar.y + h.bar.height - 6);
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).scrollLeft).toBeGreaterThan(fresh.clientWidth * 0.8);
  const afterPage = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  expect(afterPage.scrollLeft).toBeLessThanOrEqual(fresh.clientWidth * 0.95 + 2);
  console.log(`OVERLAY_INTERACTION ${JSON.stringify({ hovered, dragging, afterDragScrollTop: afterDrag.scrollTop, beforeWheel, afterPageScrollLeft: afterPage.scrollLeft, view: fresh.clientWidth })}`);
});

test('When scrolling simulation: hidden at rest, shows on scroll/hover, 30% ink, fades after 800ms + 200ms', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __WMS_SCROLLBAR_PROBE_MODE__?: 'scroll' }).__WMS_SCROLLBAR_PROBE_MODE__ = 'scroll';
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const table = page.getByTestId('inbound-list').locator('.ant-table-body');
  await expect(table).toBeVisible();
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.length).toBe(2);
  const verticalBar = page.locator(`.wms-scrollbar[data-wms-scrollbar-for="${(await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).id}"][data-wms-scrollbar-axis="vertical"]`);
  await expect(verticalBar).toHaveAttribute('data-mode', 'scroll');
  await expect(verticalBar).toHaveAttribute('data-visible', 'false');
  await expect.poll(async () => Number(await verticalBar.evaluate((el) => getComputedStyle(el).opacity))).toBe(0);
  const rest = (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!;
  expect(rest.thumb.width).toBe(4);
  expect(rest.thumb.color).toContain('/ 0.3)');
  // Position changes show the bar whoever caused them (programmatic scroll here).
  await table.evaluate((element) => {
    (element as HTMLElement).scrollTop = 120;
  });
  await expect(verticalBar).toHaveAttribute('data-visible', 'true');
  await expect.poll(async () => Number(await verticalBar.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.95);
  const shown = (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!;
  expect(shown.thumb.color).toContain('/ 0.3)');
  // After 800ms of inactivity it becomes hidden, opacity fades to 0 over 200ms (CSS).
  await expect(verticalBar).toHaveAttribute('data-visible', 'false', { timeout: 1500 });
  await expect.poll(async () => Number(await verticalBar.evaluate((el) => getComputedStyle(el).opacity)), { timeout: 1000 }).toBeLessThan(0.05);
  expect(await verticalBar.evaluate((el) => getComputedStyle(el).transitionDuration)).toContain('0.2s');
  // Hidden bars keep pointer events; hovering the 16px zone reveals, 8px / 50%.
  const hiddenMetrics = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  const vb = hiddenMetrics.bars.find((bar) => bar.axis === 'vertical')!;
  await page.mouse.move(vb.bar.x + 8, vb.bar.y + vb.bar.height / 2);
  await expect(verticalBar).toHaveAttribute('data-visible', 'true');
  await expect(verticalBar).toHaveAttribute('data-hovered', 'true');
  await expect
    .poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!.thumb.width)
    .toBe(8);
  await expect
    .poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!.thumb.color)
    .toContain('/ 0.5)');
  const reveal = (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'vertical')!;
  await page.mouse.move(0, 0);
  await expect(verticalBar).toHaveAttribute('data-hovered', 'false');
  await expect(verticalBar).toHaveAttribute('data-visible', 'false', { timeout: 1500 });
  console.log(`OVERLAY_WHEN_SCROLLING ${JSON.stringify({ rest, shown, reveal })}`);
});

test('reduced motion: no transitions, immediate show/hide and track click jumps without easing', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __WMS_SCROLLBAR_PROBE_MODE__?: 'scroll' }).__WMS_SCROLLBAR_PROBE_MODE__ = 'scroll';
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const table = page.getByTestId('inbound-list').locator('.ant-table-body');
  await expect(table).toBeVisible();
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.length).toBe(2);
  const metrics = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  const verticalBar = page.locator(`.wms-scrollbar[data-wms-scrollbar-for="${metrics.id}"][data-wms-scrollbar-axis="vertical"]`);
  expect(await verticalBar.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
  await expect(verticalBar.locator('.wms-scrollbar__thumb')).toHaveCSS('transition-duration', '0s');
  await table.evaluate((element) => {
    (element as HTMLElement).scrollTop = 160;
  });
  await expect(verticalBar).toHaveAttribute('data-visible', 'true');
  await expect(verticalBar).toHaveAttribute('data-visible', 'false', { timeout: 1500 });
  expect(await verticalBar.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(0);
  // Reduced motion track click jumps immediately (no 260ms animation).
  await table.evaluate((element) => {
    (element as HTMLElement).scrollLeft = 0;
    (element as HTMLElement).scrollTop = 0;
  });
  const fresh = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  const h = fresh.bars.find((bar) => bar.axis === 'horizontal')!;
  await page.mouse.click(h.bar.x + h.bar.width - 24, h.bar.y + h.bar.height - 6);
  await page.waitForTimeout(40);
  const jumped = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  expect(jumped.scrollLeft).toBeGreaterThan(fresh.clientWidth * 0.8);
  console.log(`OVERLAY_REDUCED_MOTION ${JSON.stringify({ scrollLeftAfter40ms: jumped.scrollLeft, view: fresh.clientWidth })}`);
});

test('sticky wide table: horizontal bar pins 2px above viewport while tall block intersects; stuck grey+ring restores on hover', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const table = page.getByTestId('inbound-list').locator('.ant-table-body');
  await expect(table).toBeVisible();
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.length).toBe(2);
  await page.evaluate(() => window.scrollTo(0, 100));
  const pinned = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  let horizontal = pinned.bars.find((bar) => bar.axis === 'horizontal')!;
  expect(pinned.rect.y + pinned.rect.height).toBeGreaterThan(520);
  expect(horizontal.stuck).toBe('true');
  // Track bottom sits 2px above the viewport; its hit zone bottom is 3px lower.
  expect(Math.abs(horizontal.bar.y + horizontal.bar.height - 3 - (520 - 2))).toBeLessThanOrEqual(1);
  expect(horizontal.thumb.height).toBe(4);
  expect(horizontal.boxShadow).not.toBe('none');
  expect(horizontal.thumb.color).toBe('rgb(216, 224, 229)');
  expect(Math.abs(horizontal.thumb.y + horizontal.thumb.height - (520 - 2))).toBeLessThanOrEqual(1);
  await page.screenshot({ path: path.join(evidence, 'sticky-stuck-1280x520.png') });
  // Hovering restores normal translucent ink and drops the stuck ring.
  const hoverPoint = { x: horizontal.bar.x + horizontal.bar.width - 24, y: horizontal.bar.y + horizontal.bar.height - 8 };
  console.log(
    `OVERLAY_STICKY_UNDER ${JSON.stringify(
      await page.evaluate(({ x, y }) => {
        const at = document.elementFromPoint(x, y) as HTMLElement | null;
        return { x, y, tag: at?.tagName, cls: at?.className, barVisible: at?.closest('.wms-scrollbar')?.getAttribute('data-visible') };
      }, hoverPoint),
    )}`,
  );
  await page.mouse.move(hoverPoint.x, hoverPoint.y);
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'horizontal')!.hovered).toBe('true');
  await expect
    .poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'horizontal')!.boxShadow)
    .toBe('none');
  await expect
    .poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'horizontal')!.thumb.color)
    .toContain('/ 0.5)');
  horizontal = (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'horizontal')!;
  // At the bottom of the page the block bottom is visible, so the bar returns to the block bottom (not stuck).
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => (await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body')).bars.find((bar) => bar.axis === 'horizontal')!.stuck).toBe('false');
  const unstuck = await targetMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
  horizontal = unstuck.bars.find((bar) => bar.axis === 'horizontal')!;
  expect(Math.abs(horizontal.bar.y + horizontal.bar.height - unstuck.rect.y - unstuck.rect.height)).toBeLessThanOrEqual(1);
  console.log(`OVERLAY_STICKY ${JSON.stringify({ pinned: { bodyBottom: pinned.rect.y + pinned.rect.height, bar: horizontal.bar }, unstuck }) })}`);
});

test('sidebar expanded menu, collapsed group popup and column-settings popover use the shared overlay and lanes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const regionSelector = '.ant-pro-sider .ant-layout-sider-children > div:has(> .ant-pro-sider-menu)';
  const region = page.locator(regionSelector).first();
  // Expand every group so the expanded menu actually overflows at 1440/960.
  const titles = page.locator('.ant-pro-sider-menu .ant-menu-submenu-title');
  for (let i = 0; i < (await titles.count()); i += 1) {
    const title = titles.nth(i);
    const submenu = title.locator('xpath=ancestor::li[contains(@class,"ant-menu-submenu")]');
    const cls = (await submenu.getAttribute('class')) ?? '';
    if (!cls.includes('ant-menu-submenu-open')) await title.click();
  }
  await expect.poll(async () => region.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(true);
  await expect.poll(async () => (await targetMetrics(page, regionSelector)).bars.length).toBeGreaterThan(0);
  const side = await targetMetrics(page, regionSelector);
  const sideBar = side.bars.find((bar) => bar.axis === 'vertical')!;
  expect(side.dataset.wmsScrollbarClear).toBe('content');
  expect(side.paddingRight).toBe('16px');
  expect(sideBar.visible).toBe('true');
  expect(sideBar.bar.width).toBe(16);
  expect(Math.abs(sideBar.bar.x + sideBar.bar.width - side.rect.x - side.rect.width)).toBeLessThanOrEqual(1);
  expect(sideBar.thumb.width).toBe(4);
  expect(sideBar.thumb.height).toBeGreaterThanOrEqual(32);
  expect(sideBar.thumb.height).toBeLessThanOrEqual(sideBar.track.height * 0.4 + 1);
  await page.screenshot({ path: path.join(evidence, 'sidebar-all-groups-1440.png') });

  // Collapsed 64px rail: group popup is attached; force extra cloned rows only if natural content fits.
  await page.setViewportSize({ width: 1280, height: 300 });
  await expect(page.locator('.ant-pro-sider-collapsed')).toBeVisible();
  await page.locator('.ant-pro-sider-collapsed .ant-menu-submenu-title').first().hover();
  const popupSelector = '.ant-menu-submenu-popup .ant-menu';
  const popup = page.locator('.ant-menu-submenu-popup:visible .ant-menu').first();
  await expect(popup).toBeVisible();
  await expect(popup).toHaveAttribute('data-wms-scrollbar', '');
  await popup.evaluate((element) => {
    const el = element as HTMLElement;
    el.style.setProperty('max-height', '90px', 'important');
    el.style.setProperty('overflow-y', 'auto', 'important');
  });
  await expect.poll(async () => popup.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(true);
  await expect.poll(async () => (await targetMetrics(page, popupSelector)).bars.length).toBeGreaterThan(0);
  const popupMetrics = await targetMetrics(page, popupSelector);
  const popupBar = popupMetrics.bars.find((bar) => bar.axis === 'vertical')!;
  expect(popupMetrics.dataset.wmsScrollbarLane).toBe('menu');
  expect(popupMetrics.dataset.wmsScrollbarClear).toBe('menu');
  expect(popupMetrics.paddingRight).toBe('10px');
  expect(popupBar.bar.width).toBe(16);
  expect(popupBar.thumb.width).toBe(4);
  await page.screenshot({ path: path.join(evidence, 'sidebar-popup-1280.png') });

  // Column-settings popover tree: virtual holder gets the 10px menu lane when it scrolls.
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.ant-pro-sider-collapsed')).toHaveCount(0);
  await page.getByTestId('inbound-list').getByRole('img', { name: 'setting', exact: true }).click();
  const holderSelector = '.ant-pro-table-column-setting-list .ant-tree-list-holder';
  const holder = page.locator(holderSelector).first();
  await expect(holder).toBeVisible();
  await expect(holder).toHaveAttribute('data-wms-scrollbar', '');
  const holderCount = await page.locator(holderSelector).count();
  let cmIndex = -1;
  for (let i = 0; i < holderCount; i += 1) {
    if (await page.locator(holderSelector).nth(i).evaluate((el) => el.scrollHeight > el.clientHeight + 1)) {
      cmIndex = i;
      break;
    }
  }
  if (cmIndex < 0) {
    await holder.evaluate((element) => {
      const el = element as HTMLElement;
      el.style.setProperty('max-height', '40px', 'important');
      el.style.setProperty('overflow-y', 'auto', 'important');
    });
    cmIndex = 0;
  }
  await expect
    .poll(async () => (await targetMetrics(page, holderSelector, cmIndex)).bars.length)
    .toBeGreaterThan(0);
  const cm = await targetMetrics(page, holderSelector, cmIndex);
  expect(cm.paddingRight).toBe('10px');
  expect(cm.dataset.wmsScrollbarClear).toBe('menu');
  console.log(`OVERLAY_SIDEBAR_POPUP ${JSON.stringify({ side, popup: popupMetrics, columnSettings: cm })}`);
  await page.screenshot({ path: path.join(evidence, 'column-settings-1440.png') });
});

test('real modal body and audit drawer body use overlay scrollbars while title/footer stay fixed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const period = shiftPeriod(periodOf(shanghaiToday()), -18);
  const receipt = await post(page, '/inbound', {
    warehouseCode: 'DEMO-WH',
    ownerCode: 'DEMO-SUPPLIER',
    businessDate: periodFirstDay(period),
    backdateConfirmed: true,
    lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }],
  });
  expect(receipt.status()).toBe(200);
  await page.goto('/maintenance');
  await page.getByRole('tab', { name: '会计期间', exact: true }).click();
  await expect(page.getByTestId('period-table')).toBeVisible();
  const row = page.locator(`[data-testid="period-row"][data-period="${period}"]`);
  await row.click();
  const detail = page.getByTestId('period-detail');
  await detail.getByRole('button', { name: /^关\s*账$/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.evaluate(async (node) => {
    await Promise.all(
      node.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => undefined)),
    );
  });
  const modalBody = dialog.locator('.ant-modal-body');
  await expect(modalBody).toHaveAttribute('data-wms-scrollbar', '');
  const wrap = page.locator('.ant-modal-wrap').filter({ has: dialog }).first();
  await expect(wrap).toHaveAttribute('data-wms-scrollbar', '');
  const modal = await targetMetrics(page, '.ant-modal-body');
  expect(modal.scrollbarWidth).toBe('none');
  expect(modal.offsetWidth - modal.clientWidth).toBe(0);
  const wrapMetrics = await targetMetrics(page, '.ant-modal-wrap');
  expect(wrapMetrics.dataset.wmsScrollbarLane).toBe('none');
  const footer = dialog.locator('.ant-modal-footer');
  const footerBox = await footer.boundingBox();
  expect(footerBox).toBeTruthy();
  expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(960);
  expect(modal.scrollHeight).toBeGreaterThan(modal.clientHeight + 1);
  const vertical = modal.bars.find((bar) => bar.axis === 'vertical')!;
  expect(vertical).toBeTruthy();
  const probeWidth = await probeScrollbarWidth(page);
  if (probeWidth > 0) {
    expect(vertical.mode).toBe('always');
    expect(vertical.visible).toBe('true');
  } else {
    expect(vertical.mode).toBe('scroll');
    expect(vertical.visible).toBe('false');
    await modalBody.evaluate((element) => {
      (element as HTMLElement).scrollTop = 40;
    });
    await expect
      .poll(async () => (await targetMetrics(page, '.ant-modal-body')).bars.find((bar) => bar.axis === 'vertical')!.visible)
      .toBe('true');
  }
  expect(modal.paddingRight).toBe('16px');
  await expect
    .poll(async () => {
      const fresh = await targetMetrics(page, '.ant-modal-body');
      const bar = fresh.bars.find((item) => item.axis === 'vertical');
      return bar ? Math.abs(bar.bar.x + bar.bar.width - fresh.rect.x - fresh.rect.width) : 999;
    })
    .toBeLessThanOrEqual(1);
  expect(vertical.thumb.height).toBeLessThanOrEqual(vertical.track.height * 0.4 + 1);
  await page.screenshot({ path: path.join(evidence, 'modal-maintenance-1440.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/audit?') && response.ok()),
    page.goto('/audit'),
  ]);
  const list = page.getByTestId('audit-list');
  await expect(list.locator('tbody tr[data-row-key]').first()).toBeVisible();
  await list.locator('tbody tr[data-row-key]').first().getByRole('button', { name: '查看详情' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  const drawerBody = drawer.locator('.ant-drawer-body');
  await expect(drawerBody).toHaveAttribute('data-wms-scrollbar', '');
  await drawer.getByText('原始数据', { exact: true }).click();
  await expect.poll(async () => drawerBody.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(true);
  await expect.poll(async () => (await targetMetrics(page, '.ant-drawer-body:visible')).bars.length).toBeGreaterThan(0);
  const dm = await targetMetrics(page, '.ant-drawer-body:visible');
  expect(dm.scrollbarWidth).toBe('none');
  expect(dm.offsetWidth - dm.clientWidth).toBe(0);
  if (probeWidth > 0) {
    expect(dm.bars.some((bar) => bar.axis === 'vertical' && bar.visible === 'true')).toBe(true);
  } else {
    const dv = dm.bars.find((bar) => bar.axis === 'vertical')!;
    expect(dv.mode).toBe('scroll');
    expect(dv.visible).toBe('false');
    await drawerBody.evaluate((element) => {
      (element as HTMLElement).scrollTop = 40;
    });
    await expect
      .poll(async () => (await targetMetrics(page, '.ant-drawer-body:visible')).bars.find((bar) => bar.axis === 'vertical')!.visible)
      .toBe('true');
  }
  const drawerLayout = await drawerBody.evaluate((element) => {
    const body = element as HTMLElement;
    const style = getComputedStyle(body);
    const child = body.firstElementChild as HTMLElement | null;
    const childRect = child?.getBoundingClientRect();
    const id = body.dataset.wmsScrollbarId ?? '';
    const bar = document.querySelector<HTMLElement>(
      `.wms-scrollbar[data-wms-scrollbar-for="${id}"][data-wms-scrollbar-axis="vertical"]`,
    );
    const hit = bar?.getBoundingClientRect();
    const hits: string[] = [];
    if (hit) {
      for (const node of body.querySelectorAll<HTMLElement>('a,button,input,textarea,select,[role="button"]')) {
        const rect = node.getBoundingClientRect();
        if (rect.right > hit.left && rect.left < hit.right && rect.bottom > hit.top && rect.top < hit.bottom)
          hits.push(`interactive:${node.tagName}`);
      }
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode as Text;
        if (!text.nodeValue?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        for (const rect of range.getClientRects()) {
          if (rect.right > hit.left && rect.left < hit.right && rect.bottom > hit.top && rect.top < hit.bottom) {
            hits.push(`text:${text.nodeValue.trim().slice(0, 24)}`);
            break;
          }
        }
      }
    }
    return {
      paddingTop: style.paddingTop,
      paddingBottom: style.paddingBottom,
      paddingLeft: style.paddingLeft,
      paddingRight: style.paddingRight,
      clientWidth: body.clientWidth,
      contentWidth: childRect?.width ?? null,
      contentRight: childRect?.right ?? null,
      clear: body.dataset.wmsScrollbarClear ?? null,
      hits,
    };
  });
  expect(drawerLayout.paddingTop).toBe('24px');
  expect(drawerLayout.paddingBottom).toBe('24px');
  expect(drawerLayout.paddingLeft).toBe('24px');
  expect(drawerLayout.paddingRight).toBe('24px');
  expect(dm.paddingRight).toBe('24px');
  expect(drawerLayout.clear).toBeNull();
  expect(drawerLayout.contentWidth).toBeCloseTo(672, 0);
  expect(drawerLayout.contentRight).toBeCloseTo(1416, 0);
  expect(drawerLayout.hits).toEqual([]);
  await page.screenshot({ path: path.join(evidence, 'drawer-audit-1440.png') });
  console.log(`OVERLAY_DIALOGS ${JSON.stringify({ modal, wrapMetrics, drawer: dm, drawerLayout, footerBottom: footerBox!.y + footerBox!.height })}`);
});

test('workbench vehicle chips: thin overlay appears only while scrolling, hovering or dragging', async ({ page }) => {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    const data = json.data as Workbench;
    const block = data.vehicleOrders;
    const base = block.data?.items[0];
    if (block.data && base) {
      block.data.items = Array.from({ length: 10 }, (_, index) => ({
        ...base,
        vehicle: `鲁E${String(88001 + index)}`,
        href: `/outbound/${index + 1}`,
        number: `CK20261212-${String(index + 1).padStart(3, '0')}`,
        label: '计划中',
      }));
      block.data.total.value = 95;
    }
    await route.fulfill({ response, json });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/dashboard') && response.ok()),
    page.goto('/'),
  ]);
  await page.getByText('车号、目录与交接', { exact: true }).click();
  const chips = page.locator('.wb-vehicle-chips');
  await expect(chips).toBeVisible();
  await expect.poll(async () => chips.evaluate((el) => el.scrollWidth > el.clientWidth + 1)).toBe(true);
  await expect(chips).toHaveAttribute('data-wms-scrollbar', '');
  const rest = await targetMetrics(page, '.wb-vehicle-chips');
  const barId = rest.id;
  const horizontalBar = page.locator(`.wms-scrollbar[data-wms-scrollbar-for="${barId}"][data-wms-scrollbar-axis="horizontal"]`);
  expect(rest.dataset.wmsScrollbarLane).toBe('none');
  expect(rest.bars.length).toBe(1);
  expect(rest.bars[0].policy).toBe('interaction');
  expect(rest.bars[0].visible).toBe('false');
  await expect(horizontalBar).toHaveAttribute('data-visible', 'false');
  expect(rest.bars[0].thumb.height).toBe(4);
  // Hover target reveals the bar (thin 4px, 30% ink) even though the system is Always.
  await chips.hover();
  await expect(horizontalBar).toHaveAttribute('data-visible', 'true');
  await expect.poll(async () => Number(await horizontalBar.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.95);
  const hoverReveal = (await targetMetrics(page, '.wb-vehicle-chips')).bars[0];
  expect(hoverReveal.thumb.height).toBe(4);
  expect(hoverReveal.thumb.color).toContain('/ 0.3)');
  // Scrolling keeps it visible, then it hides after the 800ms idle period.
  await chips.evaluate((el) => {
    (el as HTMLElement).scrollLeft = 120;
  });
  await expect(horizontalBar).toHaveAttribute('data-visible', 'true');
  await page.mouse.move(0, 0);
  await expect(horizontalBar).toHaveAttribute('data-visible', 'false', { timeout: 1600 });
  // Thumb is draggable; target's native scrollLeft follows the horizontal drag.
  const before = await targetMetrics(page, '.wb-vehicle-chips');
  const thumb = before.bars[0].thumb;
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
  await expect(horizontalBar).toHaveAttribute('data-visible', 'true');
  await page.mouse.down();
  await page.mouse.move(thumb.x + thumb.width / 2 + 70, thumb.y + thumb.height / 2, { steps: 8 });
  await expect.poll(async () => (await targetMetrics(page, '.wb-vehicle-chips')).bars[0].dragging).toBe('true');
  const dragged = await targetMetrics(page, '.wb-vehicle-chips');
  expect(dragged.scrollLeft).toBeGreaterThan(before.scrollLeft);
  await page.mouse.up();
  await page.screenshot({ path: path.join(evidence, 'workbench-chips-1440.png') });
  console.log(`OVERLAY_CHIPS ${JSON.stringify({ rest, hoverReveal, draggedScrollLeft: dragged.scrollLeft })}`);
});

test('multiline textarea: overlay never blocks text selection; pointer-events none on bar and thumb', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const textarea = await page.evaluate(() => {
    const host = document.createElement('div');
    host.id = 'wms-scrollbar-textarea-fixture';
    host.style.cssText = 'position:fixed;left:40px;top:140px;z-index:1900;background:var(--wms-color-surface);';
    const input = document.createElement('textarea');
    input.style.cssText = 'width:240px;height:76px;overflow:auto;padding:8px;';
    input.value = Array.from({ length: 30 }, (_, index) => `第 ${index + 1} 行：用于验证原生滚动与文字选择不被滚动条遮挡`).join('\n');
    host.appendChild(input);
    document.body.appendChild(host);
    return input.value.length;
  });
  expect(textarea).toBeGreaterThan(100);
  const target = page.locator('#wms-scrollbar-textarea-fixture textarea');
  await expect(target).toHaveAttribute('data-wms-scrollbar', '');
  await expect.poll(async () => (await targetMetrics(page, '#wms-scrollbar-textarea-fixture textarea')).bars.length).toBeGreaterThan(0);
  const metrics = await targetMetrics(page, '#wms-scrollbar-textarea-fixture textarea');
  const vertical = metrics.bars.find((bar) => bar.axis === 'vertical')!;
  expect(metrics.scrollbarWidth).toBe('none');
  const native = await target.evaluate((element) => {
    const el = element as HTMLTextAreaElement;
    const hidden = el.clientWidth;
    el.removeAttribute('data-wms-scrollbar');
    const withNative = el.clientWidth;
    el.setAttribute('data-wms-scrollbar', '');
    el.getBoundingClientRect();
    return { hidden, withNative, gain: hidden - withNative };
  });
  const textareaProbeWidth = await probeScrollbarWidth(page);
  if (textareaProbeWidth > 0) {
    expect(native.gain).toBeGreaterThan(0);
    expect(native.withNative).toBeLessThan(native.hidden);
  } else {
    // No classic scrollbar to reclaim in headless; the overlay still owns the scrollport
    // without a layout gutter and with pointer-events disabled for text selection.
    expect(native.gain).toBe(0);
    expect(native.withNative).toBe(native.hidden);
  }
  expect(native.hidden).toBe(metrics.clientWidth);
  expect(vertical).toBeTruthy();
  expect(metrics.paddingRight).toBe('16px');
  const pointer = await target.evaluate((el) => {
    const id = (el as HTMLElement).dataset.wmsScrollbarId;
    const bar = document.querySelector<HTMLElement>(`.wms-scrollbar[data-wms-scrollbar-for="${id}"]`)!;
    const thumb = bar.querySelector<HTMLElement>('.wms-scrollbar__thumb')!;
    return { bar: getComputedStyle(bar).pointerEvents, thumb: getComputedStyle(thumb).pointerEvents };
  });
  expect(pointer).toEqual({ bar: 'none', thumb: 'none' });
  // The hit-zone point resolves to the textarea, and dragging inside the right edge selects text.
  const box = (await target.boundingBox())!;
  const hit = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.tagName,
    { x: box.x + box.width - 6, y: box.y + 16 },
  );
  expect(hit).toBe('TEXTAREA');
  await page.mouse.move(box.x + box.width - 20, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, box.y + 52, { steps: 6 });
  await page.mouse.up();
  const selected = await target.evaluate((el) => {
    const input = el as HTMLTextAreaElement;
    return { start: input.selectionStart, end: input.selectionEnd, focused: document.activeElement === input };
  });
  expect(selected.focused).toBe(true);
  expect(selected.end).toBeGreaterThan(selected.start);
  await page.screenshot({ path: path.join(evidence, 'textarea-fixture-1440.png') });
  console.log(`OVERLAY_TEXTAREA ${JSON.stringify({ metrics, pointer, selected })}`);
});

test('coverage harness: every remaining approved scroll selector receives the shared overlay and lane clearance', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const coverageProbeWidth = await probeScrollbarWidth(page);
  const fixtures: { selector: string; tag: string; cls: string; wrapper?: string; testid?: string; noClearance?: boolean; expectedPadding?: string }[] = [
    { selector: '.receipt-table-scroll', tag: 'div', cls: 'receipt-table-scroll' },
    { selector: '.p51-table-scroll', tag: 'div', cls: 'p51-table-scroll' },
    { selector: '.statement-table-scroll', tag: 'div', cls: 'statement-table-scroll' },
    { selector: '.period-list-body', tag: 'div', cls: 'period-list-body' },
    { selector: '.piece-weight-groups', tag: 'ul', cls: 'piece-weight-groups' },
    { selector: '.outbound-trip-list', tag: 'ul', cls: 'outbound-trip-list' },
    { selector: '.ant-table-content', tag: 'div', cls: 'ant-table-content', noClearance: true },
    { selector: '.ant-modal-body', tag: 'div', cls: 'ant-modal-body' },
    // The bare class harness has no antd drawer wrapper, so its original padding is 0 and the
    // content lane still raises it to 16px. The real /audit drawer below keeps its 24px padding.
    { selector: '.ant-drawer-body', tag: 'div', cls: 'ant-drawer-body' },
    { selector: '.ant-select-dropdown .rc-virtual-list-holder', tag: 'div', cls: 'rc-virtual-list-holder', wrapper: 'ant-select-dropdown' },
    { selector: '.custom-field-options', tag: 'div', cls: 'custom-field-options', wrapper: 'ant-popover' },
    { selector: '.ant-dropdown-menu', tag: 'ul', cls: 'ant-dropdown-menu', wrapper: 'ant-dropdown' },
    { selector: '.ant-picker-dropdown .ant-picker-time-panel-column', tag: 'div', cls: 'ant-picker-time-panel-column', wrapper: 'ant-picker-dropdown' },
    { selector: '.wms-print-template-list', tag: 'div', cls: 'wms-print-template-list', wrapper: 'ant-popover' },
    { selector: '.an-calendar-wrap', tag: 'div', cls: 'an-calendar-wrap' },
    { selector: '.stock-warehouse-facets', tag: 'div', cls: 'stock-warehouse-facets' },
    { selector: "[data-testid='stock-selection-bar-wrap']", tag: 'div', cls: 'wms-fixture', testid: 'stock-selection-bar-wrap' },
    { selector: '.wms-empty-state', tag: 'div', cls: 'wms-empty-state' },
    { selector: "[data-testid='stock-customer-image-canvas']", tag: 'div', cls: 'wms-fixture', testid: 'stock-customer-image-canvas' },
  ];
  const measured: unknown[] = [];
  for (const fixture of fixtures) {
    await page.evaluate((spec) => {
      document.getElementById('wms-scrollbar-coverage-host')?.remove();
      const host = document.createElement('div');
      host.id = 'wms-scrollbar-coverage-host';
      host.style.cssText = 'position:fixed;left:40px;top:120px;width:260px;height:96px;z-index:1800;background:var(--wms-color-surface);';
      const target = document.createElement(spec.tag);
      target.className = spec.cls;
      if (spec.testid) target.dataset.testid = spec.testid;
      target.style.cssText = 'width:240px!important;height:70px!important;overflow:auto!important;box-sizing:border-box;';
      const filler = document.createElement('div');
      filler.style.cssText = 'width:520px;height:280px;flex:none;';
      target.appendChild(filler);
      if (spec.wrapper) {
        const wrapper = document.createElement('div');
        wrapper.className = spec.wrapper;
        wrapper.style.cssText =
          'position:fixed!important;left:40px!important;top:120px!important;width:240px!important;height:70px!important;transform:none!important;z-index:1801;';
        wrapper.appendChild(target);
        host.appendChild(wrapper);
      } else {
        host.appendChild(target);
      }
      document.body.appendChild(host);
    }, fixture);
    const target = page.locator(`#wms-scrollbar-coverage-host ${fixture.selector}`).first();
    await expect(target).toHaveAttribute('data-wms-scrollbar', '');
    const fixtureState = await target.evaluate((el) => {
      const node = el as HTMLElement;
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return {
        selectorTag: node.className,
        display: style.display,
        visibility: style.visibility,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        scrollHeight: node.scrollHeight,
        clientHeight: node.clientHeight,
        scrollWidth: node.scrollWidth,
        clientWidth: node.clientWidth,
      };
    });
    console.log(`OVERLAY_COVERAGE_FIXTURE ${fixture.selector} ${JSON.stringify(fixtureState)}`);
    await expect.poll(async () => (await targetMetrics(page, `#wms-scrollbar-coverage-host ${fixture.selector}`)).bars.length).toBeGreaterThan(0);
    const m = await targetMetrics(page, `#wms-scrollbar-coverage-host ${fixture.selector}`);
    const isMenu = Boolean(fixture.wrapper);
    expect(m.scrollbarWidth).toBe('none');
    expect(m.offsetWidth - m.clientWidth).toBe(0);
    if (coverageProbeWidth > 0) {
      expect(m.bars.some((bar) => bar.axis === 'vertical' && bar.visible === 'true')).toBe(true);
    } else {
      const vb = m.bars.find((bar) => bar.axis === 'vertical')!;
      expect(vb.mode).toBe('scroll');
      expect(vb.visible).toBe('false');
      // A real scroll inside the target reveals the When-scrolling overlay; geometry is then
      // checked on the visible bar just like on an Always system.
      await target.evaluate((element) => {
        (element as HTMLElement).scrollTop = 40;
      });
      await expect
        .poll(async () =>
          (await targetMetrics(page, `#wms-scrollbar-coverage-host ${fixture.selector}`)).bars.some(
            (bar) => bar.axis === 'vertical' && bar.visible === 'true',
          ),
        )
        .toBe(true);
    }
    const expectedPadding = fixture.expectedPadding ?? (fixture.noClearance ? '0px' : isMenu ? '10px' : '16px');
    expect(m.paddingRight).toBe(expectedPadding);
    expect(m.bars[0].ariaHidden).toBe('true');
    expect(m.bars[0].tabIndex).toBe(-1);
    measured.push({
      selector: fixture.selector,
      lane: fixture.noClearance ? 'none' : isMenu ? 'menu' : 'content',
      paddingRight: m.paddingRight,
      bars: m.bars.length,
    });
  }
  await page.evaluate(() => document.getElementById('wms-scrollbar-coverage-host')?.remove());
  console.log(`OVERLAY_COVERAGE ${JSON.stringify(measured)}`);
  await saveMetric('coverage-harness', measured);
});

test('forced-colors active restores native scrollbars and hides the custom overlay layer', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1440, height: 960 });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/v1/web/lists/inbound?') && response.ok()),
    page.goto('/inbound'),
  ]);
  const table = page.getByTestId('inbound-list').locator('.ant-table-body');
  await expect(table).toBeVisible();
  await expect(table).toHaveAttribute('data-wms-scrollbar', '');
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => table.evaluate((el) => el.clientHeight > 0)).toBe(true);
    const highContrast = await table.evaluate((element) => {
      const root = document.querySelector<HTMLElement>('.wms-scrollbar-root')!;
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden';
      document.body.appendChild(probe);
      const probeWidth = probe.offsetWidth - probe.clientWidth;
      probe.remove();
      return {
        tableScrollbarWidth: getComputedStyle(element).scrollbarWidth,
        htmlScrollbarWidth: getComputedStyle(document.documentElement).scrollbarWidth,
        rootDisplay: getComputedStyle(root).display,
        nativeWidth: element.offsetWidth - element.clientWidth,
        probeWidth,
        webkitDisplay: getComputedStyle(element, '::-webkit-scrollbar').display,
        htmlClientWidth: document.documentElement.clientWidth,
        innerWidth,
      };
    });
    expect(highContrast.tableScrollbarWidth).toBe('auto');
    expect(highContrast.htmlScrollbarWidth).toBe('auto');
    expect(highContrast.rootDisplay).toBe('none');
    expect(highContrast.webkitDisplay).not.toBe('none');
    expect(highContrast.nativeWidth).toBe(highContrast.probeWidth);
    expect(highContrast.innerWidth - highContrast.htmlClientWidth).toBe(highContrast.probeWidth);
    await expect
      .poll(async () => {
        const fresh = await fixedEndMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
        const expectedCells = highContrast.probeWidth > 0 ? 1 : 0;
        const aligned =
          fresh.scrollbarCells === expectedCells &&
          fresh.fixedEnd.length >= 3 &&
          fresh.fixedEnd.every(
            (column) =>
              Math.abs(column.dx) <= 0.5 && Math.abs(column.dRight) <= 0.5 && Math.abs(column.dw) <= 0.5,
          );
        return aligned ? 0 : 1;
      })
      .toBe(0);
    const align = await fixedEndMetrics(page, '[data-testid="inbound-list"] .ant-table-body');
    // On classic-scrollbar systems antd must have inserted its scrollbar placeholder before
    // measuring fixed-end offsets; in overlay-bar environments it must not insert one.
    expect(align.scrollbarCells).toBe(highContrast.probeWidth > 0 ? 1 : 0);
    expect(align.fixedEnd.length).toBeGreaterThanOrEqual(3);
    for (const column of align.fixedEnd) {
      expect(Math.abs(column.dx)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(column.dRight)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(column.dw)).toBeLessThanOrEqual(0.5);
    }
    await saveMetric(`forced-colors-${width}`, { highContrast, align });
    console.log(`OVERLAY_FORCED_COLORS_${width} ${JSON.stringify({ highContrast, align })}`);
  }
});
