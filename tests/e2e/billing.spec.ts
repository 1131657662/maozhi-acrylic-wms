import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, request as playwrightRequest, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { createTestDatabase } from '../../scripts/mysql/test-database';
import { seedDemo } from '../../apps/api/src/db/seed-test';
import { createApp } from '../../apps/api/src/app';
import { setBillingClockForTests } from '../../apps/api/src/features/billing/clock';
import { test } from './list-test';
import { signInAs } from './session';

const side = (page: Page) => page.locator('aside.ant-layout-sider');
const BILLING_PAGES = [
  { path: '/billing/settlement', root: 'billing-settlement-page', title: '费用结算', shot: 'settlement' },
  { path: '/billing/fees', root: 'billing-fees-page', title: '附加费用', shot: 'fees' },
  { path: '/billing/invoices', root: 'billing-invoices-page', title: '费用单据', shot: 'invoices' },
  { path: '/billing/settings', root: 'billing-settings-page', title: '计费设置', shot: 'settings' },
] as const;

async function expectNoPageOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

async function pickFirstActiveOwner(page: Page): Promise<void> {
  await page.getByTestId('settings-owner-select').locator('.ant-select').click();
  const option = page.locator('.ant-select-dropdown:visible .ant-select-item-option').first();
  await expect(option).toBeVisible({ timeout: 60_000 });
  await option.click();
}

