import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { e2eDatabase } from './inventory-helpers';
import { test } from './list-test';

/**
 * O2（OVR-3 / OVR-6）：视图保存/重命名/删除统一规则 + A28 Popconfirm + P0-7 共享 Tooltip 可聚焦包装。
 * 三处入口（report-view-menu / document-view-menu / list-view-toolbar）真实浏览器点击：
 * - 同名=当前视图原地更新不确认；命中他人视图点名覆盖确认「覆盖」；取消不写、输入保留；
 * - 重命名严格拒绝重名；单条保存视图删除走 Popconfirm（取消不删、删除生效、默认回落保持）；
 * - HintIconButton（启用/禁用）hover/focus 可见、aria-describedby 指向气泡、Esc 可关。
 */

const V = WEB_LIST_VIEW_SCHEMA_VERSION;
const REPORT_VIEWS = `b6b-list-views:owner:report-details:v${V}`;
const INBOUND_VIEWS = `b6b-list-views:owner:inbound:v${V}`;
const INBOUND_DEFAULT = `b6b-list-default-view:owner:inbound:v${V}`;
const AUDIT_VIEWS = `b6b-list-views:owner:audit:v${V}`;

interface StoredView {
  name: string;
  params: Record<string, string>;
}
const storedViews = (page: Page, key: string) =>
  page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey) ?? 'null'), key) as Promise<
    StoredView[] | null
  >;
const storedDefault = (page: Page, key: string) =>
  page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey) ?? 'null'), key) as Promise<{
    name: string;
  } | null>;

const overwriteDialog = (page: Page) => page.getByRole('dialog').filter({ hasText: '是否覆盖？' });
const inputDialog = (page: Page) => page.getByRole('dialog').filter({ has: page.getByRole('textbox') });

async function reportReady(page: Page, query: string) {
  await page.goto(`/reports/details?${query}`);
  const trigger = page.getByTestId('report-filter-section').getByTestId('report-view-trigger');
  await expect(trigger).toBeVisible({ timeout: 90000 });
  return trigger;
}
async function inboundReady(page: Page, query: string) {
  await page.goto(`/inbound?${query}`);
  const trigger = page.getByTestId('list-filters').getByRole('button', { name: '视图' });
  await expect(trigger).toBeVisible({ timeout: 90000 });
  return trigger;
}

