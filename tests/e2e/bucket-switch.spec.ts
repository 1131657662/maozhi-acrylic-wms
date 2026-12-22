import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { e2eDatabase, post, screenshotWidths } from './inventory-helpers';
import { signInAs } from './session';
import { test } from './list-test';
import { insertStockCell } from '../../scripts/stock-fixture';

/**
 * P3-3b2b-3 库存切换页签验收：可切 cell、来源提示、预检、影子运行、提升二次确认、
 * 中止/接管、空错态与权限。库存守恒等契约细节由 API 测试覆盖；这里验证 Web 入口。
 * 每个用例用独立商品与库存，避免与其他 spec 的 DEMO 数据互相影响。
 */

interface SwitchCellSeed {
  productCode: string;
  productName: string;
  batchNo?: string;
}

const operatorPassword = 'Operator-password-123';

async function seedCell(page: Page, options: { batch?: boolean } = {}): Promise<SwitchCellSeed> {
  const suffix = randomUUID().slice(0, 8);
  const productName = `切换验收-${suffix}`;
  const batchNo = options.batch ? `SW-${suffix}` : undefined;
  const created = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name: productName,
    model: '1.5dtex * 38mm',
  });
  expect(created.status()).toBe(200);
  const product = (await created.json()).data as { id: string; code: string };
  const db = e2eDatabase();
  try {
    await insertStockCell(db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: 'DEMO-SUPPLIER',
      productCode: product.id,
      packages: 2,
      tonnes: '0.6000',
    });
  } finally {
    await db.close();
  }
  if (batchNo) {
    const batch = await post(page, '/master/batches', {
      ownerCode: 'DEMO-SUPPLIER',
      productId: product.id,
      batchNo,
    });
    expect(batch.status()).toBe(200);
  }
  return { productCode: product.id, productName, batchNo };
}

async function openSwitchTab(page: Page) {
  await page.goto('/maintenance?tab=advanced');
  await page.getByText('库存切换', { exact: true }).click();
  await expect(page.getByTestId('switch-cells')).toBeVisible({ timeout: 120000 });
}

async function filterCells(page: Page, keyword: string) {
  await page.getByLabel('搜索商品名称或型号').fill(keyword);
  await page.getByRole('button', { name: /查\s*询/ }).click();
}

const cellRow = (page: Page, productName: string) =>
  page.getByTestId('switch-cells').getByRole('row').filter({ hasText: productName });
const runRows = (page: Page, productName: string) =>
  page.getByTestId('switch-runs').getByRole('row').filter({ hasText: productName });

type SqlValues = readonly (string | number | null)[];

async function dbGet<T = Record<string, unknown>>(sql: string, values: SqlValues): Promise<T | undefined> {
  const db = e2eDatabase();
  try {
    return (await db.get(sql, values)) as T | undefined;
  } finally {
    await db.close();
  }
}

async function dbAll<T = Record<string, unknown>>(sql: string, values: SqlValues): Promise<T[]> {
  const db = e2eDatabase();
  try {
    return (await db.all(sql, values)) as T[];
  } finally {
    await db.close();
  }
}

