import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { detailSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, inventoryCell, post, screenshotWidths } from './inventory-helpers';
import { masterOption } from './master-search-helpers';
import { addV1Fixture } from '../../apps/api/tests/catalog-fixture';
import { buildMasterSearchText } from '../../apps/api/src/features/master-data/search-text';
import { countCell, readCount } from './stocktake-helpers';
import { getStocktake } from '../../apps/api/src/features/stocktake/read-model';
import { voidStocktake } from '../../apps/api/src/features/stocktake/void';

test('P5-0 A7 商品下拉按当前货主过滤，未选货主禁用，切换货主清空已选商品', async ({ page }) => {
  const db = e2eDatabase();
  const owner = `P50-OWNER-${randomUUID().slice(0, 6)}`;
  const product = `P50-B-${randomUUID().slice(0, 6)}`;
  const productName = '第二货主盘盈商品';
  try {
    await db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
      VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
      [owner, '第二货主'],
    );
    await db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible,owner_code,search_text)
      VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1,?,?)`,
      [product, productName, owner, buildMasterSearchText('products', { code: product, name: productName })],
    );
  } finally {
    await db.close();
  }
  await page.goto('/outbound/new');
  const productField = page.getByLabel('商品', { exact: true });
  await expect(productField).toBeDisabled();
  await expect(page.getByText('请先选择货主，商品候选只显示当前货主的商品', { exact: true }).first()).toBeVisible();
  await page.getByLabel('货主', { exact: true }).fill(owner);
  await masterOption(page, '第二货主').click();
  await expect(productField).toBeEnabled();
  await productField.fill(productName);
  await expect(
    page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: productName }),
  ).toHaveCount(1);
  await expect(
    page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'ACR-032' }),
  ).toHaveCount(0);
  await masterOption(page, productName, product).click();
  const productSelect = productField.locator('xpath=ancestor::div[contains(@class,"ant-select")][1]');
  await expect(productSelect).toContainText(productName);

  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await masterOption(page, '合成货主').click();
  // P8-F：已选商品行时切换货主先二次确认；确认后才会清空商品行。
  const ownerSwitch = page.getByRole('dialog').filter({ hasText: '切换货主？' });
  await expect(ownerSwitch).toBeVisible();
  await expect(ownerSwitch).toContainText('已选商品、批次和等级会被清空');
  await ownerSwitch.getByRole('button', { name: '切换并清空' }).click();
  await expect(productSelect).not.toContainText(productName);
  await expect(productField).toBeEnabled();
  await productField.click();
  await productField.fill('ACR-032');
  await expect(
    page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'ACR-032' }),
  ).toHaveCount(1);
  await expect(
    page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: productName }),
  ).toHaveCount(0);
  await screenshotWidths(page, 'p5-0-owner-product-filter');
});

test('P5-0 A9 工作台待确认/待发货/扫码超时计数与跳转同口径', async ({ page }) => {
  const dashboard = (await (await page.request.get('/api/v1/web/dashboard')).json()).data;
  const pending = dashboard.pending.data;
  const list = async (path: string) =>
    (await (await page.request.get(`/api/v1/web/lists/${path}`)).json()).data as {
      total: number;
      items: Array<{ remainingPackages: number; remainingWeightGrams: number }>;
    };
  const totals = async (path: string) => (await list(path)).total;
  const remainingPositive = async (path: string) =>
    (await list(path)).items.filter((row) => row.remainingPackages > 0 || row.remainingWeightGrams > 0).length;
  // P5-1 O10：工作台待发货只计剩余>0 的单，列表快捷筛选仍按状态取数，不能再用 total 直接相等。
  const pendingRows: Array<{ remainingPackages: number; remainingWeightGrams: number }> = [];
  let pendingPage = 1;
  let pendingTotal = 0;
  do {
    const chunk = await list(`outbound?quickStatus=pending&page=${pendingPage}&pageSize=200`);
    pendingTotal = chunk.total;
    pendingRows.push(...chunk.items);
    pendingPage += 1;
  } while (pendingRows.length < pendingTotal && pendingPage <= 10);
  expect(pendingRows).toHaveLength(pendingTotal);
  expect(pendingRows.filter((row) => row.remainingPackages > 0 || row.remainingWeightGrams > 0)).toHaveLength(
    pending.outbound.count.value,
  );
  expect(await totals('inbound?postingState=pending&history=live&page=1&pageSize=20')).toBe(
    pending.inbound.count.value,
  );
  expect(await remainingPositive('outbound?quickStatus=pending&stale=true&page=1&pageSize=200')).toBe(
    pending.stale.count.value,
  );
  await page.goto('/');
  const todos = page.getByTestId('workbench-todos');
  await expect(todos).toBeVisible();
  // P13：2×2 分组头链接改为「类型 chips 只过滤本页 + meta 行唯一列表入口」。
  for (const [chip, href] of [
    [/^已扫码超时/, '/outbound?quickStatus=pending&stale=true'],
    [/^待确认入库/, '/inbound?postingState=pending&history=live'],
    [/^待发货/, '/outbound?quickStatus=pending'],
    [/^进行中盘点/, '/stocktakes?status=counting'],
  ] as const) {
    await todos.getByRole('button', { name: chip }).click();
    await expect(page).toHaveURL('/');
    const entry = todos.locator('.wb-queue-meta').getByRole('link');
    await expect(entry).toHaveCount(1);
    await expect(entry).toHaveAttribute('href', href);
  }
  await expect(page.getByTestId('workbench-pending').getByRole('link', { name: /出库/ })).toHaveAttribute(
    'href',
    '/outbound?quickStatus=pending',
  );
  const pendingCard = page.getByTestId('workbench-pending');
  await expect(pendingCard.locator('.wb-card-link')).toHaveAttribute('href', '/#workbench-todos');
  await pendingCard.locator('.wb-card-link').click();
  await expect(page).toHaveURL(/#workbench-todos$/);
  await expect(todos.getByRole('button', { name: /^待确认入库/ })).toBeVisible();
  await expect(todos.getByRole('button', { name: /^待发货/ })).toBeVisible();
  await screenshotWidths(page, 'p5-0-workbench-links');

  await todos.getByRole('button', { name: /^待发货/ }).click();
  await todos.locator('.wb-queue-meta').getByRole('link').click();
  await expect(page.getByRole('heading', { name: '出库列表', exact: true })).toBeVisible();
  await expect(page.getByRole('tab').filter({ hasText: '待发货' })).toHaveAttribute('aria-selected', 'true');
  await page.goto('/outbound?quickStatus=pending&stale=true');
  await expect(page.getByRole('tab').filter({ hasText: '待发货' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('扫码超时：仅看已扫码超时', { exact: true })).toBeVisible();
  await page.getByRole('tab').filter({ hasText: '计划中' }).click();
  await expect(page).not.toHaveURL(/stale=true/);
  await screenshotWidths(page, 'p5-0-outbound-pending');
  await page.goto('/inbound?postingState=pending&history=live');
  await expect(page.getByText('来源范围：不含历史来源', { exact: true })).toBeVisible();
  await screenshotWidths(page, 'p5-0-inbound-history');
});

test('P5-0 A5.1/A5.4 同品多行按目标行归行，重复包与错规格 422 原样提示', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  const owner = 'DEMO-SUPPLIER';
  const wrongProduct = `P50-WRONG-${randomUUID().slice(0, 6)}`;
  try {
    const cell = await inventoryCell(db);
    await db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible,owner_code)
      VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1,?)`,
      [wrongProduct, '003 规格商品', owner],
    );
    const created = await post(page, '/outbound', {
      warehouseCode: cell.warehouseCode,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: 'P50-归行',
      lines: [
        { productCode: cell.productCode, plannedPackages: 5, plannedWeightGrams: 1500000 },
        { productCode: cell.productCode, plannedPackages: 5, plannedWeightGrams: 1500000 },
      ],
    });
    expect(created.status()).toBe(200);
    const order = detailSchema.parse((await created.json()).data);
    const sameProductBarcode = `P50-A-${randomUUID().slice(0, 8)}`;
    const wrongProductBarcode = `P50-B-${randomUUID().slice(0, 8)}`;
    await addV1Fixture(db, { barcode: sameProductBarcode, product: cell.productCode, tonnes: '0.3000' });
    await addV1Fixture(db, { barcode: wrongProductBarcode, product: wrongProduct, tonnes: '0.3000' });

    await page.goto(`/outbound/${order.id}`);
    await page.getByRole('button', { name: '清点工作台', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: /清点工作台/ });
    await expect(drawer.getByText('同品多行不会自动按首行归行', { exact: false })).toBeVisible();
    await expect(drawer.getByLabel('条码或片段', { exact: true })).toHaveCount(0);
    await drawer.getByLabel('目标行', { exact: true }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '第 2 行' }).click();
    const input = drawer.getByLabel('条码或片段', { exact: true });
    await input.fill(sameProductBarcode);
    await input.press('Enter');
    await expect(drawer.getByText(sameProductBarcode, { exact: true }).first()).toBeVisible();
    expect(
      await db.get(
        `SELECT ctx.outbound_line_id AS lineId FROM scan_fact_context ctx
        JOIN scan_facts f ON f.id=ctx.fact_id WHERE f.plan_id=? AND f.barcode=?`,
        [order.id, sameProductBarcode],
      ),
    ).toEqual({ lineId: order.lines[1]!.id });

    await drawer.getByLabel('目标行', { exact: true }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '第 1 行' }).click();
    await input.fill(sameProductBarcode);
    await input.press('Enter');
    await expect(drawer.getByRole('alert').filter({ hasText: '该包已归入第 2 行' })).toBeVisible();

    await drawer.getByLabel('目标行', { exact: true }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '第 2 行' }).click();
    await input.fill(wrongProductBarcode);
    await input.press('Enter');
    await expect(drawer.getByRole('alert').filter({ hasText: '不能登记到第 2 行' })).toBeVisible();
    await screenshotWidths(page, 'p5-0-scan-line-binding');
  } finally {
    await db.close();
  }
});

