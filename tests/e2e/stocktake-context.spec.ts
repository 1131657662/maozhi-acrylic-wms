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

test('P17 新建盘点确认抽屉：Esc 关闭不建单、保留表单并可返回列表', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  try {
    const cell = await countCell(db);
    await page.goto('/stocktakes/new');
    await page.getByLabel('盘点仓库', { exact: true }).fill(cell.warehouseCode);
    await masterOption(page, cell.name, cell.warehouseCode).click();
    await page.getByRole('button', { name: '核对并开始盘点', exact: true }).click();
    const drawer = page.locator('.ant-drawer').filter({ hasText: '确认盘点范围' });
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(cell.name);
    await expect(drawer).toContainText('聚合层');
    await expect(drawer).toContainText('明盘');
    await expect(drawer).toContainText('全部商品');
    // Esc = 取消：不提交、抽屉关闭、表单与已选仓库保留。
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL('/stocktakes/new');
    await expect(page.getByTestId('stocktake-create-check')).toContainText(cell.name);
    expect(
      Number((await db.get('SELECT COUNT(*) AS n FROM stocktakes WHERE warehouse_code=?', [cell.warehouseCode]))?.n),
    ).toBe(0);
    // 返回列表入口仍可用（来源返回不被核对抽屉拦截）。
    await page.getByRole('button', { name: '返回盘点列表' }).click();
    await expect(page).toHaveURL('/stocktakes');
    console.log('P17_START_CONFIRM', JSON.stringify({ escClosed: true, created: 0, formKept: true }));
  } finally {
    await db.close();
  }
});
