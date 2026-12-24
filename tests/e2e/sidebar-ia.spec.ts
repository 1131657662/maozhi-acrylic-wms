import { expect, type Page } from '@playwright/test';
import { workbenchSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, post } from './inventory-helpers';
import { countCell, takeFor } from './stocktake-helpers';

const side = (page: Page) => page.locator('aside.ant-layout-sider');
const menu = (page: Page) => side(page).locator('.ant-menu');
const toggle = (page: Page) => side(page).locator('.sidebar-collapse-control');
const groupTitle = (page: Page, name: string) => side(page).getByRole('menuitem', { name, exact: true });
const groupTitles = ['总览', '出入库作业', '库存', '费用管理', '报表分析', '资料与配置', '系统管理'];
const itemHrefs = [
  '/',
  '/dashboard',
  '/inbound',
  '/outbound',
  '/stock',
  '/stock/query',
  '/stock/as-of',
  '/stocktakes',
  '/cycle-counts',
  '/exceptions',
  '/billing/settlement',
  '/billing/fees',
  '/billing/invoices',
  '/billing/settings',
  '/reports/details',
  '/reports/stock-summary',
  '/reports/stock-ledger',
  '/reports/aging',
  '/reports/turnover',
  '/reports/count-variance',
  '/statements',
  '/master-data',
  '/configuration',
  '/catalog',
  '/print-config',
  '/audit',
  '/system/accounts',
  '/maintenance',
];
const itemIconClasses = [
  'anticon-appstore',
  'anticon-bar-chart',
  'anticon-import',
  'anticon-export',
  'anticon-database',
  'anticon-search',
  'anticon-calendar',
  'anticon-audit',
  'anticon-schedule',
  'anticon-warning',
  'anticon-calculator',
  'anticon-account-book',
  'anticon-file-done',
  'anticon-setting',
  'anticon-profile',
  'anticon-bar-chart',
  'anticon-swap',
  'anticon-history',
  'anticon-dashboard',
  'anticon-diff',
  'anticon-file-text',
  'anticon-appstore',
  'anticon-setting',
  'anticon-barcode',
  'anticon-printer',
  'anticon-audit',
  'anticon-user',
  'anticon-tool',
] as const;

async function openGroups(page: Page): Promise<string[]> {
  return side(page)
    .locator('.ant-menu-submenu-open > .ant-menu-submenu-title .sidebar-group-title')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim() ?? ''));
}

async function expandRemainingGroups(page: Page, current = '出入库作业') {
  for (const name of groupTitles) if (name !== current) await groupTitle(page, name).click();
}

async function ensureGroupOpen(page: Page, name: string) {
  if (!(await openGroups(page)).includes(name)) await groupTitle(page, name).click();
}

