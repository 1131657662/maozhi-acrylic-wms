import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';

/**
 * P20 Wave 2 库存侧真实 E2E 补充覆盖（T3）：
 * - S01/S02：客户图 selected 发送精确批次 cells；任一仓×品格缺口拦截“可发”客户图，在库内部图明确缺口；
 * - S04：重核按 total 翻页取全量，>200 行不误判失效；
 * - S06：清单结果绑定核对文本快照，dirty/超限禁用应用与出图；
 * - S07/S08：只看已选只读（无调整/粗位置/勾选/清单/显示/筛选入口）、分页排序保留、退出/浏览器返回恢复滚动；
 * - N07：只看已选结果 selection missing 与 outOfScope 分示（不静默删除）。
 */

interface P20Seed {
  ownerCode: string;
  ownerName: string;
  warehouseCode: string;
  warehouseName: string;
  productCode: string;
  productName: string;
  productId: string;
  batchA: string;
  batchB: string;
}

async function seedBatchProduct(): Promise<P20Seed> {
  // 纯数字后缀，避免 owner/warehouse 文本偶然包含 B1/B2 干扰批次行定位。
  const suffix = randomUUID().replace(/[^0-9]/g, '').slice(0, 6).padEnd(6, '0');
  const ownerCode = `SP20${suffix}`;
  const ownerName = `P20 批次货主 ${suffix}`;
  const warehouseCode = `P20W-${suffix}`;
  const warehouseName = `P20 批次仓 ${suffix}`;
  const productCode = `P20P-${suffix}`;
  const productName = `P20批次商品 ${suffix}`;
  const productId = randomUUID();
  const batchA = randomUUID();
  const batchB = randomUUID();
  const db = e2eDatabase();
  try {
    await db.run(
      `INSERT IGNORE INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag)
       VALUES(?,?,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
      [ownerCode, ownerName],
    );
    await db.run(
      `INSERT IGNORE INTO master_warehouses(code,name,active,created_at,updated_at)
       VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [warehouseCode, warehouseName],
    );
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,model,external_code,source_del_flag,search_text)
       VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,'P20-M','P20E',0,?)`,
      [productCode, productId, ownerCode, productName, productName.toLowerCase()],
    );
    for (const [id, batchNo] of [
      [batchA, 'B1'],
      [batchB, 'B2'],
    ] as const)
      await db.run(
        `INSERT INTO product_batches(id,owner_code,product_id,batch_no,active,created_at,updated_at)
         VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [id, ownerCode, productId, batchNo],
      );
    for (const [batchId, pieces] of [
      [batchA, 5],
      [batchB, 4],
    ] as const)
      await db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,last_inbound_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [warehouseCode, ownerCode, productId, batchId, '优等', 331_400, pieces],
      );
    return {
      ownerCode,
      ownerName,
      warehouseCode,
      warehouseName,
      productCode,
      productName,
      productId,
      batchA,
      batchB,
    };
  } finally {
    await db.close();
  }
}

async function cleanupSeed(seed: P20Seed): Promise<void> {
  const db = e2eDatabase();
  try {
    await db.run('DELETE FROM stock_buckets WHERE owner_code=? AND product_id=?', [seed.ownerCode, seed.productId]);
    await db.run('DELETE FROM product_batches WHERE owner_code=? AND product_id=?', [seed.ownerCode, seed.productId]);
    await db.run('DELETE FROM master_products WHERE code=?', [seed.productCode]);
    await db.run('DELETE FROM master_warehouses WHERE code=?', [seed.warehouseCode]);
    await db.run('DELETE FROM master_owners WHERE code=?', [seed.ownerCode]);
  } finally {
    await db.close();
  }
}

async function tableScrollTop(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.querySelector<HTMLElement>('[data-testid="stock-table-shell"] .ant-table-body')?.scrollTop ??
      0,
  );
}

