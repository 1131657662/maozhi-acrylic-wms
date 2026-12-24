import { masterOption } from './master-search-helpers';
import { expect } from '@playwright/test';
import { test } from './list-test';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { publicStocktakeLinesSchema, stocktakeSchema } from '@wms/contracts';
import { e2eDatabase, post, receipt, screenshotWidths } from './inventory-helpers';
import { countCell, takeFor, readCount, countPreview } from './stocktake-helpers';
import { businessFingerprint } from '../../apps/api/tests/lifecycle-fixture';
import { injectStocktakeFailure } from '../../apps/api/tests/stocktake-fixture';
import { insertStockCell } from '../../scripts/stock-fixture';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

test('B3a Web 新建/实盘/未入账确认/故障恢复/重复回写/SQL', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  try {
    const cell = await countCell(db);
    await page.goto('/stocktakes/new');
    await page.getByLabel('盘点仓库', { exact: true }).click();
    await page.getByLabel('盘点仓库', { exact: true }).fill(cell.warehouseCode);
    await masterOption(page, cell.name, cell.warehouseCode).click();
    await screenshotWidths(page, 'b3a-new');
    // P17：表单只打开「确认盘点范围」对话框（OVR-8 A1），对话框内「开始盘点」才是唯一提交入口。
    await page.getByRole('button', { name: '核对并开始盘点', exact: true }).click();
    const startConfirm = page.getByRole('dialog').filter({ hasText: '确认盘点范围' });
    await expect(startConfirm).toBeVisible();
    await expect(startConfirm).toContainText(cell.name);
    await expect(startConfirm).toContainText('按包数和吨数盘点');
    await expect(startConfirm).toContainText('明盘');
    await expect(startConfirm).toContainText('全部商品');
    await expect(startConfirm).toContainText('保存开始时库存');
    await expect(startConfirm).not.toContainText('仓库编码');
    await expect(startConfirm).not.toContainText(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/);
    await screenshotWidths(page, 'p17-start-confirm');
    // 取消：不提交，保留表单与已选仓库。
    await startConfirm.getByRole('button', { name: /^取\s*消$/ }).click();
    await expect(startConfirm).toHaveCount(0);
    await expect(page).toHaveURL('/stocktakes/new');
    await expect(page.getByTestId('stocktake-create-check')).toContainText(cell.name);
    await page.getByRole('button', { name: '核对并开始盘点', exact: true }).click();
    let createPosts = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/stocktakes')
        createPosts += 1;
    });
    const creation = page.waitForResponse((r) => r.url().endsWith('/stocktakes') && r.request().method() === 'POST');
    const confirmStart = page
      .getByRole('dialog')
      .filter({ hasText: '确认盘点范围' })
      .getByRole('button', { name: '开始盘点', exact: true });
    await confirmStart.click();
    // 连点第二下被提交锁/loading 吸收：只允许一个建单请求。
    await confirmStart.click({ timeout: 500 }).catch(() => undefined);
    const created = await creation;
    expect(created.status()).toBe(200);
    expect(createPosts).toBe(1);
    const take = stocktakeSchema.parse((await created.json()).data);
    await expect(page.getByText('未录', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: '录入', exact: true }).click();
    await page.getByLabel('实盘包数', { exact: true }).fill('5');
    await page.getByLabel('实盘总吨数', { exact: true }).fill('1.5231');
    await screenshotWidths(page, 'b3a-reading');
    await page.getByRole('button', { name: '保存实盘', exact: true }).click();
    await expect(page.getByText('-0.2769', { exact: true })).toBeVisible();
    await receipt(page, cell);
    expect(
      (
        await post(page, '/outbound', {
          warehouseCode: cell.warehouseCode,
          customerCode: 'DEMO-CUST-1',
          vehicleNo: '合成盘点预览',
          lines: [{ productCode: cell.productCode, plannedPackages: 2, plannedWeightGrams: 600000 }],
        })
      ).status(),
    ).toBe(200);
  await page.getByRole('button', { name: '核对差异并更新库存' }).click();
  const submit = page.getByRole('button', { name: '人工确认并更新库存', exact: true });
    await expect(submit).toBeDisabled();
  await page.getByLabel('更新库存原因', { exact: true }).fill('按盘点开始时实盘，已排除后续未入账收货');
  await page.getByRole('checkbox', { name: /按盘点开始时的数量记入库存/ }).check();
    await screenshotWidths(page, 'b3a-unposted-preview');
    const before = await businessFingerprint(db);
    await injectStocktakeFailure(db, 'operation_log', 'INSERT');
    let requestKey = '';
    try {
      const failure = page.waitForResponse((r) => r.url().endsWith(`/stocktakes/${take.id}/post`));
      await submit.click();
      const response = await failure;
      expect(response.status()).toBe(500);
      requestKey = response.request().headers()['idempotency-key']!;
  await expect(page.getByLabel('更新库存原因', { exact: true })).toHaveValue('按盘点开始时实盘，已排除后续未入账收货');
      await expect(submit).toHaveAttribute('aria-busy', 'false');
      await expect(submit).toBeEnabled();
      await page.screenshot({ path: '.local/evidence/b3a-post-failure-retry.png' });
      expect(await businessFingerprint(db)).toEqual(before);
    } finally {
      await db.run('DROP TRIGGER b3a_fail');
    }
    const success = page.waitForResponse((r) => r.url().endsWith(`/stocktakes/${take.id}/post`));
    await submit.click();
    const saved = await success;
    expect(saved.status()).toBe(200);
    expect(saved.request().headers()['idempotency-key']).toBe(requestKey);
    const repeated = await Promise.all(
      Array.from({ length: 20 }, () =>
        post(page, `/stocktakes/${take.id}/post`, saved.request().postDataJSON(), requestKey),
      ),
    );
    expect(repeated.map((r) => r.status())).toEqual(Array(20).fill(200));
  await expect(page.getByText('已记入库存', { exact: true })).toBeVisible();
    await screenshotWidths(page, 'b3a-completed');
    const results = [];
    for (const query of readFileSync('scripts/sql/verify-stocktake.sql', 'utf8')
      .replace(/^--.*$/gm, '')
      .split(';')
      .filter((s) => s.trim())) {
      const rows = await db.all(query);
      expect(rows.every((r) => ('balanced' in r ? Number(r.balanced) === 1 : Number(r.mismatches) === 0))).toBeTruthy();
      results.push(rows);
    }
    writeFileSync('.local/evidence/b3a-e2e-sql.json', JSON.stringify(results, null, 2));
    console.log(
      `B3A_E2E saved_input_preserved=true failure=500 partial_writes=0 same_retry_key=true repeated=${repeated.map((r) => r.status())} operations=1 sql_mismatches=0`,
    );
  } finally {
    await db.close();
  }
});
test('B3a 遗忘暂停409可见入口定位、作废不改库存，四态与窄屏', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  try {
    // 共享状态隔离：其它 spec 可能遗留「进行中」盘点，徽标与空态断言必须只依赖本用例数据。
    // 按正常业务链路作废既有进行中盘点（不改库、不删审计），再自建本用例的盘点。
    const leftovers = (await db.all("SELECT id,revision FROM stocktakes WHERE status='counting'")) as Array<{
      id: string;
      revision: number;
    }>;
    for (const row of leftovers) {
      await post(page, `/stocktakes/${row.id}/void`, {
        expectedRevision: row.revision,
        reason: 'E2E B3a 前置清理既有进行中盘点',
      }).catch(() => {});
    }
    expect((await db.all("SELECT id FROM stocktakes WHERE status='counting'")).length).toBe(0);
    const cell = await countCell(db),
      take = await takeFor(page, cell.warehouseCode),
      pending = await receipt(page, cell);
    await page.goto('/stocktakes?status=counting');
  await expect(page.getByRole('link', { name: take.number, exact: true })).toBeVisible();
  await screenshotWidths(page, 'b3a-list');
  // screenshotWidths 会把 viewport 留在 1280（R2 t6 ≤1280 默认折叠侧栏）；恢复桌面宽度后再走侧栏导航。
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/');
    const side = page.locator('aside.ant-layout-sider');
    await side.getByRole('menuitem', { name: '库存', exact: true }).click();
    await expect(page.getByTestId('stocktake-menu-badge')).toHaveText('1');
    const denied = await post(page, `/inbound/${pending.id}/confirm`, {});
    expect(denied.status()).toBe(409);
    expect((await denied.json()).message).toContain(take.number);
    await side.getByRole('link', { name: /库存盘点/ }).click();
    await expect(page).toHaveURL('/stocktakes');
    await page.getByRole('link', { name: take.number, exact: true }).click();
    await expect(page).toHaveURL(`/stocktakes/${take.id}`);
    await expect(page.getByText(/盘点进行中只能作废后提前恢复/)).toBeVisible();
    await screenshotWidths(page, 'b3a-forgotten-window');
    const before = await db.all('SELECT * FROM stock_aggregate'),
      journal = await db.all('SELECT * FROM stock_journal');
    await page.getByRole('button', { name: '作废盘点', exact: true }).click();
    await page.getByLabel('作废原因', { exact: true }).fill('现场暂停，保留本次实盘记录');
    await page.getByRole('button', { name: '确认作废盘点', exact: true }).click();
    await expect(page.getByText('已作废', { exact: true })).toBeVisible();
    expect(await db.all('SELECT * FROM stock_aggregate')).toEqual(before);
    expect(await db.all('SELECT * FROM stock_journal')).toEqual(journal);
    await expect(page.getByTestId('stocktake-menu-badge')).toHaveCount(0);
    expect((await post(page, `/inbound/${pending.id}/confirm`, {})).status()).toBe(200);
    await page.goto('/stocktakes?status=counting');
    await expect(page.getByText('暂无盘点单，点击“新建盘点”开始。')).toBeVisible();
    await page.route('**/api/v1/stocktakes?*', (r) =>
      r.fulfill({
        status: 503,
        json: { code: 'UNAVAILABLE', message: '可恢复的测试错误', data: null, traceId: 'b3a-test' },
      }),
    );
    await page.reload();
    await expect(page.getByText('盘点数据加载失败')).toBeVisible();
    await page.unroute('**/api/v1/stocktakes?*');
    await page.getByRole('button', { name: /^重\s*试$/ }).click();
    await expect(page.getByText('暂无盘点单，点击“新建盘点”开始。')).toBeVisible();
    await page.route('**/api/v1/stocktakes?*', (r) =>
      r.fulfill({ status: 403, json: { code: 'FORBIDDEN', message: '无权限', data: null, traceId: 'b3a-test' } }),
    );
    await page.reload();
    await expect(page.getByText('此客户端无权盘点')).toBeVisible();
    await page.unroute('**/api/v1/stocktakes?*');
    console.log(
      'B3A_FORGOTTEN confirm=409 visible_entry_locates_document=true void_stock_delta=0 void_journals=0 after_void_confirm=200 error_retry=true denied_state=true',
    );
  } finally {
    await db.close();
  }
});
test('B3a HTTP 异键并发、422、过期预览、默认阻断无写入', async ({ page }) => {
  const db = e2eDatabase();
  try {
    const cell = await countCell(db),
      take = await takeFor(page, cell.warehouseCode);
    await readCount(page, take.id, cell.productCode);
    const preview = await countPreview(page, take.id),
      input = { expectedToken: preview.token, reason: '并发盘点验收' };
    const before = await businessFingerprint(db);
    expect((await post(page, `/stocktakes/${take.id}/post`, { ...input, reason: ' ' })).status()).toBe(422);
    expect(await businessFingerprint(db)).toEqual(before);
    await receipt(page, cell);
    expect(
      (await post(page, `/stocktakes/${take.id}/post`, { ...input, acknowledgeSnapshotBasis: true })).status(),
    ).toBe(409);
    const fresh = await countPreview(page, take.id),
      body = { ...input, expectedToken: fresh.token };
    expect((await post(page, `/stocktakes/${take.id}/post`, body)).status()).toBe(409);
    const replies = await Promise.all(
      Array.from({ length: 20 }, () =>
        post(page, `/stocktakes/${take.id}/post`, { ...body, acknowledgeSnapshotBasis: true }, randomUUID()),
      ),
    );
    expect(replies.filter((r) => r.status() === 200)).toHaveLength(1);
    expect(replies.filter((r) => r.status() === 409)).toHaveLength(19);
    console.log(
      `B3A_HTTP blank_reason=422 stale_preview=409 unposted_without_ack=409 distinct_keys=${replies.map((r) => r.status())} successful_postings=1`,
    );
  } finally {
    await db.close();
  }
});