test('BILL-WEB 四入口：独立「费用管理」侧栏组 4 项、标题/面包屑与路由可达', async ({ page }) => {
  await page.goto('/billing/settlement');
  await expect(page.getByTestId('billing-settlement-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: '费用结算', exact: true })).toBeVisible();
  const group = side(page).getByRole('menuitem', { name: '费用管理', exact: true });
  await expect(group).toBeVisible();
  for (const item of ['费用结算', '附加费用', '费用单据', '计费设置']) {
    await expect(side(page).getByRole('link', { name: item, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('navigation', { name: '面包屑' })).toContainText('费用管理');
  await expect(side(page).getByRole('link', { name: '费用结算', exact: true }).locator('.sidebar-item-icon')).toHaveCount(1);
  for (const item of BILLING_PAGES) {
    await page.goto(item.path);
    await expect(page.getByTestId(item.root)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('heading', { name: item.title, exact: true })).toBeVisible();
  }
});

test('BILL-WEB 1440×960 / 1280×800：四页无整页横滚并留存视觉证据', async ({ page }) => {
  test.setTimeout(120_000);
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const item of BILLING_PAGES) {
      await page.goto(item.path);
      await expect(page.getByTestId(item.root)).toBeVisible({ timeout: 60_000 });
      await expectNoPageOverflow(page);
      await page.screenshot({
        path: `.local/evidence/billing-visual/billing-${item.shot}-${width}.png`,
        animations: 'disabled',
      });
    }
  }
});

test('BILL-WEB 附加费用登记抽屉与费用单据无额外主操作', async ({ page }) => {
  await page.goto('/billing/fees');
  await expect(page.getByTestId('billing-fees-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('fee-status-tabs')).toBeVisible();
  for (const tab of ['全部', '待定价', '待入账', '已转下期', '已入账']) {
    await expect(page.getByTestId('fee-status-tabs').getByRole('tab', { name: new RegExp(`^${tab}`) })).toBeVisible();
  }
  const create = page.getByTestId('fee-create');
  await expect(create).toBeEnabled();
  await create.click();
  await expect(page.locator('.ant-drawer-title')).toContainText('记一笔费用');
  const drawer = page.getByRole('dialog').filter({ hasText: '记一笔费用' });
  await expect(drawer.getByText('归属与发生')).toBeVisible();
  await expect(drawer.getByText('事项', { exact: true })).toBeVisible();
  await expect(drawer.getByText('金额', { exact: true })).toBeVisible();
  await expect(drawer.getByText('说明', { exact: true })).toBeVisible();
  await page.screenshot({ path: '.local/evidence/billing-visual/billing-fees-drawer-1440.png', animations: 'disabled' });
  // Ant Design 会在两个中文字符按钮文案间插入空格，按可见可访问名称匹配「取 消」。
  await drawer.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(page.locator('.ant-drawer-open')).toHaveCount(0);

  await page.goto('/billing/invoices');
  await expect(page.getByTestId('billing-invoices-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('billing-invoices-page').locator('.ant-btn-primary')).toHaveCount(0);
  await expect(page.getByTestId('invoice-filters')).toBeVisible();
});

test('BILL-WEB 计费设置：未选货主不可保存、选货主后七区块可达、开账基线区块可见', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/billing/settings');
  await expect(page.getByTestId('billing-settings-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('settings-save')).toBeDisabled();
  await pickFirstActiveOwner(page);
  const settingsNav = page.getByRole('navigation', { name: '设置项' });
  for (const section of ['仓库计费', '总览', '装卸费', '装柜费', '附加费用', '开账基线', '变更记录']) {
    await expect(settingsNav.getByRole('menuitem', { name: section, exact: true })).toBeVisible();
  }
  await settingsNav.getByRole('menuitem', { name: '开账基线', exact: true }).click();
  await expect(page.getByTestId('baseline-status-strip')).toBeVisible();
  await expect(page.getByText('开账基准日为 2027-01-01').first()).toBeVisible();
  await expect(page.getByTestId('settings-save')).toBeDisabled();
  await page.screenshot({ path: '.local/evidence/billing-visual/billing-settings-baseline-1440.png', animations: 'disabled' });
  await settingsNav.getByRole('menuitem', { name: '总览', exact: true }).click();
  await expect(page.getByTestId('settings-overview')).toBeVisible();
  await expect(page.getByTestId('settings-save')).toBeDisabled();
});

test('BILL-WEB 操作员：设置只读禁用说明、仍可进入费用登记', async ({ page }) => {
  test.setTimeout(120_000);
  const username = `e2e-billing-${randomUUID().slice(0, 8)}`;
  const password = 'Operator-billing-e2e-password';
  const created = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: '计费验收仓管员', password, role: 'operator' },
  });
  expect(created.status()).toBe(200);
  await page.context().clearCookies();
  await signInAs(page, username, password);

  await page.goto('/billing/settings');
  await expect(page.getByTestId('billing-settings-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('仅管理员可维护计费设置').first()).toBeVisible();
  await pickFirstActiveOwner(page);
  await expect(page.getByTestId('settings-save')).toBeDisabled();
  await expect(page.getByText('仅管理员可维护计费设置').first()).toBeVisible();

  await page.goto('/billing/fees');
  await expect(page.getByTestId('billing-fees-page')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('fee-create')).toBeEnabled();
  await expect(page.getByText('仓管员可登记费用')).toBeVisible();
});

test('BILL-WEB 真实后端：选货主→试算→费用汇总/两版对比/装柜核对/确认弹窗可达并重拍截图', async ({ page, context }) => {
  test.setTimeout(180_000);
  const dbFixture = await createTestDatabase();
  await seedDemo(dbFixture.db, 'test-only-password');
  setBillingClockForTests(() => new Date('2027-02-01T04:00:00.000Z'));
  const app = createApp(dbFixture.db, [E2E_WEB_ORIGIN]);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const apiBase = `http://127.0.0.1:${port}`;
  let api: Awaited<ReturnType<typeof playwrightRequest.newContext>> | null = null;
  try {
    const owner = 'SYN-E2E-W3', warehouse = 'SYN-E2E-WH3', product = 'SYN-E2E-P3';
    await dbFixture.db.run(`INSERT INTO master_owners(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [owner, '合成结算E2E货主']);
    await dbFixture.db.run(`INSERT INTO master_warehouses(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [warehouse, '合成收费仓W3']);
    await dbFixture.db.run(`INSERT INTO master_products(code,owner_code,name,model,active,created_at,updated_at) VALUES(?,?,?,'E2E-M',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [product, owner, '合成结算E2E商品']);
    const productId = String((await dbFixture.db.get('SELECT id FROM master_products WHERE code=?', [product]))!.id);
    const oid = 'syn-e2e-o-1', olid = 'syn-e2e-ol-1', tid = randomUUID(), sid = randomUUID(), opid = randomUUID();
    await dbFixture.db.run(`INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at) VALUES(?,'outbound.confirm',?,'合成E2E出库','owner',UTC_TIMESTAMP(3))`, [opid, oid]);
    await dbFixture.db.run(`INSERT INTO outbound_orders(id,order_no,owner_code,warehouse_code,vehicle_no,status,revision,created_at,source_del_flag,business_date) VALUES(?,?,?,?,'合成E2E车牌','confirmed',0,UTC_TIMESTAMP(3),0,'2027-01-10')`, [oid, 'SYN-E2E-OUT-1', owner, warehouse]);
    await dbFixture.db.run(`INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,source_del_flag,measure_mode,line_position) VALUES(?,?,?,?,?,?,10,1.0000,0,'package_tonne',0)`, [olid, oid, owner, product, productId, '合成结算E2E商品']);
    await dbFixture.db.run(`INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,business_date,opened_by,opened_at,closed_by,closed_at,container_no,container_type) VALUES(?,?,1,'confirmed','合成E2E车牌','2027-01-10','owner',UTC_TIMESTAMP(3),'owner',UTC_TIMESTAMP(3),'E2E 123456','large')`, [tid, oid]);
    await dbFixture.db.run(`INSERT INTO outbound_shipments(id,order_id,trip_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id) VALUES(?,?,?,1,'合成E2E车牌',UTC_TIMESTAMP(3),'2027-01-10','owner',?)`, [sid, oid, tid, opid]);
    await dbFixture.db.run(`INSERT INTO outbound_shipment_lines(shipment_id,order_line_id,line_disposition,packages,weight_grams) VALUES(?,?,'shipped',10,1000000)`, [sid, olid]);

    api = await playwrightRequest.newContext({ baseURL: apiBase });
    const login = await api.post('/api/v1/auth/login', { headers: { Origin: E2E_WEB_ORIGIN }, data: { username: 'owner', password: 'test-only-password', channel: 'web' } });
    expect(login.status()).toBe(200);
    const call = (method: 'post' | 'put', route: string, body: unknown) => api![method](`/api/v1${route}`, {
      headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() }, data: body,
    });
    const base = await call('post', '/billing/opening-baselines', { ownerCode: owner, warehouseCode: warehouse, effectiveFrom: '2027-01-01',
      sourceDescription: '合成E2E期初声明', lines: [{ productCode: product, packages: 10, weightTonnes: '1.0000' }] });
    expect(base.status()).toBe(200);
    const baseJson = await base.json();
    expect((await call('post', `/billing/opening-baselines/${baseJson.data.id}/confirm`, { revision: 0, differenceReason: '合成E2E差异已核对' })).status()).toBe(200);
    for (const [feeType, unitPrice] of [['storage_ton_day', '1.000000'], ['container_large', '100.00']] as const) {
      expect((await call('post', '/billing/price-versions', { ownerCode: owner, warehouseCode: null, feeType, unit: '元', unitPrice, effectiveFrom: '2027-01-01' })).status()).toBe(200);
    }
    expect((await call('put', `/billing/settings/owners/${owner}/warehouses/${warehouse}/months/2027-01`, { revision: 0, mode: 'ton_day' })).status()).toBe(200);
    expect((await call('put', `/billing/settings/owners/${owner}`, { revision: 0, defaultAlgorithm: 'tonnage', precision: 2, roundingScope: 'split',
      containerPricingMode: 'uniform', warehousePriorities: [{ warehouseCode: warehouse, priorityNo: 1 }] })).status()).toBe(200);

    const storage = await api.storageState();
    await context.clearCookies();
    await context.addCookies(storage.cookies.map((cookie) => ({ ...cookie, domain: '127.0.0.1' })));
    await page.clock.setFixedTime(new Date('2027-02-01T04:00:00.000Z'));
    await page.route('**/api/**', async (route) => {
      const original = route.request().url();
      const url = new URL(original);
      try {
        const response = await route.fetch({ url: `${apiBase}${url.pathname}${url.search}` });
        await route.fulfill({ response });
      } catch {
        await route.abort();
      }
    });
    await page.goto('/billing/settlement');
    await expect(page.getByTestId('billing-settlement-page')).toBeVisible({ timeout: 60_000 });
    const criteria = page.getByTestId('settlement-criteria');
    await criteria.getByRole('combobox', { name: '货主' }).click();
    const settingsLoaded = page.waitForResponse((res) => res.url().includes('/api/v1/billing/settings') && res.url().includes(owner));
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '合成结算E2E货主' }).click();
    await settingsLoaded;
    await expect(criteria).toContainText('合成结算E2E货主');
    await page.getByTestId('settlement-trial').click();
    await expect(page.getByTestId('settlement-stats')).toContainText('131.00', { timeout: 30_000 });
    await expect(page.getByTestId('settlement-summary-table')).toContainText('仓储吨天费');
    await expect(page.getByTestId('settlement-summary-table')).toContainText('装柜费');
    await expect(page.getByTestId('settlement-confirm')).toBeEnabled();
    const shot = async (name: string, width: number) => {
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
      await page.screenshot({ path: `.local/evidence/billing-visual/r3-settlement-${name}-${width}.png`, animations: 'disabled' });
    };
    await shot('result', 1440);
    await page.getByTestId('settlement-tabs').getByRole('tab', { name: '两版对比' }).click();
    await expect(page.getByTestId('settlement-variant-tonnage')).toBeVisible();
    await expect(page.getByTestId('settlement-variant-model')).toBeVisible();
    await expect(page.getByTestId('settlement-variant-tonnage')).toContainText('131.00');
    await shot('compare', 1440);
    await page.getByTestId('settlement-tabs').getByRole('tab', { name: '装柜核对与逐月明细' }).click();
    await expect(page.getByTestId('settlement-container-table')).toContainText('E2E 123456');
    await expect(page.getByTestId('settlement-container-table')).toContainText('100.00');
    await page.getByTestId('settlement-container-table').locator('.ant-table-row').filter({ hasText: 'E2E 123456' }).scrollIntoViewIfNeeded();
    await shot('container', 1440);
    await page.getByTestId('settlement-confirm').click();
    const confirmModal = page.getByTestId('settlement-confirm-modal');
    await expect(confirmModal).toBeVisible();
    await expect(confirmModal).toContainText('131.00');
    await confirmModal.getByRole('checkbox').click();
    await expect(confirmModal.getByRole('checkbox')).toBeChecked();
    await expect(page.getByTestId('settlement-confirm-submit')).toBeEnabled();
    await shot('confirm', 1440);
    await page.locator('.ant-modal-close').click();
    await expect(page.getByTestId('settlement-confirm-modal')).toHaveCount(0);
    await page.getByTestId('settlement-tabs').getByRole('tab', { name: '费用汇总' }).click();
    await expect(page.getByTestId('settlement-summary-table')).toBeVisible();
    await shot('result', 1280);
    await page.getByTestId('settlement-tabs').getByRole('tab', { name: '两版对比' }).click();
    await expect(page.getByTestId('settlement-variant-model')).toBeVisible();
    await shot('compare', 1280);
    await page.getByTestId('settlement-tabs').getByRole('tab', { name: '装柜核对与逐月明细' }).click();
    await expect(page.getByTestId('settlement-container-table')).toContainText('E2E 123456');
    await page.getByTestId('settlement-container-table').locator('.ant-table-row').filter({ hasText: 'E2E 123456' }).scrollIntoViewIfNeeded();
    await shot('container', 1280);
    await page.getByTestId('settlement-confirm').click();
    await expect(confirmModal).toBeVisible();
    await expect(confirmModal).toContainText('131.00');
    await confirmModal.getByRole('checkbox').click();
    await expect(confirmModal.getByRole('checkbox')).toBeChecked();
    await expect(page.getByTestId('settlement-confirm-submit')).toBeEnabled();
    await shot('confirm', 1280);
  } finally {
    if (api) await api.dispose();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    setBillingClockForTests(null);
    await dbFixture.dispose();
  }
});

test('BILL-RV F-RV-04 入库详情/出库详情/实际趟次三入口：已确认来源只读带入同一 FeeFormDrawer，草稿无入口，管理员与 operator 可用', async ({ page, context }) => {
  test.setTimeout(180_000);
  const dbFixture = await createTestDatabase();
  await seedDemo(dbFixture.db, 'test-only-password');
  setBillingClockForTests(() => new Date('2027-02-01T04:00:00.000Z'));
  const app = createApp(dbFixture.db, [E2E_WEB_ORIGIN]);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const apiBase = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let api: Awaited<ReturnType<typeof playwrightRequest.newContext>> | null = null;
  try {
    const owner = 'RV-E2E', wh = 'RV-E2E-WH', product = 'RV-E2E-P', receiptId = 'rv-e2e-in-1', draftId = 'rv-e2e-draft-1', orderId = 'rv-e2e-out-1';
    await dbFixture.db.run(`INSERT INTO master_owners(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [owner, '费用入口验证货主']);
    await dbFixture.db.run(`INSERT INTO master_warehouses(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [wh, '费用入口验证仓']);
    await dbFixture.db.run(`INSERT INTO master_products(code,owner_code,name,model,active,created_at,updated_at) VALUES(?,?,?,'RV-E2E-M',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [product, owner, '费用入口验证商品']);
    await dbFixture.db.run(`INSERT INTO master_customers(code,name,active,created_at,updated_at) VALUES('RV-E2E-CUST','费用入口客户',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    const pid = String((await dbFixture.db.get('SELECT id FROM master_products WHERE code=?', [product]))!.id);
    await dbFixture.db.run(`INSERT INTO inbound_receipts(id,receipt_no,owner_code,warehouse_code,created_by,created_at,status,posting_state,business_date,source_del_flag,correction_revision) VALUES(?,?,?,?,'owner',UTC_TIMESTAMP(3),'confirmed','confirmed','2027-01-10',0,0)`, [receiptId, 'RV-E2E-IN-1', owner, wh]);
    await dbFixture.db.run(`INSERT INTO inbound_lines(id,receipt_id,owner_code,product_code,product_id,packages,weight_tonnes,measure_mode,source_del_flag) VALUES(?,?,?,?,?,10,1.0000,'package_tonne',0)`, ['rv-e2e-inl-1', receiptId, owner, product, pid]);
    await dbFixture.db.run(`INSERT INTO inbound_receipts(id,receipt_no,owner_code,warehouse_code,created_by,created_at,status,posting_state,business_date,source_del_flag,correction_revision) VALUES(?,?,?,?,'owner',UTC_TIMESTAMP(3),'pending','pending','2027-01-11',0,0)`, [draftId, 'RV-E2E-DRAFT-1', owner, wh]);
    const tripId = randomUUID();
    const olid = 'rv-e2e-ol-1', sid = randomUUID(), opid = randomUUID();
    await dbFixture.db.run(`INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at) VALUES(?,'outbound.confirm',?,'费用入口E2E出库','owner',UTC_TIMESTAMP(3))`, [opid, orderId]);
    await dbFixture.db.run(`INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,warehouse_name_snapshot,vehicle_no,status,revision,created_at,source_del_flag,business_date) VALUES(?,?,?,?,?,?,?,?,'费用入口车牌','confirmed',0,UTC_TIMESTAMP(3),0,'2027-01-12')`, [orderId, 'RV-E2E-OUT-1', '费用入口客户', 'RV-E2E-CUST', owner, '费用入口验证货主', wh, '费用入口验证仓']);
    await dbFixture.db.run(`INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,source_del_flag,measure_mode,line_position) VALUES(?,?,?,?,?,?,10,1.0000,0,'package_tonne',0)`, [olid, orderId, owner, product, pid, '费用入口验证商品']);
    await dbFixture.db.run(`INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,business_date,opened_by,opened_at,closed_by,closed_at,container_no,container_type) VALUES(?,?,1,'confirmed','费用入口车牌','2027-01-12','owner',UTC_TIMESTAMP(3),'owner',UTC_TIMESTAMP(3),NULL,NULL)`, [tripId, orderId]);
    await dbFixture.db.run(`INSERT INTO outbound_shipments(id,order_id,trip_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id) VALUES(?,?,?,1,'费用入口车牌',UTC_TIMESTAMP(3),'2027-01-12','owner',?)`, [sid, orderId, tripId, opid]);
    await dbFixture.db.run(`INSERT INTO outbound_shipment_lines(shipment_id,order_line_id,line_disposition,packages,weight_grams) VALUES(?,?,'shipped',10,1000000)`, [sid, olid]);

    api = await playwrightRequest.newContext({ baseURL: apiBase });
    expect((await api.post('/api/v1/auth/login', { headers: { Origin: E2E_WEB_ORIGIN }, data: { username: 'owner', password: 'test-only-password', channel: 'web' } })).status()).toBe(200);
    const storage = await api.storageState();
    await context.clearCookies();
    await context.addCookies(storage.cookies.map((cookie) => ({ ...cookie, domain: '127.0.0.1' })));
    await page.clock.setFixedTime(new Date('2027-02-01T04:00:00.000Z'));
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      try { await route.fulfill({ response: await route.fetch({ url: `${apiBase}${url.pathname}${url.search}` }) }); } catch { await route.abort(); }
    });
    const events = async () => (await (await api!.get(`/api/v1/billing/fee-events?ownerCode=${owner}`)).json()).data.items as any[];
    const assertLocked = async (dialog: any) => {
      await expect(dialog.getByRole('combobox', { name: '货主' })).toBeDisabled();
      await expect(dialog.getByRole('combobox', { name: '仓库' })).toBeDisabled();
      await expect(dialog.getByRole('textbox', { name: '发生日' })).toBeDisabled();
      await expect(dialog.getByTestId('fee-source')).toContainText('来源');
    };

    await page.goto(`/inbound/${receiptId}`);
    await expect(page.getByTestId('inbound-fee-entry')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('inbound-fee-entry').click();
    let dialog = page.getByRole('dialog').filter({ hasText: '记一笔费用' });
    await expect(dialog).toBeVisible();
    await assertLocked(dialog);
    await expect(dialog.getByRole('combobox', { name: '名称' })).toHaveValue('入库附加费');
    await expect(dialog.getByRole('textbox', { name: '事由' })).toHaveValue('来源入库单 RV-E2E-IN-1');
    await dialog.getByRole('spinbutton', { name: '应收金额' }).fill('12.34');
    await page.screenshot({ path: '.local/evidence/billing-visual/rv-inbound-fee-drawer-1440.png', animations: 'disabled' });
    await dialog.getByTestId('fee-save').click();
    await expect(dialog).toHaveCount(0);
    let list = await events();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ ownerCode: owner, warehouseCode: wh, occurredOn: '2027-01-10', sourceType: 'inbound', sourceDocumentId: receiptId, receivable: '12.34' });

    await page.goto(`/inbound/${draftId}`);
    await expect(page.getByRole('heading', { name: 'RV-E2E-DRAFT-1' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('inbound-fee-entry')).toHaveCount(0);

    await page.goto(`/outbound/${orderId}`);
    await expect(page.getByTestId('outbound-fee-entry')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('outbound-fee-entry').click();
    dialog = page.getByRole('dialog').filter({ hasText: '记一笔费用' });
    await expect(dialog).toBeVisible();
    await assertLocked(dialog);
    await expect(dialog.getByRole('combobox', { name: '名称' })).toHaveValue('出库附加费');
    await dialog.getByRole('spinbutton', { name: '应收金额' }).fill('5.00');
    await page.screenshot({ path: '.local/evidence/billing-visual/rv-outbound-fee-drawer-1440.png', animations: 'disabled' });
    await dialog.getByTestId('fee-save').click();
    await expect(dialog).toHaveCount(0);
    list = await events();
    expect(list).toHaveLength(2);
    expect(list.find((event) => event.sourceType === 'outbound')).toMatchObject({ sourceDocumentId: orderId, occurredOn: '2027-01-12', receivable: '5.00' });

    const tripEntry = page.getByTestId(`trip-fee-entry-${tripId}`);
    await expect(tripEntry).toBeVisible();
    await tripEntry.click();
    dialog = page.getByRole('dialog').filter({ hasText: '记一笔费用' });
    await expect(dialog).toBeVisible();
    await assertLocked(dialog);
    await expect(dialog.getByRole('combobox', { name: '名称' })).toHaveValue('出库趟次附加费');
    await expect(dialog.getByRole('textbox', { name: '事由' })).toHaveValue('来源出库单 RV-E2E-OUT-1 第1趟');
    await dialog.getByRole('spinbutton', { name: '应收金额' }).fill('7.50');
    await page.screenshot({ path: '.local/evidence/billing-visual/rv-trip-fee-drawer-1440.png', animations: 'disabled' });
    await dialog.getByTestId('fee-save').click();
    await expect(dialog).toHaveCount(0);
    list = await events();
    expect(list).toHaveLength(3);
    expect(list.find((event) => event.sourceType === 'outbound_trip')).toMatchObject({ sourceDocumentId: orderId, sourceTripId: tripId, occurredOn: '2027-01-12', receivable: '7.50' });

    const username = `rv-operator-${randomUUID().slice(0, 6)}`;
    const created = await api.post('/api/v1/accounts', { headers: { Origin: E2E_WEB_ORIGIN }, data: { username, displayName: '费用入口仓管员', password: 'Operator-rv-e2e-password', role: 'operator' } });
    expect(created.status()).toBe(200);
    const operator = await playwrightRequest.newContext({ baseURL: apiBase });
    try {
      expect((await operator.post('/api/v1/auth/login', { headers: { Origin: E2E_WEB_ORIGIN }, data: { username, password: 'Operator-rv-e2e-password', channel: 'web' } })).status()).toBe(200);
      await context.clearCookies();
      await context.addCookies((await operator.storageState()).cookies.map((cookie) => ({ ...cookie, domain: '127.0.0.1' })));
      await page.goto(`/inbound/${receiptId}`);
      await expect(page.getByTestId('inbound-fee-entry')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('inbound-fee-entry').click();
      dialog = page.getByRole('dialog').filter({ hasText: '记一笔费用' });
      await expect(dialog).toBeVisible();
      await assertLocked(dialog);
      await expect(dialog.getByRole('button', { name: /^取\s*消$/ })).toBeVisible();
    } finally { await operator.dispose(); }
  } finally {
    if (api) await api.dispose();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    setBillingClockForTests(null);
    await dbFixture.dispose();
  }
});

test('BILL-RV F-RV-05 开账基线抽屉 Esc dirty/未 dirty：未修改直接关闭，修改必须确认放弃才关闭且重置手工输入', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/billing/settings');
  await expect(page.getByTestId('billing-settings-page')).toBeVisible({ timeout: 60_000 });
  await pickFirstActiveOwner(page);
  const settingsNav = page.getByRole('navigation', { name: '设置项' });
  await settingsNav.getByRole('menuitem', { name: '开账基线', exact: true }).click();
  await expect(page.getByTestId('baseline-status-strip')).toBeVisible();
  const newDraft = page.getByTestId('baseline-new-draft');
  await expect(newDraft).toBeVisible();
  await expect(newDraft).toBeEnabled();
  // 未 dirty：Esc 直接关闭，不弹未保存确认
  await newDraft.click();
  await expect(page.getByTestId('baseline-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('baseline-editor')).toHaveCount(0);
  await expect(page.locator('.ant-modal-confirm-title')).toHaveCount(0);
  // dirty：手工输入来源说明后 Esc 必须提示未保存；取消则保留输入/抽屉打开，确认放弃才关闭并重置
  await newDraft.click();
  const editor = page.getByTestId('baseline-editor');
  const source = editor.getByRole('textbox', { name: '来源说明' });
  await expect(source).toBeVisible();
  await source.fill('手工未保存来源说明-RV05');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ant-modal-confirm-title')).toHaveText('内容尚未保存');
  await page.getByRole('button', { name: '继续填写' }).click();
  await expect(page.locator('.ant-modal-confirm-title')).toHaveCount(0);
  await expect(editor).toBeVisible();
  await expect(source).toHaveValue('手工未保存来源说明-RV05');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ant-modal-confirm-title')).toHaveText('内容尚未保存');
  await page.screenshot({ path: '.local/evidence/billing-visual/rv-baseline-dirty-esc-1440.png' });
  await page.locator('.ant-modal-confirm-btns .ant-btn-primary').click();
  await expect(page.getByTestId('baseline-editor')).toHaveCount(0);
  await newDraft.click();
  await expect(page.getByTestId('baseline-editor').getByRole('textbox', { name: '来源说明' })).toHaveValue('');
});