test('P20 S01/S02：客户图 selected 精确批次 cells；任一仓×品格缺口拦截可发图、在库图明确缺口', async ({ page }) => {
  test.setTimeout(120_000);
  const seed = await seedBatchProduct();
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(
      `/stock/query?owner=${encodeURIComponent(seed.ownerCode)}&productCode=${encodeURIComponent(seed.productCode)}&split=batch&pageSize=20`,
    );
    const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(2);
    const rowB1 = rows.filter({ hasText: 'B1' });
    await expect(rowB1).toHaveCount(1);
    await rowB1.locator('input[type="checkbox"]').click();
    await expect(page.getByTestId('stock-selection-bar')).toContainText('已选择 1 条');

    const imageRequests: URL[] = [];
    await page.route('**/api/v1/web/stock/customer-image?**', async (route) => {
      const requested = new URL(route.request().url());
      imageRequests.push(requested);
      const response = await route.fetch();
      const json = (await response.json()) as { data: Record<string, unknown> };
      const data = json.data as {
        rows: Array<Record<string, unknown>>;
        owner: { ownerCode: string; ownerName: string };
        fields: string[];
      };
      const base = data.rows[0];
      if (!base) {
        await route.fulfill({ response, json });
        return;
      }
      const stockBasis = requested.searchParams.get('stockBasis') ?? 'onHand';
      const gapRow = {
        ...base,
        ownerCode: seed.ownerCode,
        ownerName: seed.ownerName,
        warehouseCode: 'P20-GAP-W',
        warehouseName: '一缺仓',
        batchNo: null,
        grade: null,
        pieceWeightGrams: null,
        inventoryLayer: null,
        packages: 1,
        weightGrams: 331_400,
        onHand: { packages: 1, weightGrams: 331_400 },
        pending: { packages: 0, weightGrams: 0 },
        available: { packages: 1, weightGrams: 331_400 },
        pendingAllocation: undefined,
        pendingUnknown: undefined,
        zeroStock: false,
        hasGap: true,
        gap: { packages: 1, weightGrams: 331_400 },
        gapWarehouseCount: 1,
        identityKey: '["p20-gap-row"]',
      };
      const surplusRow = {
        ...base,
        ownerCode: seed.ownerCode,
        ownerName: seed.ownerName,
        warehouseCode: 'P20-SUR-W',
        warehouseName: '一余仓',
        batchNo: null,
        grade: null,
        pieceWeightGrams: null,
        inventoryLayer: null,
        packages: 6,
        weightGrams: 1_988_400,
        onHand: { packages: 6, weightGrams: 1_988_400 },
        pending: { packages: 0, weightGrams: 0 },
        available: { packages: 6, weightGrams: 1_988_400 },
        pendingAllocation: undefined,
        pendingUnknown: undefined,
        zeroStock: false,
        hasGap: false,
        gap: { packages: 0, weightGrams: 0 },
        gapWarehouseCount: 0,
        identityKey: '["p20-surplus-row"]',
      };
      json.data = {
        ...json.data,
        owner: { ownerCode: seed.ownerCode, ownerName: seed.ownerName },
        layer: 'all',
        split: 'product',
        stockBasis,
        fields: data.fields ?? [],
        rowCount: 2,
        total: 2,
        truncated: false,
        batchWarning: null,
        hasGap: true,
        gap: { hasGap: true, warehouseCount: 1, cellCount: 1, packages: 1, weightGrams: 331_400 },
        blocked: stockBasis === 'available',
        blockReason:
          stockBasis === 'available' ? '存在计划缺口（1 仓有缺口），不能生成可发客户图' : null,
        rows: [gapRow, surplusRow],
      };
      await route.fulfill({ response, json });
    });
    try {
      await page.getByTestId('stock-selection-image').click();
      await expect(page.getByTestId('stock-customer-image')).toBeVisible();
      // 固定按商品汇总，避免受显示方案默认分行影响；同时保留选中行的精确层（bucket）。
      const splitSelect = page.getByTestId('stock-customer-image').getByLabel('分行方式');
      await splitSelect.click();
      await page.locator('.ant-select-item-option').filter({ hasText: '按商品汇总' }).first().click();
      // 明确选择「在库」口径（避免受显示方案默认数量方式影响），等待对应请求。
      await page.getByTestId('stock-customer-image').getByText('在库', { exact: true }).click();
      await expect
        .poll(() =>
          imageRequests.some(
            (url) => url.searchParams.has('cells') && url.searchParams.get('stockBasis') === 'onHand',
          ),
        )
        .toBe(true);
      const first = imageRequests.find(
        (url) => url.searchParams.has('cells') && url.searchParams.get('stockBasis') === 'onHand',
      );
      expect(first).toBeTruthy();
      expect(first!.searchParams.get('owner')).toBe(seed.ownerCode);
      const cells = JSON.parse(first!.searchParams.get('cells') ?? '[]') as Array<Record<string, unknown>>;
      expect(cells).toHaveLength(1);
      expect(cells[0]!.ownerCode).toBe(seed.ownerCode);
      expect(cells[0]!.warehouseCode).toBe(seed.warehouseCode);
      expect(cells[0]!.productCode).toBe(seed.productCode);
      expect(cells[0]!.inventoryLayer).toBe('bucket');
      expect(cells[0]!.batchNo).toBe('B1');
      // 只带所选 B1，不带未选 B2，也不退化为整格三元组。
      expect(JSON.stringify(cells)).not.toContain('B2');
      expect(cells[0]!.grade).toBeUndefined();

      // 在库内部核对图：缺口明示（1 仓 / 0.3314 吨 / 1 包，V09 吨主包副），不替代拦截可发图。
      await expect(page.getByTestId('stock-customer-image-gap')).toContainText('1 仓');
      await expect(page.getByTestId('stock-customer-image-gap')).toContainText('0.3314 吨 / 1 包');
      await expect(page.getByTestId('stock-customer-image-save')).toBeEnabled();

      // 可发口径：后端 blocked + 单仓缺口（一缺一余不抵销）→ 明确提示并禁用保存/复制。
      const availableResponse = page.waitForResponse(
        (res) =>
          new URL(res.url()).pathname === '/api/v1/web/stock/customer-image' &&
          new URL(res.url()).searchParams.get('stockBasis') === 'available',
      );
      await page.getByTestId('stock-customer-image').getByText('可发', { exact: true }).click();
      await availableResponse;
      await expect(page.getByTestId('stock-customer-image-blocked')).toContainText('计划缺口');
      await expect(page.getByTestId('stock-customer-image-blocked')).toContainText('1 仓有缺口');
      await expect(page.getByTestId('stock-customer-image-save')).toBeDisabled();
      await expect(page.getByTestId('stock-customer-image-copy')).toBeDisabled();
      // R2-F-04：Radio 点击后焦点可能不在 Modal 内容区，Escape 不保证送达 rc-dialog 包装层；
      // 键盘关闭由既有 stock-three-pages 用例覆盖，本用例使用明确关闭按钮清理并保留全部核心断言。
      await page.getByRole('dialog').getByRole('button', { name: /^关\s*闭$/ }).first().click();
      await expect(page.getByTestId('stock-customer-image')).toHaveCount(0);
    } finally {
      await page.unroute('**/api/v1/web/stock/customer-image?**');
    }
  } finally {
    await cleanupSeed(seed);
  }
});