test('P17 盘点列表：筛选外的进行中摘要、状态页签与只看未盘', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  let take: Awaited<ReturnType<typeof takeFor>> | undefined;
  try {
    const cell = await countCell(db);
    take = await takeFor(page, cell.warehouseCode);
    // 列表被筛到「已完成」时，进行中摘要仍逐仓显示该仓与在办单。
    await page.goto('/stocktakes?status=completed');
    const summary = page.getByTestId('stocktake-inprogress-summary');
    await expect(summary).toBeVisible();
    const row = page.getByTestId('stocktake-inprogress-row').filter({ hasText: cell.name });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(take.number);
    await expect(row).toContainText('未盘');

    // 页签写 URL，并回到该单据。
  await page.getByRole('tab', { name: '盘点中', exact: true }).click();
    await expect(page).toHaveURL(/status=counting/);
    await row.getByRole('link', { name: '继续盘点' }).click();
    await expect(page).toHaveURL(`/stocktakes/${take.id}`);

    // 4 KPI + 只看未盘：筛选只收窄明细，统计仍为整单。
    await expect(page.getByTestId('stocktake-kpi')).toBeVisible();
    await expect(page.getByTestId('stocktake-kpi-progress')).toContainText(`0 / ${take.lineCount}`);
    await expect(page.getByTestId('stocktake-kpi-changed')).toContainText(`0${take.inventoryLayer === 'bucket' ? '桶' : '行'}`);
    await page.getByTestId('stocktake-line-filter').getByText(/只看未盘/).click();
    await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(take.lineCount);
    await page.getByTestId('stocktake-line-filter').getByText(/^全部/).click();
    await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(take.lineCount);
    console.log('P17_STOCKTAKE_LIST', JSON.stringify({ summaryRow: true, filter: true }));
  } finally {
    if (take)
      await post(page, `/stocktakes/${take.id}/void`, {
        expectedRevision: take.revision,
        reason: 'P17 盘点列表用例收尾',
      }).catch(() => {});
    await db.close();
  }
});

