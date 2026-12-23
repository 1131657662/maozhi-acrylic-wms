import { expect, type Page, type Route } from '@playwright/test';
import { test } from './list-test';

/**
 * O4b 后段（OVR-8）真实浏览器验证：
 * - A22 车辆启停 / A23 字典启停：行内「更多」菜单 → 锚定该行「更多」按钮的 Popconfirm（非 Modal），
 *   取消不发写请求、确认按钮为动作词、确认后走原写链接、焦点回到触发器；
 * - A24 本人会话撤销：行内 Popconfirm（危险确认），取消不撤销、确认 DELETE、当前会话提示保留；
 * - A13 恢复报告：90% 宽 Drawer 承载阶段 Steps/核验表/阶段记录（证据日志），Esc 关闭并回焦；
 * - A15 新建货主文件规则（860 Drawer）：表单/提交/关闭保留；A16 解析错误明细（820 Drawer）：错误表/关闭保留；
 * - A25 旧客户端归属 / A26 候选重建：锚定 Popconfirm（取消不写、确认后走原命令）。
 */

const iso = '2026-12-24T00:00:00.000Z';
const iso2 = '2026-12-31T00:00:00.000Z';
const side = (page: Page) => page.locator('aside.ant-layout-sider');
const pop = (page: Page) => page.locator('.ant-popconfirm:visible');

async function json(route: Route, data: unknown) {
  await route.fulfill({ json: { code: 'OK', message: '', data } });
}

test('O4b A22/A23：车辆启停与字典启停走锚定「更多」的行内 Popconfirm，取消不写、确认才写、回焦', async ({
  page,
}) => {
  test.setTimeout(180000);
  // ---------- A22 车辆 ----------
  const vehicleId = '11111111-1111-4111-8111-111111111111';
  let vehicle = {
    id: vehicleId,
    plate: '沪A-O4B1',
    normalizedPlate: '沪AO4B1',
    driver: null,
    phone: null,
    memo: null,
    active: true,
    source: 'manual',
    useCount: 0,
    lastUsedAt: null,
  };
  const vehiclePatches: Record<string, unknown>[] = [];
  await page.route('**/api/v1/master/vehicles?**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await json(route, { items: [vehicle], total: 1, page: 1, pageSize: 20 });
  });
  await page.route('**/api/v1/master/vehicles/*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const body = route.request().postDataJSON() as { active?: boolean };
    vehiclePatches.push(body);
    vehicle = { ...vehicle, active: body.active ?? vehicle.active };
    await json(route, vehicle);
  });
  await page.goto('/master-data?tab=vehicles');
  await expect(side(page)).toBeVisible({ timeout: 120000 });
  const vehicleRow = page.getByRole('row').filter({ hasText: '沪A-O4B1' });
  await expect(vehicleRow).toBeVisible({ timeout: 60000 });
  const moreVehicle = vehicleRow.getByRole('button', { name: '更多 沪A-O4B1', exact: true });
  await moreVehicle.click();
  await page.getByRole('menuitem', { name: '停用 沪A-O4B1' }).click();
  let confirm = pop(page);
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('确认停用该资料？');
  await expect(confirm).toContainText('沪A-O4B1');
  // 不再出现 Modal 二次确认。
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  // 取消：不发 PATCH，状态不变，焦点回到该行「更多」按钮。
  await confirm.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(vehiclePatches).toHaveLength(0);
  await expect(vehicleRow).toContainText('启用');
  await expect(moreVehicle).toBeFocused();
  // 确认：动作词「停用」，走原 PATCH 写链；成功后焦点回到「更多」。
  await moreVehicle.click();
  await page.getByRole('menuitem', { name: '停用 沪A-O4B1' }).click();
  confirm = pop(page);
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: /^停\s*用$/ }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(vehiclePatches).toEqual([{ active: false }]);
  await expect(vehicleRow).toContainText('停用');
  await expect(moreVehicle).toBeFocused();

  // ---------- A23 业务字典 ----------
  const unitKg = {
    id: '22222222-2222-4222-8222-222222222222',
    type: 'unit',
    name: 'KG-O4B',
    displayOrder: 10,
    active: true,
    memo: null,
    usageCount: 0,
    updatedAt: iso,
  };
  let active = true;
  const optionPatches: Record<string, unknown>[] = [];
  await page.route('**/api/v1/master/options?**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const url = new URL(route.request().url());
    const type = url.searchParams.get('type');
    await json(route, { items: type && type !== 'unit' ? [] : [{ ...unitKg, active }], total: type && type !== 'unit' ? 0 : 1 });
  });
  await page.route('**/api/v1/master/options/*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    optionPatches.push(body);
    active = Boolean(body.active);
    await json(route, { ...unitKg, active });
  });
  await page.goto('/configuration');
  await expect(page.getByRole('heading', { name: '业务配置', exact: true })).toBeVisible({ timeout: 90000 });
  const optionRow = page.getByRole('row').filter({ hasText: 'KG-O4B' });
  await expect(optionRow).toBeVisible({ timeout: 60000 });
  const moreOption = optionRow.getByRole('button', { name: '更多 KG-O4B', exact: true });
  await moreOption.click();
  await page.getByRole('menuitem', { name: '停用 KG-O4B' }).click();
  confirm = pop(page);
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('确认停用「KG-O4B」？');
  await expect(confirm).toContainText('停用后历史商品保留原值');
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.local/evidence/overlay-rectification/o4b/dictionary-toggle-1440.png' });
  await confirm.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(optionPatches).toHaveLength(0);
  await expect(optionRow).toContainText('启用');
  await expect(moreOption).toBeFocused();
  await moreOption.click();
  await page.getByRole('menuitem', { name: '停用 KG-O4B' }).click();
  confirm = pop(page);
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: /^停\s*用$/ }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(optionPatches).toEqual([{ active: false }]);
  await expect(optionRow).toContainText('停用');
  await expect(moreOption).toBeFocused();
});

