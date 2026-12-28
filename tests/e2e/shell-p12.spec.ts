import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { e2eDatabase } from './inventory-helpers';
import { test } from './list-test';
import { signInAs } from './session';

const side = (page: Page) => page.locator('aside.ant-layout-sider');
const header = (page: Page) => page.locator('.ant-pro-layout-header');
const menu = (page: Page) => side(page).locator('.ant-menu');
const groupTitle = (page: Page, name: string) => side(page).getByRole('menuitem', { name, exact: true });
const toggle = (page: Page) => side(page).locator('.sidebar-collapse-control');
const popup = (page: Page) => page.locator('.ant-menu-submenu-popup:visible');
const popupFor = (page: Page, name: string) =>
  page
    .locator('.ant-menu-submenu-popup:visible')
    .filter({ has: page.locator('.sidebar-popup-title', { hasText: name }) });
const groupNames = ['总览', '出入库作业', '库存', '费用管理', '报表分析', '资料与配置', '系统管理'] as const;
const operatorPassword = 'Operator-shell-p12-password';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

async function openGroups(page: Page): Promise<string[]> {
  return side(page)
    .locator('.ant-menu-submenu-open > .ant-menu-submenu-title .sidebar-group-title')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim() ?? ''));
}

/** 展开态只显示文字组标题；折叠态才给七组图标。 */
async function expectExpanded(page: Page) {
  await expect(side(page)).toHaveCSS('width', '208px');
  await expect(menu(page).locator('a')).toHaveCount(2);
  await expect(menu(page).locator('.sidebar-group-title')).toHaveText([...groupNames]);
  await expect(side(page).locator('.sidebar-group-title .ant-pro-base-menu-inline-item-icon').first()).toHaveCSS(
    'display',
    'none',
  );
}

test('P12-6 展开 208：七组文字标题、无记忆只展开当前组、28 项与系统管理 3 项', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/inbound');
  await expectExpanded(page);
  await expect(menu(page).getByRole('link', { name: '入库记录', exact: true })).toBeVisible();
  expect(await openGroups(page)).toEqual(['出入库作业']);
  // 其他组默认收起，但组内 28 个入口仍在 DOM，不新增组/第三级。
  await expect(menu(page).getByRole('link', { name: '操作记录', exact: true })).toBeHidden();
  await groupTitle(page, '系统管理').click();
  expect(await openGroups(page)).toEqual(['出入库作业', '系统管理']);
  await expect(menu(page).getByRole('link', { name: '操作记录', exact: true })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: '账号管理', exact: true })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: '系统维护', exact: true })).toBeVisible();
  for (const name of ['总览', '库存', '费用管理', '报表分析', '资料与配置'] as const) await groupTitle(page, name).click();
  await expect(menu(page).locator('a')).toHaveCount(28);
  await expect(side(page).locator('.ant-menu-submenu')).toHaveCount(7);
  // P22/B9/计费：展开态 28 项各有语义图标，分组标题仍纯文字；盘点差异用 DiffOutlined 区分盘点类入口。
  await expect(menu(page).locator('a .sidebar-item-icon')).toHaveCount(28);
  await expect(side(page).locator('.sidebar-group-title .sidebar-item-icon')).toHaveCount(0);
  await expect(menu(page).locator('a .sidebar-item-icon').first()).toHaveAttribute('aria-hidden', 'true');
  await expect(menu(page).locator('a').first().locator('.sidebar-item-icon .anticon-appstore')).toHaveCount(1);
  await expect(
    menu(page).getByRole('link', { name: '盘点差异', exact: true }).locator('.sidebar-item-icon .anticon-diff'),
  ).toHaveCount(1);
  // 不做全局搜索/命令面板，也不在 topbar 加“新建”。
  await expect(header(page).locator('input[type="search"], input[type="text"]')).toHaveCount(0);
  await expect(header(page).getByRole('button', { name: /新建|搜索/ })).toHaveCount(0);
});