test('P20 S04：重核按 total 翻页取全量（201 行分 2 页）不误判失效，并排可打开', async ({ page }) => {
  test.setTimeout(120_000);
  const seed = await seedBatchProduct();
  try {
    await page.goto(
      `/stock/query?owner=${encodeURIComponent(seed.ownerCode)}&productCode=${encodeURIComponent(seed.productCode)}&split=batch&pageSize=20`,
    );
    const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(2);
    const rowB1 = rows.filter({ hasText: 'B1' });
    await rowB1.getByTestId('stock-row-more').click();
    await page.getByRole('menuitem', { name: '加入已选' }).click();
    await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选 1 行');

    const recheckPages: string[] = [];
    let baseItem: Record<string, unknown> | undefined;
    await page.route('**/api/v1/web/lists/stock?**', async (route) => {
      const url = new URL(route.request().url());
      const cells = url.searchParams.get('cells');
      const pageSize = url.searchParams.get('pageSize');
      if (!cells || pageSize !== '200') {
        await route.continue();
        return;
      }
      const pageNo = url.searchParams.get('page') ?? '1';
      recheckPages.push(pageNo);
      const response = await route.fetch();
      const json = (await response.json()) as {
        data: { items: Array<Record<string, unknown>>; total: number; page: number; pageSize: number };
      };
      const item = baseItem ?? json.data.items[0];
      if (!item) {
        await route.fulfill({ response, json });
        return;
      }
      baseItem = baseItem ?? item;
      if (pageNo === '1') {
        json.data.items = Array.from({ length: 200 }, (_, index) => ({ ...item, id: `p20-recheck-${index}` }));
        json.data.total = 201;
        json.data.page = 1;
        json.data.pageSize = 200;
      } else {
        json.data.items = [{ ...item, id: 'p20-recheck-200' }];
        json.data.total = 201;
        json.data.page = 2;
        json.data.pageSize = 200;
      }
      await route.fulfill({ response, json });
    });
    try {
      await page.getByTestId('stock-selection-compare').click();
      await expect(page.getByTestId('stock-compare')).toBeVisible();
      expect(recheckPages).toEqual(['1', '2']);
      await expect(page.getByTestId('stock-compare-card')).toHaveCount(1);
      await page.keyboard.press('Escape');
    } finally {
      await page.unroute('**/api/v1/web/lists/stock?**');
    }
  } finally {
    await cleanupSeed(seed);
  }
});

