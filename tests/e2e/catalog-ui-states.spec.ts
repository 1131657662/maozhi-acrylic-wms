import {
  test,
  expect,
  loginCatalog,
  uploadFile,
  publishFile,
  openCatalogManage,
  openCatalogSection,
  closeCatalogManage,
  CATALOG_OWNER_CODE,
  CATALOG_MANAGE_SECTIONS,
} from './catalog-helpers';

test('catalog-first-screen-order：首屏只有查询，管理目录后置', async ({ page }) => {
  await loginCatalog(page);
  const overview = page.getByTestId('catalog-section-overview');
  const query = page.getByTestId('catalog-section-query');
  const lookup = page.getByTestId('catalog-barcode-lookup');
  const search = page.getByTestId('catalog-directory-search');
  for (const section of [overview, query, lookup, search]) await expect(section).toBeVisible();
  const tops = await Promise.all(
    [overview, lookup, search].map((section) => section.evaluate((element) => element.getBoundingClientRect().top)),
  );
  expect(tops[0]).toBeLessThan(tops[1]!);
  expect(tops[1]).toBeLessThan(tops[2]!);
  // 上传/差异/发布/版本历史/交接不在首屏，只能从「管理目录」进入。
  for (const hidden of ['catalog-section-upload', 'catalog-section-history', 'catalog-section-handoff', 'catalog-manage-panel']) {
    await expect(page.getByTestId(hidden)).toHaveCount(0);
  }
  await expect(page.getByRole('button', { name: '管理目录', exact: true })).toBeVisible();
});

test('catalog-manage-panel：全页入口保持 owner、章节顺序与 ?manage=1&section= 直达可后退', async ({ page }) => {
  await loginCatalog(page);
  await page.getByRole('button', { name: '管理目录', exact: true }).click();
  const panel = page.getByTestId('catalog-manage-panel');
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`owner=${CATALOG_OWNER_CODE}`));
  await expect(page).toHaveURL(/manage=1/);
  // P24：管理目录从 960 抽屉改为应用主内容区全页；章节导航常驻，默认进入「导入与文件规则」。
  const tabs = panel.getByTestId('catalog-section-nav').getByRole('tab');
  await expect(tabs).toHaveText(Object.values(CATALOG_MANAGE_SECTIONS));
  await expect(page.getByTestId('catalog-section-import')).toBeVisible();
  await expect(page.getByRole('button', { name: '上传并解析' })).toBeVisible();
  // 章节通过 ?section= 写 URL；切到版本历史再浏览器后退可恢复上一章节。
  const historyTab = panel.getByTestId('catalog-section-nav').getByRole('tab', { name: '版本历史', exact: true });
  await historyTab.click();
  await expect(page).toHaveURL(new RegExp('section=history'));
  await expect(page.getByTestId('catalog-section-history')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/manage=1/);
  await expect(page).not.toHaveURL(/section=history/);
  await expect(page.getByTestId('catalog-section-import')).toBeVisible();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  await closeCatalogManage(page);
  await expect(page).not.toHaveURL(/manage=1/);
  await expect(page).toHaveURL(new RegExp(`owner=${CATALOG_OWNER_CODE}`));
  // 返回查码回焦「管理目录」触发按钮。
  await expect(page.getByRole('button', { name: '管理目录', exact: true })).toBeFocused();
  // 分享/直达：?manage=1 直接打开全页默认章节；?section= 可直达指定章节。
  await page.goto(`/catalog?owner=${CATALOG_OWNER_CODE}&manage=1`);
  await expect(page.getByTestId('catalog-manage-panel')).toBeVisible();
  await expect(page.getByTestId('catalog-section-import')).toBeVisible();
  await page.goto(`/catalog?owner=${CATALOG_OWNER_CODE}&manage=1&section=legacy`);
  await expect(page.getByTestId('catalog-section-legacy')).toBeVisible();
});