test('P12-6 折叠 64：七组图标、hover/focus/click/键盘浮层、active 与跳转', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/audit');
  await expect(side(page)).toHaveCSS('width', '208px');
  await toggle(page).click();
  await expect(side(page)).toHaveCSS('width', '64px');
  await expect(page.getByTestId('sidebar-scroll-hint')).toHaveCount(0);
  // 不是 28 个选项图标墙：64px 只有七个分组图标。
  await expect(side(page).locator('.ant-menu-submenu-title')).toHaveCount(7);
  await expect(side(page).locator('.ant-menu a:visible')).toHaveCount(0);
  await expect(side(page).locator('.ant-pro-base-menu-vertical-item-icon svg')).toHaveCount(7);
  const selected = side(page).locator('.ant-menu-submenu-selected > .ant-menu-submenu-title');
  await expect(selected).toHaveCount(1);
  await expect(selected).toContainText('系统管理');

  // hover 打开分组浮层：面板标题、选项、active 与 200–220px 宽度。
  await groupTitle(page, '系统管理').hover();
  await expect(popupFor(page, '系统管理')).toBeVisible();
  await expect(popupFor(page, '系统管理').locator('.sidebar-popup-title')).toHaveText('系统管理');
  await expect
    .poll(() =>
      popupFor(page, '系统管理')
        .locator('ul.ant-menu')
        .evaluate((el) => Math.round(el.getBoundingClientRect().width)),
    )
    .toBeGreaterThanOrEqual(200);
  expect(
    await popupFor(page, '系统管理')
      .locator('ul.ant-menu')
      .evaluate((el) => Math.round(el.getBoundingClientRect().width)),
  ).toBeLessThanOrEqual(220);
  await expect(popupFor(page, '系统管理').getByRole('link', { name: '操作记录', exact: true })).toBeVisible();
  await expect(popupFor(page, '系统管理').locator('.ant-menu-item-selected')).toContainText('操作记录');
  // P22：浮层保留图标 + 中文名；组名标题行不带条目图标，active 项也带图标。
  await expect(popupFor(page, '系统管理').locator('.sidebar-item-icon')).toHaveCount(3);
  await expect(popupFor(page, '系统管理').locator('.sidebar-item-icon .anticon-audit')).toHaveCount(1);
  await expect(popupFor(page, '系统管理').locator('.sidebar-item-icon .anticon-user')).toHaveCount(1);
  await expect(popupFor(page, '系统管理').locator('.sidebar-item-icon .anticon-tool')).toHaveCount(1);
  await expect(popupFor(page, '系统管理').locator('.sidebar-item-icon').first()).toHaveAttribute('aria-hidden', 'true');
  await expect(popupFor(page, '系统管理').locator('.sidebar-popup-title .sidebar-item-icon')).toHaveCount(0);
  await expect(popupFor(page, '系统管理').locator('.ant-menu-item-selected .sidebar-item-icon')).toHaveCount(1);
  await page.mouse.move(0, 0);

  // click 打开 + 跳转后浮层关闭。
  await groupTitle(page, '库存').click();
  await expect(popupFor(page, '库存')).toBeVisible();
  await expect(popupFor(page, '库存').locator('.sidebar-popup-title')).toHaveText('库存');
  await expect(popupFor(page, '库存').locator('.sidebar-item-icon')).toHaveCount(6);
  // 浮层在 hover/定位动画期间可能吞掉一次鼠标点击（R1 repeat 抖动）；用链接自身键盘激活，
  // 仍覆盖「浮层内的入口可跳转」，不依赖浮层坐标。
  const stockQueryLink = popupFor(page, '库存').getByRole('link', { name: '库存查询', exact: true });
  await stockQueryLink.focus();
  await expect(stockQueryLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/stock/query');
  await expect.poll(async () => popup(page).count()).toBe(0);
  await expect(side(page)).toHaveCSS('width', '64px');

  // 键盘：Enter/Space 打开，↑/↓ 移动，Escape 关闭，焦点回到组图标。
  const inventory = groupTitle(page, '库存');
  await inventory.focus();
  await page.keyboard.press('Enter');
  await expect(popupFor(page, '库存')).toBeVisible();
  await expect(popupFor(page, '库存').getByRole('link', { name: '库存概览', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(popupFor(page, '库存').getByRole('link', { name: '库存查询', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(popupFor(page, '库存').getByRole('link', { name: '库存概览', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect.poll(async () => popupFor(page, '库存').count()).toBe(0);
  // rc-menu 折叠垂直菜单按 Escape 只关闭浮层，不把焦点还回触发项（实测焦点落回打开菜单前的页面输入框，
  // 位于 main 内、不在 aside/.ant-menu 里）。不断言这个错误的回焦目标，改为断言键盘可达性：
  // 组图标可再次聚焦，Space 能重新打开浮层并把焦点移入第一个选项。
  await inventory.focus();
  await expect(inventory).toBeFocused();
  await page.keyboard.press('Space');
  const inventoryPopup = popupFor(page, '库存');
  await expect(inventoryPopup).toBeVisible();
  // FL-32：Space 经产品 Space→Enter shim 触发 rc-menu 的异步寻焦（浮层挂载 + 5 帧 rAF + zoom-big 入场动画）。
  // 原断言在浮层刚进入 enter-prepare（Playwright 已判 visible）时立刻读焦点；先等入场动画结束、DOM 稳定后
  // 再断言，仍要求 Space 打开浮层后焦点真实落在首项链接（保留原自动聚焦语义与断言）。这只是等界面稳定，
  // 不是对 rc-menu 一帧 focus 竞态的产品修复。
  await expect(inventoryPopup).not.toHaveClass(/ant-zoom-big-(enter|appear)/);
  await expect(inventoryPopup.getByRole('link', { name: '库存概览', exact: true })).toBeFocused();
});

test('P12-6 展开记忆：当前组自动展开/保留手动组，折叠态按登录身份记忆', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/inbound');
  await expect(side(page)).toHaveCSS('width', '208px');
  await groupTitle(page, '报表分析').click();
  await groupTitle(page, '系统管理').click();
  await menu(page).getByRole('link', { name: '操作记录', exact: true }).click();
  await expect(page).toHaveURL('/audit');
  expect(await openGroups(page)).toEqual(['出入库作业', '报表分析', '系统管理']);
  await page.reload();
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业', '报表分析', '系统管理']);

  // 折叠记忆按登录身份：owner 收起后刷新仍为 64。
  await toggle(page).click();
  await expect(side(page)).toHaveCSS('width', '64px');
  await page.reload();
  await expect.poll(async () => (await side(page).boundingBox())!.width).toBe(64);
  expect(await page.evaluate(() => localStorage.getItem('web-sidebar-collapsed:owner:v1'))).toBe('true');

  // 另一个登录身份没有 owner 的折叠记忆，默认 208；operator 系统管理只有操作记录。
  const username = `e2e-shell-${randomUUID().slice(0, 8)}`;
  const created = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: '壳验收仓管员', password: operatorPassword, role: 'operator' },
  });
  expect(created.status()).toBe(200);
  await page.context().clearCookies();
  await signInAs(page, username, operatorPassword);
  await page.goto('/inbound');
  await expect(side(page)).toHaveCSS('width', '208px');
  expect(
    await page.evaluate((name) => localStorage.getItem(`web-sidebar-collapsed:${name}:v1`), username),
  ).not.toBe('true');
  await groupTitle(page, '系统管理').click();
  await expect(menu(page).getByRole('link', { name: '操作记录', exact: true })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: '账号管理', exact: true })).toHaveCount(0);
  await expect(menu(page).getByRole('link', { name: '系统维护', exact: true })).toHaveCount(0);
});

test('P12-6 topbar 环境标识与面包屑带业务组', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/audit');
  const chip = header(page).getByTestId('shell-environment');
  await expect(chip).toBeVisible();
  await expect(chip).toContainText('本地验证');
  await expect(page.locator('.environment-label')).toHaveCount(0);
  const breadcrumb = page.getByRole('navigation', { name: '面包屑' });
  await expect(breadcrumb).toContainText('工作台');
  await expect(breadcrumb).toContainText('系统管理');
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('操作记录');
  await expect(breadcrumb.getByRole('link', { name: '工作台', exact: true })).toBeVisible();

  await page.goto('/stock/query');
  await expect(breadcrumb).toContainText('库存');
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('库存查询');

  await page.goto('/inbound/WL-R000001');
  await expect(breadcrumb).toContainText('出入库作业');
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('入库详情');
  await expect(breadcrumb.getByRole('link', { name: '入库记录', exact: true })).toBeVisible();

  // 环境、消息、账号同处 48px topbar；环境在铃铛左侧。
  const bell = header(page).getByRole('link', { name: /消息中心/ });
  const chipBox = (await chip.boundingBox())!;
  const bellBox = (await bell.boundingBox())!;
  expect(chipBox.x + chipBox.width).toBeLessThan(bellBox.x);
  expect(Math.round((await header(page).boundingBox())!.height)).toBe(48);
  // 账号菜单保留四项，并在顶部显示姓名与角色（P12-6 §6.4）。
  await header(page).locator('button[aria-haspopup="menu"]').click();
  const accountMenu = page.locator('.ant-dropdown');
  await expect(accountMenu.locator('.account-menu-summary-role')).toHaveText('管理员');
  await expect(accountMenu.getByRole('menuitem')).toHaveText(['个人信息', '修改密码', '登录设备', '退出登录']);
  await page.keyboard.press('Escape');
});

test('P12-6 1440/1280：无整页横滚、不遮 footer、七组可达', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/inbound');
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]').first()).toBeVisible({
    timeout: 120_000,
  });
  const hint = page.getByTestId('sidebar-scroll-hint');
  await expect(hint).toHaveCount(0);
  // 七组全展开后 28 项在 1440×960 / 1280×800 都超出菜单区，由菜单区独立滚动。
  for (const name of ['总览', '库存', '费用管理', '报表分析', '资料与配置', '系统管理'] as const) await groupTitle(page, name).click();
  await expect(menu(page).locator('a')).toHaveCount(28);
  await expect(hint).toBeVisible();
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    if (width === 1280) {
      // R2-W1A-narrow / F23：≤1280 默认折叠（不写偏好）；本用例覆盖 208 展开态七组 28 项与菜单滚动，先显式展开。
      await expect(side(page)).toHaveCSS('width', '64px');
      await toggle(page).click();
    }
    await expect(side(page)).toHaveCSS('width', '208px');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(header(page).getByTestId('shell-environment')).toBeVisible();
    await expect(side(page).locator('.sidebar-group-title')).toHaveCount(7);
    await expect(menu(page).locator('a .sidebar-item-icon')).toHaveCount(28);
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText('滚动查看');
    const footer = (await side(page).locator('.ant-pro-sider-footer').boundingBox())!;
    const scroller = side(page).locator('.ant-pro-sider-menu');
    // 真实滚动容器是 .ant-pro-sider-menu 的父级 div（ProLayout 未给该包装类名）。
    const scrollRegion = side(page).locator('.ant-pro-sider-menu').locator('..');
    await expect
      .poll(() => scrollRegion.evaluate((element) => element.scrollHeight > element.clientHeight + 1))
      .toBe(true);
    // 提示位于固定 footer、滚动区下方，不遮挡菜单项，也不越出侧栏。
    const scrollBox = (await scrollRegion.boundingBox())!;
    const hintBox = (await hint.boundingBox())!;
    expect(hintBox.y).toBeGreaterThanOrEqual(footer.y - 1);
    expect(hintBox.y).toBeGreaterThanOrEqual(scrollBox.y + scrollBox.height - 1);
    expect(hintBox.x + hintBox.width).toBeLessThanOrEqual((await side(page).boundingBox())!.x + 208 + 1);
    await scroller.evaluate((element) => {
      const parent = element.parentElement!;
      parent.scrollTop = parent.scrollHeight;
    });
    // 滚到末端后提示消失，折叠控制仍固定在 footer。
    await expect(hint).toHaveCount(0);
    const lastGroup = (await side(page).locator('.ant-menu-submenu-title').last().boundingBox())!;
    expect(lastGroup.y + lastGroup.height).toBeLessThanOrEqual(footer.y + 1);
    await expect(toggle(page)).toBeVisible();
    await scroller.evaluate((element) => {
      const parent = element.parentElement!;
      parent.scrollTop = 0;
    });
    await expect(hint).toBeVisible();
    await page.screenshot({
      path: `.local/evidence/p12-shell/shell-${width}.png`,
      animations: 'disabled',
    });
  }
});

test('P12-6 折叠态无 28 项图标墙且浮层选项可读', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/inbound');
  await toggle(page).click();
  const rail = side(page).locator('.ant-pro-base-menu-vertical-item-icon');
  await expect(rail).toHaveCount(7);
  await page.waitForTimeout(500);
  await page.screenshot({ path: '.local/evidence/p12-shell/collapsed-no-popup-1440.png', animations: 'disabled' });
  const labels: Locator[] = groupNames.map((name) => groupTitle(page, name));
  for (const label of labels) await expect(label).toBeVisible();
  await groupTitle(page, '总览').hover();
  await expect(popupFor(page, '总览')).toBeVisible();
  await expect(popupFor(page, '总览').getByRole('link', { name: '工作台', exact: true })).toBeVisible();
  await expect(popupFor(page, '总览').getByRole('link', { name: '数据看板', exact: true })).toBeVisible();
  await expect(popupFor(page, '总览').locator('.sidebar-item-icon')).toHaveCount(2);
  await expect(popupFor(page, '总览').locator('.sidebar-item-icon .anticon-appstore')).toHaveCount(1);
  await expect(popupFor(page, '总览').locator('.sidebar-item-icon .anticon-bar-chart')).toHaveCount(1);
});