test('O4b A24：本人会话撤销走行内 Popconfirm（危险按钮），取消不撤销、确认才 DELETE，当前会话提示保留', async ({
  page,
}) => {
  test.setTimeout(180000);
  const webId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const pdaId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const revoked = new Set<string>();
  const deletes: string[] = [];
  const sessions = [
    { id: webId, channel: 'web', createdAt: iso, expiresAt: iso2, isCurrent: true },
    { id: pdaId, channel: 'pda', createdAt: iso, expiresAt: iso2, isCurrent: false },
  ];
  await page.route('**/api/v1/me/sessions', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await json(route, sessions.filter((item) => !revoked.has(item.id)));
  });
  await page.route('**/api/v1/me/sessions/*', async (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    const id = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    deletes.push(id);
    revoked.add(id);
    await json(route, { current: false });
  });
  await page.goto('/me');
  await expect(side(page)).toBeVisible({ timeout: 120000 });
  const card = page.getByTestId('identity-sessions');
  await expect(card).toBeVisible({ timeout: 60000 });
  const pdaRow = card.getByRole('row').filter({ hasText: '手持终端' });
  await expect(pdaRow).toBeVisible();
  const revokePda = pdaRow.getByRole('button', { name: /撤\s*销/ });
  await revokePda.click();
  let popup = pop(page);
  await expect(popup).toBeVisible();
  await expect(popup).toContainText('确认撤销此会话？');
  await expect(popup).toContainText('该设备将需要重新登录，本机扫码记录不会删除。');
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await popup.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(deletes).toHaveLength(0);
  await expect(pdaRow).toBeVisible();
  await expect(revokePda).toBeFocused();
  // 再次打开：确认按钮为动作词且危险态。
  await revokePda.click();
  popup = pop(page);
  await expect(popup).toBeVisible();
  const revokeOk = popup.getByRole('button', { name: /^撤\s*销$/ });
  await expect(revokeOk).toHaveClass(/ant-btn-dangerous/);
  await revokeOk.click();
  await expect(pdaRow).toHaveCount(0);
  expect(deletes).toEqual([pdaId]);
  await expect(page.getByText('会话已撤销').first()).toBeVisible();
  // 当前会话：提示文案换成「即将退出当前账号并返回登录页」，取消不撤销。
  const currentRow = card.getByRole('row').filter({ hasText: '当前会话' });
  await currentRow.getByRole('button', { name: /撤\s*销/ }).click();
  popup = pop(page);
  await expect(popup).toBeVisible();
  await expect(popup).toContainText('即将退出当前账号并返回登录页。');
  await popup.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(deletes).toEqual([pdaId]);
  await expect(currentRow).toBeVisible();
});

