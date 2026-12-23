import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { periodOf, shanghaiToday, shiftPeriod } from '@wms/contracts';
import { E2E_API_ORIGIN, E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';

/**
 * O4 核心（OVR-5 / OVR-6）真实浏览器验证：
 * - statements 生成月单 / 更正版：空表单直接关；有输入 Esc/取消/关闭先确认；「继续编辑」保留输入；「放弃修改」才关闭并回焦；
 *   验证 scripts 内 Dropdown→HintTooltip(Button) 重构后菜单与焦点回归不破坏。
 * - accounts 新建账号 Drawer（仍为 Drawer）与重置密码：有输入才确认；取消保留；密码/输入不写 localStorage。
 * - accounting-periods 重开：原因/勾选算输入；空表单直接关；「继续编辑」保留原因与勾选；「放弃修改」后期间仍已关账。
 */

const side = (page: Page) => page.locator('aside.ant-layout-sider');
const dirtyConfirm = (page: Page) => page.getByRole('dialog').filter({ hasText: '有未保存的修改' });

async function expectConfirmAndKeep(page: Page) {
  const confirm = dirtyConfirm(page);
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('关闭后已填写的内容不会保存。');
  await expect(confirm.getByRole('button', { name: /放弃修改/ })).toBeVisible();
  await confirm.getByRole('button', { name: /继续编辑/ }).click();
  await expect(confirm).toHaveCount(0);
}

test('O4 statements：生成月单与更正版有输入才确认放弃，继续编辑保留输入，空表单直接关', async ({ page }) => {
  test.setTimeout(180000);
  // 生成一个近 9 个月的月单（可能为 0 行）用于打开详情页的更正入口。
  const period = shiftPeriod(periodOf(shanghaiToday()), -9);
  const generated = await page.request.post(`${E2E_API_ORIGIN}/api/v1/statements/generate`, {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
    data: { period, ownerCode: 'DEMO-SUPPLIER', mode: 'original' },
  });
  expect(generated.status(), await generated.text()).toBe(200);
  const statement = (await generated.json()).data.items[0] as { statementId: string; statementNo: string };

  // 1) 生成月单：无数据月份也可打开生成弹窗；未修改任何条件时 Esc/取消直接关闭。
  await page.goto(`/statements?period=${shiftPeriod(period, -4)}`);
  await expect(side(page)).toBeVisible({ timeout: 120000 });
  const trigger = page
    .getByTestId('statement-generate-entry')
    .or(page.getByTestId('statement-empty-generate'))
    .first();
  await expect(trigger).toBeVisible({ timeout: 60000 });
  await trigger.click();
  let modal = page.getByRole('dialog').filter({ hasText: '生成月单' });
  const batch = modal.getByRole('checkbox', { name: /为本月有收发数据的启用货主批量生成/ });
  await expect(modal).toBeVisible();
  await expect(batch).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // 只改条件（勾选批量）→ Esc 先确认；继续编辑保留勾选。
  await trigger.click();
  modal = page.getByRole('dialog').filter({ hasText: '生成月单' });
  await expect(batch).toBeVisible();
  await batch.check();
  await expect(batch).toBeChecked();
  await page.keyboard.press('Escape');
  await expectConfirmAndKeep(page);
  await expect(modal).toBeVisible();
  await expect(batch).toBeChecked();
  // 取消按钮同样走确认，取消（继续编辑）时弹窗与输入仍在。
  await modal.getByRole('button', { name: /^取\s*消$/ }).click();
  await expectConfirmAndKeep(page);
  await expect(modal).toBeVisible();
  await expect(batch).toBeChecked();
  // 改回初始条件：没有未保存内容，取消直接关闭不打扰。
  await batch.uncheck();
  await expect(batch).not.toBeChecked();
  await modal.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // 有输入 → 取消 → 放弃修改 → 关闭并回焦触发按钮。
  await trigger.click();
  modal = page.getByRole('dialog').filter({ hasText: '生成月单' });
  await expect(batch).toBeVisible();
  await batch.check();
  await modal.getByRole('button', { name: /^取\s*消$/ }).click();
  const confirm = dirtyConfirm(page);
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: /放弃修改/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // 2) 更正版：从详情页「更多」下拉进入（Dropdown 结构重构后的真实点击回归）。
  await page.goto(`/statements/${statement.statementId}`);
  const more = page.getByTestId('statement-more-actions');
  await expect(more).toBeVisible({ timeout: 60000 });
  await more.click();
  const correctionAction = page.getByRole('menuitem', { name: '生成更正版', exact: true });
  await expect(correctionAction).toBeVisible();
  await correctionAction.click();
  let correction = page.getByRole('dialog').filter({ hasText: `生成更正版 · ${statement.statementNo}` });
  await expect(correction).toBeVisible();
  const reason = correction.getByLabel('更正原因', { exact: true });
  // 空原因取消直接关并回焦。
  await correction.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(more).toBeFocused();

  await more.click();
  await page.getByRole('menuitem', { name: '生成更正版', exact: true }).click();
  correction = page.getByRole('dialog').filter({ hasText: `生成更正版 · ${statement.statementNo}` });
  await expect(reason).toBeVisible();
  // rc-trigger 下拉关闭动画结束前仍占用全局 Esc 栈顶；等菜单浮层退场后再验 Esc。
  await page.waitForTimeout(1000);
  await reason.fill('O4：更正原因草稿不保存');
  await page.keyboard.press('Escape');
  await expectConfirmAndKeep(page);
  await expect(correction).toBeVisible();
  await expect(reason).toHaveValue('O4：更正原因草稿不保存');
  // 右上角关闭（X）同样确认；继续编辑保留；再点取消 → 放弃修改 → 都关闭并回焦更多按钮。
  await correction.locator('.ant-modal-close').click();
  await expectConfirmAndKeep(page);
  await expect(reason).toHaveValue('O4：更正原因草稿不保存');
  await correction.getByRole('button', { name: /^取\s*消$/ }).click();
  const discard = dirtyConfirm(page);
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: /放弃修改/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(more).toBeFocused();
  // 没有发生更正提交：详情仍是最初生成的版本 1。
  const detail = await page.request.get(`${E2E_API_ORIGIN}/api/v1/statements/${statement.statementId}`);
  expect(detail.status()).toBe(200);
  expect((await detail.json()).data.version).toBe(1);
});

test('O4 accounts：新建账号 Drawer 与重置密码有输入才确认，继续编辑保留且密码不落盘', async ({ page }) => {
  test.setTimeout(180000);
  const username = `o4-op-${randomUUID().slice(0, 8)}`;
  const initialPassword = 'O4-Initial-123456';
  const created = await page.request.post(`${E2E_API_ORIGIN}/api/v1/accounts`, {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: 'O4 验证账号', password: initialPassword, role: 'operator' },
  });
  expect(created.status(), await created.text()).toBe(200);

  await page.goto('/system/accounts');
  await expect(side(page)).toBeVisible({ timeout: 120000 });
  const table = page.getByTestId('account-table');
  await expect(table).toBeVisible({ timeout: 60000 });
  const createButton = page.getByRole('button', { name: '新建账号', exact: true });
  // 记录界面触发的写请求：放弃/继续编辑都不得真实创建或重置。
  let accountWrites = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/v1/accounts')) accountWrites += 1;
  });

  // 1) 空 Drawer：取消直接关（仍是 Drawer，不是 Modal）。
  await createButton.click();
  let drawer = page.getByRole('dialog').filter({ hasText: '新建账号' });
  await expect(drawer).toBeVisible();
  await expect(page.locator('.ant-modal-wrap')).toHaveCount(0);
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // 2) 输入用户名 → Esc 出现放弃确认；继续编辑保留输入；取消按钮再确认；放弃后才关闭。
  await createButton.click();
  drawer = page.getByRole('dialog').filter({ hasText: '新建账号' });
  const usernameInput = drawer.getByLabel('用户名', { exact: true });
  await expect(usernameInput).toBeVisible();
  await usernameInput.fill(username);
  await page.keyboard.press('Escape');
  await expectConfirmAndKeep(page);
  await expect(drawer).toBeVisible();
  await expect(usernameInput).toHaveValue(username);
  // 输入（含密码）不写入 localStorage。
  await drawer.getByLabel('初始密码', { exact: true }).fill('O4-Create-Pass-123456');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('O4-Create-Pass-123456');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(username);
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  await expectConfirmAndKeep(page);
  await expect(usernameInput).toHaveValue(username);
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  const createDiscard = dirtyConfirm(page);
  await expect(createDiscard).toBeVisible();
  await createDiscard.getByRole('button', { name: /放弃修改/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // 放弃/继续编辑过程中没有任何创建写请求，也没有新账号落库。
  expect(accountWrites).toBe(0);

  // 3) 重置密码：输入新密码后 Esc → 确认；继续编辑保留；关闭 X → 放弃后取消；密码不出现在任何本地存储。
  const row = table.getByRole('row').filter({ hasText: username });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('menuitem', { name: '重置密码', exact: true }).click();
  let reset = page.getByRole('dialog').filter({ hasText: `重置 ${username} 的密码` });
  await expect(reset).toBeVisible();
  // 等「更多」下拉的关闭动画退场（Esc 栈）后再验 Esc。
  await page.waitForTimeout(1000);
  // 空表单 Esc 直接关。
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await row.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('menuitem', { name: '重置密码', exact: true }).click();
  reset = page.getByRole('dialog').filter({ hasText: `重置 ${username} 的密码` });
  const newPassword = 'O4-Reset-Pass-123456';
  const newPasswordInput = reset.getByLabel('新密码', { exact: true });
  await expect(newPasswordInput).toBeVisible();
  await page.waitForTimeout(1000);
  await newPasswordInput.fill(newPassword);
  await page.keyboard.press('Escape');
  await expectConfirmAndKeep(page);
  await expect(reset).toBeVisible();
  await expect(newPasswordInput).toHaveValue(newPassword);
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  expect(storage).not.toContain(newPassword);
  // X → 确认 → 放弃修改：弹窗关闭且未重置（原密码仍可登录校验）。
  await reset.locator('.ant-modal-close').click();
  const resetDiscard = dirtyConfirm(page);
  await expect(resetDiscard).toBeVisible();
  await resetDiscard.getByRole('button', { name: /放弃修改/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // 放弃/继续编辑过程中没有任何创建或重置写请求。
  expect(accountWrites).toBe(0);
});

test('O4 accounting-periods：重开有原因/勾选才确认，继续编辑保留，放弃后期间仍已关账', async ({ page }) => {
  test.setTimeout(180000);
  const period = shiftPeriod(periodOf(shanghaiToday()), -15);
  await page.goto('/maintenance');
  await expect(side(page)).toBeVisible({ timeout: 120000 });
  await page.getByRole('tab', { name: '会计期间', exact: true }).click();
  await expect(page.getByTestId('period-table')).toBeVisible({ timeout: 60000 });
  const row = page.locator(`[data-testid="period-row"][data-period="${period}"]`);
  await expect(row).toBeVisible();
  await row.click();
  const detail = page.getByTestId('period-detail');
  const reopenButton = () => detail.getByRole('button', { name: /^重\s*开$/ });
  // 该月无流水：先关闭生成关账版本（沿用既有写链）。
  if ((await reopenButton().count()) === 0) {
    await detail.getByRole('button', { name: /^关\s*账$/ }).click();
    const closeDialog = page.getByRole('dialog').filter({ hasText: '关账确认' });
    await expect(closeDialog).toBeVisible();
    const closing = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/accounting-periods/${period}/close`) && response.request().method() === 'POST',
    );
    await closeDialog.getByRole('button', { name: '确认关账', exact: true }).click();
    expect((await closing).status()).toBe(200);
    await expect(page.getByText(`${period} 已关账`, { exact: false }).first()).toBeVisible();
  }
  await expect(reopenButton()).toBeVisible();
  await expect(row.getByTestId('period-status')).toContainText('已关账');

  // 1) 空弹窗：Esc 直接关。
  await reopenButton().click();
  let reopen = page.getByRole('dialog').filter({ hasText: `重开 ${period}` });
  const reason = reopen.getByLabel('重开原因');
  await expect(reason).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // 2) 只填原因 → Esc 先确认；继续编辑保留原因与勾选；取消再确认；放弃后关闭且期间仍已关账。
  await reopenButton().click();
  reopen = page.getByRole('dialog').filter({ hasText: `重开 ${period}` });
  await reopen.getByLabel('重开原因').fill('O4：补录上月入库单');
  await reopen.getByRole('checkbox').check();
  await page.keyboard.press('Escape');
  await expectConfirmAndKeep(page);
  await expect(reopen).toBeVisible();
  await expect(reopen.getByLabel('重开原因')).toHaveValue('O4：补录上月入库单');
  await expect(reopen.getByRole('checkbox')).toBeChecked();
  await reopen.getByRole('button', { name: /^取\s*消$/ }).click();
  await expectConfirmAndKeep(page);
  await expect(reopen.getByLabel('重开原因')).toHaveValue('O4：补录上月入库单');
  await reopen.getByRole('button', { name: /^取\s*消$/ }).click();
  const discard = dirtyConfirm(page);
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: /放弃修改/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row.getByTestId('period-status')).toContainText('已关账');
  const state = await page.request.get(`${E2E_API_ORIGIN}/api/v1/accounting-periods/${period}`);
  expect(state.status()).toBe(200);
  expect((await state.json()).data.status).toBe('closed');
});
