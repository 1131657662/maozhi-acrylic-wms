import { expect } from '@playwright/test';
import { test } from './list-test';
import { randomUUID } from 'node:crypto';
import type { Database } from '../../apps/api/src/db/mysql';
import { e2eDatabase, post } from './inventory-helpers';
import { masterOption } from './master-search-helpers';
import { countCell, takeFor } from './stocktake-helpers';

const contextPrefix = () => `E2E-CTX-${randomUUID().slice(0, 8)}`;

async function seedCompleted(db: Database, warehouseCode: string, prefix: string) {
  for (let index = 1; index <= 21; index++) {
    await db.run(
      `INSERT INTO stocktakes
        (id,number,warehouse_code,scope_kind,status,mode,snapshot_at,journal_watermark,snapshot_hash,revision,line_count,created_by,closed_at)
       VALUES (?,?,?,'warehouse','completed','open',UTC_TIMESTAMP(3),0,?,0,0,'owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), `${prefix}-${String(index).padStart(2, '0')}`, warehouseCode, 'a'.repeat(64)],
    );
  }
}

test('F06 工作台盘点入口进详情后返回恢复筛选与页码', async ({ page }) => {
  const db = e2eDatabase();
  let take: Awaited<ReturnType<typeof takeFor>> | undefined;
  try {
    const cell = await countCell(db);
    take = await takeFor(page, cell.warehouseCode);
    await page.goto('/');
    // P13：盘点入口是 KPI 整卡覆盖链接 + 队列 chips 的 meta 行；先断言两处都指向盘点列表筛选。
    const todos = page.getByTestId('workbench-todos');
    await todos.getByRole('button', { name: /^进行中盘点/ }).click();
    await expect(page).toHaveURL('/');
    await expect(todos.locator('.wb-queue-meta').getByRole('link')).toHaveAttribute(
      'href',
      '/stocktakes?status=counting',
    );
    await page.getByTestId('workbench-stocktake').locator('.wb-card-link').click();
    await expect(page).toHaveURL('/stocktakes?status=counting');
    await page.getByRole('link', { name: take.number, exact: true }).click();
    await expect(page).toHaveURL(`/stocktakes/${take.id}`);
    await page.getByRole('button', { name: '返回盘点列表' }).click();
    await expect(page).toHaveURL('/stocktakes?status=counting');
    await expect(page.locator('.ant-select').filter({ hasText: '进行中 · 仓库暂停确认' })).toBeVisible();
    await expect(page.getByRole('link', { name: take.number, exact: true })).toBeVisible();
  } finally {
    if (take) {
      await post(page, `/stocktakes/${take.id}/void`, {
        expectedRevision: take.revision,
        reason: 'E2E 盘点上下文用例收尾',
      }).catch(() => {});
    }
    await db.close();
  }
});

test('F06 浏览器返回恢复详情来源的筛选与页码', async ({ page }) => {
  const db = e2eDatabase();
  const prefix = contextPrefix();
  try {
    const cell = await countCell(db);
    await seedCompleted(db, cell.warehouseCode, prefix);
    await page.goto(`/stocktakes?keyword=${prefix}`);
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('1');
    await page.locator('.ant-pagination-next button').click();
    await expect(page).toHaveURL(`/stocktakes?page=2&pageSize=20&keyword=${prefix}`);
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
    await page.getByRole('link', { name: new RegExp(`^${prefix}-`) }).click();
    await expect(page).toHaveURL(/\/stocktakes\/[0-9a-f-]{36}$/);
    await page.goBack();
    await expect(page).toHaveURL(`/stocktakes?page=2&pageSize=20&keyword=${prefix}`);
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
    await expect(page.getByLabel('盘点单号')).toHaveValue(prefix);
  } finally {
    await db.run('DELETE FROM stocktakes WHERE number LIKE ?', [`${prefix}-%`]);
    await db.close();
  }
});

test('F06 复制带筛选和页码的 URL 直接恢复', async ({ page, context }) => {
  const db = e2eDatabase();
  const prefix = contextPrefix();
  try {
    const cell = await countCell(db);
    await seedCompleted(db, cell.warehouseCode, prefix);
    await page.goto('/stocktakes');
    await page.getByLabel('盘点单号').fill(prefix);
    await page.getByRole('button', { name: /查\s*询/ }).click();
    await expect(page).toHaveURL(`/stocktakes?page=1&pageSize=20&keyword=${prefix}`);
    await page.locator('.ant-pagination-next button').click();
    await expect(page).toHaveURL(`/stocktakes?page=2&pageSize=20&keyword=${prefix}`);
    const copied = page.url();
    const opened = await context.newPage();
    await opened.goto(copied);
    await expect(opened.getByLabel('盘点单号')).toHaveValue(prefix);
    await expect(opened.locator('.ant-pagination-item-active')).toHaveText('2');
    await expect(opened.getByRole('link', { name: new RegExp(`^${prefix}-`) })).toBeVisible();
    await opened.close();
  } finally {
    await db.run('DELETE FROM stocktakes WHERE number LIKE ?', [`${prefix}-%`]);
    await db.close();
  }
});

test('P17 新建盘点：1440 两列/1280 单列、确认对话框 Esc 与未保存确认层', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  try {
    const cell = await countCell(db);
    await page.goto('/stocktakes/new');
    await page.getByLabel('盘点仓库', { exact: true }).fill(cell.warehouseCode);
    await masterOption(page, cell.name, cell.warehouseCode).click();

    // 1440×960：左表单 + 右整仓影响/核对两列；右栏不遮挡主操作；页面零横滚。
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const formCard = page.locator('.stocktake-create-grid > .ant-card').first();
    const impactPanel = page.locator('.stocktake-create-grid > .stocktake-impact-panel');
    const wide = await Promise.all([formCard.boundingBox(), impactPanel.boundingBox()]);
    expect(wide[0] && wide[1]).toBeTruthy();
    expect(Math.abs(wide[1]!.y - wide[0]!.y)).toBeLessThan(2);
    expect(wide[1]!.x).toBeGreaterThanOrEqual(wide[0]!.x + wide[0]!.width - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const submitButton = page.getByRole('button', { name: '核对并开始盘点', exact: true });
    await expect(submitButton).toBeVisible();
    const submitBox = await submitButton.boundingBox();
    expect(submitBox!.x + submitBox!.width).toBeLessThanOrEqual(wide[1]!.x);
    await page.screenshot({
      path: '.local/evidence/p17/p22c-stocktake-new-1440.png',
      fullPage: true,
      animations: 'disabled',
    });

    // 1280×800：单列（右栏落到表单下方）且不溢出、页面零横滚。
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect
      .poll(
        async () => {
          const [card, panel] = await Promise.all([formCard.boundingBox(), impactPanel.boundingBox()]);
          return card && panel ? panel.y - (card.y + card.height) : -1;
        },
        { timeout: 5000 },
      )
      .toBeGreaterThanOrEqual(-2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: '.local/evidence/p17/p22c-stocktake-new-1280.png',
      fullPage: true,
      animations: 'disabled',
    });

    // 确认对话框行为不变（OVR-8 A1）：Esc 取消不建单，表单与已选仓库保留。
    await page.getByRole('button', { name: '核对并开始盘点', exact: true }).click();
    const dialog = page.getByRole('dialog').filter({ hasText: '确认盘点范围' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('.ant-drawer:visible')).toHaveCount(0);
    await expect(dialog).toContainText(cell.name);
    await expect(dialog).toContainText('按包数和吨数盘点');
    await expect(dialog).toContainText('明盘');
    await expect(dialog).toContainText('全部商品');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/stocktakes/new');
    await expect(page.getByTestId('stocktake-create-check')).toContainText(cell.name);

    // 未保存确认层：脏表单离开时显式点「放弃修改」，再断言导航与 DB 计数。
    await page.getByRole('button', { name: '返回盘点列表' }).click();
    const abandon = page.getByRole('button', { name: '放弃修改', exact: true });
    await expect(abandon).toBeVisible();
    await abandon.click();
    await expect(page).toHaveURL('/stocktakes');
    expect(
      Number((await db.get('SELECT COUNT(*) AS n FROM stocktakes WHERE warehouse_code=?', [cell.warehouseCode]))?.n),
    ).toBe(0);
    console.log(
      'P17_START_CONFIRM',
      JSON.stringify({ twoColumns: true, narrowSingle: true, escClosed: true, abandonLeave: true, created: 0 }),
    );
  } finally {
    await db.close();
  }
});

test('P19 新建盘点：指定商品上限文案统一为 200', async ({ page }) => {
  await page.goto('/stocktakes/new');
  await expect(page.getByText(/指定商品最多 200 个/)).toBeVisible();
  await expect(page.getByText(/指定商品最多 100 个/)).toHaveCount(0);
  await expect(page.getByText(/最多 100 个/)).toHaveCount(0);
});
