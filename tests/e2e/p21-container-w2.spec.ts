import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { detailSchema, listFields, tripListSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { inputShipment } from './shipment-ui-helpers';
import { p51Db, p51Get, p51Order, p51Send } from './p5-1-helpers';
import { columnMetrics } from './column-helpers';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

async function savePlan(orderId: string, vehicleNo: string, containerNo: string) {
  const db = e2eDatabase();
  try {
    await db.run('UPDATE outbound_orders SET vehicle_no=?, container_no=? WHERE id=?', [vehicleNo, containerNo, orderId]);
  } finally {
    await db.close();
  }
}

async function addTrip(
  orderId: string,
  tripNo: number,
  status: 'confirmed' | 'cancelled',
  vehicleNo: string,
  containerNo: string | null,
) {
  const db = e2eDatabase();
  try {
    const closed = status === 'confirmed' || status === 'cancelled';
    await db.run(
      `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,container_no,business_date,opened_by,opened_at,closed_by,closed_at,cancel_reason)
       VALUES(?,?,?,?,?,?,?, 'owner', UTC_TIMESTAMP(3), ${closed ? "'owner'" : 'NULL'}, ${closed ? 'UTC_TIMESTAMP(3)' : 'NULL'}, ?)`,
      [
        randomUUID(),
        orderId,
        tripNo,
        status,
        vehicleNo,
        containerNo,
        status === 'confirmed' ? '2026-12-17' : null,
        status === 'cancelled' ? 'P21 多趟测试取消' : null,
      ],
    );
  } finally {
    await db.close();
  }
}

function containerCell(page: import('@playwright/test').Page, orderId: string) {
  return page.getByTestId('outbound-list').locator(`tbody tr[data-row-key="${orderId}"] td[data-export-field="containerNo"]`);
}

async function createOrder(page: import('@playwright/test').Page, name: string, vehicleNo: string, containerNo: string) {
  const { order } = await p51Order(page, [name], { vehicleNo, containerNo });
  await savePlan(order.id, vehicleNo, containerNo);
  return order;
}

test('P21 列表柜号列、多趟摘要/Popover、柜号搜索筛选与预览', async ({ page }) => {
  test.setTimeout(120000);
  const marker = `P21W2-${randomUUID().slice(0, 8)}`;
  const order = await createOrder(page, 'P21 W2 多趟', `${marker}-PV`, `${marker}-PLAN`);
  await addTrip(order.id, 1, 'confirmed', `${marker}-V1`, `${marker}-C1`);
  await addTrip(order.id, 2, 'confirmed', `${marker}-V2`, `${marker}-C1`);
  await addTrip(order.id, 3, 'cancelled', `${marker}-V3`, `${marker}-C3`);
  const empty = await createOrder(page, 'P21 W2 空柜', `${marker}-PV2`, `${marker}-PLAN2`);
  await addTrip(empty.id, 1, 'confirmed', `${marker}-V4`, null);

  // 列表列：柜号紧随车号、默认可见、宽 160、不冻结、不设柜号排序；车号保留排序。
  await page.goto(`/outbound?keyword=${encodeURIComponent(`${marker}-C1`)}&pageSize=20`);
  const list = page.getByTestId('outbound-list');
  const row = list.locator(`tbody tr[data-row-key="${order.id}"]`);
  await expect(row).toBeVisible();
  const headers = await list
    .locator('thead th[data-column-key]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-column-key')));
  expect(headers.indexOf('containerNo')).toBe(headers.indexOf('vehicleNo') + 1);
  const containerHeader = list.locator('thead th[data-column-key="containerNo"]');
  await expect(containerHeader).toContainText('柜号');
  expect((await containerHeader.boundingBox())!.width).toBeGreaterThanOrEqual(159);
  expect((await containerHeader.boundingBox())!.width).toBeLessThanOrEqual(161);
  expect(await containerHeader.evaluate((node) => getComputedStyle(node).position)).not.toBe('sticky');
  await expect(containerHeader.locator('.ant-table-column-sorter')).toHaveCount(0);
  await expect(list.locator('thead th[data-column-key="vehicleNo"] .ant-table-column-sorter')).toHaveCount(1);
  await expect(row.locator('td[data-export-field="vehicleNo"]')).toHaveText(`${marker}-V1 等2辆`);
  await expect(row.locator('td[data-export-field="containerNo"]')).toHaveText(`${marker}-C1`);

  // 完整查看：含取消趟，按 tripNo 升序；点击不触发行预览/详情。
  const before = page.url();
  const trigger = row.getByTestId(`outbound-trip-summary-containerNo-${order.id}`);
  await trigger.click();
  const popover = page.getByTestId('outbound-trip-popover');
  await expect(popover).toBeVisible();
  await expect(popover.getByTestId('outbound-trip-row-1')).toContainText(
    `第1趟 · 车号 ${marker}-V1 · 柜号 ${marker}-C1 · 已确认`,
  );
  await expect(popover.getByTestId('outbound-trip-row-3')).toContainText(
    `第3趟 · 车号 ${marker}-V3 · 柜号 ${marker}-C3 · 已取消`,
  );
  await expect(page.getByTestId('outbound-preview')).toHaveCount(0);
  expect(page.url()).toBe(before);
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();

  // keyword 命中取消趟也返回该单一次；摘要仍只算有效趟（不含 C3）。
  const search = page.getByRole('searchbox', { name: '搜索出库单或柜号' });
  await search.fill(`${marker}-C3`);
  await search.press('Enter');
  await expect(page).toHaveURL(/keyword=/);
  await expect(containerCell(page, order.id)).toHaveText(`${marker}-C1`);
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(1);

  // 高级筛选柜号：回填、chips 与 URL；任意趟匹配只出一单。
  await page.goto('/outbound?pageSize=20');
  await expect(list.locator('tbody tr[data-row-key]').first()).toBeVisible();
  await page.getByRole('button', { name: /筛选/ }).first().click();
  const drawer = page.getByRole('dialog', { name: '高级筛选' });
  await drawer.getByLabel('柜号', { exact: true }).fill(`${marker}-C1`);
  await drawer.getByRole('button', { name: /查\s*询/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('containerNo')).toBe(`${marker}-C1`);
  await expect(containerCell(page, order.id)).toBeVisible();
  await expect(page.getByRole('group', { name: '已用筛选条件' })).toContainText(`柜号：${marker}-C1`);
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(1);

  // 快速预览：车号/柜号摘要 + 全量发货趟次区块（含取消）。
  await row.locator('td[data-export-field="plannedPackages"]').dblclick();
  const preview = page.getByTestId('outbound-preview');
  await expect(preview).toBeVisible();
  await expect(preview.getByText(`${marker}-V1 等2辆`, { exact: true })).toBeVisible();
  const trips = preview.getByTestId('outbound-preview-trips');
  await expect(trips).toContainText('第1趟');
  await expect(trips).toContainText('第2趟');
  await expect(trips).toContainText('第3趟');
  await expect(trips).toContainText('已取消');
  await expect(trips).toContainText(`${marker}-C3`);
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();

  // 有效趟但无柜号：显示 —，不得回退计划柜号；Popover 仍可看该趟空柜号。
  await page.goto(`/outbound?keyword=${empty.orderNo}`);
  await expect(containerCell(page, empty.id)).toHaveText('—');
  await page.getByTestId(`outbound-trip-summary-containerNo-${empty.id}`).click();
  const emptyPopover = page.getByTestId('outbound-trip-popover');
  await expect(emptyPopover).toContainText('柜号 —');
  await expect(emptyPopover).not.toContainText(`${marker}-PLAN2`);
  await page.keyboard.press('Escape');

  // 入库列表新增柜号列：紧随车号、宽 160、不冻结；空柜号统一 —。
  await page.goto('/inbound?keyword=WL-RK-&pageSize=20');
  const inbound = page.getByTestId('inbound-list');
  await expect(inbound.locator('tbody tr[data-row-key]').first()).toBeVisible();
  const inboundHeaders = await inbound
    .locator('thead th[data-column-key]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-column-key')));
  expect(inboundHeaders.indexOf('containerNo')).toBe(inboundHeaders.indexOf('vehicleNo') + 1);
  const inboundContainer = inbound.locator('thead th[data-column-key="containerNo"]');
  await expect(inboundContainer).toContainText('柜号');
  expect((await inboundContainer.boundingBox())!.width).toBeGreaterThanOrEqual(159);
  expect((await inboundContainer.boundingBox())!.width).toBeLessThanOrEqual(161);
  expect(await inboundContainer.evaluate((node) => getComputedStyle(node).position)).not.toBe('sticky');
  await expect(inbound.locator('tbody tr[data-row-key]').first().locator('td[data-export-field="containerNo"]')).toHaveText(
    '—',
  );
});