/** t17/F-01：登记一条「待定价」费用事项，使附加费用页渲染 `<HintTooltip><Tag>待定价</Tag></HintTooltip>`（不改 features/billing）。 */
async function seedPendingFeeEvent(page: Page) {
  const db = e2eDatabase();
  let ownerCode = '';
  let warehouseCode = '';
  try {
    ownerCode = String((await db.get('SELECT code FROM master_owners ORDER BY code LIMIT 1'))?.code ?? '');
    warehouseCode = String((await db.get('SELECT code FROM master_warehouses ORDER BY code LIMIT 1'))?.code ?? '');
  } finally {
    await db.close();
  }
  expect(ownerCode).toBeTruthy();
  expect(warehouseCode).toBeTruthy();
  const response = await page.request.post('/api/v1/billing/fee-events', {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
    data: {
      kind: 'normal',
      ownerCode,
      warehouseCode,
      // 首个计费月为 2027-01（见 billing E2E 夹具）；费用事件归属月不能早于该月。
      occurredOn: '2027-01-10',
      name: 'O2 待定价提示校验',
      reason: 'O2 F-01 Tag 自动可聚焦回归',
      method: 'fixed_amount',
      pricingState: 'pending_price',
      receivable: null,
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  const created = (await response.json()).data as { id?: string; pricingState?: string; occurredOn?: string; status?: string };
  expect(created.pricingState).toBe('pending_price');
  const listed = await page.request.get('/api/v1/billing/fee-events?status=pending_price&page=1&pageSize=20');
  const listJson = await listed.json();
  expect(listJson?.data?.total).toBeGreaterThan(0);
}

const PENDING_PRICE_HINT = '金额尚未确定，补价后才计入费用；不按 0 元处理';

test('O2 报表视图菜单：同名=当前原地更新、他人点名覆盖（取消保留输入不写）、重命名拒重名、删除 Popconfirm', async ({
  page,
}) => {
  test.setTimeout(180000);
  const trigger = () => page.getByTestId('report-filter-section').getByTestId('report-view-trigger');
  const current = page.getByTestId('report-view-current');

  await reportReady(page, 'product=RPT-P');
  // 保存「O2 报表甲」（product=RPT-P）
  await trigger().click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  let dialog = inputDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('O2 报表甲');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(current).toContainText('O2 报表甲');

  // 改条件后保存「O2 报表乙」（product=RPT-Q）
  await reportReady(page, 'product=RPT-Q');
  await trigger().click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  dialog = inputDialog(page);
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('O2 报表乙');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(current).toContainText('O2 报表乙');
  let views = (await storedViews(page, REPORT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 报表甲', 'O2 报表乙']);
  expect(views.find((view) => view.name === 'O2 报表甲')?.params.product).toBe('RPT-P');
  expect(views.find((view) => view.name === 'O2 报表乙')?.params.product).toBe('RPT-Q');

  // 保存名称 == 当前选中视图「O2 报表乙」：原地更新，不弹覆盖确认。
  await trigger().click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  dialog = inputDialog(page);
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('O2 报表乙');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  views = (await storedViews(page, REPORT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 报表甲', 'O2 报表乙']);

  // 名称命中另一个已有视图「O2 报表甲」：必须先点名覆盖确认；取消 = 不写、目标数据不动、输入弹窗保留且输入保留。
  await trigger().click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  dialog = inputDialog(page);
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('O2 报表甲');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  const overwrite = overwriteDialog(page);
  await expect(overwrite).toBeVisible();
  await expect(overwrite).toContainText('已存在名为「O2 报表甲」的视图，是否覆盖？');
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o2-report-overwrite-1440.png',
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o2-report-overwrite-1280.png',
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await overwrite.getByRole('button', { name: /取\s*消/ }).click();
  await expect(overwrite).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: '视图名称' })).toHaveValue('O2 报表甲');
  views = (await storedViews(page, REPORT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 报表甲', 'O2 报表乙']);
  expect(views.find((view) => view.name === 'O2 报表甲')?.params.product).toBe('RPT-P');

  // 再点确定 → 确认「覆盖」→ 按既有 model.save 覆盖并选中，目标数据更新、不产生重复项。
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(overwrite).toBeVisible();
  await expect(overwrite.getByRole('button', { name: /覆\s*盖/ })).toBeVisible();
  await overwrite.getByRole('button', { name: /覆\s*盖/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(current).toContainText('O2 报表甲');
  views = (await storedViews(page, REPORT_VIEWS))!;
  // 既有 model.save 覆盖语义：过滤旧项后追加，顺序变为「乙、甲」，不产生重复项。
  expect(views.map((view) => view.name)).toEqual(['O2 报表乙', 'O2 报表甲']);
  expect(views.find((view) => view.name === 'O2 报表甲')?.params.product).toBe('RPT-Q');
  expect(views.find((view) => view.name === 'O2 报表乙')?.params.product).toBe('RPT-Q');

  // 重命名严格拒绝重名（不提供覆盖），输入保留在仍打开的 Dialog 内。
  await trigger().click();
  await page.getByRole('menuitem', { name: '重命名…' }).click();
  dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '新视图名称' }) });
  await expect(dialog).toBeVisible();
  const renameInput = dialog.getByRole('textbox', { name: '新视图名称' });
  await expect(renameInput).toHaveValue('O2 报表甲');
  await renameInput.fill('O2 报表乙');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(dialog.getByRole('alert')).toHaveText('此视图名称已存在，请换一个名称。');
  await expect(dialog).toBeVisible();
  await expect(renameInput).toHaveValue('O2 报表乙');
  await expect(overwriteDialog(page)).toHaveCount(0);
  views = (await storedViews(page, REPORT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 报表乙', 'O2 报表甲']);
  await renameInput.fill('O2 报表甲改');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(current).toContainText('O2 报表甲改');
  views = (await storedViews(page, REPORT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 报表乙', 'O2 报表甲改']);

  // A28：删除单条本机保存视图走 Popconfirm（非 Modal）：取消不删；确认删除并回落「全部」。
  await trigger().click();
  await page.getByRole('menuitem', { name: '删除' }).click();
  let pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('O2 报表甲改');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o2-report-delete-popconfirm-1440.png',
    animations: 'disabled',
  });
  await pop.getByRole('button', { name: /取\s*消/ }).click();
  await expect(pop).toBeHidden();
  views = (await storedViews(page, REPORT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 报表乙', 'O2 报表甲改']);
  await trigger().click();
  await page.getByRole('menuitem', { name: '删除' }).click();
  pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(pop).toBeVisible();
  await pop.getByRole('button', { name: /删\s*除/ }).click();
  await expect(pop).toBeHidden();
  await expect(current).toContainText('全部');
  views = (await storedViews(page, REPORT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 报表乙']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('O2 入出库视图菜单：当前更新、他人点名覆盖（取消不写保留输入）、重命名拒重名、删默认 Popconfirm 回落', async ({
  page,
}) => {
  test.setTimeout(180000);
  let trigger = await inboundReady(page, 'keyword=WL-RK-');
  const openMenu = async (name: string) => {
    await trigger.click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  };

  // 保存「O2 入库甲」与「O2 入库乙」（初始条件 keyword=WL-RK-）。
  await openMenu('保存当前视图…');
  let dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '视图名称' }) });
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('O2 入库甲');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await openMenu('保存当前视图…');
  dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '视图名称' }) });
  await expect(dialog.getByRole('textbox', { name: '视图名称' })).toHaveValue('O2 入库甲');
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('O2 入库乙');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  let views = (await storedViews(page, INBOUND_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 入库甲', 'O2 入库乙']);
  expect(views.find((view) => view.name === 'O2 入库甲')?.params.keyword).toBe('WL-RK-');

  // 换条件重进（无默认，未选中任何视图）：输入已有他人名称「O2 入库甲」→ 点名覆盖确认。
  trigger = await inboundReady(page, 'documentNo=WL-RK-000001');
  await openMenu('保存当前视图…');
  dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '视图名称' }) });
  await expect(dialog.getByRole('textbox', { name: '视图名称' })).toHaveValue('');
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('O2 入库甲');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  const overwrite = overwriteDialog(page);
  await expect(overwrite).toBeVisible();
  await expect(overwrite).toContainText('已存在名为「O2 入库甲」的视图，是否覆盖？');
  await overwrite.getByRole('button', { name: /取\s*消/ }).click();
  await expect(overwrite).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: '视图名称' })).toHaveValue('O2 入库甲');
  views = (await storedViews(page, INBOUND_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 入库甲', 'O2 入库乙']);
  expect(views.find((view) => view.name === 'O2 入库甲')?.params.keyword).toBe('WL-RK-');
  expect(views.find((view) => view.name === 'O2 入库甲')?.params.documentNo).toBeUndefined();

  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(overwrite).toBeVisible();
  await overwrite.getByRole('button', { name: /覆\s*盖/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  views = (await storedViews(page, INBOUND_VIEWS))!;
  // 既有 model.save 覆盖语义：过滤旧项后追加，顺序变为「乙、甲」，不产生重复项。
  expect(views.map((view) => view.name)).toEqual(['O2 入库乙', 'O2 入库甲']);
  expect(views.find((view) => view.name === 'O2 入库甲')?.params.documentNo).toBe('WL-RK-000001');

  // 覆盖后已选中「O2 入库甲」：再保存同名 = 原地更新当前视图，不弹确认。
  await openMenu('保存当前视图…');
  dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '视图名称' }) });
  await expect(dialog.getByRole('textbox', { name: '视图名称' })).toHaveValue('O2 入库甲');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(overwriteDialog(page)).toHaveCount(0);
  views = (await storedViews(page, INBOUND_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 入库乙', 'O2 入库甲']);

  // 重命名严格拒绝重名（不提供覆盖）。
  await openMenu('重命名…');
  dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '新视图名称' }) });
  const renameInput = dialog.getByRole('textbox', { name: '新视图名称' });
  await expect(renameInput).toHaveValue('O2 入库甲');
  await renameInput.fill('O2 入库乙');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(dialog.getByRole('alert')).toHaveText('此视图名称已存在，请换一个名称。');
  await expect(dialog).toBeVisible();
  await renameInput.fill('O2 入库甲改');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('已重命名为「O2 入库甲改」')).toBeVisible();
  views = (await storedViews(page, INBOUND_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 入库乙', 'O2 入库甲改']);

  // 设为默认后经 Popconfirm 删除默认视图：取消不删；确认后删默认→清默认 key + 回「全部」+ 既有 toast。
  await openMenu('设为默认视图');
  await expect(page.getByText('已将「O2 入库甲改」设为默认视图')).toBeVisible();
  expect(await storedDefault(page, INBOUND_DEFAULT)).toEqual({ name: 'O2 入库甲改' });
  await openMenu('删除');
  let pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('O2 入库甲改');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o2-inbound-delete-popconfirm-1440.png',
    animations: 'disabled',
  });
  await pop.getByRole('button', { name: /取\s*消/ }).click();
  await expect(pop).toBeHidden();
  expect((await storedViews(page, INBOUND_VIEWS))!.map((view) => view.name)).toEqual(['O2 入库乙', 'O2 入库甲改']);
  expect(await storedDefault(page, INBOUND_DEFAULT)).toEqual({ name: 'O2 入库甲改' });
  await expect(trigger).toBeFocused();
  await openMenu('删除');
  pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(pop).toBeVisible();
  await pop.getByRole('button', { name: /删\s*除/ }).click();
  await expect(pop).toBeHidden();
  await expect(page.getByText('默认视图已删除，已回到全部')).toBeVisible();
  await expect(trigger).toHaveText('视图');
  views = (await storedViews(page, INBOUND_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 入库乙']);
  expect(await storedDefault(page, INBOUND_DEFAULT)).toBeNull();
});