test('P19 盘点连续录入跨页：21 行全仓第 1 页末项保存→定位第 2 页未盘，筛选重置页码，仅整单 0 才提示', async ({
  page,
}) => {
  test.setTimeout(240000);
  const db = e2eDatabase();
  let take: Awaited<ReturnType<typeof takeFor>> | undefined;
  try {
    const suffix = randomUUID().slice(0, 8);
    const warehouseCode = `P19-W-${suffix}`;
    const warehouseName = `P19 连续录入仓-${suffix}`;
    const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    await db.run(
      'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
      [warehouseCode, warehouseName],
    );
    const productCodes: string[] = [];
    for (let index = 1; index <= 21; index += 1) {
      const code = `P19-${suffix}-${String(index).padStart(2, '0')}`;
      productCodes.push(code);
      await db.run(
        `INSERT INTO master_products(code,name,source_kind,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
         VALUES(?,?,'erp-product',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,?)`,
        [code, `P19 盘点商品 ${index}`, owner],
      );
      await insertStockCell(db, { warehouseCode, ownerCode: owner, productCode: code, packages: 2, tonnes: 0.6 });
    }
    const creation = await post(page, '/stocktakes', { warehouseCode, productCodes });
    expect(creation.status()).toBe(200);
    take = stocktakeSchema.parse((await creation.json()).data);
    const initial = await page.request.get(`/api/v1/stocktakes/${take.id}/lines?page=1&pageSize=200`);
    const ordered = publicStocktakeLinesSchema.parse((await initial.json()).data).items;
    expect(ordered).toHaveLength(21);
    // 前置：录完前 19 行（通过读数接口），使第 1 页（20 行）只剩第 20 行未盘，第 21 行在第 2 页。
    for (const line of ordered.slice(0, 19)) {
      const response = await page.request.put(`/api/v1/stocktakes/${take.id}/lines/${encodeURIComponent(line.productCode)}`, {
        headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
        data: { expectedRevision: 0, actual: { packages: 1, weightGrams: 300000 }, weightSource: 'manual' },
      });
      expect(response.status()).toBe(200);
    }
    const row20 = ordered[19]!;
    const row21 = ordered[20]!;
    await page.goto(`/stocktakes/${take.id}`);
    await expect(page.getByTestId('stocktake-lines')).toBeVisible();
    await expect(page.getByTestId('stocktake-kpi-progress')).toContainText('19 / 21');
    const rows = page.locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(20);
    // 筛选/「定位未盘」重置页码到第 1 页：先切到第 2 页再点未盘。
    await page.locator('.ant-pagination-item-2').click();
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
    await page.getByTestId('stocktake-locate-unrecorded').click();
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('1');
    await expect(page.getByTestId('stocktake-line-filter')).toContainText('未盘');
    await page.getByTestId('stocktake-line-filter').getByText(/^全部/).click();
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('1');
    // 第 1 页最后一项（第 20 行）保存并录下一行：整单仍有第 21 行未盘，自动切未盘筛选并定位第 2 页那一行。
    const row20Locator = rows.filter({ hasText: row20.productCode });
    await row20Locator.getByRole('button', { name: '录入', exact: true }).click();
    const drawer = page.locator('.ant-drawer').filter({ hasText: '实盘录入' });
    await expect(drawer).toContainText(row20.productName);
    await drawer.getByLabel('实盘包数', { exact: true }).fill('1');
    await expect(drawer.getByLabel('实盘总吨数', { exact: true })).toHaveValue('0.3000');
    await drawer.getByRole('button', { name: '保存并录下一行', exact: true }).click();
    await expect(drawer).toContainText(row21.productName);
    await expect(page.getByText('已没有未盘行', { exact: false })).toHaveCount(0);
    await expect(page.locator('.ant-segmented-item-selected')).toContainText('未盘');
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('1');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(row21.productCode);
    // 保存最后一条未盘后才提示「已没有未盘行」。
    await drawer.getByLabel('实盘包数', { exact: true }).fill('1');
    await drawer.getByRole('button', { name: '保存并录下一行', exact: true }).click();
    await expect(page.getByText('已没有未盘行', { exact: false })).toBeVisible();
    await expect(drawer).toHaveCount(0);
    await expect(page.getByTestId('stocktake-kpi-progress')).toContainText('21 / 21');
    await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(0);
  } finally {
    if (take) {
      const detail = (await (await page.request.get(`/api/v1/stocktakes/${take.id}`)).json()).data as {
        status: string;
        revision: number;
      };
      if (detail.status === 'counting')
        await post(page, `/stocktakes/${take.id}/void`, {
          expectedRevision: detail.revision,
          reason: 'P19 连续录入用例收尾',
        }).catch(() => {});
    }
    await db.close();
  }
});