test('O4b A13：恢复进度与核验报告改由 90% Drawer 承载，阶段/核验表/阶段记录保留，Esc 关闭并回焦', async ({ page }) => {
  test.setTimeout(180000);
  const jobId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const job = {
    id: jobId,
    kind: 'restore',
    status: 'succeeded',
    startedAt: iso,
    finishedAt: iso2,
    operator: 'owner',
    error: null,
    elapsedMs: 4200,
  };
  const detail = {
    job,
    stage: 'report',
    report: {
      outcome: 'passed',
      baselineAt: iso,
      verifiedAt: iso,
      items: [
        {
          label: '按包数和吨数登记的包数合计（含已删除记录，不含按件重登记）',
          expected: '10',
          actual: '10',
          difference: '0',
          conclusion: 'passed',
        },
        { label: '车辆档案', expected: '1', actual: '1', difference: '0', conclusion: 'passed' },
      ],
    },
    evidence: [
      { at: iso, stage: 'backup', message: '备份已完成' },
      { at: iso, stage: 'verify', message: '核验通过' },
    ],
    databaseRetained: true,
    accountLocked: true,
  };
  await page.route('**/api/v1/maintenance/jobs?**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await json(route, { items: [job] });
  });
  await page.route(`**/api/v1/maintenance/restores/${jobId}`, async (route) => json(route, detail));
  await page.goto('/maintenance?tab=backup');
  await expect(side(page)).toBeVisible({ timeout: 120000 });
  const reportButton = page.getByRole('button', { name: '查看报告', exact: true });
  await expect(reportButton).toBeVisible({ timeout: 60000 });
  await reportButton.click();
  const drawer = page.locator('.ant-drawer').filter({ hasText: '恢复进度与核验报告' });
  await expect(drawer).toBeVisible();
  await expect(page.locator('.ant-modal')).toHaveCount(0);
  await expect(drawer.getByTestId('restore-report')).toBeVisible();
  await expect(drawer.getByText('核验通过', { exact: true }).first()).toBeVisible();
  await expect(drawer).toContainText('按包数和吨数登记的包数合计（含已删除记录，不含按件重登记）');
  // 90% 宽（1440 → 1296）。
  await expect
    .poll(async () => {
      const box = await page.locator('.ant-drawer-content-wrapper').boundingBox();
      return box?.width ?? 0;
    })
    .toBeGreaterThan(1440 * 0.85);
  await expect(drawer.getByText('阶段记录', { exact: true })).toBeVisible();
  await drawer.getByText('阶段记录', { exact: true }).click();
  await expect(drawer).toContainText('备份已完成');
  await expect(drawer).toContainText('核验通过');
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.local/evidence/overlay-rectification/o4b/restore-drawer-1440.png' });
  await page.keyboard.press('Escape');
  await expect(page.locator('.ant-drawer-open')).toHaveCount(0);
  await expect(reportButton).toBeFocused();
});

