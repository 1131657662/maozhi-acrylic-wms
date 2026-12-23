import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { writeFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { columnMetrics, resizeColumn } from './column-helpers';

const evidenceRoot = '.local/evidence/list-ux-a';
async function fixedPositions(page: Page) {
  return page.locator('[data-table-resize-root]').evaluate((root) => {
    const body = root.querySelector('.ant-table-body')!.getBoundingClientRect();
    const headers = [...root.querySelectorAll<HTMLTableCellElement>('thead th[data-column-key]')];
    const fixed = headers.filter((cell) => cell.style.insetInlineStart || cell.style.insetInlineEnd);
    const first = fixed[0]!.getBoundingClientRect(),
      last = fixed.at(-1)!.getBoundingClientRect();
    return {
      keys: fixed.map((cell) => cell.dataset.columnKey),
      left: first.x - body.x,
      right: body.right - last.right,
      gap: last.x - first.right,
    };
  });
}

async function observeLongTasks(page: Page) {
  await page.evaluate(() => {
    const tasks: { startTime: number; duration: number }[] = [];
    const observer = new PerformanceObserver((list) => {
      list.getEntries().forEach(({ startTime, duration }) => tasks.push({ startTime, duration }));
    });
    observer.observe({ type: 'longtask' });
    Object.assign(window, { dragEvidence: { tasks, observer, start: performance.now() } });
  });
}

async function readLongTasks(page: Page) {
  return page.evaluate(() => {
    const { dragEvidence: record } = window as typeof window & {
      dragEvidence: { tasks: { startTime: number; duration: number }[]; observer: PerformanceObserver; start: number };
    };
    record.observer.takeRecords().forEach(({ startTime, duration }) => record.tasks.push({ startTime, duration }));
    record.observer.disconnect();
    return { duration: performance.now() - record.start, tasks: record.tasks };
  });
}

for (const kind of ['inbound', 'outbound'] as const) {
  test(`体验A ${kind} 固定列/宽屏拖拽/DOM预览/长任务`, async ({ page }) => {
    test.setTimeout(60000);
    const db = e2eDatabase();
    try {
      await seedListEvidence(db);
    } finally {
      await db.close();
    }
    const legacy = await page.request.put(`/api/v1/me/list-preferences/${kind}`, {
      headers: { Origin: E2E_WEB_ORIGIN },
      data: { schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION, columns: { status: { fixed: 'right', width: 240 } } },
    });
    expect(legacy.ok()).toBe(true);
    await page.setViewportSize({ width: 1280, height: 960 });
    await page.goto(kind === 'inbound' ? '/inbound?keyword=WL-RK-' : '/?keyword=WL-CK-');
    const list = page.getByTestId(`${kind}-list`);
    // 仅放宽冷启动数据到达等待（Umi dev 首次 Bundling 可能 >5s）；50 行结果、固定列、50ms 长任务阈值与后续断言均不改。
    await list.locator('tbody tr[data-row-key]').first().waitFor({ timeout: 30000 });
    await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(50);
    // R2-T8-F03：1280 默认折叠（64px）就是新默认态；固定列、拖拽预览与长任务门禁都在该态执行，
    // 不再先显式展开回旧 1024 内容宽度来绕过新默认态的性能覆盖。
    const side = page.locator('aside.ant-layout-sider');
    await expect(side).toHaveCSS('width', '64px');
    const collapsed = await columnMetrics(page, kind);
    expect(collapsed.clientWidth).toBeGreaterThan(1024);
    expect(collapsed.scrollWidth).toBeGreaterThan(collapsed.clientWidth);
    const key = kind === 'inbound' ? 'receiptNo' : 'orderNo';
    const positions = await fixedPositions(page);
    expect(positions.keys).toEqual(
      kind === 'inbound'
        ? ['rowNumber', key, 'status', 'postingState', 'action']
        : ['rowNumber', key, 'status', 'action'],
    );
    await list.locator('.ant-table-body').evaluate((body) => {
      body.scrollLeft = 500;
    });
    await expect.poll(() => fixedPositions(page)).toEqual(positions);
    const handle = page.getByTestId(`resize-${key}`);
    await handle.hover();
    const box = (await handle.boundingBox())!;
    const before = await columnMetrics(page, kind);
    let saves = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().includes('/list-preferences/')) saves++;
    });
    await observeLongTasks(page);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let step = 1; step <= 40; step++) {
      await page.mouse.move(box.x + box.width / 2 + step * 2.5, box.y + box.height / 2);
      await page.waitForTimeout(25);
    }
    const preview = await columnMetrics(page, kind);
    // R2-T8-F03 方案 A：拖动中不改整表 DOM 宽度/colgroup/固定列偏移，只显示轻量参考线 + 表头目标宽度框。
    expect(preview.widths).toEqual(before.widths);
    expect(preview.alignment).toEqual(before.alignment);
    expect(preview.scrollWidth).toBe(before.scrollWidth);
    const guide = page.getByTestId('resize-preview-guide');
    const band = page.getByTestId('resize-preview-band');
    await expect(guide).toBeVisible();
    await expect(band).toBeVisible();
    const headerBox = (await list.locator(`thead th[data-column-key="${key}"]`).first().boundingBox())!;
    const bandBox = (await band.boundingBox())!;
    const guideBox = (await guide.boundingBox())!;
    expect(Math.round(bandBox.width)).toBe(before.widths[key]! + 100);
    expect(Math.round(bandBox.x)).toBe(Math.round(headerBox.x));
    expect(Math.round(bandBox.y)).toBe(Math.round(headerBox.y));
    expect(Math.abs(guideBox.x + guideBox.width / 2 - (bandBox.x + bandBox.width))).toBeLessThanOrEqual(1);
    expect(guideBox.height).toBeGreaterThan(preview.rect.height);
    await expect(handle).toHaveAttribute('aria-valuenow', String(before.widths[key]));
    expect(saves).toBe(0);
    const during = await fixedPositions(page);
    expect(during).toEqual(positions);
    const performance = await readLongTasks(page);
    expect(performance.duration).toBeGreaterThanOrEqual(1000);
    expect(performance.tasks.filter((task) => task.duration > 50)).toEqual([]);
    await page.mouse.up();
    await expect(handle).toHaveAttribute('aria-valuenow', String(before.widths[key]! + 100));
    await expect(guide).toHaveCount(0);
    await expect(band).toHaveCount(0);
    await expect.poll(() => saves).toBe(1);
    await expect.poll(async () => (await columnMetrics(page, kind)).widths[key]).toBe(before.widths[key]! + 100);
    const resized = await columnMetrics(page, kind);
    expect(resized.widths[key]).toBe(before.widths[key]! + 100);
    expect(resized.alignment).toEqual(before.alignment);
    for (const name of Object.keys(before.widths))
      if (name !== key) expect(resized.widths[name]).toBe(before.widths[name]);
    expect(resized.scrollLeft).toBe(before.scrollLeft);
    await resizeColumn(page, 'action', -40);
    expect((await fixedPositions(page)).gap).toBeGreaterThan(0);
    await list.locator('tbody tr[data-row-key]').first().getByRole('checkbox').check();
    const dimensions = [];
    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await page.screenshot({ path: `${evidenceRoot}/${kind}-resized-batch-${width}.png`, fullPage: true });
      dimensions.push({ viewport: width, ...(await columnMetrics(page, kind)) });
    }
    await page.setViewportSize({ width: 3000, height: 960 });
    const wideBefore = await columnMetrics(page, kind);
    expect(wideBefore.scrollWidth).toBe(wideBefore.clientWidth);
    await resizeColumn(page, key, 100);
    const wideAfter = await columnMetrics(page, kind);
    expect(wideAfter.widths[key]).toBe(wideBefore.widths[key]! + 100);
    for (const name of Object.keys(wideBefore.widths))
      if (name !== key) expect(wideAfter.widths[name]).toBe(wideBefore.widths[name]);
    const result = {
      kind,
      collapsed,
      before,
      preview,
      previewBand: bandBox,
      previewGuide: guideBox,
      resized,
      positions,
      during,
      performance,
      dimensions,
      wideBefore,
      wideAfter,
    };
    await writeFile(`${evidenceRoot}/${kind}-resize.json`, JSON.stringify(result, null, 2));
    console.log(
      'LIST_UX_A_RESIZE',
      JSON.stringify({
        kind,
        durationMs: performance.duration,
        longTasks: performance.tasks,
        numberBefore: before.widths[key],
        numberAfter: resized.widths[key],
        scrollWidth: resized.scrollWidth,
        clientWidth: resized.clientWidth,
      }),
    );
  });
}