test('P19 全仓盘点重量：比例建议/手改不覆盖/恢复默认/零账面手工/重开不覆盖与来源保留', async ({ page }) => {
  test.setTimeout(240000);
  const db = e2eDatabase();
  let take: Awaited<ReturnType<typeof takeFor>> | undefined;
  try {
    const cell = await countCell(db);
    const suffix = randomUUID().slice(0, 8);
    const zeroCode = `P19-ZERO-${suffix}`;
    const zeroName = `P19 零账面商品-${suffix}`;
    await db.run(
      `INSERT INTO master_products(code,name,source_kind,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
       VALUES(?,?,'erp-product',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,(SELECT code FROM master_owners WHERE is_default=1))`,
      [zeroCode, zeroName],
    );
    const creation = await post(page, '/stocktakes', {
      warehouseCode: cell.warehouseCode,
      productCodes: [cell.productCode, zeroCode],
    });
    expect(creation.status()).toBe(200);
    take = stocktakeSchema.parse((await creation.json()).data);
    await page.goto(`/stocktakes/${take.id}`);
    await expect(page.getByTestId('stocktake-lines')).toBeVisible();
    const rows = page.locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(2);
    const mainRow = rows.filter({ hasText: cell.productCode });
    await mainRow.getByRole('button', { name: '录入', exact: true }).click();
    const drawer = page.locator('.ant-drawer').filter({ hasText: '实盘录入' });
    await drawer.getByLabel('实盘包数', { exact: true }).fill('5');
    await expect(drawer.getByLabel('实盘总吨数', { exact: true })).toHaveValue('1.5000');
    await expect(drawer.getByTestId('stocktake-weight-source')).toContainText('按比例建议');
    await drawer.getByLabel('实盘总吨数', { exact: true }).fill('1.5231');
    await expect(drawer.getByTestId('stocktake-weight-source')).toContainText('手工填写');
    await drawer.getByLabel('实盘包数', { exact: true }).fill('4');
    await expect(drawer.getByLabel('实盘总吨数', { exact: true })).toHaveValue('1.5231');
    await drawer.getByTestId('stocktake-weight-restore').click();
    await expect(drawer.getByLabel('实盘总吨数', { exact: true })).toHaveValue('1.2000');
    await expect(drawer.getByTestId('stocktake-weight-source')).toContainText('按比例建议');
    await drawer.getByRole('button', { name: '保存实盘', exact: true }).click();
    await expect(drawer).toHaveCount(0);
    await expect(mainRow.getByTestId('stocktake-line-weight-source')).toHaveText('按比例建议');
    const saved = await page.request.get(`/api/v1/stocktakes/${take.id}/lines?page=1&pageSize=20`);
    const savedLines = publicStocktakeLinesSchema.parse((await saved.json()).data).items;
    const savedMain = savedLines.find((line) => line.productCode === cell.productCode)!;
    expect(savedMain.weightSource).toBe('estimated');
    expect(savedMain.actual).toEqual({ packages: 4, weightGrams: 1200000 });
    // 重开已存值视为手填：初始化不覆盖，改包数不覆盖；显式恢复默认才重算。
    await mainRow.getByRole('button', { name: '修改', exact: true }).click();
    const reopened = page.locator('.ant-drawer').filter({ hasText: '实盘录入' });
    await expect(reopened.getByLabel('实盘总吨数', { exact: true })).toHaveValue('1.2000');
    await expect(reopened.getByTestId('stocktake-weight-source')).toContainText('保留上次保存值');
    await reopened.getByLabel('实盘包数', { exact: true }).fill('5');
    await expect(reopened.getByLabel('实盘总吨数', { exact: true })).toHaveValue('1.2000');
    await reopened.getByTestId('stocktake-weight-restore').click();
    await expect(reopened.getByLabel('实盘总吨数', { exact: true })).toHaveValue('1.5000');
    await reopened.getByRole('button', { name: '保存实盘', exact: true }).click();
    await expect(reopened).toHaveCount(0);
    await expect(mainRow.getByTestId('stocktake-line-weight-source')).toHaveText('按比例建议');
    // 零账面行不显示建议/恢复默认，必须手工填写实际重量。
    const zeroRow = rows.filter({ hasText: zeroCode });
    await zeroRow.getByRole('button', { name: '录入', exact: true }).click();
    const zeroDrawer = page.locator('.ant-drawer').filter({ hasText: '实盘录入' });
    await zeroDrawer.getByLabel('实盘包数', { exact: true }).fill('1');
    await expect(zeroDrawer.getByLabel('实盘总吨数', { exact: true })).toHaveValue('');
    await expect(zeroDrawer.getByTestId('stocktake-weight-restore')).toHaveCount(0);
    await expect(zeroDrawer.getByTestId('stocktake-weight-source')).toContainText('手工填写');
    await zeroDrawer.getByLabel('实盘总吨数', { exact: true }).fill('0.5000');
    await zeroDrawer.getByRole('button', { name: '保存实盘', exact: true }).click();
    await expect(zeroDrawer).toHaveCount(0);
    const after = await page.request.get(`/api/v1/stocktakes/${take.id}/lines?page=1&pageSize=20`);
    const zeroLine = publicStocktakeLinesSchema
      .parse((await after.json()).data)
      .items.find((line) => line.productCode === zeroCode)!;
    expect(zeroLine.weightSource).toBe('manual');
    expect(zeroLine.actual).toEqual({ packages: 1, weightGrams: 500000 });
  } finally {
    if (take) {
      const detail = (await (await page.request.get(`/api/v1/stocktakes/${take.id}`)).json()).data as {
        status: string;
        revision: number;
      };
      if (detail.status === 'counting')
        await post(page, `/stocktakes/${take.id}/void`, {
          expectedRevision: detail.revision,
          reason: 'P19 盘点重量用例收尾',
        }).catch(() => {});
    }
    await db.close();
  }
});