test('侧栏七组顺序、组内项顺序、默认只展开当前组且组标题不可跳转', async ({ page }) => {
  await page.goto('/inbound');
  await expect(side(page).locator('.sidebar-group-title')).toHaveText(groupTitles);
  await expect(side(page).locator('.ant-menu-submenu-open')).toHaveCount(1);
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业']);
  await expect(menu(page).getByRole('link', { name: '出入库明细', exact: true })).toHaveCount(0);

  // 组标题只切换展开，不跳转；再次点击恢复展开。
  const url = page.url();
  await groupTitle(page, '报表分析').click();
  await expect(page).toHaveURL(url);
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业', '报表分析']);
  await groupTitle(page, '报表分析').click();
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业']);

  await expandRemainingGroups(page);
  expect(
    await menu(page)
      .locator('a')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href'))),
  ).toEqual(itemHrefs);
  // P22/B9/计费：28 项各有语义图标（装饰性 aria-hidden），分组标题保持纯文字，文字不被图标挤压截断。
  const links = menu(page).locator('a');
  for (const [index, iconClass] of itemIconClasses.entries()) {
    const link = links.nth(index);
    await expect(link.locator('.sidebar-item-icon')).toHaveCount(1);
    await expect(link.locator('.sidebar-item-icon')).toHaveAttribute('aria-hidden', 'true');
    await expect(link.locator('.sidebar-item-icon svg')).toHaveCount(1);
    await expect(link.locator(`.sidebar-item-icon .${iconClass}`)).toHaveCount(1);
  }
  // 图标 16px 级（token），默认次级色、当前项主色；与文字间距统一为既有 gap。
  await expect(links.first().locator('.sidebar-item-icon')).toHaveCSS('font-size', '16px');
  await expect(links.first().locator('.sidebar-item-icon')).toHaveCSS('color', 'rgb(82, 97, 109)');
  await expect(menu(page).locator('.ant-menu-item-selected .sidebar-item-icon')).toHaveCSS(
    'color',
    'rgb(49, 90, 120)',
  );
  const firstIconBox = (await links.first().locator('.sidebar-item-icon').boundingBox())!;
  const firstTextBox = (await links.first().locator('.ant-pro-base-menu-inline-item-text').boundingBox())!;
  expect(firstTextBox.x - (firstIconBox.x + firstIconBox.width)).toBeCloseTo(8, 0);
  // 装饰图标不进入可访问名：链接名仍是中文文本，不含图标名。
  await expect(menu(page).getByRole('link', { name: '工作台', exact: true })).toHaveCount(1);
  await expect(menu(page).getByRole('link', { name: /appstore|bar-chart|import/ })).toHaveCount(0);
  await expect(side(page).locator('.sidebar-group-title .sidebar-item-icon')).toHaveCount(0);
  await expect(
    side(page).locator('.sidebar-group-title .ant-pro-base-menu-inline-item-icon').first(),
  ).toHaveCSS('display', 'none');
  expect(
    await menu(page)
      .locator('.ant-pro-base-menu-inline-item-text')
      .evaluateAll((nodes) =>
        nodes
          .filter((node) => node.scrollWidth > node.clientWidth + 1)
          .map((node) => node.textContent?.trim() ?? ''),
      ),
  ).toEqual([]);
  // 用户手动展开的组按登录身份持久化。
  await page.reload();
  await expect.poll(() => openGroups(page)).toEqual(groupTitles);
  await expect(menu(page).locator('a:visible')).toHaveCount(28);
});

test('路由切换自动展开当前组，保留手动展开组', async ({ page }) => {
  await page.goto('/inbound');
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业']);
  await groupTitle(page, '报表分析').click();
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业', '报表分析']);
  await page.goto('/audit');
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业', '报表分析', '系统管理']);
  await expect(menu(page).getByRole('link', { name: '操作记录', exact: true })).toBeVisible();
});

test('64px 折叠只显示七组图标，hover 浮层保留选项', async ({ page }) => {
  await page.goto('/inbound');
  await ensureGroupOpen(page, '库存');
  await toggle(page).click();
  await expect(side(page)).toHaveCSS('width', '64px');
  await expect(side(page).locator('.ant-menu-submenu-title')).toHaveCount(7);
  await expect(side(page).locator('.ant-pro-base-menu-vertical-item-icon svg')).toHaveCount(7);
  await expect(menu(page).locator('a:visible')).toHaveCount(0);
  await groupTitle(page, '库存').hover();
  const popup = page
    .locator('.ant-menu-submenu-popup:visible')
    .filter({ has: page.locator('.sidebar-popup-title', { hasText: '库存' }) });
  await expect(popup).toBeVisible();
  await expect(popup.locator('.sidebar-popup-title')).toHaveText('库存');
  await expect(popup.getByRole('link', { name: '库存查询', exact: true })).toBeVisible();

  await toggle(page).click();
  await expect(side(page)).toHaveCSS('width', '208px');
  await expect(groupTitle(page, '库存')).toBeVisible();
});

