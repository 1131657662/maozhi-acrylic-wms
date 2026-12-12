import { mkdirSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import {
  detailSchema,
  pendingItemListSchema,
  shipmentListSchema,
  tripListSchema,
  workbenchSchema,
} from '@wms/contracts';
import { p51Db, p51Get, p51Order, p51Product, p51Send, p51Stock } from './p5-1-helpers';
import { test } from './list-test';
import { setLineDisposition } from './shipment-ui-helpers';

mkdirSync('.local/evidence/p5-1-web', { recursive: true });

test('P5-1 A1/A2/A3 多趟与空车换车：两趟各自保留车号与数量，历史趟可追溯', async ({ page }) => {
  test.setTimeout(60_000);
  const { order } = await p51Order(page, ['P5-1 多趟 A', 'P5-1 多趟 B']);
  await page.goto(`/outbound/${order.id}`);
  await expect(page.getByTestId('trip-section')).toBeVisible();
  await page.getByRole('button', { name: '开始第 1 趟' }).click();
  await expect(page.getByTestId('trip-current')).toContainText('第 1 趟');
  await expect(page.getByTestId('trip-current')).toContainText('装车中');

  await page.getByRole('button', { name: '空车换车' }).click();
  const vehicleDialog = page.getByTestId('trip-vehicle-dialog');
  await vehicleDialog.getByLabel('新车号').fill('苏F51002');
  await vehicleDialog.getByLabel('换车原因').fill('空车换车');
  await vehicleDialog.getByRole('button', { name: '确认换车' }).click();
  await expect(vehicleDialog).toHaveCount(0);
  await expect(page.getByTestId('trip-current')).toContainText('第 2 趟');
  await expect(page.getByTestId('trip-current')).toContainText('苏F51002');
  await expect(page.getByTestId('trip-history')).toContainText('第 1 趟');
  await expect(page.getByTestId('trip-history')).toContainText('已取消');
  await expect(page.getByTestId('trip-history')).toContainText('苏F51001');
  const history = page.getByTestId('vehicle-history');
  await expect(history).toContainText('苏F51001');
  await expect(history).toContainText('苏F51002');
  await expect(history).toContainText('空车换车');
  const changes = await p51Db((db) =>
    db.all('SELECT old_vehicle_no,new_vehicle_no FROM outbound_trip_vehicle_changes WHERE order_id=?', [order.id]),
  );
  expect(changes).toEqual([{ old_vehicle_no: '苏F51001', new_vehicle_no: '苏F51002' }]);

  await page.getByRole('button', { name: /^(开始本次发货|本次发货|继续发货)$/ }).click();
  await page.getByRole('spinbutton', { name: '本次实发包数 1' }).fill('8');
  await page.getByRole('spinbutton', { name: '本次实发吨数 1' }).fill('2.4');
  await setLineDisposition(page, 2, '本趟未装');
  await page.getByLabel('未装原因 2').fill('本趟未装');
  await page.getByRole('button', { name: '确认本次发货' }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm.getByTestId('confirm-trip-label')).toContainText('第 2 趟');
  await confirm.getByRole('button', { name: '确认发货' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('trip-current-empty')).toBeVisible();
  await expect(page.getByTestId('trip-history')).toContainText('已确认');

  await page.getByRole('button', { name: '开始下一趟' }).click();
  await expect(page.getByTestId('trip-current')).toContainText('第 3 趟');
  await page.getByRole('button', { name: /^(开始本次发货|本次发货|继续发货)$/ }).click();
  await page.getByRole('spinbutton', { name: '本次实发包数 1' }).fill('12');
  await page.getByRole('spinbutton', { name: '本次实发吨数 1' }).fill('3.6');
  await page.getByRole('spinbutton', { name: '本次实发包数 2' }).fill('10');
  await page.getByRole('spinbutton', { name: '本次实发吨数 2' }).fill('3.0');
  await page.getByRole('button', { name: '确认本次发货' }).click();
  await expect(page.getByRole('dialog').getByTestId('confirm-trip-label')).toContainText('第 3 趟');
  await page.getByRole('dialog').getByRole('button', { name: '确认发货' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const trips = tripListSchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}/trips`)).json()).data,
  );
  expect(trips.items.map((trip) => [trip.tripNo, trip.status, trip.vehicleNo])).toEqual([
    [1, 'cancelled', '苏F51001'],
    [2, 'confirmed', '苏F51002'],
    [3, 'confirmed', '苏F51002'],
  ]);
  const records = shipmentListSchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}/shipments`)).json()).data,
  );
  expect(records.items.length).toBe(2);
  expect(new Set(records.items.map((item) => item.tripId)).size).toBe(2);
  expect(records.items.map((item) => item.packages)).toEqual([8, 22]);
  await expect(page.getByTestId('trip-current')).toHaveCount(0);
  await expect(page.getByTestId('trip-history')).toContainText('第 3 趟');

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p5-1-web/trips-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  console.log('P51_WEB_TRIPS cancelled=1 confirmed=2 shipments=2 trip_ids=unique vehicles=kept');
});