test('P19 盘点列表 1280：作废摘要换行可读、不挤压溢出，页面零横滚', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  try {
    const cell = await countCell(db);
    const take = await takeFor(page, cell.warehouseCode);
    const voided = await post(page, `/stocktakes/${take.id}/void`, {
      expectedRevision: take.revision,
      reason: '现场暂停，保留本次实盘记录；跨日未完成盘点按作废处理并已核对库存',
    });
    expect(voided.status()).toBe(200);
    await page.goto(`/stocktakes?keyword=${take.number}`);
    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const row = page.getByRole('row').filter({ hasText: take.number }).first();
      const summary = row.getByTestId('stocktake-void-summary');
      await expect(summary).toBeVisible();
      await expect(summary).toContainText('作废：');
      await expect(summary).toContainText('现场暂停，保留本次实盘记录');
      const metrics = await summary.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          width: element.getBoundingClientRect().width,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
          whiteSpace: style.whiteSpace,
        };
      });
      expect(metrics.whiteSpace).toBe('normal');
      expect(metrics.width).toBeGreaterThan(180);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
      // F-DR-05：1280/1440 表格不再横向内滚，固定操作列不遮挡状态/作废摘要。
      // 该列表无 scroll.y：antd 只渲染 .ant-table-content（.ant-table-body 不存在）。
      const tableContent = page.locator('.ant-table-content').first();
      await expect
        .poll(async () =>
          tableContent.evaluate((element) => element.scrollWidth - element.clientWidth),
        )
        .toBeLessThanOrEqual(1);
      const [summaryBox, actionBox] = await Promise.all([
        summary.boundingBox(),
        row.locator('td').last().boundingBox(),
      ]);
      expect(summaryBox && actionBox).toBeTruthy();
      expect(summaryBox!.x + summaryBox!.width).toBeLessThanOrEqual(actionBox!.x + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    }
  } finally {
    await db.close();
  }
});