test('折叠 64px 再展开并刷新，展开组记忆保持', async ({ page }) => {
  await page.goto('/inbound');
  await groupTitle(page, '报表分析').click();
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业', '报表分析']);
  await toggle(page).click();
  await expect(side(page)).toHaveCSS('width', '64px');
  await toggle(page).click();
  await expect(side(page)).toHaveCSS('width', '208px');
  await page.reload();
  await expect.poll(() => openGroups(page)).toEqual(['出入库作业', '报表分析']);
  await expect(menu(page).locator('a:visible')).toHaveCount(9);
});

test('消息中心不在侧栏，页头铃铛是唯一入口', async ({ page }) => {
  await page.goto('/inbound');
  await expect(side(page).getByRole('link', { name: '消息中心' })).toHaveCount(0);
  await expect(page.getByTestId('active-stocktakes')).toHaveCount(0);

  await page
    .locator('.ant-pro-layout-header')
    .getByRole('link', { name: /消息中心/ })
    .click();
  await expect(page).toHaveURL('/messages');
  await expect(page.getByTestId('header-unread-badge')).toBeVisible();
});

test('库存盘点角标：进行中为 0 时隐藏，>0 时显示数量', async ({ page }) => {
  const db = e2eDatabase();
  let take: Awaited<ReturnType<typeof takeFor>> | undefined;
  try {
    const dashboard = workbenchSchema.parse((await (await page.request.get('/api/v1/web/dashboard')).json()).data);
    const baseline = dashboard.pending.data?.stocktake.count.value ?? 0;
    const accountTrigger = page.locator('.ant-pro-layout-header').locator('button[aria-haspopup="menu"]');

    await page.goto('/inbound');
    // 登录态（SidebarMenuHost 的打开组记忆按登录身份生效）就绪后再操作分组，避免身份切换重挂载。
    await expect(accountTrigger).toContainText('owner');
    await ensureGroupOpen(page, '库存');
    if (baseline === 0) await expect(page.getByTestId('stocktake-menu-badge')).toHaveCount(0);
    else await expect(page.getByTestId('stocktake-menu-badge')).toHaveText(String(baseline));

    const cell = await countCell(db);
    take = await takeFor(page, cell.warehouseCode);
    await page.reload();
    await expect(accountTrigger).toContainText('owner');
    await ensureGroupOpen(page, '库存');
    await expect(page.getByTestId('stocktake-menu-badge')).toHaveText(String(baseline + 1));
    const stocktakesLink = menu(page).locator('a[href="/stocktakes"]');
    await expect(stocktakesLink.locator('.sidebar-item-icon')).toBeVisible();
    const expandedBadgeBox = (await page.getByTestId('stocktake-menu-badge').boundingBox())!;
    const stocktakesItemBox = (await stocktakesLink.locator('xpath=ancestor::li[1]').boundingBox())!;
    expect(expandedBadgeBox.x + expandedBadgeBox.width).toBeLessThanOrEqual(
      stocktakesItemBox.x + stocktakesItemBox.width + 1,
    );

    // 64px 折叠态：badge 在分组浮层中完整可读，不被裁切。
    await page.setViewportSize({ width: 1440, height: 960 });
    await toggle(page).click();
    await expect(side(page)).toHaveCSS('width', '64px');
    await groupTitle(page, '库存').hover();
    const popup = page
      .locator('.ant-menu-submenu-popup:visible')
      .filter({ has: page.locator('.sidebar-popup-title', { hasText: '库存' }) });
    const badge = popup.getByTestId('stocktake-menu-badge');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText(String(baseline + 1));
    await expect
      .poll(async () => (await badge.boundingBox())!.width)
      .toBeGreaterThanOrEqual(15);
    const badgeBox = (await badge.boundingBox())!;
    const popupBox = (await popup.locator('.ant-menu').boundingBox())!;
    expect(badgeBox.x).toBeGreaterThanOrEqual(popupBox.x);
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(popupBox.x + popupBox.width);
    await page.screenshot({
      path: '.local/evidence/sidebar-ia/sidebar-ia-collapsed-badge-1440.png',
      animations: 'disabled',
    });
    await toggle(page).click();
    await expect(side(page)).toHaveCSS('width', '208px');

    const voided = await post(page, `/stocktakes/${take.id}/void`, {
      expectedRevision: take.revision,
      reason: 'E2E 侧栏角标用例收尾',
    });
    expect(voided.status()).toBe(200);
    await page.reload();
    await ensureGroupOpen(page, '库存');
    if (baseline === 0) await expect(page.getByTestId('stocktake-menu-badge')).toHaveCount(0);
    else await expect(page.getByTestId('stocktake-menu-badge')).toHaveText(String(baseline));
  } finally {
    await db.close();
  }
});