test('P5-0 A8 盘盈行与抽屉显示实际货主（非默认货主）', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  const owner = `P50-DISC-OWNER-${randomUUID().slice(0, 6)}`;
  const code = `P50-DISC-${randomUUID().slice(0, 6)}`;
  const name = '第二货主盘盈商品';
  let takeId: string | undefined;
  try {
    const cell = await countCell(db);
    await db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
      VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
      [owner, '盘盈第二货主'],
    );
    await db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code,search_text)
      VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'local',1,?,?)`,
      [code, name, owner, buildMasterSearchText('products', { code, name })],
    );
    const creation = await post(page, '/stocktakes', { warehouseCode: cell.warehouseCode, mode: 'blind' });
    expect(creation.status()).toBe(200);
    const take = (await creation.json()).data as { id: string };
    takeId = take.id;
    await readCount(page, take.id, cell.productCode);
    await page.goto(`/stocktakes/${take.id}`);
    await page.getByRole('button', { name: '登记发现商品', exact: true }).click();
    let drawer = page.getByRole('dialog');
    await drawer.getByLabel('商品', { exact: true }).fill(code);
    await masterOption(page, name, code).click();
    await expect(drawer).toContainText('货主：盘盈第二货主');
    await drawer.getByLabel('实盘包数', { exact: true }).fill('2');
    await drawer.getByLabel('实盘吨数', { exact: true }).fill('0.6110');
    await drawer.getByLabel('发现原因', { exact: true }).fill('现场发现未登记货物');
    await drawer.getByRole('button', { name: '保存发现行', exact: true }).click();
    await expect(drawer).toHaveCount(0);
    const row = page.getByRole('row').filter({ hasText: code });
    await expect(row).toContainText('货主：盘盈第二货主');
    await row.getByRole('button', { name: '编辑发现商品', exact: true }).click();
    drawer = page.getByRole('dialog');
    await expect(drawer).toContainText('货主：盘盈第二货主');
    await screenshotWidths(page, 'p5-0-discovery-owner');
  } finally {
    if (takeId) {
      const take = await getStocktake(db, takeId);
      if (take.status === 'counting')
        await voidStocktake(db, {
          id: takeId,
          input: { expectedRevision: take.revision, reason: 'P5-0 浏览器用例释放自身窗口' },
          key: randomUUID(),
          actor: { username: 'owner', traceId: 'p5-0-discovery-owner-cleanup' },
        });
    }
    await db.close();
  }
});