test('P21 旧列偏好自动补柜号列，且保留原列显示设置', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'b6b-list-columns:owner:outbound:v1',
      JSON.stringify({
        customerName: { show: false, order: 0 },
        createdAt: { show: true, order: 1, width: 280 },
        vehicleNo: { show: true, order: 2, width: 200 },
        plannedPackages: { show: true, order: 3, width: 120 },
        warehouseName: { show: true, order: 4, width: 150, fixed: 'left' },
      }),
    );
  });
  await page.goto('/outbound?keyword=WL-CK-&pageSize=20');
  const list = page.getByTestId('outbound-list');
  await expect(list.locator('tbody tr[data-row-key]').first()).toBeVisible();
  const headers = await list
    .locator('thead th[data-column-key]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-column-key')));
  expect(headers).toContain('containerNo');
  expect(headers.indexOf('containerNo')).toBe(headers.indexOf('vehicleNo') + 1);
  // 既有偏好保留：旧列宽/顺序/固定/隐藏不被自动补列改写，也不自动回写服务端。
  const metrics = await columnMetrics(page, 'outbound');
  expect(Math.round(metrics.widths.createdAt!)).toBe(280);
  expect(Math.round(metrics.widths.vehicleNo!)).toBe(200);
  expect(Math.round(metrics.widths.plannedPackages!)).toBe(120);
  expect(Math.round(metrics.widths.warehouseName!)).toBe(150);
  expect(metrics.order).not.toContain('customerName');
  expect(metrics.order.indexOf('createdAt')).toBeLessThan(metrics.order.indexOf('vehicleNo'));
  expect(metrics.order.indexOf('vehicleNo')).toBeLessThan(metrics.order.indexOf('plannedPackages'));
  await expect(list.locator('thead th[data-column-key="warehouseName"]')).toHaveCSS('position', 'sticky');
  const cell = list.locator('tbody tr[data-row-key]').first().locator('td[data-export-field="containerNo"]');
  await expect(cell).toBeVisible();
});