test('1440 与 1280 侧栏无溢出、遮挡、错位', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/inbound');
  const hint = page.getByTestId('sidebar-scroll-hint');
  // 仅当前组展开时菜单不溢出，不显示滚动提示。
  await expect(hint).toHaveCount(0);
  await expandRemainingGroups(page);
  await expect(side(page).locator('.sidebar-group-title')).toHaveCount(7);
  await expect(side(page).locator('.ant-menu-submenu-open')).toHaveCount(7);
  await expect(menu(page).locator('a .sidebar-item-icon')).toHaveCount(28);
  await expect(hint).toBeVisible();
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (width === 1280) {
      // R2-W1A-narrow / F23：≤1280 默认折叠（不写偏好）；本用例继续覆盖 208 展开态的 7 组/28 项与内部滚动，
      // 故显式展开后再执行原有全部断言。
      await expect(side(page)).toHaveCSS('width', '64px');
      await toggle(page).click();
      await expect(side(page)).toHaveCSS('width', '208px');
    }
    const sider = (await side(page).boundingBox())!;
    expect(Math.round(sider.width)).toBe(208);
    for (const box of await menu(page)
      .locator('a, .sidebar-group-title')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()))) {
      expect(box.x).toBeGreaterThanOrEqual(sider.x - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(sider.x + sider.width + 1);
    }
    // 28 项在 1280×800 需要内部滚动；滚到底后最后一组位于折叠控制之上，不互相遮挡。
    const scroller = side(page).locator('.ant-pro-sider-menu');
    // 真实滚动容器是 .ant-pro-sider-menu 的父级 div（ProLayout 未给该包装类名）。
    const scrollRegion = side(page).locator('.ant-pro-sider-menu').locator('..');
    await expect
      .poll(() => scrollRegion.evaluate((element) => element.scrollHeight > element.clientHeight + 1))
      .toBe(true);
    // 真实滚动容器（.ant-pro-sider-menu 的父 div）隐藏原生条，由共享 overlay 绘制 4px/token 细条；
    // 七组展开时 1440/1280 均溢出。先把指针移出侧栏，测量 Always/When scrolling 静置态。
    await page.mouse.move(0, 0);
    await expect
      .poll(() =>
        scrollRegion.evaluate((element) => {
          const id = (element as HTMLElement).dataset.wmsScrollbarId ?? '';
          return [...document.querySelectorAll<HTMLElement>(`.wms-scrollbar[data-wms-scrollbar-for="${id}"]`)]
            .filter((bar) => bar.dataset.active === 'true').length;
        }),
      )
      .toBe(1);
    // R1-08：When scrolling（headless probeWidth=0）在最后一次交互后需等 800ms 隐藏延时 + 200ms 淡出结束；
    // 先按系统模式条件轮询 data-visible 与 opacity 收敛，再取静置态量测（不固定 sleep）。
    const expectedVisible = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden';
      document.body.appendChild(probe);
      const probeWidth = probe.offsetWidth - probe.clientWidth;
      probe.remove();
      return probeWidth > 0 ? 'true' : 'false';
    });
    await expect
      .poll(() =>
        scrollRegion.evaluate((element, expected) => {
          const id = (element as HTMLElement).dataset.wmsScrollbarId ?? '';
          const bar = [...document.querySelectorAll<HTMLElement>(`.wms-scrollbar[data-wms-scrollbar-for="${id}"]`)]
            .find((item) => item.dataset.active === 'true');
          if (!bar) return false;
          const opacity = getComputedStyle(bar).opacity;
          return bar.dataset.visible === expected && opacity === (expected === 'true' ? '1' : '0');
        }, expectedVisible),
      )
      .toBe(true);
    const sidebarScrollbar = await scrollRegion.evaluate((element) => {
      const style = getComputedStyle(element);
      const id = (element as HTMLElement).dataset.wmsScrollbarId ?? '';
      const bar = [...document.querySelectorAll<HTMLElement>(`.wms-scrollbar[data-wms-scrollbar-for="${id}"]`)]
        .find((item) => item.dataset.active === 'true')!;
      const thumb = bar.querySelector<HTMLElement>('.wms-scrollbar__thumb')!;
      const track = bar.querySelector<HTMLElement>('.wms-scrollbar__track')!;
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden';
      document.body.appendChild(probe);
      const probeWidth = probe.offsetWidth - probe.clientWidth;
      probe.remove();
      const thumbRect = thumb.getBoundingClientRect();
      const trackRect = track.getBoundingClientRect();
      return {
        scrollbarWidth: style.scrollbarWidth,
        paddingRight: style.paddingRight,
        vbar: element.offsetWidth - element.clientWidth,
        mode: bar.dataset.mode,
        visible: bar.dataset.visible,
        ariaHidden: bar.getAttribute('aria-hidden'),
        tabIndex: bar.tabIndex,
        thumbWidth: thumbRect.width,
        thumbHeight: thumbRect.height,
        trackHeight: trackRect.height,
        thumb: getComputedStyle(thumb).backgroundColor,
        track: getComputedStyle(track).backgroundColor,
        thumbRadius: getComputedStyle(thumb).borderRadius,
        probeWidth,
      };
    });
    expect(sidebarScrollbar.scrollbarWidth).toBe('none');
    expect(sidebarScrollbar.vbar).toBe(0);
    expect(sidebarScrollbar.paddingRight).toBe('16px');
    expect(sidebarScrollbar.ariaHidden).toBe('true');
    expect(sidebarScrollbar.tabIndex).toBe(-1);
    expect(sidebarScrollbar.thumbWidth).toBe(4);
    expect(sidebarScrollbar.thumbHeight).toBeGreaterThanOrEqual(32);
    expect(sidebarScrollbar.thumbHeight).toBeLessThanOrEqual(sidebarScrollbar.trackHeight * 0.4 + 1);
    expect(sidebarScrollbar.thumbRadius).toBe('8px');
    expect(sidebarScrollbar.thumb).toContain(sidebarScrollbar.probeWidth > 0 ? '/ 0.4)' : '/ 0.3)');
    expect(sidebarScrollbar.track).toContain('/ 0)');
    expect(sidebarScrollbar.mode).toBe(sidebarScrollbar.probeWidth > 0 ? 'always' : 'scroll');
    if (sidebarScrollbar.probeWidth > 0) expect(sidebarScrollbar.visible).toBe('true');
    else expect(sidebarScrollbar.visible).toBe('false');
    console.log(`SCROLLBAR_SIDEBAR ${JSON.stringify({ width, height, ...sidebarScrollbar })}`);
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText('滚动查看');
    await expect(hint.locator('.anticon-column-height')).toHaveCount(1);
    await expect(hint).toHaveAttribute('aria-hidden', 'true');
    await expect(hint).toHaveCSS('pointer-events', 'none');
    // 滚动提示位于固定 footer、菜单滚动区下方，不遮挡菜单项，也不越出侧栏。
    const footerBox = (await side(page).locator('.ant-pro-sider-footer').boundingBox())!;
    const scrollBox = (await scrollRegion.boundingBox())!;
    const hintBox = (await hint.boundingBox())!;
    expect(hintBox.y).toBeGreaterThanOrEqual(footerBox.y - 1);
    expect(hintBox.y).toBeGreaterThanOrEqual(scrollBox.y + scrollBox.height - 1);
    expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(sider.x + sider.width + 1);
    // Let the submenu expand motion settle before measuring/scrolling the final layout.
    await page.waitForTimeout(350);
    await scroller.evaluate((element) => {
      const parent = element.parentElement!;
      parent.scrollTop = parent.scrollHeight;
    });
    await page.waitForTimeout(50);
    // 滚到末端后轻量提示消失（滚动条仍可见）；滚回顶部后恢复。
    await expect(hint).toHaveCount(0);
    const groups = await page.evaluate(() => {
      const root = document.querySelector('aside.ant-layout-sider .ant-menu-root')!;
      return [...root.children]
        .filter((node) => node.classList.contains('ant-menu-submenu'))
        .map((group) => {
          const title = group.querySelector(':scope > .ant-menu-submenu-title')!.getBoundingClientRect();
          const items = [...group.querySelectorAll(':scope > ul > .ant-menu-item')].map((item) =>
            item.getBoundingClientRect(),
          );
          return {
            titleTop: title.top,
            titleBottom: title.bottom,
            firstTop: items[0].top,
            lastBottom: items[items.length - 1].bottom,
          };
        });
    });
    expect(groups).toHaveLength(7);
    for (const [index, group] of groups.entries()) {
      expect(group.firstTop - group.titleBottom).toBeCloseTo(4, 0);
      if (index > 0) expect(group.titleTop - groups[index - 1].lastBottom).toBeCloseTo(8, 0);
    }
    // 折叠控制固定在 footer，不随菜单滚动，也不与最后一项重叠。
    const footerTop = (await side(page).locator('.ant-pro-sider-footer').boundingBox())!.y;
    expect(groups[6].lastBottom).toBeLessThanOrEqual(footerTop + 1);
    await expect(toggle(page)).toBeVisible();
    await scroller.evaluate((element) => {
      const parent = element.parentElement!;
      parent.scrollTop = 0;
    });
    await expect(hint).toBeVisible();
    await page.screenshot({ path: `.local/evidence/sidebar-ia/sidebar-ia-${width}.png`, animations: 'disabled' });
  }
});

