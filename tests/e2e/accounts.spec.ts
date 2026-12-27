import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { ACCOUNT_TEXT } from '@wms/contracts';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { e2eDatabase, inventoryCell, receipt, screenshotWidths } from './inventory-helpers';
import { signInAs } from './session';
import { test } from './list-test';

/**
 * 基础多用户（041）Web 验收：管理员账号页签 + 仓管员只保留作业入口。
 * 账号命令的边界（最后一个管理员、停用自己、会话失效）由 API 测试覆盖；这里验页面入口与中文提示。
 */
const operatorPassword = 'Operator-password-123';
const resetPassword = 'Operator-reset-456';
const newUsername = () => `e2e-op-${randomUUID().slice(0, 8)}`;

const side = (page: import('@playwright/test').Page) => page.locator('aside.ant-layout-sider');

/** Cold start may still be compiling the shell; wait for the ProLayout shell like system-p12 open(). */
async function open(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  await expect(side(page)).toBeVisible({ timeout: 120000 });
}

async function browserSignIn(page: import('@playwright/test').Page, username: string, password: string) {
  await page.context().clearCookies();
  await signInAs(page, username, password);
}

test('账号页签：新建仓管员、停用/启用、重置密码与调整角色，1440/1280 无整页横滚', async ({ page }) => {
  await open(page, '/system/accounts');
  const table = page.getByTestId('account-table');
  await expect(table).toBeVisible();
  // 迁移 041 回填：既有账号 owner 仍是管理员。
  await expect(table.getByRole('row').filter({ hasText: 'owner' }).first()).toContainText('管理员');

  const username = newUsername();
  await page.getByRole('button', { name: '新建账号', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('新建账号');
  await drawer.getByLabel('用户名', { exact: true }).fill(username);
  await drawer.getByLabel('姓名', { exact: true }).fill('合成仓管员');
  await drawer.getByLabel('初始密码', { exact: true }).fill(operatorPassword);
  await drawer.getByLabel('确认密码', { exact: true }).fill(operatorPassword);
  // 默认角色 = 仓管员（不用管理员身份创建仓管员时额外选择）。
  await expect(drawer.getByText('仓管员', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: '创建账号', exact: true }).click();
  await expect(page.getByText(`已创建账号 ${username}`)).toBeVisible();
  const row = table.getByRole('row').filter({ hasText: username });
  await expect(row).toContainText('仓管员');
  await expect(row).toContainText('启用');
  await expect(row).toContainText('从未登录');

  // 重复用户名：中文提示来自契约，不退化成通用「保存冲突」。
  await page.getByRole('button', { name: '新建账号', exact: true }).click();
  await page.getByLabel('用户名', { exact: true }).fill(username);
  await page.getByLabel('初始密码', { exact: true }).fill(operatorPassword);
  await page.getByLabel('确认密码', { exact: true }).fill(operatorPassword);
  await page.getByRole('button', { name: '创建账号', exact: true }).click();
  await expect(page.getByTestId('account-create-error')).toContainText(ACCOUNT_TEXT.exists);
  await page.getByRole('button', { name: /取\s*消/ }).click();
  // OVR-5（P0-6）：Drawer 内已有输入时关闭前弹出共享放弃确认；确认放弃后才真正关闭。
  const discard = page.getByRole('dialog').filter({ hasText: '有未保存的修改' });
  await expect(discard).toBeVisible();
  await expect(page.getByRole('dialog', { name: '新建账号' })).toBeVisible();
  await discard.getByRole('button', { name: '放弃修改', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // P22：低频账号安全动作收进行内「更多」，打开后仍能看到原有动作，且没有账号操作记录跳转。
  await expect(row.getByRole('link', { name: /操作记录/ })).toHaveCount(0);
  await row.getByRole('button', { name: '更多', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: '重置密码', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: '解绑微信', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.ant-dropdown').getByRole('menuitem', { name: /操作记录/ })).toHaveCount(0);
  await page.getByRole('menuitem', { name: '停用', exact: true }).click();
  await page.getByRole('button', { name: '确认停用', exact: true }).click();
  await expect(page.getByText(`${username} 已停用，该账号的登录已失效`)).toBeVisible();
  await expect(row).toContainText('停用');

  await row.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('menuitem', { name: '启用', exact: true }).click();
  await expect(page.getByText(`${username} 已启用，请让对方重新登录`)).toBeVisible();
  await expect(row).toContainText('启用');

  await row.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('menuitem', { name: '重置密码', exact: true }).click();
  const modal = page.getByRole('dialog');
  await expect(modal).toContainText('重置后，该账号在网页端、扫码枪与小程序上的登录都会失效');
  await modal.getByLabel('新密码', { exact: true }).fill(resetPassword);
  await modal.getByLabel('确认新密码', { exact: true }).fill(resetPassword);
  await modal.getByRole('button', { name: '确认重置', exact: true }).click();
  await expect(page.getByText(`${username} 的密码已重置，旧登录已失效`)).toBeVisible();

  // 调整角色需要二次确认；成功后列表即时更新为新角色。
  await row.getByRole('button', { name: '调整角色', exact: true }).click();
  const roleModal = page.getByRole('dialog');
  await expect(roleModal).toContainText(`把 ${username} 的角色改为仓管员？`);
  await roleModal.getByRole('radio', { name: '管理员', exact: true }).check();
  await expect(roleModal).toContainText(`把 ${username} 的角色改为管理员？`);
  await roleModal.getByRole('button', { name: '确认调整', exact: true }).click();
  await expect(page.getByText(`${username} 的角色已改为管理员`)).toBeVisible();
  await expect(row).toContainText('管理员');

  await screenshotWidths(page, 'multi-user-accounts');
});

test('仓管员只保留作业入口：系统维护 403 中文说明，撤销/更正/基础资料写/调整库存隐藏，建单与确认照常', async ({
  page,
}) => {
  const username = newUsername();
  const created = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: '合成仓管员', password: operatorPassword, role: 'operator' },
  });
  expect(created.status()).toBe(200);

  await browserSignIn(page, username, operatorPassword);

  // 账号管理：API 403 且是中文业务提示。
  const forbidden = await page.request.get('/api/v1/accounts');
  expect(forbidden.status()).toBe(403);
  expect((await forbidden.json()).message).toBe(ACCOUNT_TEXT.roleDenied);
  const deniedWrite = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username: newUsername(), password: operatorPassword, role: 'operator' },
  });
  expect(deniedWrite.status()).toBe(403);
  expect((await deniedWrite.json()).message).toBe(ACCOUNT_TEXT.roleDenied);

  // 系统维护与账号管理整页仅管理员：显示中文说明，不渲染页签或账号表。
  await open(page, '/maintenance');
  await expect(page.getByText('只有管理员可以进入系统维护', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '账号', exact: true })).toHaveCount(0);
  await screenshotWidths(page, 'multi-user-operator-maintenance');
  // screenshotWidths 会把 viewport 留在 1280（R2 t6 ≤1280 默认折叠侧栏）；恢复桌面宽度后再走侧栏导航。
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/system/accounts');
  await expect(page.getByText('只有管理员可以管理账号', { exact: true })).toBeVisible();
  await expect(page.getByTestId('account-table')).toHaveCount(0);
  await page.goto('/inbound');
  const side = page.locator('aside.ant-layout-sider');
  await side.getByRole('menuitem', { name: '系统管理', exact: true }).click();
  await expect(side.getByRole('link', { name: '操作记录', exact: true })).toBeVisible();
  await expect(side.getByRole('link', { name: '账号管理', exact: true })).toHaveCount(0);
  await expect(side.getByRole('link', { name: '系统维护', exact: true })).toHaveCount(0);

  // 基础资料写入口隐藏，列表仍可查。
  await page.goto('/master-data');
  await expect(page.getByRole('button', { name: '新增商品', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导入商品', exact: true })).toHaveCount(0);
  await expect(page.locator('.ant-table-row').first()).toBeVisible();

  // 手工调整库存隐藏（库存查询保留）。
  await page.goto('/stock/query');
  await expect(page.getByTestId('stock-row-packages').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '调整库存', exact: true })).toHaveCount(0);
  // P25 §3.1.8：调整库存移入行「更多」菜单；仓管员展开菜单仍不得出现该写入口。
  const stockRow = page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first();
  await stockRow.getByTestId('stock-row-more').click();
  await expect(page.getByRole('menuitem', { name: '调整库存', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // 建单与确认入库仍属仓管作业。
  await page.goto('/inbound');
  await expect(page.getByRole('button', { name: '登记入库', exact: true })).toBeVisible();
  const db = e2eDatabase();
  let cell: { productCode: string; warehouseCode: string };
  try {
    cell = await inventoryCell(db);
  } finally {
    await db.close();
  }
  const doc = await receipt(page, cell);
  await page.goto(`/inbound/${doc.id}`);
  await expect(page.getByRole('button', { name: '核对并确认入库' })).toBeVisible();
  await expect(page.getByRole('button', { name: '数量更正', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '核对撤销误确认', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('document-bottom-actions')).toHaveCount(0);
  await page.getByRole('button', { name: '核对并确认入库' }).click();
  await page.getByRole('button', { name: '确认入账', exact: true }).click();
  await expect(page.getByText('已确认入账').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '核对撤销误确认', exact: true })).toHaveCount(0);
  await screenshotWidths(page, 'multi-user-operator-inbound');
});

test('账号列表三态：加载中、错误可重试、空列表中文空态', async ({ page }) => {
  let release!: () => void;
  const loadingGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let mode: 'loading' | 'empty' | 'error' = 'loading';
  await page.route('**/api/v1/accounts', async (route) => {
    if (mode === 'loading') {
      await loadingGate;
      await route.fulfill({ json: { code: 'OK', message: '成功', data: [], traceId: 'e2e-accounts-loading' } });
      return;
    }
    if (mode === 'error') {
      await route.fulfill({
        status: 500,
        json: { code: 'INTERNAL_ERROR', message: '账号列表暂时不可用', data: null, traceId: 'e2e-accounts-error' },
      });
      return;
    }
    await route.fulfill({ json: { code: 'OK', message: '成功', data: [], traceId: 'e2e-accounts-empty' } });
  });
  try {
    await page.goto('/system/accounts');
    // P22 F-02：加载中只显示读取提示，不显示空列表文案，也不出现错误提示。
    await expect(page.getByTestId('account-count')).toContainText('正在读取账号');
    await expect(page.getByTestId('account-count')).toHaveAttribute('data-state', 'loading');
    await expect(page.getByTestId('account-table')).toBeVisible();
    await expect(page.getByText('暂无账号', { exact: true })).toHaveCount(0);
    await expect(page.getByText('暂时无法读取', { exact: true })).toHaveCount(0);

    mode = 'empty';
    release();
    await expect(page.getByTestId('account-count')).toContainText('共 0 个账号');
    await expect(page.getByTestId('account-count')).toHaveAttribute('data-state', 'empty');
    await expect(page.getByText('暂无账号', { exact: true }).first()).toBeVisible();

    mode = 'error';
    await page.getByRole('button', { name: /刷\s*新/ }).click();
    // R1/F25：读请求 500 是读取失败（不触及写结果三分），不再显示旧的按状态兜底句。
    await expect(page.getByText('暂时无法读取', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '重试', exact: true })).toBeVisible();
    // 请求失败与加载中、空列表互斥：不再显示「正在读取账号」，表格与空态撤下，仅保留可重试错误。
    await expect(page.getByTestId('account-count')).toContainText('账号列表读取失败');
    await expect(page.getByTestId('account-count')).toHaveAttribute('data-state', 'error');
    await expect(page.getByTestId('account-count')).not.toContainText('正在读取账号');
    await expect(page.getByTestId('account-table')).toHaveCount(0);
    await expect(page.getByText('暂无账号', { exact: true })).toHaveCount(0);
    mode = 'empty';
    await page.getByRole('button', { name: '重试', exact: true }).click();
    await expect(page.getByTestId('account-count')).toContainText('共 0 个账号');
    await expect(page.getByText('暂无账号', { exact: true }).first()).toBeVisible();
  } finally {
    if (!page.isClosed()) await page.unroute('**/api/v1/accounts');
  }
});
