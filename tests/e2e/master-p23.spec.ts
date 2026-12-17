import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page, type Route } from '@playwright/test';
import { test } from './list-test';
import { signInAs } from './session';
import { masterPage, mockProduct, searchOptions } from './master-search-helpers';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

/**
 * P23 Wave 2 基础资料 Web 回归（master-data）：
 * 05 分类精确/按编码补查/服务失败；06 批次抽屉 B 上下文锁定；07/09/11 受控筛选、重置、质量条三类重名、导出；
 * 10/18 列顺序/空错加载四态/S1 联系人只读/S3 不闪 0；12 作业设置草稿与 409；15 导入列/折叠/错误 CSV。
 * 纯 UI 行为多用 route mock（确定性）；角色与作业设置使用真实测试库。
 */
const iso = new Date().toISOString();
const origin = { Origin: E2E_WEB_ORIGIN };

async function json(route: Route, data: unknown) {
  await route.fulfill({ json: { code: 'OK', message: '', data } });
}

function summary(overrides?: {
  productsMissingCategory?: number;
  customersMissingContact?: number;
  ownersMissingContact?: number;
  duplicateNames?: number;
  duplicateNamesBy?: { customers: number; owners: number; warehouses: number };
}) {
  return {
    generatedAt: iso,
    catalogs: {
      products: { active: 12, inactive: 2 },
      categories: { active: 2, inactive: 1 },
      warehouses: { active: 3, inactive: 0 },
      customers: { active: 3, inactive: 1 },
      owners: { active: 2, inactive: 0 },
      vehicles: { active: 1, inactive: 0 },
    },
    quality: {
      productsMissingCategory: overrides?.productsMissingCategory ?? 2,
      customersMissingContact: overrides?.customersMissingContact ?? 1,
      ownersMissingContact: overrides?.ownersMissingContact ?? 0,
      duplicateNames: overrides?.duplicateNames ?? 6,
      duplicateNamesBy: overrides?.duplicateNamesBy ?? { customers: 2, owners: 1, warehouses: 3 },
      duplicateExternalCodes: 0,
    },
  };
}

function category(code: string, name: string, active = true) {
  return { code, name, active };
}

test.describe.configure({ timeout: 120_000 });

async function ready(page: Page) {
  await expect(page.getByRole('heading', { name: '基础资料', exact: true })).toBeVisible({ timeout: 90_000 });
}

// ---------------------------------------------------------------------------
// 05：分类精确筛选 + 按已见编码补查（停用/软删/失败重试）+ 未分类≠分类待核实
// ---------------------------------------------------------------------------
test('P23-05 分类：精确筛选 A1、按编码补查停用/软删、失败可重试、未分类与待核实区分', async ({ page }) => {
  let failFirst = true;
  const items = [
    mockProduct('p-a1', { id: randomUUID(), name: 'A1商品', model: 'M1', ownerCode: 'S0001', ownerName: '合成货主', categoryCode: 'A1' }),
    mockProduct('p-a10', { id: randomUUID(), name: 'A10商品', model: 'M1', ownerCode: 'S0001', ownerName: '合成货主', categoryCode: 'A10' }),
    mockProduct('p-stop', { id: randomUUID(), name: '停用分类商品', model: 'M1', ownerCode: 'S0001', ownerName: '合成货主', categoryCode: 'STOP1' }),
    mockProduct('p-del', { id: randomUUID(), name: '软删分类商品', model: 'M1', ownerCode: 'S0001', ownerName: '合成货主', categoryCode: 'DEL1' }),
    mockProduct('p-fail', { id: randomUUID(), name: '失败分类商品', model: 'M1', ownerCode: 'S0001', ownerName: '合成货主', categoryCode: 'FAIL1' }),
    mockProduct('p-none', { id: randomUUID(), name: '无分类商品', model: 'M1', ownerCode: 'S0001', ownerName: '合成货主', categoryCode: null }),
  ];
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', async (route) => {
    const categoryCode = new URL(route.request().url()).searchParams.get('categoryCode');
    // 服务端为精确匹配（P23-05 T2）；mock 按等值过滤，不模拟包含匹配。
    const filtered = categoryCode ? items.filter((item) => item.categoryCode === categoryCode) : items;
    await masterPage(route, filtered);
  });
  await page.route('**/api/v1/master/categories?**', (route) =>
    json(route, {
      items: [category('A1', '分类A1'), category('A10', '分类A10')],
      total: 2,
      page: 1,
      pageSize: 20,
    }),
  );
  await page.route('**/api/v1/master/categories/A1', (route) => json(route, category('A1', '分类A1')));
  await page.route('**/api/v1/master/categories/A10', (route) => json(route, category('A10', '分类A10')));
  await page.route('**/api/v1/master/categories/STOP1', (route) =>
    json(route, category('STOP1', '停用分类', false)),
  );
  await page.route('**/api/v1/master/categories/DEL1', (route) =>
    route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: '资料不存在', data: null } }),
  );
  await page.route('**/api/v1/master/categories/FAIL1', (route) => {
    if (failFirst) {
      failFirst = false;
      return route.fulfill({ status: 500, json: { code: 'SERVER', message: '服务暂不可用', data: null } });
    }
    return json(route, category('FAIL1', '重试后分类'));
  });

  await page.goto('/master-data');
  await ready(page);
  // 停用分类 200 显示名称；软删 404 → 分类待核实；空编码 → 未分类；服务失败 → 待核实 + 可重试提示。
  await expect(page.getByRole('cell', { name: '停用分类', exact: true })).toBeVisible();
  await expect(page.getByText('未分类', { exact: true })).toBeVisible();
  await expect(page.getByText('分类待核实', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('部分分类名称暂未核实', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^重\s*试$/ }).click();
  await expect(page.getByRole('cell', { name: '重试后分类', exact: true })).toBeVisible();
  await expect(page.getByText('部分分类名称暂未核实', { exact: true })).toHaveCount(0);

  // 分类选择器：服务端检索 + 分页（沿用分类列表接口），单选精确匹配（传给列表的是编码 A1）。
  await page.getByTestId('product-more-filters').click();
  await page.getByLabel('分类', { exact: true }).click();
  const categoryPopup = page.locator('.ant-select-dropdown:visible');
  await expect(categoryPopup.locator('.ant-select-item-option').filter({ hasText: '分类A1' }).first()).toBeVisible();
  const filteredRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('categoryCode') === 'A1',
  );
  await categoryPopup.locator('.ant-select-item-option').filter({ hasText: '分类A1' }).first().click();
  await filteredRequest;
  await expect(page.getByRole('cell', { name: 'A1商品', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'A10商品', exact: true })).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 06：批次抽屉 B（上下文锁定、空态、保存后当前列表可见）+ 无商品深链