test('P22 滚动提示只在菜单实际溢出时出现', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/inbound');
  const hint = page.getByTestId('sidebar-scroll-hint');
  const scrollRegion = side(page).locator('.ant-pro-sider-menu').locator('..');
  await expect(hint).toHaveCount(0);
  await expandRemainingGroups(page);
  await expect(hint).toBeVisible();
  await expect
    .poll(() => scrollRegion.evaluate((element) => element.scrollHeight > element.clientHeight + 1))
    .toBe(true);
  // 五组依次展开的动画尚未结束时 scrollHeight 仍在增长（实测 920→941→970）；等高度稳定后再滚到底。
  // 否则滚动是在旧高度上完成的，动画结束后又不在底部，提示会按设计继续显示。
  let previousHeight = -1;
  await expect
    .poll(async () => {
      const height = await scrollRegion.evaluate((element) => element.scrollHeight);
      const stable = height === previousHeight;
      previousHeight = height;
      return stable;
    })
    .toBe(true);
  // 滚动到末端提示消失，回顶后恢复。
  await scrollRegion.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(hint).toHaveCount(0);
  await scrollRegion.evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect(hint).toBeVisible();
  // 计费新增「费用管理」后共 28 项：同时收起「报表分析」（7 项）与「费用管理」（4 项），菜单不再溢出，提示随高度变化隐藏；折叠按钮仍固定在 footer。
  await groupTitle(page, '报表分析').click();
  await groupTitle(page, '费用管理').click();
  await expect
    .poll(() => scrollRegion.evaluate((element) => element.scrollHeight <= element.clientHeight + 1))
    .toBe(true);
  await expect(hint).toHaveCount(0);
  await expect(toggle(page)).toBeVisible();
  // 再次展开两组后重新出现，且不造成页面横向滚动。
  await groupTitle(page, '报表分析').click();
  await groupTitle(page, '费用管理').click();
  await expect(hint).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