test('O2 列表工具条（8 页壳）：行内同名保存当前不确认/他人点名覆盖、空与「全部」字段提示、删除 Popconfirm', async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto('/audit');
  await expect(page.locator('aside.ant-layout-sider')).toBeVisible({ timeout: 120000 });
  const nameInput = page.getByRole('textbox', { name: '视图名称' });
  await expect(nameInput).toBeVisible({ timeout: 60000 });
  const saveButton = page.getByRole('button', { name: /保存视图/ });
  const selectedLabel = page.locator('.ant-select').filter({ has: page.getByRole('combobox', { name: '已保存视图' }) });

  // trim 后保存；第二次保存另一视图。
  await nameInput.fill('  O2 工具条甲  ');
  await saveButton.click();
  await expect(nameInput).toHaveValue('');
  let views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条甲']);
  await nameInput.fill('O2 工具条乙');
  await saveButton.click();
  await expect(nameInput).toHaveValue('');
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条甲', 'O2 工具条乙']);
  await expect(selectedLabel).toContainText('O2 工具条乙');

  // 行内输入另一个已有视图名：原来会静默覆盖 → 现在点名确认；取消不写、输入保留、选中视图不变。
  await nameInput.fill('O2 工具条甲');
  await saveButton.click();
  const overwrite = overwriteDialog(page);
  await expect(overwrite).toBeVisible();
  await expect(overwrite).toContainText('已存在名为「O2 工具条甲」的视图，是否覆盖？');
  await overwrite.getByRole('button', { name: /取\s*消/ }).click();
  await expect(overwrite).toHaveCount(0);
  await expect(nameInput).toHaveValue('O2 工具条甲');
  await expect(selectedLabel).toContainText('O2 工具条乙');
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条甲', 'O2 工具条乙']);

  // 确认「覆盖」→ 按既有 model.save 覆盖并选中（不新增重复项），行内输入清空。
  await saveButton.click();
  await expect(overwrite).toBeVisible();
  await overwrite.getByRole('button', { name: /覆\s*盖/ }).click();
  await expect(overwrite).toHaveCount(0);
  await expect(nameInput).toHaveValue('');
  await expect(selectedLabel).toContainText('O2 工具条甲');
  views = (await storedViews(page, AUDIT_VIEWS))!;
  // 既有 model.save 覆盖语义：过滤旧项后追加，顺序变为「乙、甲」，不产生重复项。
  expect(views.map((view) => view.name)).toEqual(['O2 工具条乙', 'O2 工具条甲']);

  // 当前选中「O2 工具条甲」：输入同名保存 = 原地更新，不弹覆盖确认。
  await nameInput.fill('O2 工具条甲');
  await saveButton.click();
  await expect(nameInput).toHaveValue('');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条乙', 'O2 工具条甲']);

  // 空/仅空白/「全部」：拒绝并字段提示（role=alert + aria-invalid + aria-describedby），不写入、不弹确认。
  await nameInput.fill(' 全部 ');
  await saveButton.click();
  let alert = page.getByRole('alert');
  await expect(alert).toHaveText('请输入非空名称，不能使用「全部」。');
  await expect(nameInput).toHaveAttribute('aria-invalid', 'true');
  await expect(nameInput).toHaveAttribute('aria-describedby', /.+/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o2-toolbar-field-error-1440.png',
    animations: 'disabled',
  });
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条乙', 'O2 工具条甲']);
  await nameInput.fill('   ');
  await nameInput.press('Enter');
  alert = page.getByRole('alert');
  await expect(alert).toHaveText('请输入非空名称，不能使用「全部」。');
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条乙', 'O2 工具条甲']);
  await nameInput.fill('');
  await nameInput.press('Enter');
  // 空名回车同样拒绝并保留字段提示（不写入）。
  await expect(alert).toHaveText('请输入非空名称，不能使用「全部」。');
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条乙', 'O2 工具条甲']);

  // 重命名仍 Dialog：严格拒绝重名；合法改名后选中新名。
  await page.getByRole('button', { name: /重命名视图/ }).click();
  let dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '新视图名称' }) });
  await expect(dialog).toBeVisible();
  const renameInput = dialog.getByRole('textbox', { name: '新视图名称' });
  await expect(renameInput).toHaveValue('O2 工具条甲');
  await renameInput.fill('O2 工具条乙');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(dialog.getByRole('alert')).toHaveText('此视图名称已存在，请换一个名称。');
  await expect(dialog).toBeVisible();
  await renameInput.fill('O2 工具条甲改');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(selectedLabel).toContainText('O2 工具条甲改');
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条乙', 'O2 工具条甲改']);

  // A28：删除单条保存视图走 Popconfirm（非 Modal）：取消不删；确认删除后选择归位「全部」。
  await page.getByRole('button', { name: /删除视图/ }).click();
  let pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('O2 工具条甲改');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await pop.getByRole('button', { name: /取\s*消/ }).click();
  await expect(pop).toBeHidden();
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条乙', 'O2 工具条甲改']);
  await page.getByRole('button', { name: /删除视图/ }).click();
  pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(pop).toBeVisible();
  await pop.getByRole('button', { name: /删\s*除/ }).click();
  await expect(pop).toBeHidden();
  await expect(selectedLabel).toContainText('全部');
  views = (await storedViews(page, AUDIT_VIEWS))!;
  expect(views.map((view) => view.name)).toEqual(['O2 工具条乙']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('P0-7 HintIconButton：focus/hover 显示提示、aria-describedby 指向气泡、Esc 可关；disabled 按钮外层可聚焦', async ({
  page,
}) => {
  test.setTimeout(180000);
  // 1) 启用态：报表视图菜单的「清除默认视图筛选」HintIconButton（存在默认视图但当前未激活时展示）。
  const trigger = await reportReady(page, 'product=RPT-P');
  await trigger.click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  let dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: '视图名称' }) });
  await dialog.getByRole('textbox', { name: '视图名称' }).fill('O2 提示默认');
  await dialog.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await trigger.click();
  await page.getByRole('menuitem', { name: '设为默认视图' }).click();
  await expect(page.getByText('已将「O2 提示默认」设为默认视图')).toBeVisible();
  await reportReady(page, 'product=RPT-NOT-DEFAULT');
  const defaultState = page.getByTestId('report-view-default');
  await expect(defaultState).toBeVisible({ timeout: 20000 });
  const hintButton = page.getByTestId('report-view-clear-default');
  await expect(hintButton).toBeVisible();
  const tooltip = page.getByRole('tooltip');
  await hintButton.hover();
  await expect(tooltip).toHaveText('清除默认视图筛选');
  const hoverId = await tooltip.getAttribute('id');
  expect(hoverId).toBeTruthy();
  expect((await hintButton.getAttribute('aria-describedby'))?.split(/\s+/)).toContain(hoverId);
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  await page.mouse.move(0, 0);
  await hintButton.focus();
  await expect(hintButton).toBeFocused();
  await expect(tooltip).toHaveText('清除默认视图筛选');
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o2-hint-focus-1440.png',
    animations: 'disabled',
  });
  const focusId = await tooltip.getAttribute('id');
  expect((await hintButton.getAttribute('aria-describedby'))?.split(/\s+/)).toContain(focusId);
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  await hintButton.blur();

  // 2) 禁用态：货主「作业设置」抽屉内首行的上移 HintIconButton（disabled）必须由可聚焦外层承接 focus/hover。
  await page.goto('/master-data?tab=owners');
  await expect(page.locator('aside.ant-layout-sider')).toBeVisible({ timeout: 120000 });
  const settingButton = page.getByRole('button', { name: /^作业设置 / }).first();
  await expect(settingButton).toBeVisible({ timeout: 60000 });
  await settingButton.click();
  const drawer = page.getByTestId('owner-capability-drawer');
  await expect(drawer).toBeVisible({ timeout: 30000 });
  const wrapper = drawer.locator('[data-hint-focusable]').first();
  await expect(wrapper).toBeVisible({ timeout: 30000 });
  const wrapperInfo = await wrapper.evaluate((element) => ({
    tag: element.tagName,
    tabIndex: element.getAttribute('tabindex'),
    label: element.getAttribute('aria-label'),
    role: element.getAttribute('role'),
    innerDisabled: element.querySelector('button')?.disabled ?? null,
  }));
  expect(wrapperInfo.tag).toBe('SPAN');
  expect(wrapperInfo.tabIndex).toBe('0');
  expect(wrapperInfo.label).toBeTruthy();
  expect(wrapperInfo.role).not.toBe('button');
  expect(wrapperInfo.innerDisabled).toBe(true);
  await wrapper.focus();
  await expect(wrapper).toBeFocused();
  await expect(tooltip).toHaveText(wrapperInfo.label!);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o2-disabled-hint-focus-1440.png',
    animations: 'disabled',
  });
  const disabledTooltipId = await tooltip.getAttribute('id');
  expect((await wrapper.getAttribute('aria-describedby'))?.split(/\s+/)).toContain(disabledTooltipId);
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  await wrapper.blur();
  await wrapper.hover();
  await expect(tooltip).toHaveText(wrapperInfo.label!);
  await page.mouse.move(0, 0);
});