// ---------------------------------------------------------------------------
test('P23-06 批次抽屉 B：上下文核对、锁定新建、保存后当前列表可见', async ({ page }) => {
  const productId = randomUUID();
  const product = mockProduct('p-batch', {
    id: productId,
    name: '同名验收商品',
    model: '1.5dtex',
    ownerCode: 'S0001',
    ownerName: '合成货主',
    categoryCode: null,
  });
  let created = false;
  let posted: Record<string, unknown> | null = null;
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', (route) => masterPage(route, [product]));
  await page.route(`**/api/v1/master/products/${productId}`, (route) => json(route, product));
  await page.route('**/api/v1/master/custom-fields?**', (route) =>
    json(route, { items: [], total: 0, page: 1, pageSize: 200 }),
  );
  await page.route('**/api/v1/master/batches?**', (route) =>
    json(route, {
      items: created
        ? [
            {
              id: randomUUID(),
              ownerCode: 'S0001',
              ownerName: '合成货主',
              productId,
              productName: product.name,
              productModel: product.model,
              batchNo: 'B-P23-1',
              productionDate: null,
              originPlace: null,
              memo: null,
              active: true,
              updatedAt: iso,
            },
          ]
        : [],
      total: created ? 1 : 0,
      page: 1,
      pageSize: 20,
    }),
  );
  await page.route('**/api/v1/master/batches', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    posted = route.request().postDataJSON() as Record<string, unknown>;
    created = true;
    await json(route, {
      id: randomUUID(),
      ownerCode: 'S0001',
      ownerName: '合成货主',
      productId,
      productName: product.name,
      productModel: product.model,
      batchNo: 'B-P23-1',
      productionDate: null,
      originPlace: null,
      memo: null,
      active: true,
      updatedAt: iso,
    });
  });

  await page.goto('/master-data');
  await ready(page);
  await page.getByRole('button', { name: `批次 ${product.name}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`productId=${productId}`));
  const drawer = page.getByRole('dialog').filter({ hasText: '批次' });
  await expect(drawer).toContainText('合成货主 / 同名验收商品');
  await expect(drawer).toContainText('1.5dtex');
  await expect(drawer.getByText('该商品暂无批次', { exact: true })).toBeVisible();
  await expect(drawer.getByText('新建范围', { exact: true })).toBeVisible();

  await drawer.getByRole('button', { name: '新增批次', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '新增批次', exact: true });
  await expect(editor.getByLabel('货主', { exact: true })).toBeDisabled();
  await expect(editor.getByLabel('商品', { exact: true })).toBeDisabled();
  await expect(editor).toContainText(product.name);
  await editor.getByLabel('批号', { exact: true }).fill('B-P23-1');
  await editor.getByRole('button', { name: /保\s*存/ }).click();
  await expect(editor).toHaveCount(0);
  expect(posted).toMatchObject({ ownerCode: 'S0001', productId, batchNo: 'B-P23-1' });
  await expect(page.getByRole('cell', { name: 'B-P23-1', exact: true })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).not.toHaveURL(/productId=/);
});

test('P23-06 无商品深链提示先选商品；商品核实失败时提示重试且禁新增', async ({ page }) => {
  const productId = randomUUID();
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', (route) =>
    masterPage(route, [mockProduct('p-x', { id: productId, name: '未核实商品', model: null, ownerCode: 'S0001', ownerName: '合成货主' })]),
  );
  await page.route(`**/api/v1/master/products/${productId}`, (route) =>
    route.fulfill({ status: 500, json: { code: 'SERVER', message: '服务暂不可用', data: null } }),
  );
  await page.route('**/api/v1/master/batches?**', (route) => json(route, { items: [], total: 0, page: 1, pageSize: 20 }));

  await page.goto('/master-data?view=batches');
  await ready(page);
  const emptyDrawer = page.getByRole('dialog').filter({ hasText: '批次' });
  await expect(emptyDrawer).toContainText('请先在商品列表选择商品');
  await emptyDrawer.getByRole('button', { name: /^关\s*闭$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: '批次 未核实商品', exact: true }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '批次' });
  await expect(drawer.getByText('商品信息未能核实，暂不能新建批次。', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: '新增批次', exact: true })).toBeDisabled();
});

// ---------------------------------------------------------------------------
// 07 / 09 / 11：受控搜索与外部重置、质量条（全档案/生成时间/重名三类）、跨资料搜索、导出
// ---------------------------------------------------------------------------
test('P23-07/09/11 受控筛选、质量跳转重置、重名三类、搜索展示与导出一致', async ({ page }) => {
  const product = mockProduct('p-search', {
    id: randomUUID(),
    name: '同名验收商品',
    model: '1.5dtex',
    ownerCode: 'S0001',
    ownerName: '合成货主',
  });
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', (route) => masterPage(route, [product]));
  await page.route('**/api/v1/master/categories/*', (route) =>
    route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: '资料不存在', data: null } }),
  );
  await page.route('**/api/v1/master/warehouses?**', (route) => masterPage(route, []));
  await page.route('**/api/v1/master/search?**', (route) =>
    json(route, {
      q: '同名',
      groups: [
        {
          catalog: 'products',
          total: 2,
          items: [
            {
              name: '同名验收商品',
              ownerName: '合成货主',
              model: '1.5dtex',
              externalCode: 'EXT-9',
              ref: 'secret-uuid-ref',
            },
          ],
        },
      ],
    }),
  );
  let exportUrl: URL | null = null;
  await page.route('**/api/v1/master/products/export**', async (route) => {
    exportUrl = new URL(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'text/csv; charset=utf-8',
      headers: { 'content-disposition': `attachment; filename="products.csv"` },
      body: '\uFEFF"品名"\r\n"同名验收商品"\r\n',
    });
  });

  await page.goto('/master-data');
  await ready(page);
  const quality = page.getByTestId('master-quality-bar');
  await expect(quality).toContainText('商品缺分类 2');
  await expect(quality).toContainText('客户缺联系人 1');
  await expect(quality.getByTestId('master-quality-scope')).toContainText('全档案');
  await expect(quality.getByTestId('master-quality-scope')).toContainText('生成于');
  await quality.getByRole('button', { name: /同名档案 6/ }).click();
  await expect(page.getByRole('menuitem', { name: '客户 2' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: '货主 1' })).toBeVisible();
  await page.getByRole('menuitem', { name: '仓库 3' }).click();
  await expect(page).toHaveURL(/tab=warehouses&quality=duplicate-name/);
  await expect(page.getByText('没有符合当前质量条件的资料', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '清除筛选', exact: true }).click();
  await expect(page).not.toHaveURL(/quality=/);

  await page.getByRole('tab', { name: /商品/, exact: false }).click();
  const productPanel = page.getByRole('tabpanel', { name: '商品', exact: true });
  await expect(productPanel.getByRole('cell', { name: '同名验收商品', exact: true })).toBeVisible();
  const search = productPanel.getByLabel('搜索基础资料', { exact: true });
  const firstSearch = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('keyword') === '同名',
  );
  await search.fill('同名');
  await search.press('Enter');
  await firstSearch;
  // 未按回车的草稿：导出被禁用并提示先使条件生效。
  await search.fill('未生效草稿');
  const exportButton = productPanel.getByRole('button', { name: '导出筛选结果', exact: true });
  await expect(exportButton).toBeDisabled();
  const secondSearch = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('keyword') === '未生效草稿',
  );
  await search.press('Enter');
  await secondSearch;
  await expect(exportButton).toBeEnabled();

  // F-02：外部编码草稿未按回车同样视为未生效（禁用导出）；回车后生效。
  await productPanel.getByTestId('product-more-filters').click();
  const externalInput = productPanel.getByLabel('外部编码', { exact: true });
  await externalInput.fill('EXT-DRAFT');
  await expect(exportButton).toBeDisabled();
  const externalRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('externalCode') === 'EXT-DRAFT',
  );
  await externalInput.press('Enter');
  await externalRequest;
  await expect(exportButton).toBeEnabled();

  // 质量跳转：重置无关筛选与页码（同页签、同组件仍挂载）。
  const qualityJump = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('quality') === 'missing-category' &&
      (new URL(request.url()).searchParams.get('keyword') ?? '') === '' &&
      (new URL(request.url()).searchParams.get('externalCode') ?? '') === '',
  );
  await quality.getByRole('link', { name: '商品缺分类 2' }).click();
  await qualityJump;
  await expect(page).toHaveURL(/quality=missing-category/);
  await expect(search).toHaveValue('');

  // 跨资料搜索：展示规格/外部编码/货主与“共 N 条，展示前 M 条”；选择后按外部编码定位；ref 不进 DOM。
  const globalSearch = page.getByLabel('搜索全部资料', { exact: true });
  await globalSearch.fill('同名');
  const option = searchOptions(page).filter({ hasText: '同名验收商品' }).first();
  await expect(option).toContainText('EXT-9');
  await expect(option).toContainText('1.5dtex');
  await expect(option).toContainText('合成货主');
  await expect(page.locator('.ant-select-dropdown:visible')).toContainText('共 2 条，展示前 1 条');
  await expect(page.locator('body')).not.toContainText('secret-uuid-ref');
  const located = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('keyword') === 'EXT-9',
  );
  await option.click();
  await located;
  await expect(search).toHaveValue('EXT-9');
  await expect(page.locator('body')).not.toContainText('secret-uuid-ref');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    exportButton.click(),
  ]);
  expect(exportUrl).not.toBeNull();
  expect(exportUrl!.searchParams.get('keyword')).toBe('EXT-9');
  expect(exportUrl!.searchParams.has('page')).toBe(false);
  expect(exportUrl!.toString()).not.toContain('secret-uuid-ref');
  expect(decodeURIComponent(download.suggestedFilename())).toBe('products.csv');
});

// ---------------------------------------------------------------------------
// 10 / 18：客户列顺序与首屏状态、空/错/加载互斥、加载不闪 0、管理员首空引导
// ---------------------------------------------------------------------------
test('P23-10 客户 1280：状态前移后首屏可见状态/电话/关键操作，页面无横滚', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/customers?**', (route) =>
    masterPage(route, [
      mockProduct('C00001', {
        name: '合成客户 1',
        active: true,
        contact: '张三',
        phone: '13800000000',
        address: '上海市合成路 9 号',
      }),
    ]),
  );
  await page.goto('/master-data?tab=customers');
  await ready(page);
  const table = page.getByRole('table').first();
  const headers = await table.getByRole('columnheader').allTextContents();
  expect(headers.map((text) => text.trim())).toEqual(['名称', '编码', '状态', '联系人', '电话', '地址', '操作']);
  await expect(table.getByRole('cell', { name: '启用', exact: true })).toBeInViewport();
  await expect(table.getByRole('cell', { name: '13800000000', exact: true })).toBeInViewport();
  await expect(table.getByRole('button', { name: '收送货档案 合成客户 1', exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('P23-18 加载不显示共 0 条；失败只显示错误重试不叠加空态；管理员首空引导', async ({ page }) => {
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  let release: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/master/products?**', async (route) => {
    await gate;
    await masterPage(route, [mockProduct('p-1', { name: '加载完成商品', model: 'M1' })]);
  });
  await page.goto('/master-data');
  await ready(page);
  await expect(page.getByText('共 0 条')).toHaveCount(0);
  await expect(page.getByText('尚未建立商品档案', { exact: true })).toHaveCount(0);
  release!();
  await expect(page.getByRole('cell', { name: '加载完成商品', exact: true })).toBeVisible();
  await expect(page.getByText(/共 1 条/).first()).toBeVisible();
});

test('P23-18 失败态不显示空引导/共 0 条；成功空列表管理员显示新增/导入引导', async ({ page }) => {
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  let fail = true;
  await page.route('**/api/v1/master/products?**', async (route) => {
    if (fail) {
      await route.fulfill({ status: 500, json: { code: 'SERVER', message: '服务暂不可用', data: null } });
    } else {
      await masterPage(route, []);
    }
  });
  await page.goto('/master-data');
  await ready(page);
  await expect(page.getByRole('button', { name: /^重\s*试$/ })).toBeVisible();
  await expect(page.getByText('尚未建立商品档案', { exact: true })).toHaveCount(0);
  await expect(page.getByText('共 0 条')).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: /^重\s*试$/ }).click();
  await expect(page.getByText('尚未建立商品档案', { exact: true })).toBeVisible();
  await expect(page.getByText('可新增商品，也可用模板批量导入。', { exact: true })).toBeVisible();
});

// ---------------------------------------------------------------------------
// 15：导入预览列（商品无批号/原因列优先）、折叠选文件、明示不会导入、错误 CSV 按类型
// ---------------------------------------------------------------------------
function preview(kind: 'products' | 'owners', rows: unknown[]) {
  return {
    jobId: randomUUID(),
    kind,
    fileName: `${kind}.csv`,
    fileHash: 'a'.repeat(64),
    expiresAt: iso,
    total: rows.length,
    valid: rows.filter((row) => (row as { status: string }).status === 'ready').length,
    errors: rows.filter((row) => (row as { status: string }).status === 'error').length,
    skipped: rows.filter((row) => (row as { status: string }).status === 'skip').length,
    productsToCreate: kind === 'products' ? 1 : 0,
    productsToReuse: 0,
    batchesToCreate: 0,
    rows,
  };
}

test('P23-15 商品导入：原因列优先/无批号、折叠选文件、明示不会导入、错误 CSV 无批号', async ({ page }) => {
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', (route) => masterPage(route, []));
  await page.route('**/api/v1/master/import/products/preview?**', (route) =>
    json(
      route,
      preview('products', [
        { row: 2, status: 'ready', owner: '合成货主', name: '可导入商品', model: 'M1' },
        { row: 3, status: 'error', owner: '不存在的货主', name: '错误商品一', model: 'M1', message: '货主不存在' },
        { row: 4, status: 'error', owner: '合成货主', name: '错误商品二', model: 'M1', message: '与第 2 行重复：同货主同品名同规格' },
      ]),
    ),
  );
  await page.goto('/master-data');
  await ready(page);
  await page.getByRole('button', { name: '导入商品', exact: true }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '商品导入' });
  await drawer.locator('input[type=file]').setInputFiles({
    name: 'products.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('货主,品名,规格\n合成货主,可导入商品,M1\n', 'utf8'),
  });
  await expect(drawer.getByText('products.csv', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: /^预\s*览$/ }).click();
  await expect(drawer.getByText('将导入 1 行；另有 2 行错误，不会导入', { exact: true })).toBeVisible();
  await expect(drawer.getByText('共 3 行：可导入 1 行，错误 2 行', { exact: true })).toBeVisible();
  for (const header of ['行号', '结论', '原因 / 提示', '货主', '品名', '规格']) {
    await expect(drawer.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  }
  await expect(drawer.getByRole('columnheader', { name: '批号', exact: true })).toHaveCount(0);
  await expect(drawer.locator('.ant-upload-drag')).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: '重新选择文件', exact: true })).toBeVisible();
  const [errors] = await Promise.all([
    page.waitForEvent('download'),
    drawer.getByRole('button', { name: '导出错误行', exact: true }).click(),
  ]);
  const csvText = await readFile((await errors.path())!, 'utf8');
  expect(csvText.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe('"行号","货主","品名","规格","原因"');
  expect(csvText).toContain('货主不存在');
  await drawer.getByRole('button', { name: '确认导入', exact: true }).click();
  const modal = page.locator('.ant-modal-confirm');
  await expect(modal).toContainText('将导入 1 行；另有 2 行错误，不会导入');
  await expect(modal).toContainText('确认后将新建 1 个商品');
  await page.locator('.ant-modal-confirm-btns').getByRole('button', { name: /^预\s*览$/ }).click();
  await expect(drawer.getByRole('button', { name: '确认导入', exact: true })).toBeVisible();
});

test('P23-15 货主导入：预览/错误 CSV 无编码列、全部错误禁确认', async ({ page }) => {
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/owners?**', (route) => masterPage(route, []));
  await page.route('**/api/v1/master/options?**', (route) => json(route, { items: [], total: 0 }));
  await page.route('**/api/v1/master/import/owners/preview?**', (route) =>
    json(route, preview('owners', [{ row: 2, status: 'error', name: '坏货主', message: '名称已存在' }])),
  );
  await page.goto('/master-data?tab=owners');
  await ready(page);
  await page.getByRole('button', { name: '导入货主', exact: true }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '货主导入' });
  await drawer.locator('input[type=file]').setInputFiles({
    name: 'owners.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('名称,联系人\n坏货主,张三\n', 'utf8'),
  });
  await drawer.getByRole('button', { name: /^预\s*览$/ }).click();
  await expect(drawer.getByText('将导入 0 行；另有 1 行错误，不会导入', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('columnheader', { name: '名称', exact: true })).toBeVisible();
  await expect(drawer.getByRole('columnheader', { name: '编码', exact: true })).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: '确认导入', exact: true })).toBeDisabled();
  const [errors] = await Promise.all([
    page.waitForEvent('download'),
    drawer.getByRole('button', { name: '导出错误行', exact: true }).click(),
  ]);
  const csvText = await readFile((await errors.path())!, 'utf8');
  expect(csvText.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe('"行号","名称","原因"');
  expect(csvText).toContain('名称已存在');
});

// ---------------------------------------------------------------------------
// S1 / 18：仓管员只读（列表无写入口、空态只读说明、联系人抽屉无写按钮）
// ---------------------------------------------------------------------------
test('P23-S1/18 仓管员：无写入口、空态只读说明、收送货档案抽屉只读', async ({ page }) => {
  const username = `p23-op-${randomUUID().slice(0, 6)}`;
  const password = 'Operator-pass-123';
  const account = await page.request.post('/api/v1/accounts', {
    headers: origin,
    data: { username, displayName: '合成仓管员', password, role: 'operator' },
  });
  expect(account.status()).toBe(200);
  await signInAs(page, username, password);

  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/customers?**', (route) => masterPage(route, []));
  await page.goto('/master-data?tab=customers');
  await ready(page);
  await expect(page.getByText('尚未建立客户档案', { exact: true })).toBeVisible();
  await expect(page.getByText('请联系管理员维护。', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '新增客户', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导入客户', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /更多 / })).toHaveCount(0);

  // 从单据表单打开收送货档案：只读（无新增/编辑/停用/设为默认），仅有查看与选择。
  await page.goto('/inbound/new');
  await expect(page.getByLabel('货主', { exact: true })).toBeVisible({ timeout: 90_000 });
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await searchOptions(page).filter({ hasText: '合成货主' }).first().click();
  // F-09：收送货档案错误/加载不叠空表；仅成功无数据显示空态（operator 保留只读说明）。
  let contactsMode: 'empty' | 'error' = 'empty';
  await page.route('**/api/v1/master/contacts?**', (route) =>
    contactsMode === 'error'
      ? route.fulfill({ status: 500, json: { code: 'SERVER', message: '服务暂不可用', data: null } })
      : json(route, { items: [], suggestedId: null }),
  );
  await page.getByRole('button', { name: '管理档案', exact: true }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '收送货档案' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('当前账号只读查看；维护联系人请联系管理员。', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: '新增档案', exact: true })).toHaveCount(0);
  await expect(drawer.getByRole('radio')).toHaveCount(0);
  await expect(drawer.getByText('暂无联系人档案', { exact: true })).toBeVisible();
  await expect(drawer.getByText('请联系管理员维护。', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: /^完\s*成$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // 错误且无数据：只留 RequestError+重试，不叠空态；重试成功后才显示空态。
  contactsMode = 'error';
  await page.getByRole('button', { name: '管理档案', exact: true }).click();
  const errorDrawer = page.getByRole('dialog').filter({ hasText: '收送货档案' });
  await expect(errorDrawer.getByRole('button', { name: /^重\s*试$/ })).toBeVisible();
  await expect(errorDrawer.getByText('暂无联系人档案', { exact: true })).toHaveCount(0);
  contactsMode = 'empty';
  await errorDrawer.getByRole('button', { name: /^重\s*试$/ }).click();
  await expect(errorDrawer.getByText('暂无联系人档案', { exact: true })).toBeVisible();
  await expect(errorDrawer.getByRole('button', { name: /^重\s*试$/ })).toHaveCount(0);
  await errorDrawer.getByRole('button', { name: /^完\s*成$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 12：货主作业设置抽屉（dirty 关闭确认、历史载入确认、409 保留输入并刷新最新）
// ---------------------------------------------------------------------------
interface Owner {
  code: string;
  name: string;
}
async function createOwner(page: Page, label: string): Promise<Owner> {
  const name = `${label}${randomUUID().slice(0, 6)}`;
  const response = await page.request.post('/api/v1/master/owners', { data: { name }, headers: origin });
  expect(response.status()).toBe(200);
  const body = (await response.json()).data;
  return { code: body.code as string, name };
}
function capabilityConfig(defaultMode: 'package_tonne' | 'piece_weight' | null) {
  return {
    schemaVersion: 1,
    product: { fields: [], search: { resultFields: ['name', 'model', 'externalCode'] } },
    measure: { defaultMode, allowedModes: ['package_tonne', 'piece_weight'], productOverrides: [] },
    siteWork: { defaultPickMode: 'scan' as const },
    catalog: {
      enabled: true,
      format: 'whitespace_txt_v1' as const,
      columns: { spec: 1, barcode: 2, weight: 3, productCode: null },
      weightUnit: 'kg' as const,
      barcodeMode: 'full_exact' as const,
    },
  };
}
async function saveCapability(
  page: Page,
  owner: Owner,
  config: ReturnType<typeof capabilityConfig>,
  baseRevision: number,
) {
  const response = await page.request.post(
    `/api/v1/master/owners/${encodeURIComponent(owner.code)}/capability/versions`,
    {
      data: { config, note: 'P23 E2E 作业设置', baseRevision },
      headers: { ...origin, 'Idempotency-Key': randomUUID() },
    },
  );
  expect(response.status()).toBe(200);
  return (await response.json()).data;
}
async function openOwnerSetting(page: Page, owner: Owner) {
  await page.goto('/master-data?tab=owners');
  await ready(page);
  const search = page.getByLabel('搜索基础资料', { exact: true });
  await search.fill(owner.name);
  await search.press('Enter');
  const row = page.getByRole('row').filter({ hasText: owner.name });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: `作业设置 ${owner.name}`, exact: true }).click();
  await expect(page.getByTestId('owner-capability-drawer')).toBeVisible();
}

test('P23-12 作业设置：dirty 关闭确认、载入历史确认、409 保留输入并可刷新最新后保存', async ({ page }) => {
  const owner = await createOwner(page, 'P23作业设置');
  await saveCapability(page, owner, capabilityConfig(null), 0);
  await saveCapability(page, owner, capabilityConfig('piece_weight'), 1);
  await openOwnerSetting(page, owner);
  const drawer = page.getByTestId('owner-capability-drawer');
  const pageDrawer = page.getByRole('dialog').filter({ has: page.getByTestId('owner-capability-drawer') });
  await expect(pageDrawer).toContainText('当前 v2');
  // F-12：版本说明是可编辑输入；仅改备注也触发离开确认（仍不允许仅凭备注保存）。
  const noteInput = drawer.getByLabel('版本说明（可选）', { exact: true });
  await noteInput.fill('仅修改备注');
  await expect(pageDrawer.getByTestId('owner-capability-footer-diff')).toContainText('仅修改版本说明');
  await page.keyboard.press('Escape');
  const noteDiscard = page.getByRole('dialog').filter({ hasText: '放弃未保存的作业设置修改？' });
  await expect(noteDiscard).toBeVisible();
  await noteDiscard.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(page.getByTestId('owner-capability-drawer')).toBeVisible();
  await noteInput.fill('');
  // 修改一项 → dirty；Esc 触发放弃确认，可继续编辑（外置编码默认非必填，勾选制造变更）。
  await drawer.getByLabel('外部编码 · 必填').check();
  await expect(pageDrawer.getByTestId('owner-capability-footer-diff')).toContainText('待生效变更');
  await page.keyboard.press('Escape');
  const discard = page.getByRole('dialog').filter({ hasText: '放弃未保存的作业设置修改？' });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(page.getByTestId('owner-capability-drawer')).toBeVisible();
  // 载入历史（v1）在 dirty 时需确认。
  await page.getByTestId('owner-capability-history').getByText('v1', { exact: true }).click();
  await page.getByTestId('owner-capability-history').getByRole('button', { name: '载入为新版本 v1' }).click();
  const loadConfirm = page.getByRole('dialog').filter({ hasText: '载入历史版本配置？' });
  await expect(loadConfirm).toBeVisible();
  await loadConfirm.getByRole('button', { name: /^载\s*入$/ }).click();
  await expect(pageDrawer).toContainText('当前 v2');

  // 并发：外部先发布 v3；本抽屉保存使用旧 baseRevision → 409，输入保留；刷新最新后可再次保存为新版本。
  const external = capabilityConfig('package_tonne');
  await saveCapability(page, owner, external, 2);
  await drawer.getByLabel('外部编码 · 必填').check();
  await pageDrawer.getByRole('button', { name: '保存并生效', exact: true }).click();
  await page.getByRole('button', { name: '确认保存并生效', exact: true }).click();
  await expect(page.getByText('作业设置已被其他人更新', { exact: true }).first()).toBeVisible();
  await expect(drawer.getByLabel('外部编码 · 必填')).toBeChecked();
  // 确认弹窗在 onOk 失败后做关闭动画；等它完全关闭再操作抽屉，避免点击被遮罩吞掉/误触。
  await expect(page.getByRole('dialog').filter({ hasText: '确认保存货主作业设置？' })).toHaveCount(0);
  await pageDrawer.getByRole('button', { name: '刷新最新设置', exact: true }).click();
  await expect(page.getByText('作业设置已被其他人更新', { exact: true })).toHaveCount(0);
  await expect(pageDrawer).toContainText('当前 v3');
  await pageDrawer.getByRole('button', { name: '保存并生效', exact: true }).click();
  await page.getByRole('button', { name: '确认保存并生效', exact: true }).click();
  await expect(page.getByText(/作业设置 v\d+ 已保存并生效/)).toBeVisible();
  await expect(page.getByTestId('owner-capability-drawer')).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// Repair round 2（t19/T8 findings）：F-01 / F-02 / F-03 / F-04 / F-06
// ---------------------------------------------------------------------------
test('P23-F01 打开/关闭批次抽屉不重置商品筛选与页码（URL 去掉 productId，请求参数保持一致）', async ({ page }) => {
  const productId = randomUUID();
  const product = mockProduct('p-2', {
    id: productId,
    name: '同名商品20',
    model: 'M1',
    ownerCode: 'S0001',
    ownerName: '合成货主',
  });
  const page1 = Array.from({ length: 20 }, (_, index) =>
    mockProduct(`p1-${index}`, {
      id: randomUUID(),
      name: `同名商品${index}`,
      model: 'M1',
      ownerCode: 'S0001',
      ownerName: '合成货主',
    }),
  );
  const listRequests: URL[] = [];
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', async (route) => {
    const url = new URL(route.request().url());
    listRequests.push(url);
    const pageNo = Number(url.searchParams.get('page') ?? '1');
    await route.fulfill({
      json: {
        code: 'OK',
        message: '',
        data: { items: pageNo === 2 ? [product] : page1, total: 21, page: pageNo, pageSize: 20 },
      },
    });
  });
  await page.route(`**/api/v1/master/products/${productId}`, (route) => json(route, product));
  await page.route('**/api/v1/master/custom-fields/index-status?**', (route) => json(route, []));
  await page.route('**/api/v1/master/batches?**', (route) =>
    json(route, { items: [], total: 0, page: 1, pageSize: 20 }),
  );

  await page.goto('/master-data');
  await ready(page);
  const search = page.getByLabel('搜索基础资料', { exact: true });
  await search.fill('同名');
  const keywordRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('keyword') === '同名' &&
      new URL(request.url()).searchParams.get('page') === '1',
  );
  await search.press('Enter');
  await keywordRequest;

  await page.getByLabel('状态', { exact: true }).click();
  const statusRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('status') === 'active' &&
      new URL(request.url()).searchParams.get('keyword') === '同名',
  );
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '启用' })
    .first()
    .click();
  await statusRequest;

  const page2Request = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('page') === '2' &&
      new URL(request.url()).searchParams.get('status') === 'active' &&
      new URL(request.url()).searchParams.get('keyword') === '同名',
  );
  await page.locator('.ant-pagination-item-2').click();
  await page2Request;
  await expect(page.getByRole('cell', { name: '同名商品20', exact: true })).toBeVisible();
  const requestsBeforeDrawer = listRequests.length;

  await page.getByRole('button', { name: '批次 同名商品20', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`productId=${productId}`));
  const drawer = page.getByRole('dialog').filter({ hasText: '批次' });
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).not.toHaveURL(/productId=/);
  await expect(page).not.toHaveURL(/view=batches/);

  // 筛选、页码与已渲染行保持；不产生 page=1/清空筛选的重置请求。
  await expect(search).toHaveValue('同名');
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
  await expect(page.getByRole('cell', { name: '同名商品20', exact: true })).toBeVisible();
  expect(listRequests.length).toBe(requestsBeforeDrawer);
  const last = listRequests[listRequests.length - 1]!;
  expect(last.searchParams.get('keyword')).toBe('同名');
  expect(last.searchParams.get('status')).toBe('active');
  expect(last.searchParams.get('page')).toBe('2');
});

test('P23-F03 仅自定义字段筛选无结果：显示筛选无命中空态与清除筛选（不是首次空）', async ({ page }) => {
  const fieldId = randomUUID();
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/custom-fields/index-status?**', (route) =>
    json(route, [
      {
        id: fieldId,
        objectType: 'product',
        fieldKey: 'size',
        label: '规格',
        dataType: 'text',
        unit: null,
        decimalPlaces: null,
        options: [],
        active: true,
        searchable: true,
        indexState: 'succeeded',
        total: 1,
        processed: 1,
        error: null,
        updatedAt: iso,
      },
    ]),
  );
  await page.route('**/api/v1/master/products?**', (route) => masterPage(route, []));
  await page.goto('/master-data');
  await ready(page);
  await expect(page.getByText('尚未建立商品档案', { exact: true })).toBeVisible();
  await page.getByTestId('custom-field-filter-trigger').click();
  const filterDrawer = page.getByRole('dialog').filter({ hasText: '自定义字段筛选' });
  await filterDrawer.getByLabel('规格', { exact: true }).fill('大');
  const filteredRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      new URL(request.url()).searchParams.get('cf.size') === '大',
  );
  await filterDrawer.getByRole('button', { name: /^查\s*询$/ }).click();
  await filteredRequest;
  await expect(page.getByText('没有符合当前筛选的商品', { exact: true })).toBeVisible();
  await expect(page.getByText('尚未建立商品档案', { exact: true })).toHaveCount(0);
  const clearedRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/products' &&
      !new URL(request.url()).searchParams.has('cf.size'),
  );
  await page.getByRole('button', { name: '清除筛选', exact: true }).click();
  await clearedRequest;
  await expect(page.getByText('尚未建立商品档案', { exact: true })).toBeVisible();
});

test('P23-F03/F-04 批次：批号/日期受控草稿、清除筛选同步清输入、仅日期筛选无结果空态', async ({ page }) => {
  const productId = randomUUID();
  const product = mockProduct('p-batch-f', {
    id: productId,
    name: '筛选批次商品',
    model: 'M1',
    ownerCode: 'S0001',
    ownerName: '合成货主',
  });
  const batchRequests: URL[] = [];
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', (route) => masterPage(route, [product]));
  await page.route(`**/api/v1/master/products/${productId}`, (route) => json(route, product));
  await page.route('**/api/v1/master/custom-fields/index-status?**', (route) => json(route, []));
  await page.route('**/api/v1/master/batches?**', async (route) => {
    batchRequests.push(new URL(route.request().url()));
    await json(route, { items: [], total: 0, page: 1, pageSize: 20 });
  });

  await page.goto('/master-data');
  await ready(page);
  await page.getByRole('button', { name: '批次 筛选批次商品', exact: true }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '批次' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('该商品暂无批次', { exact: true })).toBeVisible();

  const batchNoInput = drawer.getByLabel('批号', { exact: true });
  await batchNoInput.fill('NO-SUCH');
  const batchNoRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/batches' &&
      new URL(request.url()).searchParams.get('batchNo') === 'NO-SUCH',
  );
  await batchNoInput.press('Enter');
  await batchNoRequest;
  await expect(drawer.getByText('没有符合当前筛选的资料', { exact: true })).toBeVisible();
  await expect(drawer.getByText('该商品暂无批次', { exact: true })).toHaveCount(0);
  const clearBatchNoRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/batches' &&
      !new URL(request.url()).searchParams.has('batchNo'),
  );
  await drawer.getByRole('button', { name: '清除筛选', exact: true }).click();
  await clearBatchNoRequest;
  await expect(batchNoInput).toHaveValue('');
  await expect(drawer.getByText('该商品暂无批次', { exact: true })).toBeVisible();

  // 仅日期筛选（更多筛选）：无结果显示筛选无命中空态；清除后日期输入同步清空。
  await drawer.getByTestId('batch-more-filters').click();
  const start = drawer.getByPlaceholder('生产日期起');
  const end = drawer.getByPlaceholder('生产日期止');
  await start.click();
  await start.fill('2026-01-01');
  await end.click();
  await end.fill('2026-01-31');
  const dateRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/batches' &&
      new URL(request.url()).searchParams.get('productionFrom') === '2026-01-01' &&
      new URL(request.url()).searchParams.get('productionTo') === '2026-01-31',
  );
  await end.press('Enter');
  await dateRequest;
  await expect(drawer.getByText('没有符合当前筛选的资料', { exact: true })).toBeVisible();
  await expect(drawer.getByText('该商品暂无批次', { exact: true })).toHaveCount(0);
  const clearDateRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === '/api/v1/master/batches' &&
      !new URL(request.url()).searchParams.has('productionFrom') &&
      !new URL(request.url()).searchParams.has('productionTo'),
  );
  await drawer.getByRole('button', { name: '清除筛选', exact: true }).click();
  await clearDateRequest;
  await expect(start).toHaveValue('');
  await expect(end).toHaveValue('');
  await expect(drawer.getByText('该商品暂无批次', { exact: true })).toBeVisible();
  expect(batchRequests.length).toBeGreaterThan(0);
});

test('P23-F06 焦点后台刷新：overview revision 前进时不沿用旧草稿提交（提示并禁用保存，刷新最新后恢复）', async ({
  page,
}) => {
  const owner = await createOwner(page, 'P23焦点刷新');
  await saveCapability(page, owner, capabilityConfig(null), 0);
  await openOwnerSetting(page, owner);
  const drawer = page.getByTestId('owner-capability-drawer');
  const pageDrawer = page.getByRole('dialog').filter({ has: page.getByTestId('owner-capability-drawer') });
  const externalRequired = drawer.getByLabel('外部编码 · 必填');
  await expect(externalRequired).not.toBeChecked();
  await externalRequired.check();
  const saveButton = pageDrawer.getByRole('button', { name: '保存并生效', exact: true });
  await expect(saveButton).toBeEnabled();

  // 模拟焦点后台刷新：overview 下一次 GET 返回 revision+1（effective 仍在 30s staleTime 内不重取）。
  let patched = false;
  await page.route(/\/api\/v1\/master\/owners\/[^/]+\/capability$/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = (await response.json()) as { data?: { revision?: number } };
    if (!patched && body.data) {
      patched = true;
      body.data.revision = Number(body.data.revision ?? 0) + 1;
    }
    await route.fulfill({ response, json: body });
  });
  const overviewRefetch = page.waitForRequest(
    (request) =>
      request.method() === 'GET' && /\/api\/v1\/master\/owners\/[^/]+\/capability$/.test(new URL(request.url()).pathname),
  );
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await overviewRefetch;
  const staleAlert = pageDrawer.getByRole('alert').filter({ hasText: '作业设置已被其他人更新' });
  await expect(staleAlert).toBeVisible();
  await expect(saveButton).toBeDisabled();
  await expect(externalRequired).toBeChecked();

  await staleAlert.getByRole('button', { name: '刷新最新设置', exact: true }).click();
  await expect(pageDrawer.getByRole('alert').filter({ hasText: '作业设置已被其他人更新' })).toHaveCount(0);
  await expect(externalRequired).toBeChecked();
  await expect(saveButton).toBeEnabled();
});
