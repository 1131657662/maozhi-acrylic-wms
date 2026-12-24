import { expect, type Page } from '@playwright/test';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';

/** t13 regression: hidden When-scrolling hit zones and Always overlay bars must never eat popup clicks. */
const V = WEB_LIST_VIEW_SCHEMA_VERSION;
const INBOUND_VIEWS = `b6b-list-views:owner:inbound:v${V}`;

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

async function inboundReady(page: Page, query: string) {
  await page.goto(`/inbound?${query}`);
  const trigger = page.getByTestId('list-filters').getByRole('button', { name: '视图' });
  await expect(trigger).toBeVisible({ timeout: 90000 });
  return trigger;
}

async function saveView(page: Page) {
  const trigger = await inboundReady(page, 'keyword=WL-RK-');
  await trigger.click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '视图名称' }) });
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('命中带回归');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function reduceToSingleRow(page: Page) {
  await page.route('**/api/v1/web/lists/inbound?**', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    if (Array.isArray(json?.data?.items)) {
      json.data.items = json.data.items.slice(0, 1);
      if (typeof json.data.total === 'number') json.data.total = 1;
    }
    await route.fulfill({ response, json });
  });
}

async function deleteSavedView(page: Page) {
  const trigger = page.getByTestId('list-filters').getByRole('button', { name: '视图' });
  await expect(trigger).toBeVisible({ timeout: 90000 });
  const list = page.getByTestId('inbound-list');
  await expect(list.locator('tbody tr[data-row-key]').first()).toBeVisible();
  // Row selection remains clickable while the overlay engine is active.
  const checkbox = list.locator('tbody tr[data-row-key]').first().locator('input[type="checkbox"]');
  await checkbox.check();
  await expect(checkbox).toBeChecked();
  await trigger.click();
  await page.getByRole('menuitem', { name: '删除', exact: true }).click();
  const pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('命中带回归');
  await pop.getByRole('button', { name: /取\s*消/ }).click();
  await expect(pop).toBeHidden();
  let views = (await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), INBOUND_VIEWS)) as { name: string }[] | null;
  expect(views?.map((view) => view.name)).toContain('命中带回归');
  await trigger.click();
  await page.getByRole('menuitem', { name: '删除', exact: true }).click();
  const pop2 = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(pop2).toBeVisible();
  await pop2.getByRole('button', { name: /删\s*除/ }).click();
  await expect(pop2).toBeHidden();
  await expect(trigger).toBeVisible();
  views = (await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), INBOUND_VIEWS)) as { name: string }[] | null;
  expect(views?.some((view) => view.name === '命中带回归') ?? false).toBe(false);
  return trigger;
}

test('t13 headless/When scrolling: one-row table bottom dropdown delete clickable; hidden hit zone has pointer-events none', async ({ page }) => {
  test.setTimeout(180000);
  await page.addInitScript(() => {
    (window as unknown as { __WMS_SCROLLBAR_PROBE_MODE__?: 'scroll' }).__WMS_SCROLLBAR_PROBE_MODE__ = 'scroll';
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await reduceToSingleRow(page);
  await saveView(page);
  const trigger = await deleteSavedView(page);
  // The table bottom horizontal bar is active but hidden at rest; it must not intercept pointers.
  const state = await page.evaluate(() => {
    const table = document.querySelector<HTMLElement>('.ant-table-body')!;
    const bar = document.querySelector<HTMLElement>(
      `.wms-scrollbar[data-wms-scrollbar-for="${table.dataset.wmsScrollbarId}"][data-wms-scrollbar-axis="horizontal"]`,
    )!;
    const rect = bar.getBoundingClientRect();
    return {
      mode: bar.dataset.mode,
      visible: bar.dataset.visible,
      active: bar.dataset.active,
      pointerEvents: getComputedStyle(bar).pointerEvents,
      thumbPointerEvents: getComputedStyle(bar.querySelector<HTMLElement>('.wms-scrollbar__thumb')!).pointerEvents,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    };
  });
  expect(state.mode).toBe('scroll');
  expect(state.pointerEvents).toBe('none');
  expect(state.thumbPointerEvents).toBe('none');
  // Plain area near the edge still reveals on pointermove (proximity). The table now has rows from keyword view.
  await inboundReady(page, 'keyword=WL-RK-');
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const table = document.querySelector<HTMLElement>('.ant-table-body')!;
        const bar = document.querySelector<HTMLElement>(
          `.wms-scrollbar[data-wms-scrollbar-for="${table.dataset.wmsScrollbarId}"][data-wms-scrollbar-axis="horizontal"]`,
        );
        if (!bar || bar.dataset.mode !== 'scroll') return null;
        if (!bar) return null;
        const rect = bar.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }),
    )
    .not.toBeNull();
  const point = await page.evaluate(() => {
    const table = document.querySelector<HTMLElement>('.ant-table-body')!;
    const bar = document.querySelector<HTMLElement>(
      `.wms-scrollbar[data-wms-scrollbar-for="${table.dataset.wmsScrollbarId}"][data-wms-scrollbar-axis="horizontal"]`,
    )!;
    const rect = bar.getBoundingClientRect();
    // A point on the bar away from any action/link (inside the table body's plain cells).
    return { x: rect.x + Math.min(700, rect.width / 2), y: rect.y + rect.height - 8 };
  });
  console.log(
    'HITBOX_PROXIMITY_UNDER',
    JSON.stringify(
      await page.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y) as HTMLElement | null;
        return { tag: el?.tagName, cls: el?.className, html: el?.outerHTML.slice(0, 220) };
      }, point),
    ),
  );
  await page.mouse.move(point.x, point.y);
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const table = document.querySelector<HTMLElement>('.ant-table-body')!;
        const bar = document.querySelector<HTMLElement>(
          `.wms-scrollbar[data-wms-scrollbar-for="${table.dataset.wmsScrollbarId}"][data-wms-scrollbar-axis="horizontal"]`,
        );
        return bar?.dataset.mode === 'scroll' && bar.dataset.visible === 'true' && bar.dataset.hovered === 'true';
      }),
    )
    .toBe(true);
  await page.mouse.move(0, 0);
  await expect(trigger).toBeVisible();
});

test('t13 Always: one-row table bottom dropdown delete remains clickable and overlay yields to popup', async ({ page }) => {
  test.setTimeout(180000);
  await page.addInitScript(() => {
    (window as unknown as { __WMS_SCROLLBAR_PROBE_MODE__?: 'always' }).__WMS_SCROLLBAR_PROBE_MODE__ = 'always';
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await reduceToSingleRow(page);
  await saveView(page);
  await deleteSavedView(page);
});
