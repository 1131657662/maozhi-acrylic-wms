import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import {
  test,
  expect,
  loginCatalog,
  uploadCatalogFile,
  openCatalogManage,
  openCatalogSection,
  closeCatalogManage,
  catalogPost,
  CATALOG_MANAGE_SECTIONS,
  CATALOG_OWNER_CODE,
} from './catalog-helpers';

const ORIGIN = 'http://127.0.0.1:5175';
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function createCsvRule(page: Parameters<typeof loginCatalog>[0]) {
  const response = await catalogPost(page, '/catalog/import-rules', {
    ownerCode: CATALOG_OWNER_CODE,
    format: 'csv_v1',
    fileOptions: { sheetName: null, hasHeader: true, headerRow: 1, encoding: 'utf-8', delimiter: ',' },
    columns: {
      barcode: 3,
      weight: 4,
      description: 1,
      productName: 2,
      productCode: 5,
      model: 6,
      batch: null,
      grade: null,
      attributes: [],
    },
    weightUnit: 'kg',
    normalization: { descriptionWhitespace: 'preserve' },
    sourceKey: { keyVersion: 1, fields: ['productCode'] },
    note: 'P24 UI 验证规则',
  });
  expect(response.status(), await response.text()).toBe(200);
  const ruleId = ((await response.json()).data.rule as { ruleId: string }).ruleId;
  const activated = await catalogPost(page, `/catalog/import-rules/${ruleId}/activate`, { expectedRevision: 0 });
  expect(activated.status(), await activated.text()).toBe(200);
  return ruleId;
}
async function createProduct(page: Parameters<typeof loginCatalog>[0], name: string, model: string, externalCode: string) {
  const response = await catalogPost(page, '/master/products', {
    ownerCode: CATALOG_OWNER_CODE,
    name,
    model,
    externalCode,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).data as { code: string; name: string };
}
async function shot(page: Parameters<typeof loginCatalog>[0], name: string, width: number, height: number) {
  mkdirSync('.local/evidence/p24-visual', { recursive: true });
  await page.setViewportSize({ width, height });
  await page.screenshot({
    path: `.local/evidence/p24-visual/${name}-${width}.png`,
    fullPage: true,
    animations: 'disabled',
  });
}
async function seedPublishedCatalog(page: Parameters<typeof loginCatalog>[0]) {
  const upload = await page.request.post(
    `/api/v1/catalog/uploads?ownerCode=${encodeURIComponent(CATALOG_OWNER_CODE)}&encoding=utf-8&fileName=seed.txt`,
    {
      headers: { Origin: ORIGIN, 'Content-Type': 'application/octet-stream', 'Idempotency-Key': randomUUID() },
      data: Buffer.from('种子规格 SEED-P24-BAR 300.0'),
    },
  );
  expect(upload.status(), await upload.text()).toBe(200);
  const version = (await upload.json()).data.version;
  const published = await catalogPost(page, `/catalog/versions/${version.versionId}/publish`, {
    baseRevision: version.baseRevision,
    contentSha256: version.contentSha256,
  });
  expect(published.status(), await published.text()).toBe(200);
  await page.reload();
  await expect(page.getByTestId('catalog-section-overview')).toContainText('当前版本 v1');
}

test('P24 A33/W-01/W-07：全页章节、深链/后退、返回查码保留条件与回焦、键盘可达、无内部 ID、双宽不横滚', async ({ page }) => {
  await loginCatalog(page);
  // 先发布一版目录，使查码区搜索输入可用（未发布时 directory search 禁用），再验证保留条件。
  await seedPublishedCatalog(page);
  // 先输入搜索条件，验证打开/关闭全页后查码条件保留且返回回焦触发按钮。
  const search = page.getByLabel('搜索条码或规格', { exact: true });
  await search.fill('P24-KEEP-QUERY');
  await search.press('Enter');
  await page.getByRole('button', { name: '管理目录', exact: true }).click();
  const panel = page.getByTestId('catalog-manage-panel');
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/manage=1/);
  await expect(page).toHaveURL(new RegExp(`owner=${CATALOG_OWNER_CODE}`));
  const tabs = panel.getByTestId('catalog-section-nav').getByRole('tab');
  await expect(tabs).toHaveText(Object.values(CATALOG_MANAGE_SECTIONS));
  await expect(page.getByTestId('catalog-section-import')).toBeVisible();
  // 页面不展示内部 ID/UUID/货主编码；只展示业务中文与货主名称。
  const panelText = await panel.innerText();
  expect(UUID_PATTERN.test(panelText)).toBe(false);
  expect(panelText).not.toContain(CATALOG_OWNER_CODE);
  await expect(panel).toContainText('合成货主');
  await expect(panel).toContainText('步骤状态以服务端检查结果为准');
  // 1440×960 与 1280×800：零页面横滚、章节可见。
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await expect(panel.getByTestId('catalog-section-nav')).toBeVisible();
    await shot(page, 'fullpage-shell', width, height);
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  // 键盘可达：聚焦章节标签后 Enter 切换章节，URL 写入 ?section=。
  const groupsTab = panel.getByTestId('catalog-section-nav').getByRole('tab', { name: '来源商品对应', exact: true });
  await groupsTab.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/section=groups/);
  await expect(page.getByTestId('catalog-section-groups')).toBeVisible();
  // 浏览器后退恢复上一章节（导入与文件规则）。
  await page.goBack();
  await expect(page).toHaveURL(/manage=1/);
  await expect(page).not.toHaveURL(/section=groups/);
  await expect(page.getByTestId('catalog-section-import')).toBeVisible();
  // 返回查码：保留货主与搜索条件，焦点回到「管理目录」。
  await closeCatalogManage(page);
  await expect(page).toHaveURL(new RegExp(`owner=${CATALOG_OWNER_CODE}`));
  await expect(search).toHaveValue('P24-KEEP-QUERY');
  await expect(page.getByRole('button', { name: '管理目录', exact: true })).toBeFocused();
  // 直达/分享：?manage=1&section=template 可刷新直达章节；默认章节为导入与文件规则。
  await page.goto(`/catalog?owner=${CATALOG_OWNER_CODE}&manage=1&section=template`);
  await expect(page.getByTestId('catalog-section-template')).toBeVisible();
  await page.goto(`/catalog?owner=${CATALOG_OWNER_CODE}&manage=1`);
  await expect(page.getByTestId('catalog-section-import')).toBeVisible();
});