test('P20 S06：清单结果绑定核对文本快照，文本 dirty 时禁用应用/预览并提示重新核对', async ({ page }) => {
  test.setTimeout(90_000);
  const seed = await seedBatchProduct();
  try {
    await page.goto('/stock/query?pageSize=20');
    await page.getByTestId('stock-list-search-open').click();
    const input = page.getByRole('textbox', { name: '按清单找货' });
    await input.fill(seed.productName);
    await page.getByTestId('stock-list-check').click();
    await expect(page.getByTestId('stock-list-summary')).toContainText('已匹配 1');
    await expect(page.getByTestId('stock-list-apply')).toBeEnabled();
    await expect(page.getByTestId('stock-list-preview-image')).toBeEnabled();

    // 核对后修改文本：旧结果仍展示但不可应用/出图，并提示重新核对。
    await input.fill(`${seed.productName}\n不存在的P20清单项`);
    await expect(page.getByTestId('stock-list-dirty')).toBeVisible();
    await expect(page.getByTestId('stock-list-dirty')).toContainText('重新核对');
    await expect(page.getByTestId('stock-list-apply')).toBeDisabled();
    await expect(page.getByTestId('stock-list-preview-image')).toBeDisabled();

    // 重新核对后才采用新文本快照；未找到项阻断应用。
    await page.getByTestId('stock-list-check').click();
    await expect(page.getByTestId('stock-list-summary')).toContainText('未找到 1');
    await expect(page.getByTestId('stock-list-dirty')).toHaveCount(0);
    await expect(page.getByTestId('stock-list-apply')).toBeDisabled();

    // 改回可解析文本并重新核对后恢复可应用（旧排除/选择不延续）。
    await input.fill(seed.productName);
    await page.getByTestId('stock-list-check').click();
    await expect(page.getByTestId('stock-list-summary')).toContainText('已匹配 1');
    await expect(page.getByTestId('stock-list-apply')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-list-search')).toBeHidden();
  } finally {
    await cleanupSeed(seed);
  }
});

test('P20 S07/S08：只看已选只读无写入口；退出与浏览器返回恢复进入前滚动位置', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto('/stock/query?page=1&pageSize=20');
  const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByTestId('stock-row-more').click();
  await page.getByRole('menuitem', { name: '加入已选' }).click();
  await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选 1 行');

  // 进入前滚动：结果表体与页面窗口。
  await page.evaluate(() => {
    const body = document.querySelector<HTMLElement>('[data-testid="stock-table-shell"] .ant-table-body');
    if (body) {
      body.scrollTop = 120;
      body.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
    window.scrollTo(0, 90);
  });
  const before = await page.evaluate(() => ({
    tableTop:
      document.querySelector<HTMLElement>('[data-testid="stock-table-shell"] .ant-table-body')?.scrollTop ?? 0,
    windowY: window.scrollY,
  }));
  expect(before.tableTop).toBeGreaterThan(0);

  // 用 dispatchEvent 触发，避免 Playwright 自动滚动改变已记录的页面滚动位置。
  await page.getByTestId('stock-selection-only').dispatchEvent('click');
  await expect(page.getByTestId('stock-only-selected-readonly')).toBeVisible();
  await expect(page.getByTestId('stock-only-selected-readonly')).toContainText('只读视图');
  await expect(page.getByTestId('stock-only-selected-hint')).toBeVisible();
  // 只读：调整/粗位置/勾选/筛选/清单/显示入口全部隐藏或禁用；服务端权限未改。
  await expect(page.getByTestId('stock-list').getByRole('button', { name: '调整库存' })).toHaveCount(0);
  await expect(page.getByTestId('stock-list').getByRole('button', { name: '更新粗位置' })).toHaveCount(0);
  await expect(page.getByTestId('stock-list').locator('input[type="checkbox"]')).toHaveCount(0);
  await expect(page.getByTestId('stock-list-search-open')).toHaveCount(0);
  await expect(page.getByTestId('stock-display-open')).toHaveCount(0);

  // 退出「只看已选」：返回原查询并恢复表体/窗口滚动。
  await page.getByTestId('stock-selection-only').dispatchEvent('click');
  await expect(page.getByTestId('stock-only-selected-readonly')).toHaveCount(0);
  await expect(page.getByTestId('stock-selection-only')).toHaveText('只看已选');
  await expect.poll(() => tableScrollTop(page)).toBeGreaterThanOrEqual(before.tableTop - 2);
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - before.windowY) <= 2)
    .toBe(true);

  // 浏览器返回：再次进入只看已选后 goBack 回到进入前历史条目，退出只读视图并恢复滚动。
  await page.evaluate(() => {
    const body = document.querySelector<HTMLElement>('[data-testid="stock-table-shell"] .ant-table-body');
    if (body) {
      body.scrollTop = 120;
      body.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
  });
  await page.getByTestId('stock-selection-only').dispatchEvent('click');
  await expect(page.getByTestId('stock-only-selected-readonly')).toBeVisible();
  // 视图内排序产生新的历史条目：返回该条目仍应留在只看已选（不误退出）。
  await page.getByRole('columnheader', { name: /库存包数（合计）|件数（按件重登记库存）/ }).first().click();
  await expect.poll(() => new URL(page.url()).searchParams.get('sortBy')).toBe('packages');
  await expect(page.getByTestId('stock-only-selected-readonly')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('stock-only-selected-readonly')).toBeVisible();
  // 再返回到进入只看已选前的历史条目：退出只读并恢复进入前滚动位置。
  await page.goBack();
  await expect(page.getByTestId('stock-only-selected-readonly')).toHaveCount(0);
  await expect(page.getByTestId('stock-selection-only')).toHaveText('只看已选');
  await expect.poll(() => tableScrollTop(page)).toBeGreaterThanOrEqual(before.tableTop - 2);
});

