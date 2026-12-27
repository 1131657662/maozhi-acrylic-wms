import { expect } from '@playwright/test';
import { signInIdentity, test } from './identity-fixture';

test('账号菜单键盘、退出确认与同页锚点焦点', async ({ page, identityUser }) => {
  await signInIdentity(page, identityUser);
  await page.goto('/me');
  await expect(page.getByRole('heading', { name: '个人中心', exact: true })).toBeVisible();
  // P22：折叠/展开行为与未溢出时的滚动提示保持；顶栏账号入口不受侧栏图标影响。
  const side = page.locator('aside.ant-layout-sider');
  const collapse = side.locator('.sidebar-collapse-control');
  await expect(page.getByTestId('sidebar-scroll-hint')).toHaveCount(0);
  await collapse.click();
  await expect(side).toHaveCSS('width', '64px');
  await expect(side.locator('.ant-pro-base-menu-vertical-item-icon svg')).toHaveCount(7);
  await expect(side.locator('.ant-menu a:visible')).toHaveCount(0);
  await collapse.click();
  await expect(side).toHaveCSS('width', '208px');
  const header = page.locator('.ant-pro-layout-header');
  const trigger = header.getByRole('button', { name: identityUser });
  await trigger.press('Enter');
  const items = page.locator('.ant-dropdown').getByRole('menuitem');
  // 退出项先经键盘从触发器进入菜单并逐项定位：运行到 /messages 阶段时，直接鼠标点击浮层项
  // 会让 Playwright 先把浮层项滚入视口，antd Dropdown 随之重锚定而丢掉该次点击（FL-04）。
  // 也不能用 Enter 激活退出项：rc-menu 同步打开确认弹窗后，同一次 Enter 的默认行为会点击
  // 弹窗刚自动聚焦的按钮把弹窗立即关掉。先由菜单键盘焦点把目标项稳定滚入视口并断言聚焦，
  // 再对该已聚焦项做真实点击；下方原有的 Escape / ArrowDown / Enter 键盘导航断言全部保留。
  const openLogoutConfirm = async () => {
    await trigger.focus();
    await trigger.press('ArrowDown');
    await expect(items).toHaveText(['个人信息', '修改密码', '登录设备', '退出登录']);
    await expect(items.first()).toBeFocused();
    for (let index = 1; index < 4; index += 1) {
      await page.keyboard.press('ArrowDown');
      await expect(items.nth(index)).toBeFocused();
    }
    await items.nth(3).click();
    await expect(items).toHaveCount(0);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /取\s*消/ })).toBeVisible();
  };
  await expect(items).toHaveText(['个人信息', '修改密码', '登录设备', '退出登录']);
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.press('ArrowDown');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/me#password');
  await expect(page.getByLabel('原密码', { exact: true })).toBeFocused();
  await page.keyboard.type('abc');
  await expect(page.getByLabel('原密码', { exact: true })).toHaveValue('abc');
  await trigger.click();
  await items.getByText('登录设备').click();
  await expect(page).toHaveURL('/me#sessions');
  await expect(page.locator('#sessions h2')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#sessions button').first()).toBeFocused();
  await trigger.click();
  await items.getByText('个人信息').click();
  await expect(page).toHaveURL('/me');
  await expect(page.getByLabel('显示名', { exact: true })).toBeFocused();
  await header.getByRole('link', { name: /消息中心/ }).click();
  await expect(page).toHaveURL('/messages');
  const unread = (await (await page.request.get('/api/v1/messages/unread-count')).json()).data.unreadCount as number;
  await expect(page.getByTestId('header-unread-badge')).toHaveAttribute('aria-label', `未读 ${unread} 条`);
  await expect(page.getByTestId('message-unread-badge')).toHaveCount(0);
  await openLogoutConfirm();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /取\s*消/ })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL('/messages');
  await expect(trigger).toBeVisible();
  await openLogoutConfirm();
  await page.getByRole('dialog').getByRole('button', { name: '退出登录' }).click();
  await expect(page).toHaveURL(/\/user\/login/);
});