test('P0-7 F-01 Tag：无 tabIndex 的 antd Tag 自动外包可聚焦层，键盘 focus 显示提示，aria-label/aria-describedby 可读', async ({
  page,
}) => {
  test.setTimeout(180000);
  await seedPendingFeeEvent(page);
  await page.goto('/billing/fees?status=pending_price');
  const feesPage = page.getByTestId('billing-fees-page');
  await expect(feesPage).toBeVisible({ timeout: 90000 });
  // 「待定价」金额 Tag 由 HintTooltip 自动包出 tabIndex=0 的可聚焦外层（修复前没有外层、只能 hover）。
  const wrapper = feesPage.locator('[data-hint-focusable]').filter({ hasText: '待定价' }).first();
  await expect(wrapper).toBeVisible({ timeout: 30000 });
  const info = await wrapper.evaluate((element) => ({
    tag: element.tagName,
    tabIndex: element.getAttribute('tabindex'),
    label: element.getAttribute('aria-label'),
    role: element.getAttribute('role'),
    text: element.textContent?.trim(),
    innerTagText: element.querySelector('.ant-tag')?.textContent?.trim() ?? null,
  }));
  expect(info.tag).toBe('SPAN');
  expect(info.tabIndex).toBe('0');
  expect(info.label).toBe('待定价');
  expect(info.role).not.toBe('button');
  expect(info.text).toBe('待定价');
  expect(info.innerTagText).toBe('待定价');
  const tooltip = page.getByRole('tooltip');
  await wrapper.focus();
  await expect(wrapper).toBeFocused();
  await expect(tooltip).toHaveText(PENDING_PRICE_HINT);
  const tooltipId = await tooltip.getAttribute('id');
  expect(tooltipId).toBeTruthy();
  expect((await wrapper.getAttribute('aria-describedby'))?.split(/\s+/)).toContain(tooltipId);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o2-fix-tag-focus-1440.png',
    animations: 'disabled',
  });
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  // hover 仍可见（原有 hover 行为不回归）。
  await wrapper.blur();
  await page.mouse.move(0, 0);
  await wrapper.hover();
  await expect(tooltip).toHaveText(PENDING_PRICE_HINT);
  await page.mouse.move(0, 0);
});