test('库存切换页签：候选来源提示、空态与错误态，1440/1280 无整页横滚', async ({ page }) => {
  test.setTimeout(180000);
  const cell = await seedCell(page);
  await openSwitchTab(page);
  await filterCells(page, cell.productName);

  const row = cellRow(page, cell.productName);
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('switch-cell-packages')).toHaveText('2');
  await expect(row.getByTestId('switch-cell-tonnes')).toHaveText('0.6000');
  // F1：型号取 master_products.model（本地新建商品），不是旧 ERP 快照列。
  await expect(row).toContainText('1.5dtex * 38mm');
  await expect(row.getByTestId('switch-cell-rebuild')).toHaveText('需实盘');
  await expect(row.getByText('未暂停', { exact: true })).toBeVisible();
  // 按型号搜索命中同一商品，再回到名称筛选继续后续操作。
  await filterCells(page, '1.5dtex');
  await expect(cellRow(page, cell.productName)).toHaveCount(1);
  await filterCells(page, cell.productName);
  // 尚无运行：运行列表显示空态。
  await expect(page.getByTestId('switch-runs')).toContainText('暂无切换运行记录');

  await row.getByRole('button', { name: '发起切换', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText(`发起切换 · ${cell.productName}`);
  await expect(drawer.getByRole('radio', { name: '可重建（按件重入库证据）' })).toBeDisabled();
  await expect(drawer.getByRole('radio', { name: '需实盘（按现场件数）' })).toBeChecked();
  await expect(drawer.getByTestId('switch-create-packages')).toHaveText('2');
  await expect(drawer.getByTestId('switch-create-tonnes')).toHaveText('0.6000');
  await screenshotWidths(page, 'p3-3b2b3-switch-create');
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await filterCells(page, '无此切换商品');
  await expect(page.getByTestId('switch-cells')).toContainText('暂无可切换的库存（按包数和吨数登记）');

  await page.route('**/api/v1/stock/bucket-switch/cells**', (route) =>
    route.fulfill({
      status: 503,
      json: { code: 'TEST_UNAVAILABLE', message: '', data: null, traceId: 'switch-cells-outage' },
    }),
  );
  await filterCells(page, cell.productName);
  // R1/F25：读请求 503 是“读取失败/服务暂时不可用”，原因提示已显示内容可能不是最新。
  await expect(page.getByText('服务暂时不可用', { exact: true })).toBeVisible();
  await expect(page.getByText(/服务暂时不可用，请稍后重试；已显示内容可能不是最新。/)).toBeVisible();
  await page.unroute('**/api/v1/stock/bucket-switch/cells**');
  await page
    .getByRole('button', { name: /重\s*试/ })
    .first()
    .click();
  await expect(cellRow(page, cell.productName)).toHaveCount(1);
});

test('实盘建影子、对账并提升：二次确认、聚合置 0 与影子转实桶', async ({ page }) => {
  test.setTimeout(240000);
  const cell = await seedCell(page, { batch: true });
  await openSwitchTab(page);
  await filterCells(page, cell.productName);
  await cellRow(page, cell.productName).getByRole('button', { name: '发起切换', exact: true }).click();

  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('批号').click();
  await page.getByRole('option', { name: cell.batchNo!, exact: true }).click();
  await drawer.getByLabel('等级').fill('优等品');
  await drawer.getByRole('spinbutton', { name: '单件重量（kg）' }).fill('300');
  await drawer.getByRole('spinbutton', { name: '件数' }).fill('2');
  const preview = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/bucket-switch/preview'),
  );
  await drawer.getByRole('button', { name: /预\s*检/ }).click();
  expect((await preview).status()).toBe(200);
  await expect(page.getByTestId('switch-preview-reconciliation')).toContainText('2 包 / 0.6000 吨');
  await expect(page.getByTestId('switch-preview-candidates')).toContainText('优等品');
  await expect(drawer.getByText('候选合计与原库存一致，可以创建核对记录', { exact: true })).toBeVisible();

  await drawer.getByLabel('切换原因').fill('验收：现场按件重管理');
  await drawer.getByRole('checkbox').check();
  const created = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/bucket-switch/runs'),
  );
  await drawer.getByRole('button', { name: '创建核对记录', exact: true }).click();
  expect((await created).status()).toBe(200);
  await expect(page.getByText(`${cell.productName} 已创建切换核对记录，请到运行列表对账后确认转换`)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // 细胞进入影子期：行内禁用再发起；聚合库存未变，影子桶已有 2 件。
  await expect(cellRow(page, cell.productName).getByTestId('switch-cell-run')).toContainText('临时记录核对中');
  await expect(cellRow(page, cell.productName).getByRole('button', { name: '发起切换', exact: true })).toBeDisabled();
  const stock = await dbGet<{ packages: number }>(
    `SELECT packages FROM stock_aggregate WHERE product_code=? AND source_del_flag=0`,
    [cell.productCode],
  );
  expect(Number(stock?.packages)).toBe(2);
  const shadow = await dbGet<{ pieces: number; is_shadow: number }>(
    `SELECT pieces,is_shadow FROM stock_buckets WHERE product_id=? AND is_shadow=1`,
    [cell.productCode],
  );
  expect(Number(shadow?.is_shadow)).toBe(1);
  expect(Number(shadow?.pieces)).toBe(2);

  const run = runRows(page, cell.productName);
  await expect(run).toContainText('临时记录核对中');
  const reconcile = page.waitForResponse((response) => response.url().endsWith('/reconcile'));
  await run.getByRole('button', { name: /对\s*账/ }).click();
  expect((await reconcile).status()).toBe(200);
  const reconcileModal = page.getByRole('dialog');
  await expect(reconcileModal.getByTestId('switch-reconcile')).toContainText('可以确认转换');
  await reconcileModal.getByRole('button', { name: '关闭', exact: true }).click();

  await run.getByRole('button', { name: /提\s*升/ }).click();
  const promoteModal = page.getByRole('dialog');
  await expect(promoteModal).toContainText('转换后原计量方式库存将清零');
  await expect(promoteModal.getByTestId('switch-promote-summary')).toContainText('2 包 / 0.6000 吨');
  await promoteModal.getByLabel('转换原因').fill('验收：核对临时记录后转换');
  await promoteModal.getByRole('checkbox').check();
  const promoted = page.waitForResponse((response) => response.url().endsWith('/promote'));
  await promoteModal.getByRole('button', { name: '确认转换库存计量方式', exact: true }).click();
  expect((await promoted).status()).toBe(200);
  await expect(page.getByText(`${cell.productName} 已转为按件重管理，原计量方式下的库存已清零。`)).toBeVisible();

  await expect(run).toContainText('已转换');
  await expect(run.getByRole('button', { name: /对\s*账/ })).toHaveCount(0);
  const after = await dbGet<{ packages: number }>(
    `SELECT packages FROM stock_aggregate WHERE product_code=? AND source_del_flag=0`,
    [cell.productCode],
  );
  expect(Number(after?.packages)).toBe(0);
  const real = await dbGet<{ pieces: number; is_shadow: number }>(
    `SELECT pieces,is_shadow FROM stock_buckets WHERE product_id=? AND is_shadow=0`,
    [cell.productCode],
  );
  expect(Number(real?.is_shadow)).toBe(0);
  expect(Number(real?.pieces)).toBe(2);

  const operation = await dbGet<{ id: string }>(
    `SELECT o.id FROM inventory_operations o
     WHERE o.operation_type='stock.bucket_switch' AND o.target_id IN
       (SELECT id FROM stock_bucket_switch_runs WHERE product_id=?)`,
    [cell.productCode],
  );
  const journals = await dbAll<{ layer: string; packages: number; pieces: number }>(
    `SELECT inventory_layer AS layer,packages_delta AS packages,COALESCE(pieces_delta,0) AS pieces
     FROM stock_journal WHERE operation_id=? ORDER BY inventory_layer`,
    [operation?.id],
  );
  expect(journals.map((row) => [row.layer, Number(row.packages), Number(row.pieces)])).toEqual([
    ['aggregate', -2, 0],
    ['bucket', 0, 2],
  ]);
  await expect(page.getByTestId('switch-runs')).toContainText('已转换');
  await screenshotWidths(page, 'p3-3b2b3-switch-promoted');
});