test('P5-1 A5/A7 计划变更与结束行待发：加量/结束余量/新增规格一次保存，零库存副作用', async ({ page }) => {
  test.setTimeout(60_000);
  const { order, products } = await p51Order(page, ['P5-1 加量 A', 'P5-1 结束 B']);
  const added = await p51Product('P5-1 新规格 C');
  const before = await p51Stock(page, [...products, added]);
  await page.goto(`/outbound/${order.id}`);
  await page.getByTestId('plan-change-trigger').click();
  const drawer = page.getByTestId('plan-change-drawer');
  await expect(drawer).toBeVisible();

  await drawer.getByLabel(`变更方式 P5-1 加量 A`).click();
  await chooseOption(page, '加量');
  await drawer.getByLabel(`改后包数 P5-1 加量 A`).fill('25');
  await drawer.getByLabel(`改后吨数 P5-1 加量 A`).fill('7.5');
  await drawer.getByLabel(`变更方式 P5-1 结束 B`).click();
  await chooseOption(page, '结束余量');
  await drawer.getByRole('button', { name: '添加一行' }).click();
  const addedRow = drawer.getByTestId('plan-added-line');
  await addedRow.getByRole('combobox').click();
  await page.keyboard.type('P5-1 新规格 C');
  await chooseOption(page, 'P5-1 新规格 C');
  await addedRow.getByLabel(/计划包数/).fill('6');
  await addedRow.getByLabel(/计划吨数/).fill('1.8');
  await drawer.getByLabel('变更原因').fill('上游调整规格与数量');

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.screenshot({
      path: `.local/evidence/p5-1-web/plan-change-${width}.png`,
      animations: 'disabled',
    });
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await drawer.getByRole('button', { name: '保存计划变更' }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText('已结束待发').first()).toBeVisible();
  await expect(page.getByText('P5-1 新规格 C').first()).toBeVisible();

  const after = await p51Stock(page, [...products, added]);
  expect(after).toEqual(before);
  const facts = await p51Db(async (db) => ({
    changes: await db.all(
      `SELECT pcl.operation,pcl.line_id FROM outbound_plan_change_lines pcl
       JOIN outbound_plan_changes pc ON pc.id=pcl.change_id
       WHERE pc.order_id=? ORDER BY pcl.id`,
      [order.id],
    ),
    closures: await db.all('SELECT line_id,cancelled_packages FROM outbound_line_closures WHERE order_id=?', [order.id]),
    added: await db.all("SELECT product_code,origin FROM outbound_lines WHERE order_id=? AND origin='added'", [order.id]),
  }));
  expect(facts.changes.map((row) => row.operation).sort()).toEqual(['add_line', 'end_pending', 'increase_line']);
  expect(facts.closures.length).toBe(1);
  expect(facts.added.length).toBe(1);
  const detail = detailSchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}`)).json()).data,
  );
  expect(detail.lines.find((line) => line.id === order.lines[1]!.id)?.pendingClosed).toBe(true);
  expect(detail.lines.length).toBe(3);
  console.log('P51_WEB_PLAN changes=3 closures=1 added=1 stock=unchanged');
});

test('P5-1 A8/A9 006 待归行：未归行禁止确认，正式加行归行后只扣实际量', async ({ page }) => {
  test.setTimeout(60_000);
  const { order, products } = await p51Order(page, ['P5-1 原规格 003']);
  const spec006 = await p51Product('P5-1 换规格 006');
  const before = await p51Stock(page, [...products, spec006]);
  await page.goto(`/outbound/${order.id}`);
  await page.getByRole('button', { name: '开始第 1 趟' }).click();
  await expect(page.getByTestId('trip-current')).toContainText('第 1 趟');

  await page.getByTestId('pending-items-panel').getByRole('button', { name: '登记待归行' }).click();
  const addDialog = page.getByTestId('pending-item-dialog');
  await addDialog.getByRole('combobox').click();
  await page.keyboard.type('P5-1 换规格 006');
  await chooseOption(page, 'P5-1 换规格 006');
  await addDialog.getByLabel('单件重量（kg）').fill('500');
  await addDialog.getByLabel('件数').fill('2');
  await addDialog.getByRole('button', { name: '登记待归行' }).click();
  await expect(addDialog).toHaveCount(0);
  const panel = page.getByTestId('pending-items-panel');
  await expect(panel).toContainText('P5-1 换规格 006');
  await expect(panel).toContainText('待归 2 件 / 1.0000 吨');

  const detail = detailSchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}`)).json()).data,
  );
  const rejected = await p51Send(page, 'POST', `/outbound/${order.id}/shipments`, {
    revision: detail.revision,
    digest: detail.digest,
    lines: [{ lineId: order.lines[0]!.id, lineDisposition: 'shipped', actualPackages: 10, actualWeightGrams: 3_000_000 }],
  });
  expect(rejected.status()).toBe(422);
  expect((await rejected.json()).code).toBe('PENDING_ITEMS_UNASSIGNED');
  expect(await p51Stock(page, [...products, spec006])).toEqual(before);

  await page.getByTestId('plan-change-trigger').click();
  const drawer = page.getByTestId('plan-change-drawer');
  await drawer.getByRole('button', { name: '添加一行' }).click();
  const addedRow = drawer.getByTestId('plan-added-line');
  await addedRow.getByRole('combobox').click();
  await page.keyboard.type('P5-1 换规格 006');
  await chooseOption(page, 'P5-1 换规格 006');
  await addedRow.getByLabel(/计划包数/).fill('2');
  await addedRow.getByLabel(/计划吨数/).fill('1.0');
  await drawer.getByLabel('变更原因').fill('现场临时改为 006');
  await drawer.getByRole('button', { name: '保存计划变更' }).click();
  await expect(drawer).toHaveCount(0);

  const pendingList = pendingItemListSchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}/trips/${await tripId(page, order.id)}/pending-items`)).json())
      .data,
  );
  expect(pendingList.items[0]?.status).toBe('pending');
  await panel.getByLabel(/归入正式行/).click();
  await chooseOption(page, '2 行 · 2 包');
  await panel.getByRole('button', { name: /归\s*入/ }).click();
  await expect(panel).toContainText('已归行');

  await page.getByRole('button', { name: /^(开始本次发货|本次发货|继续发货)$/ }).click();
  await page.getByRole('spinbutton', { name: '本次实发包数 1' }).fill('10');
  await page.getByRole('spinbutton', { name: '本次实发吨数 1' }).fill('3.0');
  await page.getByRole('spinbutton', { name: '本次实发包数 2' }).fill('2');
  await page.getByRole('spinbutton', { name: '本次实发吨数 2' }).fill('1.0');
  await page.getByRole('button', { name: '确认本次发货' }).click();
  await expect(page.getByRole('dialog').getByTestId('confirm-blocked')).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: '确认发货' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const after = await p51Stock(page, [...products, spec006]);
  expect(after[products[0]!]).toEqual({ packages: 190, weight_tonnes: '57.0000' });
  expect(after[spec006]).toEqual({ packages: 198, weight_tonnes: '59.0000' });
  console.log('P51_WEB_PENDING unassigned=422 assigned=ok 003=10/3.0000 006=2/1.0000');
});

test('P5-1 A5/A6 行内结束待发：非最后一行可结束，最后一行提示改走管理员整单短关', async ({ page }) => {
  test.setTimeout(60_000);
  const { order, products } = await p51Order(page, ['P5-1 行结束 A', 'P5-1 行结束 B']);
  await page.goto(`/outbound/${order.id}`);
  const table = page.getByTestId('p51-line-balance');
  await table.getByRole('button', { name: '结束本行待发' }).first().click();
  const dialog = page.getByTestId('end-pending-dialog');
  await expect(dialog).toContainText('20 包 / 6.0000 吨');
  await dialog.getByLabel('结束原因').fill('上游明确取消本行剩余量');
  await dialog.getByRole('button', { name: '确认结束本行' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(table).toContainText('已结束待发');
  const detail = detailSchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}`)).json()).data,
  );
  expect(detail.lines[0]?.pendingClosed).toBe(true);
  expect(detail.lines[0]?.remainingPackages).toBe(0);

  await table.getByRole('button', { name: '结束本行待发' }).first().click();
  const lastDialog = page.getByTestId('end-pending-dialog');
  await expect(lastDialog).toContainText('结束本行会使整单剩余归零，需由管理员整单短关');
  await expect(lastDialog.getByRole('button', { name: '确认结束本行' })).toBeDisabled();
  await lastDialog.getByRole('button', { name: /返\s*回/ }).click();

  await page.getByRole('button', { name: /^(开始本次发货|本次发货|继续发货)$/ }).click();
  await expect(page.getByLabel('本趟状态 1')).toBeDisabled();
  await page.getByRole('spinbutton', { name: '本次实发包数 2' }).fill('10');
  await page.getByRole('spinbutton', { name: '本次实发吨数 2' }).fill('3.0');
  await page.getByRole('button', { name: '确认本次发货' }).click();
  await expect(page.getByRole('dialog')).toContainText('本行已结束待发');
  await page.getByRole('dialog').getByRole('button', { name: '确认发货' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const stock = await p51Stock(page, products);
  expect(stock[products[0]!]).toEqual({ packages: 200, weight_tonnes: '60.0000' });
  expect(stock[products[1]!]).toEqual({ packages: 190, weight_tonnes: '57.0000' });
  console.log('P51_WEB_END line=closed last_line=blocked');
});