test.describe('P0-7 触屏上下文', () => {
  test.use({ hasTouch: true });

  test('P0-7 触屏点按：disabled HintIconButton 的可聚焦外层 tap 后聚焦并显示提示', async ({ page }) => {
    test.setTimeout(180000);
    const tooltip = page.getByRole('tooltip');
    // 作业设置抽屉内 disabled 上移按钮的可聚焦外层：触屏点按聚焦即显示提示（不触发禁用按钮的点击）。
    await page.goto('/master-data?tab=owners');
    await expect(page.locator('aside.ant-layout-sider')).toBeVisible({ timeout: 120000 });
    const settingButton = page.getByRole('button', { name: /^作业设置 / }).first();
    await expect(settingButton).toBeVisible({ timeout: 60000 });
    await settingButton.tap();
    const drawer = page.getByTestId('owner-capability-drawer');
    await expect(drawer).toBeVisible({ timeout: 30000 });
    const wrapper = drawer.locator('[data-hint-focusable]').first();
    await expect(wrapper).toBeVisible({ timeout: 30000 });
    const label = await wrapper.getAttribute('aria-label');
    expect(label).toBeTruthy();
    await wrapper.tap();
    await expect(wrapper).toBeFocused();
    await expect(tooltip).toHaveText(label!);
    await expect(wrapper).toHaveAttribute('aria-describedby', /.+/);

    // t17/F-01：antd Tag（待定价）自动外包的可聚焦层，触屏点按同样聚焦并显示提示。
    await seedPendingFeeEvent(page);
    await page.goto('/billing/fees?status=pending_price');
    const feesPage = page.getByTestId('billing-fees-page');
    await expect(feesPage).toBeVisible({ timeout: 90000 });
    const tagWrapper = feesPage.locator('[data-hint-focusable]').filter({ hasText: '待定价' }).first();
    await expect(tagWrapper).toBeVisible({ timeout: 30000 });
    await expect(tagWrapper).toHaveAttribute('aria-label', '待定价');
    await tagWrapper.tap();
    await expect(tagWrapper).toBeFocused();
    await expect(tooltip).toHaveText(PENDING_PRICE_HINT);
    const tagTooltipId = await tooltip.getAttribute('id');
    expect((await tagWrapper.getAttribute('aria-describedby'))?.split(/\s+/)).toContain(tagTooltipId);
  });
});