test('P20 N07：只看已选结果 selection 的 missing 与 outOfScope 分示，不静默删除', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/stock/query?pageSize=20');
  const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByTestId('stock-row-more').click();
  await page.getByRole('menuitem', { name: '加入已选' }).click();
  await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选 1 行');

  await page.route('**/api/v1/web/lists/stock?**', async (route) => {
    const url = new URL(route.request().url());
    if (!url.searchParams.get('cells')) {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const json = (await response.json()) as { data: Record<string, unknown> };
    json.data = {
      ...json.data,
      items: [],
      total: 0,
      selection: {
        requested: 2,
        matched: 0,
        missing: ['["p20-missing-key"]'],
        outOfScope: ['["p20-out-of-scope-key"]'],
        zeroStockCount: 0,
      },
    };
    await route.fulfill({ response, json });
  });
  try {
    await page.getByTestId('stock-selection-only').click();
    const alert = page.getByTestId('stock-only-selection-classification');
    await expect(alert).toBeVisible();
    // 分示「无当前库存/已失效」与「筛选外/不可见」，不合并成同一标签。
    await expect(alert).toContainText('无当前库存/已失效');
    await expect(alert).toContainText('筛选外/不可见');
    await expect(page.getByTestId('stock-list').locator('tbody tr[data-row-key]')).toHaveCount(0);
  } finally {
    await page.unroute('**/api/v1/web/lists/stock?**');
  }
});