test('P5-1 列表趟次提示：装车中 / 待补重量 / 空车取消', async ({ page }) => {
  test.setTimeout(60_000);
  const first = await p51Order(page, ['P5-1 列表装车']);
  const firstDetail = detailSchema.parse(
    (await (await p51Get(page, `/outbound/${first.order.id}`)).json()).data,
  );
  const started = tripListSchema.parse(
    (
      await (
        await p51Send(page, 'POST', `/outbound/${first.order.id}/trips`, {
          revision: firstDetail.revision,
          digest: firstDetail.digest,
          vehicleNo: '苏F51010',
        })
      ).json()
    ).data,
  );
  const summaryCalls: string[] = [];
  const perOrderTripCalls: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/v1/outbound/trip-summaries') summaryCalls.push(path);
    else if (/^\/api\/v1\/outbound\/[^/]+\/trips$/.test(path)) perOrderTripCalls.push(path);
  });
  await page.goto(`/outbound?keyword=${encodeURIComponent(first.order.orderNo)}`);
  const firstRow = page.getByTestId('outbound-list').locator('tbody tr[data-row-key]').first();
  await expect(firstRow.getByTestId(`trip-hint-${first.order.id}`)).toHaveText('装车中');
  expect(summaryCalls.length).toBe(1);
  expect(perOrderTripCalls).toEqual([]);

  const saved = await p51Send(
    page,
    'PATCH',
    `/outbound/${first.order.id}/trips/${started.current!.id}`,
    {
      revision: started.revision,
      digest: started.digest,
      status: 'weight_pending',
      lines: [
        {
          lineId: first.order.lines[0]!.id,
          disposition: 'weight_pending',
          actualPackages: 20,
          actualWeightGrams: null,
          notShippedReason: null,
        },
      ],
    },
  );
  expect(saved.status()).toBe(200);
  await page.reload();
  await expect(firstRow.getByTestId(`trip-hint-${first.order.id}`)).toHaveText('待补重量');
  expect(perOrderTripCalls).toEqual([]);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.screenshot({
      path: `.local/evidence/p5-1-web/list-chip-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }

  const second = await p51Order(page, ['P5-1 列表取消']);
  const secondDetail = detailSchema.parse(
    (await (await p51Get(page, `/outbound/${second.order.id}`)).json()).data,
  );
  const secondTrip = tripListSchema.parse(
    (
      await (
        await p51Send(page, 'POST', `/outbound/${second.order.id}/trips`, {
          revision: secondDetail.revision,
          digest: secondDetail.digest,
        })
      ).json()
    ).data,
  );
  expect(
    (
      await p51Send(page, 'POST', `/outbound/${second.order.id}/trips/${secondTrip.current!.id}/cancel`, {
        revision: secondTrip.revision,
        digest: secondTrip.digest,
        reason: '空车离场',
      })
    ).status(),
  ).toBe(200);
  await page.goto(`/outbound?keyword=${encodeURIComponent(second.order.orderNo)}`);
  const secondRow = page.getByTestId('outbound-list').locator('tbody tr[data-row-key]').first();
  await expect(secondRow.getByTestId(`trip-hint-${second.order.id}`)).toHaveText('空车取消');
  console.log('P51_WEB_LIST_CHIP loading/weight_pending/cancelled=ok');
});

test('P5-1 有效已发列：显示更正后的有效数量与剩余', async ({ page }) => {
  test.setTimeout(60_000);
  const { order } = await p51Order(page, ['P5-1 更正有效已发']);
  const detail = detailSchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}`)).json()).data,
  );
  const confirmed = await p51Send(page, 'POST', `/outbound/${order.id}/shipments`, {
    revision: detail.revision,
    digest: detail.digest,
    lines: [
      {
        lineId: order.lines[0]!.id,
        lineDisposition: 'shipped',
        actualPackages: 10,
        actualWeightGrams: 3_000_000,
      },
    ],
  });
  expect(confirmed.status()).toBe(200);
  const after = detailSchema.parse((await (await p51Get(page, `/outbound/${order.id}`)).json()).data);
  const corrected = await p51Send(page, 'POST', `/outbound/${order.id}/corrections`, {
    expectedCorrectionRevision: after.corrections?.revision ?? 0,
    previousCorrectionId: after.corrections?.latest?.id ?? null,
    reason: '少发更正',
    lines: [{ originalLineId: order.lines[0]!.id, packages: 8, weightGrams: 2_400_000 }],
  });
  expect(corrected.status()).toBe(200);
  await page.goto(`/outbound/${order.id}`);
  const row = page.getByTestId('p51-line-balance').locator('tbody tr[data-row-key]').first();
  await expect(row).toContainText('8 包 / 2.4000 吨');
  await expect(row).toContainText('12 包 / 3.6000 吨');
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.screenshot({
      path: `.local/evidence/p5-1-web/effective-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  console.log('P51_WEB_EFFECTIVE corrected=8/2.4000 remaining=12/3.6000');
});

test('P5-1 工作台待发货 O10：剩余为 0 且无活动趟的单不再显示', async ({ page }) => {
  test.setTimeout(60_000);
  const { order } = await p51Order(page, ['P5-1 O10 待办']);
  const detail = detailSchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}`)).json()).data,
  );
  expect(
    (
      await p51Send(page, 'POST', `/outbound/${order.id}/shipments`, {
        revision: detail.revision,
        digest: detail.digest,
        lines: [
          {
            lineId: order.lines[0]!.id,
            lineDisposition: 'shipped',
            actualPackages: 20,
            actualWeightGrams: 6_000_000,
          },
        ],
      })
    ).status(),
  ).toBe(200);
  // 构造「剩余 0 但单据仍未结单」的 O10 边界（正常链路会直接结单）。
  await p51Db((db) => db.run("UPDATE outbound_orders SET status='partially_shipped' WHERE id=?", [order.id]));
  const raw = workbenchSchema.parse((await (await p51Get(page, '/web/dashboard')).json()).data);
  const rawOutbound = raw.pending.data!.outbound;
  expect(rawOutbound.items.some((item) => item.href.includes(order.id))).toBe(true);
  const expected = rawOutbound.count.value ?? 0;
  await page.goto('/');
  const todos = page.getByTestId('workbench-todos');
  // P13：2×2 组 + 计数 pill 改为类型 chips + 单据队列；O10 排除的单不得出现在「待发货」本页过滤结果里。
  await todos.getByRole('button', { name: /^待发货/ }).click();
  await expect(todos).not.toContainText(order.orderNo);
  await expect(todos.locator('.wb-chip', { hasText: '待发货' }).locator('b')).toHaveText(String(expected));
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `.local/evidence/p5-1-web/workbench-o10-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  console.log('P51_WEB_O10 hidden=1 apiCount=' + expected);
});

async function tripId(page: Page, orderId: string): Promise<string> {
  const trips = tripListSchema.parse(
    (await (await p51Get(page, `/outbound/${orderId}/trips`)).json()).data,
  );
  return trips.current?.id ?? '';
}

async function chooseOption(page: Page, label: string) {
  const dropdown = page.locator('.ant-select-dropdown:visible').first();
  const option = dropdown.locator('.ant-select-item-option').filter({ hasText: label }).first();
  await expect(option).toBeVisible();
  await option.click();
}