test('catalog-candidate-recovery：刷新后从恢复候选章节恢复并发布', async ({ page }) => {
  await loginCatalog(page);
  await uploadFile(page, '恢复规格 RESUME-A 301');
  await expect(page.getByText('v1 待发布', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('catalog-manage-panel')).toBeVisible();
  await openCatalogSection(page, 'recovery');
  await page.getByRole('button', { name: '继续核对 v1' }).click();
  await expect(page).toHaveURL(/section=publish/);
  await expect(page.getByRole('button', { name: '发布整版', exact: true })).toBeVisible();
  await publishFile(page);
  await expect(page.getByText('发布成功：v1（参考资料目录）', { exact: true }).first()).toBeVisible();
  await closeCatalogManage(page);
  await expect(page.getByTestId('catalog-section-overview')).toContainText('v1');
});

test('catalog-four-states：错误可重试、无权限可理解、空态与未选货主', async ({ page }) => {
  await loginCatalog(page);
  await page.route(/\/api\/v1\/catalog(\?|$)/, (route) =>
    route.fulfill({
      status: 500,
      json: { code: 'INTERNAL_ERROR', message: '目录状态暂时不可用', data: null, traceId: 'e2e-retry' },
    }),
  );
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page.getByRole('button', { name: '重试目录状态' })).toBeVisible();
  await page.unroute(/\/api\/v1\/catalog(\?|$)/);
  await page.getByRole('button', { name: '重试目录状态' }).click();
  await expect(page.getByRole('button', { name: '重试目录状态' })).toBeHidden();
  await uploadFile(page, '');
  await publishFile(page);
  await expect(page.getByText('发布成功：v1（参考资料目录）', { exact: true }).first()).toBeVisible();
  await closeCatalogManage(page);
  await expect(page.getByText('当前目录无有效条码；已有扫码记录仍可结束扫码并确认出库')).toBeVisible();
  await page.route(/\/api\/v1\/catalog(\?|$)/, (route) =>
    route.fulfill({
      status: 403,
      json: { code: 'CLIENT_NOT_ALLOWED', message: '无权限', data: null, traceId: 'e2e-denied' },
    }),
  );
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page.getByText('请在网页端登录后管理条码目录')).toBeVisible();
  await expect(page.getByRole('button', { name: '管理目录', exact: true })).toHaveCount(0);
});

test('catalog-no-owner：未选货主只显示选择卡；管理目录可看旧全局目录', async ({ page }) => {
  await loginCatalog(page);
  await page.goto('/catalog');
  await expect(page.getByTestId('catalog-owner-picker')).toBeVisible();
  await expect(page.getByText('请先选货主', { exact: false }).first()).toBeVisible();
  await expect(page.getByTestId('catalog-section-query')).toHaveCount(0);
  await expect(page.getByTestId('catalog-section-upload')).toHaveCount(0);
  await openCatalogManage(page);
  const panel = page.getByTestId('catalog-manage-panel');
  await expect(panel.getByText('请先选择货主', { exact: false }).first()).toBeVisible();
  await expect(panel.getByRole('button', { name: '上传并解析' })).toHaveCount(0);
  await openCatalogSection(page, 'legacy');
  await expect(panel.getByTestId('catalog-section-legacy')).toBeVisible();
  await expect(panel.getByText('历史全局目录（只读）', { exact: true })).toBeVisible();
  await expect(panel.getByText('未归属任何货主', { exact: true }).first()).toBeVisible();
});

test('F07 匿名直达目录走统一登录门禁并回原页', async ({ page, context }) => {
  await context.clearCookies();
  await page.goto('/catalog');
  await expect(page).toHaveURL(/\/user\/login\?redirect=%2Fcatalog$/);
  await expect(page.getByRole('button', { name: '重试目录状态' })).toHaveCount(0);
  await page.getByLabel('用户名', { exact: true }).fill('owner');
  await page.getByLabel('密码', { exact: true }).fill('e2e-only-password');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL('/catalog');
  await expect(page.getByTestId('catalog-owner-picker')).toBeVisible();
  await expect(page.getByText('请先选货主', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: '管理目录', exact: true })).toBeVisible();
});

test('F07 会话过期重新登录回目录', async ({ page, context }) => {
  await loginCatalog(page);
  const query = page.getByLabel('扫码或输入条码');
  await query.fill('TRACE-001');
  await query.press('Enter');
  await context.clearCookies();
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page).toHaveURL(/\/user\/login\?redirect=%2Fcatalog/);
  await page.getByLabel('用户名', { exact: true }).fill('owner');
  await page.getByLabel('密码', { exact: true }).fill('e2e-only-password');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL(`/catalog?owner=${CATALOG_OWNER_CODE}`);
  await expect(page.getByTestId('catalog-section-overview')).toBeVisible();
  await expect(page.getByRole('button', { name: '管理目录', exact: true })).toBeVisible();
});