test('P20 F-06 作废盘点确认对话框：Esc/关闭后焦点回到作废盘点触发按钮', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  try {
    const cell = await countCell(db);
    const take = await takeFor(page, cell.warehouseCode);
    await page.goto(`/stocktakes/${take.id}`);
    const trigger = page.getByRole('button', { name: '作废盘点', exact: true });
    await expect(trigger).toBeVisible();
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = () => page.getByRole('dialog').filter({ hasText: '作废盘点并释放暂停' });
    await expect(dialog()).toBeVisible();
    await expect(page.locator('.ant-drawer:visible')).toHaveCount(0);
    // Esc 关闭：对话框卸载后焦点回触发按钮。
    await page.keyboard.press('Escape');
    await expect(dialog()).toHaveCount(0);
    await expect(trigger).toBeFocused();
    // 关闭按钮同样回焦；不改变作废二次确认/权限/业务。
    await trigger.click();
    await expect(dialog()).toBeVisible();
    await dialog().locator('.ant-modal-close').click();
    await expect(dialog()).toHaveCount(0);
    await expect(trigger).toBeFocused();
    const cleaned = await post(page, `/stocktakes/${take.id}/void`, {
      expectedRevision: take.revision,
      reason: 'E2E F-06 清理进行中盘点',
    });
    expect(cleaned.status()).toBe(200);
  } finally {
    await db.close();
  }
});
