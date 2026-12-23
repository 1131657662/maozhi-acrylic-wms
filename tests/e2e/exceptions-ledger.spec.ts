import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import dayjs from 'dayjs';
import { shanghaiToday } from '@wms/contracts';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { post } from './inventory-helpers';
import { test } from './list-test';
import { signInAs } from './session';

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function createProduct(page: Page, name: string, model = '1.5dtex * 38mm') {
  const response = await post(page, '/master/products', { ownerCode: 'DEMO-SUPPLIER', name, model });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { code: string; name: string };
}

async function pickMaster(drawer: ReturnType<Page['locator']>, label: string, keyword: string, option: string) {
  await drawer.getByLabel(label, { exact: true }).fill(keyword);
  await drawer
    .page()
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
}

async function screenshots(page: Page) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    for (const id of ['exception-packages', 'exception-reason', 'exception-status']) {
      await expect(page.getByTestId(id).first()).toBeVisible();
    }
    await page.screenshot({
      path: `.local/evidence/p6-2-exceptions-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
}

test('异常包台账：tabs/筛选/7 列/展开/快照/作废权限', async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const product = await createProduct(page, `异常包_${suffix}`);
  const today = shanghaiToday();
  const monthStart = `${today.slice(0, 7)}-01`;

  await page.goto('/exceptions');
  await expect(page.locator('main').getByRole('heading', { name: '异常包台账', exact: true })).toBeVisible();
  await expect(page.getByText('记录包装异常的包数、原因与日期；只做台账，不改库存、不拦出库')).toBeVisible();
  await expect(page.getByText('只登记异常包数，无需扫码或指定哪一包，不影响出库和库存。')).toBeVisible();
  await expect(page.getByRole('tab', { name: '全部' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '已登记' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '已作废' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`dateFrom=${monthStart}`));
  await expect(page).toHaveURL(new RegExp(`dateTo=${today}`));
  for (const header of ['日期', '单号', '商品与来源', '包数', '原因', '状态', '操作']) {
    await expect(page.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  }
  await expect(page.locator('main').getByRole('button', { name: /导出|编辑/ })).toHaveCount(0);

  // 登记抽屉：720px 两列、原因不预选、other 备注必填、日期默认今天。
  await page.getByTestId('exception-create').click();
  const drawer = page.locator('.ant-drawer').filter({ hasText: '登记异常包' });
  await expect(drawer).toBeVisible();
  const box = await drawer.locator('.ant-drawer-content-wrapper').boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(700);
  await expect(drawer.getByLabel('异常原因', { exact: true })).toHaveValue('');
  await expect(drawer.getByLabel('异常发生日期', { exact: true })).toHaveValue(today);
  await pickMaster(drawer, '货主', 'DEMO-SUPPLIER', '合成货主');
  await pickMaster(drawer, '仓库', 'DEMO-WH', '合成仓库');
  await pickMaster(drawer, '商品', product.name, product.name);
  await drawer.getByLabel('异常发生日期', { exact: true }).click();
  const tomorrow = dayjs(today).add(1, 'day');
  await expect(page.locator('.ant-picker-dropdown:visible')).toBeVisible();
  if (tomorrow.month() !== dayjs(today).month())
    await page.locator('.ant-picker-dropdown:visible .ant-picker-header-next-btn').click();
  await expect(
    page.locator(
      `.ant-picker-dropdown:visible .ant-picker-cell[title="${tomorrow.format('YYYY-MM-DD')}"]`,
    ),
  ).toHaveClass(/ant-picker-cell-disabled/);
  await page.keyboard.press('Escape');
  await drawer.getByLabel('异常包数', { exact: true }).fill('0');
  await drawer.getByRole('button', { name: '登记异常包', exact: true }).click();
  await expect(drawer.locator('.ant-form-item-explain-error').filter({ hasText: '请选择异常原因' })).toBeVisible();
  await expect(drawer.getByLabel('异常包数', { exact: true })).toHaveValue('1');
  await drawer.getByLabel('异常包数', { exact: true }).fill('3');
  await drawer.getByLabel('异常原因', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '其他' }).first().click();
  await drawer.getByRole('button', { name: '登记异常包', exact: true }).click();
  await expect(drawer.getByText('原因为「其他」时必须填写备注')).toBeVisible();
  await drawer.getByLabel('备注', { exact: true }).fill(`现场记录 ${suffix}`);
  // P19：表单通过后先显示只读核对摘要；核对不提交，取消返回保留草稿，确认后才真实登记。
  let createPosts = 0;
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/v1/exception-packages'
    )
      createPosts += 1;
  });
  await drawer.getByRole('button', { name: '登记异常包', exact: true }).click();
  const reviewModal = page.locator('.ant-modal').filter({ hasText: '核对异常包登记' });
  await expect(reviewModal).toBeVisible();
  await expect(reviewModal.getByTestId('exception-review-owner')).toHaveText('合成货主');
  await expect(reviewModal.getByTestId('exception-review-warehouse')).toHaveText('合成仓库');
  await expect(reviewModal.getByTestId('exception-review-product')).toContainText(product.name);
  await expect(reviewModal.getByTestId('exception-review-product')).toContainText('1.5dtex * 38mm');
  await expect(reviewModal.getByTestId('exception-review-batch')).toHaveText('未分批');
  await expect(reviewModal.getByTestId('exception-review-grade')).toHaveText('未分级');
  await expect(reviewModal.getByTestId('exception-review-packages')).toHaveText('3');
  await expect(reviewModal.getByTestId('exception-review-reason')).toHaveText('其他');
  await expect(reviewModal.getByTestId('exception-review-date')).toHaveText(today);
  await expect(reviewModal.getByTestId('exception-review-remark')).toHaveText(`现场记录 ${suffix}`);
  await expect(reviewModal).toContainText('确认后才会真实登记');
  expect(createPosts).toBe(0);
  await reviewModal.getByRole('button', { name: '返回修改', exact: true }).click();
  await expect(reviewModal).toHaveCount(0);
  await expect(drawer.getByLabel('备注', { exact: true })).toHaveValue(`现场记录 ${suffix}`);
  expect(createPosts).toBe(0);
  await drawer.getByRole('button', { name: '登记异常包', exact: true }).click();
  const reviewAgain = page.locator('.ant-modal').filter({ hasText: '核对异常包登记' });
  await expect(reviewAgain).toBeVisible();
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/exception-packages',
  );
  await reviewAgain.getByRole('button', { name: '确认登记异常包', exact: true }).click();
  expect((await created).ok()).toBe(true);
  await expect(reviewAgain).toHaveCount(0);
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText(new RegExp(`异常包已登记：YC-`)).first()).toBeVisible();

  // 高级筛选：商品关键词命中快照；汇总随筛选一致。
  await page.getByRole('button', { name: '高级筛选' }).click();
  const advanced = page.locator('.ant-drawer').filter({ hasText: '高级筛选' });
  await advanced.getByLabel('商品关键词', { exact: true }).fill(product.name);
  await advanced.getByRole('button', { name: /应\s*用/ }).click();
  await expect(page).toHaveURL(new RegExp(`productKeyword=${encodeURIComponent(product.name)}`));
  await expect(page.getByTestId('exception-chips')).toContainText(`商品：${product.name}`);
  const row = page.locator('tbody tr[data-row-key]').filter({ hasText: product.name });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('exception-number')).toHaveText(/^YC-\d{8}-[A-F0-9]+$/);
  await expect(row.getByTestId('exception-packages')).toHaveText('3');
  await expect(row.getByTestId('exception-reason')).toHaveText('其他');
  await expect(row.getByTestId('exception-status')).toHaveText('已登记');
  await expect(row.getByTestId('exception-source')).toContainText('合成仓库');
  await expect(row.getByTestId('exception-source')).toContainText('合成货主');
  await expect(page.getByTestId('exception-summary')).toHaveText('有效包数 3 包（不含已作废）· 共 1 条');
  await expect(page.getByTestId('exception-status-counts')).toContainText('已登记');
  await expect(page.getByTestId('exception-status-counts')).toContainText('已作废');

  await screenshots(page);

  // 原因快捷筛选 + 单个 chip 移除。
  await page.getByLabel('原因', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '其他' }).first().click();
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await expect(page).toHaveURL(/reason=other/);
  await expect(page.getByTestId('exception-chips')).toContainText('原因：其他');
  await page
    .getByTestId('exception-chips')
    .locator('.ant-tag')
    .filter({ hasText: '原因：其他' })
    .locator('.ant-tag-close-icon')
    .click();
  await expect(page).not.toHaveURL(/reason=other/);

  // tabs 写 URL；全部时删除 status。
  await page.getByRole('tab', { name: '已登记' }).click();
  await expect(page).toHaveURL(/status=active/);
  await page.getByRole('tab', { name: '已作废' }).click();
  await expect(page).toHaveURL(/status=voided/);
  await page.getByRole('tab', { name: '全部' }).click();
  await expect(page).not.toHaveURL(/status=/);

  // P17：重置恢复默认日期与快捷条件，但保留当前状态页签与 pageSize。
  await page.getByRole('tab', { name: '已登记' }).click();
  await expect(page).toHaveURL(/status=active/);
  await page.getByRole('button', { name: /重\s*置/ }).click();
  await expect(page).toHaveURL(/status=active/);
  await expect(page.locator('tbody tr[data-row-key]').filter({ hasText: product.name })).toHaveCount(1);

  // 行展开：备注/登记人/时间在一次展开中；一次一行。
  await row.locator('.ant-table-row-expand-icon').click();
  const expanded = page.getByTestId('exception-expanded');
  await expect(expanded).toContainText('备注');
  await expect(expanded).toContainText(`现场记录 ${suffix}`);
  await expect(expanded).toContainText('登记人');
  await expect(expanded).toContainText('登记时间');
  await expect(expanded).toHaveCount(1);
  await row.locator('.ant-table-row-expand-icon').click();
  await expect(expanded).toBeHidden();

  // 商品改名/改规格后历史行仍用登记时的快照值。
  const renamed = `改名_${suffix}`;
  const patched = await page.request.patch(`/api/v1/master/products/${product.code}`, {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { name: renamed, model: '2.2dtex * 51mm' },
  });
  expect(patched.ok()).toBe(true);
  await page.reload();
  await expect(row).toContainText(product.name);
  await expect(row).toContainText('1.5dtex * 38mm');
  await expect(row).not.toContainText(renamed);
  await page.goto(`/exceptions?productKeyword=${encodeURIComponent(renamed)}`);
  await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(0);
  await expect(page.getByText('没有符合条件的记录')).toBeVisible();

  // LIKE 转义：名称里的 `_` 按字面匹配，不能用 `-` 冒充。
  const literal = `字面_${suffix}`;
  const literalProduct = await createProduct(page, literal);
  const literalCreated = await post(page, '/exception-packages', {
    ownerCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    productCode: literalProduct.code,
    batchId: null,
    grade: null,
    packages: 1,
    reason: 'damaged',
    businessDate: today,
    remark: null,
  });
  expect(literalCreated.status()).toBe(200);
  await page.goto(`/exceptions?productKeyword=${encodeURIComponent(`字面-${suffix}`)}`);
  await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(0);
  await page.goto(`/exceptions?productKeyword=${encodeURIComponent(literal)}`);
  await expect(page.locator('tbody tr[data-row-key]').filter({ hasText: literal })).toHaveCount(1);

  // admin：行内「更多 → 作废」；抽屉摘要 + 不可恢复说明。
  await page.goto(`/exceptions?productKeyword=${encodeURIComponent(product.name)}`);
  const activeRow = page.locator('tbody tr[data-row-key]').filter({ hasText: product.name });
  await expect(activeRow).toHaveCount(1);
  await activeRow.getByRole('button', { name: /更\s*多/ }).click();
  const voidItem = page.getByRole('menuitem', { name: '作废', exact: true });
  await expect(voidItem).toHaveClass(/ant-dropdown-menu-item-danger/);
  await voidItem.click();
  // OVR-8 A4：作废异常包由 Drawer 改为 Dialog（Modal 宽度 500，保留 480–520 断言）。
  const voidDialog = page.getByRole('dialog').filter({ hasText: '作废异常包' });
  await expect(page.locator('.ant-drawer:visible')).toHaveCount(0);
  // Dialog 的 zoom 进入动画从 0.2 缩放到 1；等动效真正结束（opacity 1 且 transform 归位）再量测宽度。
  await expect
    .poll(() =>
      voidDialog.evaluate((element) => {
        const style = getComputedStyle(element);
        const settled = style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)';
        return style.opacity === '1' && settled;
      }),
    )
    .toBe(true);
  const voidBox = await voidDialog.boundingBox();
  expect(voidBox?.width ?? 0).toBeGreaterThanOrEqual(480);
  expect(voidBox?.width ?? 0).toBeLessThanOrEqual(520);
  await expect(voidDialog).toContainText(product.name);
  await expect(voidDialog).toContainText('记录保留为已作废，不能恢复；库存不变');
  await voidDialog.getByLabel('作废原因', { exact: true }).fill('登记原因有误');
  const voided = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && /\/api\/v1\/exception-packages\/[^/]+\/void$/.test(response.url()),
  );
  await voidDialog.getByRole('button', { name: '确认作废', exact: true }).click();
  expect((await voided).ok()).toBe(true);
  await expect(voidDialog).toHaveCount(0);
  await expect(activeRow.getByTestId('exception-status')).toHaveText('已作废');
  await expect(page.getByTestId('exception-summary')).toHaveText('有效包数 0 包（不含已作废）· 共 1 条');
  await expect(activeRow.getByRole('button', { name: /更\s*多/ })).toHaveCount(0);
  await activeRow.locator('.ant-table-row-expand-icon').click();
  await expect(page.getByTestId('exception-expanded')).toContainText('登记原因有误');
  await expect(page.getByTestId('exception-expanded')).toContainText('作废人');
  await expect(page.getByTestId('exception-expanded')).toContainText('作废时间');
  await page.getByRole('tab', { name: '已作废' }).click();
  await expect(page.locator('tbody tr[data-row-key]').filter({ hasText: product.name })).toHaveCount(1);

  // 重复作废 409 中文；operator 无入口且 API 403。
  const list = await page.request.get(
    `/api/v1/exception-packages?productKeyword=${encodeURIComponent(product.name)}&status=voided&pageSize=20`,
  );
  const listBody = (await list.json()) as { data: { items: { id: string }[] } };
  const id = listBody.data.items[0]!.id;
  const again = await post(page, `/exception-packages/${id}/void`, { reason: '重复作废' });
  expect(again.status()).toBe(409);
  expect(((await again.json()) as { message: string }).message).toContain('已作废');

  const username = `op-${suffix.toLowerCase()}`;
  const account = await post(page, '/accounts', {
    username,
    displayName: `异常包仓管-${suffix}`,
    password: 'Operator-pass-1',
  });
  expect(account.status()).toBe(200);
  await signInAs(page, username, 'Operator-pass-1');
  await page.goto(`/exceptions?status=voided&productKeyword=${encodeURIComponent(product.name)}`);
  const operatorRow = page.locator('tbody tr[data-row-key]').filter({ hasText: product.name });
  await expect(operatorRow).toHaveCount(1);
  await expect(operatorRow.getByRole('button', { name: /更\s*多/ })).toHaveCount(0);
  await expect(page.locator('main').getByRole('button', { name: /导出|编辑/ })).toHaveCount(0);
  const forbidden = await post(page, `/exception-packages/${id}/void`, { reason: '越权作废' });
  expect(forbidden.status()).toBe(403);

  console.log(
    'P6_2_EXCEPTION_LEDGER',
    JSON.stringify({ product: product.name, packages: 3, voided: true, operatorNoVoid: true, literalKeyword: true }),
  );
});

test('异常包台账：加载/错误/默认月空/筛选空/已作废空', async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  let mode: 'fail' | 'empty' | 'slow' = 'fail';
  await page.route('**/api/v1/exception-packages?**', async (route) => {
    if (mode === 'fail') {
      return route.fulfill({
        status: 500,
        json: { code: 'TEST', message: '异常包验收失败', traceId: 'p6-2-exception', data: null },
      });
    }
    if (mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 800));
    return route.fulfill({
      json: { code: 'OK', message: 'ok', traceId: 'p6-2-exception', data: { items: [], total: 0, summary: { packages: 0 } } },
    });
  });

  await page.goto('/exceptions?dateFrom=2000-01-01&dateTo=2000-01-31');
  await expect(page.getByText('异常包台账加载失败')).toBeVisible();
  // R1/F25：读请求 500 归读取失败；保留页面标题“加载失败”，原因由统一呈现给出。
  await expect(page.getByText(/暂时无法读取/)).toBeVisible();
  await expect(page).toHaveURL(/dateFrom=2000-01-01/);

  mode = 'empty';
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('没有符合条件的记录')).toBeVisible();
  await expect(page.getByRole('button', { name: '清空条件' })).toBeVisible();
  await page.getByRole('button', { name: '清空条件' }).click();
  await expect(page).toHaveURL(new RegExp(`dateFrom=${shanghaiToday().slice(0, 7)}-01`));
  await expect(page.getByText('本月暂无异常包记录')).toBeVisible();
  await expect(page.getByTestId('exception-chips')).toContainText('日期：');
  await page.getByRole('button', { name: '查看全部时间' }).click();
  await expect(page).toHaveURL(/dateFrom=(&|$)/);
  await expect(page.getByTestId('exception-chips')).toContainText('日期：全部时间');
  await expect(page.getByText('没有符合条件的记录')).toBeVisible();

  await page.getByRole('tab', { name: '已作废' }).click();
  await expect(page).toHaveURL(/status=voided/);
  await expect(page.getByText('暂无已作废记录')).toBeVisible();

  mode = 'slow';
  await page.goto('/exceptions');
  await expect(page.getByTestId('page-data-loading')).toBeVisible();
  await expect(page.getByText('本月暂无异常包记录')).toBeVisible({ timeout: 10000 });
});