test('中止与接管：影子桶零删除、旧运行保留、接管后原地复用', async ({ page }) => {
  test.setTimeout(180000);
  const cell = await seedCell(page);
  const created = await post(page, '/stock/bucket-switch/runs', {
    warehouseCode: 'DEMO-WH',
    ownerCode: 'DEMO-SUPPLIER',
    productCode: cell.productCode,
    sourceType: 'count',
    candidates: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 2 }],
    expectedPackages: 2,
    expectedWeightGrams: 600000,
    reason: '验收：建影子用于中止',
  });
  expect(created.status()).toBe(200);

  await openSwitchTab(page);
  const run = runRows(page, cell.productName);
  await expect(run).toContainText('临时记录核对中');
  await run.getByRole('button', { name: /中\s*止/ }).click();
  let modal = page.getByRole('dialog');
  await modal.getByLabel('中止原因').fill('验收：中止后接管');
  await modal.getByRole('checkbox').check();
  // 冲突提示换成动作相关中文，不退化成通用「单据冲突」。
  await page.route('**/api/v1/stock/bucket-switch/runs/*/abort', (route) =>
    route.fulfill({
      status: 409,
      json: { code: 'BUCKET_SWITCH_NOT_ABORTABLE', message: '只有处于临时记录核对中的切换运行可以中止', data: null, traceId: 'x' },
    }),
  );
  await modal.getByRole('button', { name: '确认中止', exact: true }).click();
  await expect(modal.getByText('中止未完成：该次切换已不在临时记录阶段，不能再中止；请刷新列表后重试。', { exact: true })).toBeVisible();
  await page.unroute('**/api/v1/stock/bucket-switch/runs/*/abort');
  await modal.getByRole('button', { name: /取\s*消/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await run.getByRole('button', { name: /中\s*止/ }).click();
  modal = page.getByRole('dialog');
  await modal.getByLabel('中止原因').fill('验收：中止后接管');
  await modal.getByRole('checkbox').check();
  const aborted = page.waitForResponse((response) => response.url().endsWith('/abort'));
  await modal.getByRole('button', { name: '确认中止', exact: true }).click();
  expect((await aborted).status()).toBe(200);
  await expect(page.getByText(`${cell.productName} 的切换已中止，库存未变`)).toBeVisible();
  await expect(run).toContainText('已中止');
  await expect(run.getByRole('button', { name: /转\s*换/ })).toHaveCount(0);

  const kept = await dbGet<{ pieces: number; is_shadow: number }>(
    `SELECT pieces,is_shadow FROM stock_buckets WHERE product_id=? AND is_shadow=1`,
    [cell.productCode],
  );
  expect(Number(kept?.is_shadow)).toBe(1);
  expect(Number(kept?.pieces)).toBe(2);
  const stockBefore = await dbGet<{ packages: number }>(
    `SELECT packages FROM stock_aggregate WHERE product_code=? AND source_del_flag=0`,
    [cell.productCode],
  );
  expect(Number(stockBefore?.packages)).toBe(2);

  await run.getByRole('button', { name: /重新处理/ }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('重新处理会按当前原库存重新计算核对基线');
  await drawer.getByRole('spinbutton', { name: '单件重量（kg）' }).fill('300');
  await drawer.getByRole('spinbutton', { name: '件数' }).fill('2');
  await drawer.getByLabel('重新处理原因').fill('验收：重新处理并重新发起');
  const retried = page.waitForResponse((response) => response.url().endsWith('/retry'));
  await drawer.getByRole('button', { name: '确认重新处理', exact: true }).click();
  expect((await retried).status()).toBe(200);
  await expect(page.getByText(`${cell.productName} 已由新运行重新处理`)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect(runRows(page, cell.productName)).toHaveCount(2);
  await expect(page.getByTestId('switch-runs')).toContainText('已被重新处理');
  await expect(page.getByTestId('switch-runs')).toContainText('临时记录核对中');
  const runs = await dbAll<{ status: string; reopened_from_run_id: string | null }>(
    `SELECT status,reopened_from_run_id FROM stock_bucket_switch_runs WHERE product_id=? ORDER BY created_at`,
    [cell.productCode],
  );
  expect(runs.map((row) => row.status)).toEqual(['superseded', 'shadow']);
  expect(runs[1]?.reopened_from_run_id).toBeTruthy();
  const shadow = await dbAll<{ switch_run_id: string; pieces: number }>(
    `SELECT switch_run_id,pieces FROM stock_buckets WHERE product_id=? AND is_shadow=1`,
    [cell.productCode],
  );
  expect(shadow).toHaveLength(1);
  expect(Number(shadow[0]?.pieces)).toBe(2);
  const fresh = await dbGet<{ id: string }>(
    `SELECT id FROM stock_bucket_switch_runs WHERE product_id=? AND status='shadow'`,
    [cell.productCode],
  );
  expect(shadow[0]?.switch_run_id).toBe(fresh?.id);
});

test('权限：仓管员看不到库存切换页签，切换接口 403', async ({ page }) => {
  const username = `switch-op-${randomUUID().slice(0, 8)}`;
  const created = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: '切换验收仓管员', password: operatorPassword, role: 'operator' },
  });
  expect(created.status()).toBe(200);
  await page.context().clearCookies();
  await signInAs(page, username, operatorPassword);
  await page.goto('/maintenance');
  await expect(page.getByText('只有管理员可以进入系统维护', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '高级', exact: true })).toHaveCount(0);
  const denied = await page.request.get('/api/v1/stock/bucket-switch/cells');
  expect(denied.status()).toBe(403);
});