test('P21 入库柜号搜索/高级筛选与 chips 文案', async ({ page }) => {
  const containerNo = `P21IN-${randomUUID().slice(0, 8)}`;
  const id = randomUUID();
  const db = e2eDatabase();
  try {
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,status,posting_state,owner_code,legacy_supplier_code,warehouse_code,container_no,created_by,created_at)
       VALUES(?,?,'pending','pending','DEMO-SUPPLIER','DEMO-SUPPLIER','DEMO-WH',?,'owner',UTC_TIMESTAMP(3))`,
      [id, `P21IN-${containerNo}`, containerNo],
    );
  } finally {
    await db.close();
  }
  await page.goto(`/inbound?pageSize=20`);
  const search = page.getByRole('searchbox', { name: '搜索入库单或柜号' });
  await expect(search).toBeVisible();
  await search.fill(containerNo);
  await search.press('Enter');
  const list = page.getByTestId('inbound-list');
  const row = list.locator(`tbody tr[data-row-key="${id}"]`);
  await expect(row).toBeVisible();
  await expect(row.locator('td[data-export-field="containerNo"]')).toHaveText(containerNo);
  await expect(page.getByRole('group', { name: '已用筛选条件' })).toContainText(`单号 / 柜号：${containerNo}`);

  await page.goto('/inbound?pageSize=20');
  await page.getByRole('button', { name: /筛选/ }).first().click();
  const drawer = page.getByRole('dialog', { name: '高级筛选' });
  await drawer.getByLabel('柜号', { exact: true }).fill(containerNo);
  await drawer.getByRole('button', { name: /查\s*询/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('containerNo')).toBe(containerNo);
  await expect(row).toBeVisible();
  await expect(page.getByRole('group', { name: '已用筛选条件' })).toContainText(`柜号：${containerNo}`);
});

test('P21 多趟导出：一行一单，车号/柜号按有效趟完整对应，数量重量不重复', async ({ page }) => {
  test.setTimeout(120000);
  const marker = `P21EX-${randomUUID().slice(0, 8)}`;
  const order = await createOrder(page, 'P21 W2 导出', `${marker}-PV`, `${marker}-PLAN`);
  await addTrip(order.id, 1, 'confirmed', `${marker}-V1`, `${marker}-C1`);
  await addTrip(order.id, 2, 'confirmed', `${marker}-V2`, `${marker}-C1`);
  await addTrip(order.id, 3, 'cancelled', `${marker}-V3`, `${marker}-C3`);
  await page.goto(`/outbound?keyword=${encodeURIComponent(`${marker}-C1`)}&pageSize=20`);
  const list = page.getByTestId('outbound-list');
  const row = list.locator(`tbody tr[data-row-key="${order.id}"]`);
  await expect(row).toBeVisible();
  await row.getByRole('checkbox').check();
  await page.getByRole('button', { name: '批量导出', exact: true }).click();
  await page.getByRole('radio', { name: /当前页/ }).check();
  const created = page.waitForResponse((response) => response.url().endsWith('/web/exports') && response.request().method() === 'POST');
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  expect((await created).status()).toBe(202);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: '下载 XLSX' }).click();
  const file = await download;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile((await file.path())!);
  const sheet = workbook.worksheets[0]!;
  const headers = (sheet.getRow(1).values as ExcelJS.CellValue[]).map((value) => (value == null ? '' : String(value)));
  const column = (label: string) => headers.indexOf(label);
  expect(column('柜号')).toBeGreaterThan(0);
  expect(column('车号')).toBeGreaterThan(0);
  expect(sheet.rowCount).toBe(3);
  expect(sheet.getCell(2, column('车号')).text).toBe(`第1趟 ${marker}-V1；第2趟 ${marker}-V2`);
  expect(sheet.getCell(2, column('柜号')).text).toBe(`第1趟 ${marker}-C1；第2趟 ${marker}-C1`);
  const plannedLabel = listFields.outbound.find((field) => field.key === 'plannedPackages')!.label;
  expect(Number(sheet.getCell(2, column(plannedLabel)).value)).toBe(20);
  await page.keyboard.press('Escape');
});

test('P21 确认弹窗首趟默认/后续清空、趟次与换车柜号、详情摘要与多趟预览', async ({ page }) => {
  test.setTimeout(180000);
  const marker = `P21TR-${randomUUID().slice(0, 8)}`;
  const order = await createOrder(page, 'P21 W2 趟次', '苏F52101', `${marker}-PLAN`);
  await page.goto(`/outbound/${order.id}`);
  const facts = page.getByRole('region', { name: '关键信息' });
  await expect(facts.getByText(`${marker}-PLAN`, { exact: true })).toBeVisible();

  // 首趟（无任何趟次/已确认发货）：确认弹窗预填计划柜号，确认保存本趟实际柜号。
  await inputShipment(page, 8, '2.4');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  let dialog = page.getByRole('dialog');
  const containerInput = dialog.getByLabel('柜号（选填）', { exact: true });
  await expect(containerInput).toHaveValue(`${marker}-PLAN`);
  await containerInput.fill(`${marker}-C1`);
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  let trips = tripListSchema.parse((await (await p51Get(page, `/outbound/${order.id}/trips`)).json()).data);
  expect(trips.items[0]?.containerNo).toBe(`${marker}-C1`);
  const records = await page.getByTestId('shipment-records').locator('tbody tr[data-row-key]').first();
  await expect(records).toContainText(`${marker}-C1`);
  await expect(facts.getByText(`${marker}-C1`, { exact: true })).toBeVisible();

  // 第 2 趟：当前趟无柜号显示 —；确认弹窗不继承上一趟/计划（默认空），可填写本趟柜号。
  await page.getByRole('button', { name: '开始下一趟', exact: true }).click();
  await expect(page.getByTestId('trip-current')).toContainText('第 2 趟');
  await expect(page.getByTestId('trip-current')).toContainText('柜号');
  await expect(page.getByTestId('trip-current')).toContainText('—');
  await inputShipment(page, 6, '1.8');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('柜号（选填）', { exact: true })).toHaveValue('');
  await dialog.getByLabel('柜号（选填）', { exact: true }).fill(`${marker}-C2`);
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(facts.getByText(`${marker}-C1 等2个`, { exact: true })).toBeVisible();

  // 第 3 趟设置柜号后换车：同车号拦截提示；旧趟保留原柜号，新趟使用新柜号。
  await page.getByRole('button', { name: '开始下一趟', exact: true }).click();
  trips = tripListSchema.parse((await (await p51Get(page, `/outbound/${order.id}/trips`)).json()).data);
  const openTrip = trips.current!;
  const patched = await p51Send(page, 'PATCH', `/outbound/${order.id}/trips/${openTrip.id}`, {
    revision: trips.revision,
    digest: trips.digest,
    containerNo: `${marker}-C3`,
  });
  expect(patched.status()).toBe(200);
  await page.reload();
  await page.getByRole('button', { name: '空车换车', exact: true }).click();
  const vehicleDialog = page.getByTestId('trip-vehicle-dialog');
  await expect(vehicleDialog.getByLabel('柜号（选填）', { exact: true })).toHaveValue('');
  await vehicleDialog.getByRole('button', { name: '确认换车', exact: true }).click();
  await expect(page.getByText('车号未变化，请直接修改当前趟柜号')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeVisible();
  await vehicleDialog.getByLabel('新车号', { exact: true }).fill('苏F52102');
  await vehicleDialog.getByLabel('柜号（选填）', { exact: true }).fill(`${marker}-C4`);
  await vehicleDialog.getByLabel('换车原因', { exact: true }).fill('空车换车');
  await vehicleDialog.getByRole('button', { name: '确认换车', exact: true }).click();
  await expect(vehicleDialog).toHaveCount(0);
  const history = page.getByTestId('trip-history');
  await expect(history).toContainText('第 3 趟');
  await expect(history).toContainText(`${marker}-C3`);
  await expect(page.getByTestId('trip-current')).toContainText(`${marker}-C4`);

  // 详情摘要：有效趟 = 3（取消趟不计）；预览：趟次区块含全部 4 趟（含取消）。
  await expect.poll(async () => (await page.getByRole('region', { name: '关键信息' }).innerText())).toContain(
    `${marker}-C1 等3个`,
  );
  await page.goto(`/outbound?keyword=${encodeURIComponent(order.orderNo)}&pageSize=20`);
  const list = page.getByTestId('outbound-list');
  const row = list.locator(`tbody tr[data-row-key="${order.id}"]`);
  await expect(row).toBeVisible();
  await row.locator('td[data-export-field="plannedPackages"]').dblclick();
  const preview = page.getByTestId('outbound-preview');
  await expect(preview).toBeVisible();
  const tripsBlock = preview.getByTestId('outbound-preview-trips');
  await expect(tripsBlock).toContainText('第1趟');
  await expect(tripsBlock).toContainText('第2趟');
  await expect(tripsBlock).toContainText('第3趟');
  await expect(tripsBlock).toContainText('第4趟');
  await expect(tripsBlock).toContainText(`${marker}-C3`);
  await expect(tripsBlock).toContainText('已取消');
});

test('P21 历史只读：053 回填 confirmed 趟柜号 NULL + 计划非空，列表/预览/详情/发货记录/导出统一 —', async ({ page }) => {
  test.setTimeout(180000);
  const marker = `P21HI-${randomUUID().slice(0, 8)}`;
  const order = await createOrder(page, 'P21 历史只读', '苏F52201', `${marker}-PLAN`);
  const detail = detailSchema.parse((await (await p51Get(page, `/outbound/${order.id}`)).json()).data);
  const started = await p51Send(page, 'POST', `/outbound/${order.id}/trips`, {
    revision: detail.revision,
    digest: detail.digest,
    vehicleNo: '苏F52201',
    containerNo: null,
  });
  expect(started.status()).toBe(200);
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 20, '6');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('柜号（选填）', { exact: true })).toHaveValue('');
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const db = e2eDatabase();
  try {
    await db.run("UPDATE outbound_orders SET status='audited' WHERE id=?", [order.id]);
  } finally {
    await db.close();
  }
  await page.reload();
  await expect(page.getByText('历史只读回执', { exact: true })).toBeVisible();
  const facts = page.getByRole('region', { name: '关键信息' });
  const containerFact = facts
    .locator('dl > div')
    .filter({ has: page.locator('dt', { hasText: /^柜号$/ }) })
    .locator('dd');
  await expect(containerFact).toHaveText('—');
  expect(await facts.innerText()).not.toContain(`${marker}-PLAN`);
  const records = page.getByTestId('shipment-records');
  const recordHeaders = await records.locator('thead').first().getByRole('columnheader').allTextContents();
  const containerIndex = recordHeaders.indexOf('柜号');
  expect(containerIndex).toBeGreaterThan(-1);
  await expect(records.locator('tbody tr[data-row-key]').first().getByRole('cell').nth(containerIndex)).toHaveText('—');

  await page.goto(`/outbound?keyword=${encodeURIComponent(order.orderNo)}&pageSize=20`);
  const list = page.getByTestId('outbound-list');
  const row = list.locator(`tbody tr[data-row-key="${order.id}"]`);
  await expect(row).toBeVisible();
  await expect(row.locator('td[data-export-field="containerNo"]')).toHaveText('—');
  await row.locator('td[data-export-field="plannedPackages"]').dblclick();
  const preview = page.getByTestId('outbound-preview');
  await expect(preview).toBeVisible();
  const previewTrip = preview
    .getByTestId('outbound-preview-trips')
    .getByRole('row')
    .filter({ hasText: '第1趟' })
    .first();
  await expect(previewTrip.getByRole('cell').nth(2)).toHaveText('—');
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();

  await row.getByRole('checkbox').check();
  await page.getByRole('button', { name: '批量导出', exact: true }).click();
  await page.getByRole('radio', { name: /当前页/ }).check();
  const created = page.waitForResponse((response) => response.url().endsWith('/web/exports') && response.request().method() === 'POST');
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  expect((await created).status()).toBe(202);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: '下载 XLSX' }).click();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile((await (await download).path())!);
  const sheet = workbook.worksheets[0]!;
  const headers = (sheet.getRow(1).values as ExcelJS.CellValue[]).map((value) => (value == null ? '' : String(value)));
  expect(sheet.rowCount).toBe(3);
  expect(sheet.getCell(2, headers.indexOf('柜号')).text).toBe('—');
  expect(sheet.getCell(2, headers.indexOf('车号')).text).toBe('苏F52201');
});

test('P21 /trips 失败：摘要暂不可核验、确认入口 gate 且重试恢复', async ({ page }) => {
  test.setTimeout(120000);
  const marker = `P21TF-${randomUUID().slice(0, 8)}`;
  const order = await createOrder(page, 'P21 trips 失败', '苏F52301', `${marker}-PLAN`);
  const pattern = `**/api/v1/outbound/${order.id}/trips`;
  let fail = true;
  await page.route(pattern, async (route) => {
    if (fail) await route.fulfill({ status: 503, json: { code: 'UNAVAILABLE', message: '趟次读取失败' } });
    else await route.continue();
  });
  await page.goto(`/outbound/${order.id}`);
  const facts = page.getByRole('region', { name: '关键信息' });
  await expect(facts.getByText('暂不可核验', { exact: true }).first()).toBeVisible();
  await expect(facts).not.toContainText(`${marker}-PLAN`);
  await expect(page.getByTestId('trips-summary-failure')).toBeVisible();
  await expect(page.getByTestId('trips-summary-retry')).toBeVisible();
  await expect(page.getByTestId('confirm-trips-retry')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(开始本次发货|继续发货|本次发货)$/ })).toHaveCount(0);
  fail = false;
  await page.getByTestId('trips-summary-retry').click();
  await expect(facts.getByText(`${marker}-PLAN`, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(开始本次发货|继续发货|本次发货)$/ })).toBeVisible();
  await page.unroute(pattern);
});

test('P21 /trips 未就绪：摘要暂不可核验、确认入口 loading gate，返回后恢复', async ({ page }) => {
  test.setTimeout(120000);
  const marker = `P21TL-${randomUUID().slice(0, 8)}`;
  const order = await createOrder(page, 'P21 trips 慢', '苏F52501', `${marker}-PLAN`);
  const pattern = `**/api/v1/outbound/${order.id}/trips`;
  const gate = Promise.withResolvers<void>();
  await page.route(pattern, async (route) => {
    await gate.promise;
    await route.continue();
  });
  try {
    await page.goto(`/outbound/${order.id}`);
    const facts = page.getByRole('region', { name: '关键信息' });
    await expect(facts.getByText('暂不可核验', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('趟次信息加载中，暂不能确认发货。', { exact: true })).toBeVisible();
    await expect(page.getByTestId('confirm-trips-retry')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^(开始本次发货|继续发货|本次发货)$/ })).toHaveCount(0);
  } finally {
    gate.resolve();
  }
  await expect(page.getByRole('region', { name: '关键信息' }).getByText(`${marker}-PLAN`, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(开始本次发货|继续发货|本次发货)$/ })).toBeVisible();
  await page.unroute(pattern);
});

test('P21 旧库 containerReady=false：确认弹窗不预填计划，空提交成功且首趟不取计划默认', async ({ page }) => {
  test.setTimeout(120000);
  const marker = `P21OLD-${randomUUID().slice(0, 8)}`;
  const order = await createOrder(page, 'P21 旧库模拟', '苏F52401', `${marker}-PLAN`);
  await page.route(`**/api/v1/outbound/${order.id}/trips`, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, data: { ...body.data, containerReady: false } } });
  });
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 8, '2.4');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('柜号（选填）', { exact: true })).toHaveValue('');
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const trips = tripListSchema.parse((await (await p51Get(page, `/outbound/${order.id}/trips`)).json()).data);
  expect(trips.items).toHaveLength(1);
  expect(trips.items[0]?.containerNo).toBeNull();
  const stored = await p51Db((db) =>
    db.get('SELECT container_no FROM outbound_trips WHERE order_id=? AND trip_no=1', [order.id]),
  );
  expect(stored?.container_no ?? null).toBeNull();
});