test('O4b A15/A16：导入规则长表单 860 Drawer 与解析错误明细 820 Drawer，提交/校验/错误表/关闭保留', async ({ page }) => {
  test.setTimeout(240000);
  const ownerCode = 'DEMO-SUPPLIER';
  const taskId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const failedTask = {
    taskId,
    ownerCode,
    fileName: 'bad-o4b.csv',
    fileSha256: 'a'.repeat(64),
    format: 'csv_v1',
    ruleId: null,
    ruleVersion: null,
    importScope: 'full',
    status: 'failed',
    versionId: null,
    error: {
      message: '文件解析失败：第 2 行重量无法识别',
      errors: [{ line: 2, column: 3, field: 'weight', raw: 'abc', reason: '重量不是有效数字' }],
      truncated: false,
    },
    createdBy: 'owner',
    createdAt: iso,
    updatedAt: iso,
  };
  const createdRules: Record<string, unknown>[] = [];
  await page.route('**/api/v1/catalog/import-rules**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      await json(route, { ownerCode, activeRuleId: null, headRevision: 0, items: [] });
      return;
    }
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      createdRules.push(body);
      await json(route, {
        rule: {
          ruleId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          ownerCode,
          ruleVersion: 1,
          status: 'draft',
          format: 'xlsx_v1',
          fileOptions: { sheetName: null, hasHeader: false, headerRow: null, encoding: null, delimiter: null },
          columns: {
            barcode: 3,
            weight: 4,
            description: 1,
            productName: 2,
            productCode: null,
            model: null,
            batch: null,
            grade: null,
            attributes: [],
          },
          weightUnit: 'kg',
          normalization: { descriptionWhitespace: 'preserve' },
          sourceKey: { keyVersion: 1, fields: ['description'] },
          sourceKeyDefSha256: 'b'.repeat(64),
          configSha256: 'c'.repeat(64),
          note: null,
          createdBy: 'owner',
          createdAt: iso,
          supersededAt: null,
        },
        headRevision: 1,
      });
      return;
    }
    await route.fallback();
  });
  await page.route('**/api/v1/catalog/uploads?**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await json(route, { items: [failedTask], total: 1 });
  });
  await page.goto(`/catalog?owner=${ownerCode}&manage=1&section=import`);
  await expect(side(page)).toBeVisible({ timeout: 120000 });
  // ---------- A16 解析错误明细（820 Drawer）----------
  const taskRow = page.getByTestId('catalog-upload-tasks').getByRole('row').filter({ hasText: 'bad-o4b.csv' });
  await expect(taskRow).toBeVisible({ timeout: 60000 });
  await taskRow.getByRole('button', { name: '查看任务结果', exact: true }).click();
  const errorDrawer = page.locator('.ant-drawer').filter({ hasText: '解析错误 · bad-o4b.csv' });
  await expect(errorDrawer).toBeVisible();
  await expect(page.locator('.ant-modal')).toHaveCount(0);
  await expect(errorDrawer).toContainText('错误保留原行号、列与原因；修复文件后重新上传，原目录与已有候选不被替换。');
  await expect(errorDrawer).toContainText('文件解析失败：第 2 行重量无法识别');
  await expect(errorDrawer.getByRole('cell', { name: '重量不是有效数字' })).toBeVisible();
  await expect(errorDrawer.getByRole('cell', { name: 'abc' })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.local/evidence/overlay-rectification/o4b/parse-error-drawer-1440.png' });
  await expect
    .poll(async () => (await page.locator('.ant-drawer-content-wrapper').boundingBox())?.width ?? 0)
    .toBeGreaterThan(780);
  await errorDrawer.getByRole('button', { name: '返回核对', exact: true }).click();
  await expect(page.locator('.ant-drawer-open')).toHaveCount(0);
  await expect(page.locator('.ant-modal')).toHaveCount(0);

  // ---------- A15 新建货主文件规则（860 Drawer）----------
  const createRuleButton = page.getByRole('button', { name: /新建规则/ }).first();
  await expect(createRuleButton).toBeVisible({ timeout: 60000 });
  await createRuleButton.click();
  const ruleDrawer = page.locator('.ant-drawer').filter({ hasText: '新建货主文件规则（草稿）' });
  await expect(ruleDrawer).toBeVisible();
  await expect(page.locator('.ant-modal')).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.local/evidence/overlay-rectification/o4b/rule-create-drawer-1440.png' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.local/evidence/overlay-rectification/o4b/rule-create-drawer-1280.png' });
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect
    .poll(async () => (await page.locator('.ant-drawer-content-wrapper').boundingBox())?.width ?? 0)
    .toBeGreaterThan(820);
  await expect(ruleDrawer).toContainText('规则创建后为草稿，需管理员启用后才用于上传解析');
  // 关闭（返回）不保存。
  await ruleDrawer.getByRole('button', { name: /^返\s*回$/ }).click();
  await expect(ruleDrawer).toHaveCount(0);
  expect(createdRules).toHaveLength(0);
  await expect(createRuleButton).toBeFocused();

  // 重新打开：不选来源区分项直接保存 → 校验失败不出 Drawer、不发 POST。
  await createRuleButton.click();
  const ruleDrawer2 = page.locator('.ant-drawer').filter({ hasText: '新建货主文件规则（草稿）' });
  await expect(ruleDrawer2).toBeVisible();
  await ruleDrawer2.getByRole('button', { name: '保存规则草稿', exact: true }).click();
  await expect(ruleDrawer2.getByText('请至少选择一个来源区分项')).toBeVisible();
  expect(createdRules).toHaveLength(0);
  // 选择来源区分项（描述）后保存 → POST 规则草稿，成功后关闭并提示。
  await ruleDrawer2.locator('.ant-select-multiple').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '描述' }).first().click();
  // 点标题空白处收起多选下拉（避免 Esc 同时触发 Drawer 关闭）。
  await ruleDrawer2.getByText('新建货主文件规则（草稿）').click();
  const posted = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().includes('/api/v1/catalog/import-rules'),
  );
  await ruleDrawer2.getByRole('button', { name: '保存规则草稿', exact: true }).click();
  const request = await posted;
  const body = request.postDataJSON() as Record<string, unknown>;
  await expect(page.getByText('规则草稿已保存；请由管理员启用后用于上传。').first()).toBeVisible();
  await expect(ruleDrawer2).toHaveCount(0);
  expect(body.ownerCode).toBe(ownerCode);
  expect(body.format).toBe('xlsx_v1');
  expect(body.sourceKey).toEqual({ keyVersion: 1, fields: ['description'] });
  expect(createdRules).toHaveLength(1);
});