test('P24 A33/W-03/W-07：组表勾选/批量栏零位移、隐藏已选保留与清空、长规格完整可读、加载失败重试、双宽布局', async ({
  page,
  catalogDb,
}) => {
  await loginCatalog(page);
  const suffix = randomUUID().slice(0, 6);
  const longName = `P24超长品名-${suffix}-` + '超长规格文本用于验证完整可读不截断'.repeat(4);
  const longModel = `MODEL-${suffix}-${'X'.repeat(48)}`;
  const extLong = `LONG-${suffix}`;
  await createProduct(page, longName, longModel, extLong);
  await createCsvRule(page);
  await openCatalogSection(page, 'import');
  await page.getByTestId('catalog-section-upload').getByRole('radio', { name: '完整目录' }).check();
  await uploadCatalogFile(page, {
    name: 'p24-ui.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      `描述,品名,条码,重量,商品编码,规格\n长描述,长品名,${suffix}-A1,300.5,${extLong},\n长描述,长品名,${suffix}-A2,301,${extLong},\n无候选描述,无候选品名,${suffix}-B1,60.5,NO-SUCH-${suffix},\n`,
      'utf8',
    ),
  });
  await expect(page).toHaveURL(/section=publish/);
  await openCatalogSection(page, 'groups');
  const groupsTable = page.getByTestId('catalog-groups-table');
  await expect(page.getByTestId('catalog-group-counts')).toContainText('共 2 组 · 影响 3 条码');
  await expect(groupsTable).toContainText(longName);
  await expect(groupsTable).toContainText(longModel);
  // 勾选不造成表格/批量栏位移。
  const toolbar = page.getByTestId('catalog-bulk-toolbar');
  const docBox = async (locator: typeof groupsTable) => {
    const box = await locator.boundingBox();
    const scrollY = await page.evaluate(() => window.scrollY);
    return box ? { ...box, docY: box.y + scrollY } : null;
  };
  const headerBefore = await docBox(groupsTable.locator('thead'));
  const tableBefore = await docBox(groupsTable);
  const toolbarBefore = await docBox(toolbar);
  await groupsTable.locator('tr.ant-table-row').filter({ hasText: extLong }).getByRole('checkbox').check();
  await expect(toolbar).toContainText('已选 1 组 · 影响 2 条码');
  const headerAfter = await docBox(groupsTable.locator('thead'));
  const tableAfter = await docBox(groupsTable);
  const toolbarAfter = await docBox(toolbar);
  expect(Math.abs((headerAfter?.docY ?? 0) - (headerBefore?.docY ?? 0))).toBeLessThan(1);
  expect(Math.abs((tableAfter?.docY ?? 0) - (tableBefore?.docY ?? 0))).toBeLessThan(1);
  expect(Math.abs((toolbarAfter?.docY ?? 0) - (toolbarBefore?.docY ?? 0))).toBeLessThan(1);
  expect(Math.abs((toolbarAfter?.height ?? 0) - (toolbarBefore?.height ?? 0))).toBeLessThan(1);
  // 筛选后已选隐藏项保留并明确显示，可清空。
  const groupSearch = page.getByLabel('搜索来源名、编码、规格或目标商品', { exact: true });
  await groupSearch.fill('不存在%');
  await groupSearch.press('Enter');
  await expect(groupsTable).toContainText('当前筛选下没有来源商品组');
  await expect(toolbar).toContainText('已选 1 组 · 影响 2 条码 · 其中 1 组不在当前筛选');
  await expect(page.getByText('已选 1 组中有 1 组不在当前筛选结果中', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '清空已选', exact: true }).first().click();
  await expect(page.getByText('已选 1 组中有 1 组不在当前筛选结果中', { exact: true })).toHaveCount(0);
  await expect(toolbar).toContainText('已选 0 组');
  await groupSearch.fill('');
  await groupSearch.press('Enter');
  await expect(groupsTable).toContainText(longName);
  // 加载失败给出可理解错误与重试入口；重试成功恢复表格。
  let failGroups = true;
  await page.route(/\/api\/v1\/catalog\/candidates\/\d+\/groups\?/, (route) => {
    if (!failGroups) return route.fallback();
    return route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'INTERNAL_ERROR', message: '来源组暂时不可用', data: null, traceId: 'e2e-groups' }),
    });
  });
  const groupsRetry = page.getByRole('button', { name: /重试来源商品组/ });
  await groupsRetry.first().click();
  await expect(groupsRetry).toHaveCount(2, { timeout: 20000 });
  failGroups = false;
  await groupsRetry.last().click();
  await expect(groupsTable).toContainText(extLong);
  await page.unroute(/\/api\/v1\/catalog\/candidates\/\d+\/groups\?/);
  // 双宽：零页面横滚；表内允许横向滚动。
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await expect(page.getByTestId('catalog-section-groups')).toBeVisible();
    await shot(page, 'groups-table', width, height);
  }
  expect(catalogDb).toBeTruthy();
  void ORIGIN;
});