test('P20 S05/S07/F-04：全部已选失效阻断提示重选，失效退出恢复进入前滚动位置', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto('/stock/query?page=1&pageSize=20');
  const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByTestId('stock-row-more').click();
  await page.getByRole('menuitem', { name: '加入已选' }).click();
  await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选 1 行');

  await page.evaluate(() => {
    const body = document.querySelector<HTMLElement>('[data-testid="stock-table-shell"] .ant-table-body');
    if (body) {
      body.scrollTop = 120;
      body.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
  });
  const beforeTop = await tableScrollTop(page);
  expect(beforeTop).toBeGreaterThan(0);

  await page.getByTestId('stock-selection-only').dispatchEvent('click');
  await expect(page.getByTestId('stock-only-selected-readonly')).toBeVisible();

  // 模拟重核返回全部失效（合法有权但当前库存数据集无该身份）。
  await page.route('**/api/v1/web/lists/stock?**', async (route) => {
    const url = new URL(route.request().url());
    if (!url.searchParams.get('cells') || url.searchParams.get('pageSize') !== '200') {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const json = (await response.json()) as { data: Record<string, unknown> };
    json.data = {
      ...json.data,
      items: [],
      total: 0,
      selection: {
        requested: 1,
        matched: 0,
        missing: ['["p20-all-invalid"]'],
        outOfScope: [],
        zeroStockCount: 0,
      },
    };
    await route.fulfill({ response, json });
  });
  try {
    await page.getByTestId('stock-selection-compare').click();
    const blocked = page.getByTestId('stock-only-selected-blocked');
    await expect(blocked).toBeVisible();
    await expect(blocked).toContainText('未自动切换到当前筛选');
    await expect(blocked).toContainText('重新选择');
    await expect(page.getByTestId('stock-compare')).toHaveCount(0);

    // 失效退出（显式重选，不自动切当前筛选）：退出只读视图并恢复进入前滚动位置。
    await page.getByTestId('stock-only-selected-blocked-exit').dispatchEvent('click');
    await expect(page.getByTestId('stock-only-selected-blocked')).toHaveCount(0);
    await expect(page.getByTestId('stock-only-selected-readonly')).toHaveCount(0);
    await expect(page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first()).toBeVisible();
    await expect.poll(() => tableScrollTop(page)).toBeGreaterThanOrEqual(beforeTop - 2);
  } finally {
    await page.unroute('**/api/v1/web/lists/stock?**');
  }
});