test('O4b A25/A26：旧客户端归属与候选重建改锚定 Popconfirm，取消不写、确认才走原命令', async ({ page }) => {
  test.setTimeout(240000);
  const ownerCode = 'DEMO-SUPPLIER';
  // ---------- A25 旧客户端归属 ----------
  const handoffId = 'handoff-o4b-1';
  let clients = [{ clientKey: 'old-client-o4b', requests: 3, lastSeen: iso }];
  const clientPosts: Array<{ id: string; body: Record<string, unknown> }> = [];
  await page.route('**/api/v1/catalog/handoffs', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await json(route, {
      devices: [
        {
          id: handoffId,
          deviceId: 'PDA-O4B-01',
          appVersion: '2.1.0',
          expectedCount: 2,
          registered: 2,
          received: 1,
          unresolved: 1,
          missingContext: 0,
          manifestValid: true,
          catalogVersion: 1,
          confirmedAt: null,
          ready: false,
          reasons: [],
        },
      ],
      clients,
    });
  });
  await page.route('**/api/v1/catalog/handoffs/*/clients', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const path = new URL(route.request().url()).pathname;
    const id = path.split('/').slice(-2)[0] ?? '';
    clientPosts.push({ id, body });
    clients = [];
    await json(route, {});
  });
  await page.goto(`/catalog?owner=${ownerCode}&manage=1&section=handoff`);
  await expect(side(page)).toBeVisible({ timeout: 120000 });
  const handoffPanel = page.getByTestId('catalog-section-handoff');
  await expect(handoffPanel).toContainText('old-client-o4b', { timeout: 60000 });
  const handoffButton = handoffPanel.getByRole('button', { name: '关联已盘点设备', exact: true });
  await expect(handoffButton).toBeDisabled();
  await page.locator('#handoff-device').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'PDA-O4B-01' }).click();
  await expect(handoffButton).toBeEnabled();
  await handoffButton.click();
  let confirm = pop(page);
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('确认此旧客户端属于所选已盘点设备？');
  await expect(confirm).toContainText('此操作仅登记设备归属，未收到的记录仍会阻止发布。');
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.local/evidence/overlay-rectification/o4b/handoff-client-popconfirm-1440.png' });
  await confirm.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(clientPosts).toHaveLength(0);
  await expect(handoffPanel).toContainText('old-client-o4b');
  await expect(handoffButton).toBeFocused();
  await handoffButton.click();
  confirm = pop(page);
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '确认归属并记录审计', exact: true }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(clientPosts).toEqual([{ id: handoffId, body: { clientKey: 'old-client-o4b' } }]);
  await expect(handoffPanel).not.toContainText('old-client-o4b');

  // ---------- A26 候选重建（恢复章节 stale 候选）----------
  const versionId = 777;
  const version = {
    versionId,
    uploadId: 'up-o4b',
    status: 'validated',
    ownerCode,
    ownerVersionNo: 1,
    isLegacy: false,
    capabilityVersionId: null,
    baseVersionId: null,
    baseRevision: 0,
    contentSha256: 'd'.repeat(64),
    sourceSha256: 'e'.repeat(64),
    entryCount: 3,
    specCount: 1,
    sourceName: 'o4b-candidate.csv',
    sourceKind: 'upload',
    createdAt: iso,
    publishedAt: null,
    diffCounts: { added: 3, removed: 0, weight: 0, spec: 0, changed: 0, unchanged: 0 },
    candidateRevision: 2,
    importScope: 'full',
    ruleId: null,
    ruleVersion: null,
    sourceSnapshotSha256: null,
    mergedBaseVersionId: null,
    publishKind: null,
    correctionOfVersionId: null,
    correctionReason: null,
    submittedBy: null,
    submittedAt: null,
    workflowStage: 'stale',
    contentSchemaVersion: null,
    mappedCount: 0,
    unmappedCount: 3,
  };
  const rebuildPosts: string[] = [];
  await page.route('**/api/v1/catalog/versions?**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await json(route, { items: [version], total: 1 });
  });
  await page.route(`**/api/v1/catalog/versions/${versionId}/rebuild`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    rebuildPosts.push(new URL(route.request().url()).pathname);
    await json(route, {
      uploadId: 'up-o4b-rebuilt',
      duplicate: false,
      matchedVersionId: null,
      message: '已重建候选',
      version: {
        ...version,
        versionId: versionId + 1,
        uploadId: 'up-o4b-rebuilt',
        workflowStage: 'awaiting_review',
        candidateRevision: 0,
        createdAt: iso2,
      },
      ownerCode,
      ownerVersionNo: 2,
    });
  });
  await page.goto(`/catalog?owner=${ownerCode}&manage=1&section=recovery`);
  const recovery = page.getByTestId('catalog-section-recovery');
  await expect(recovery).toBeVisible({ timeout: 90000 });
  await expect(recovery).toContainText('o4b-candidate.csv', { timeout: 60000 });
  const rebuildButton = recovery.getByRole('button', { name: '重建候选', exact: true });
  await rebuildButton.click();
  confirm = pop(page);
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('确认重建候选');
  await expect(confirm).toContainText('旧版本与放弃记录保留');
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.local/evidence/overlay-rectification/o4b/candidate-rebuild-popconfirm-1440.png' });
  await confirm.getByRole('button', { name: '返回核对', exact: true }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(rebuildPosts).toHaveLength(0);
  await expect(rebuildButton).toBeFocused();
  await rebuildButton.click();
  confirm = pop(page);
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '确认重建候选', exact: true }).click();
  await expect(pop(page)).toHaveCount(0);
  expect(rebuildPosts).toEqual([`/api/v1/catalog/versions/${versionId}/rebuild`]);
});
