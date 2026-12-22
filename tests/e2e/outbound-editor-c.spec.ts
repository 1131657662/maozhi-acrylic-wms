import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { detailSchema } from '@wms/contracts';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';
import { post } from './inventory-helpers';
import { inputShipment, shipmentOrder } from './shipment-ui-helpers';
import { cleanupTrackedR1Owned, r1Owned, trackR1Owned } from './r1-test-cleanup';

// R1 R02 新用例自建出库计划 teardown（只清本用例登记的自有 order 链；不触碰共享商品/仓库/夹具）。
test.afterEach(async () => {
  await cleanupTrackedR1Owned();
});

/**
 * P15-C：单据备注收进默认折叠的「补充信息」（P15_SPEC §2.1–2.2）；填该区字段前先展开。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

test('新建计划保留同商品两行并以两行合计进入详情', async ({ page }) => {
  await page.goto('/outbound/new');
  for (const [field, code] of [
    ['货主', 'DEMO-SUPPLIER'],
    ['客户', 'DEMO-CUST-1'],
    ['仓库', 'DEMO-WH'],
    ['商品', 'ACR-032'],
  ]) {
    await page.getByLabel(field!, { exact: true }).fill(code!);
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: field === '货主' ? '合成货主' : code })
      .first()
      .click();
  }
  await page.getByLabel('车号', { exact: true }).fill('苏F80807');
  await page.getByLabel('计划包数', { exact: true }).fill('3');
  await page.getByLabel('计划吨数', { exact: true }).fill('0.4321');
  await page.getByRole('button', { name: '复制行' }).click();
  await page.getByLabel('计划包数', { exact: true }).nth(1).fill('5');
  await page.getByLabel('计划吨数', { exact: true }).nth(1).fill('1.2345');
  const totals = page.locator('.receipt-totals');
  for (const value of ['2 行', '8 包', '1.6666 吨']) await expect(totals).toContainText(value);
  const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/outbound') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '创建出库计划' }).click();
  const saved = detailSchema.parse((await (await response).json()).data);
  expect(saved.lines.map((l) => [l.productCode, l.plannedPackages, l.plannedWeightGrams])).toEqual([
    ['ACR-032', 3, 432100],
    ['ACR-032', 5, 1234500],
  ]);
  await expect(page).toHaveURL('/outbound/' + saved.id);
});

for (const width of [1440, 1280])
  test(`部分发货编辑 ${width} 原行余额、包吨下限及焦点`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
    const order = await shipmentOrder(page, true);
    const shipped = await post(page, '/outbound/' + order.id + '/shipments', {
      revision: order.revision,
      digest: order.digest,
      lines: [
        { lineId: order.lines[0]!.id, actualPackages: 0, actualWeightGrams: 0 },
        { lineId: order.lines[1]!.id, actualPackages: 6, actualWeightGrams: 1800000 },
      ],
    });
    expect(shipped.status()).toBe(200);
    await page.goto('/outbound/' + order.id + '/edit');
    const row = page.getByRole('table', { name: '计划明细' }).getByRole('row').last();
    // P15-C：逐行余额与下限合并为明细表下方的同一条跨行提示（P15_SPEC §5⑤/2.1）。
    const notice = page.locator('.plan-partial-notice');
    await expect(notice).toContainText('第 2 行计划 10 包 / 3.0000 吨');
    await expect(notice).toContainText('有效已发 6 包 / 1.8000 吨');
    await expect(notice).toContainText('待发 4 包 / 1.2000 吨');
    await expect(page.getByRole('button', { name: '添加商品' })).toHaveCount(0);
    const primary = page.getByRole('button', { name: '保存修改' });
    for (const [label, invalid, valid] of [
      ['计划包数', '5', '9'],
      ['计划吨数', '1.7', '2.5'],
    ] as const) {
      const field = row.getByLabel(label, { exact: true });
      await field.fill(invalid);
      // 低于有效已发：唯一主操作禁用，跨行提示转 error 并保持可见（不被吸底栏遮挡）。
      await expect(primary).toBeDisabled();
      await expect(notice).toContainText('计划数量低于有效已发，暂不能保存');
      await expect(notice).toContainText('第 2 行计划不得低于有效已发 6 包 / 1.8000 吨');
      const error = notice.getByText('第 2 行计划不得低于有效已发 6 包 / 1.8000 吨', { exact: true });
      // 跨行提示在明细表下方（两行明细时可能在首屏之下），滚到视口中部后再断言「可见且不被吸底栏遮挡」。
      await notice.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await expect(error).toBeInViewport({ ratio: 1 });
      const footer = await page.locator('.receipt-submit').boundingBox();
      const errorBox = await error.boundingBox();
      expect(errorBox!.y + errorBox!.height).toBeLessThanOrEqual(footer!.y);
      await expect(field).toBeInViewport({ ratio: 1 });
      if (label === '计划包数')
        await page.screenshot({ path: `.local/evidence/outbound-editor-c/edit-${width}.png`, animations: 'disabled' });
      await field.fill(valid);
      await expect(primary).toBeEnabled();
      await expect(notice).toContainText('按新计划试算（未提交本单）');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByRole('button', { name: '保存修改' }).click();
    await expect(page).toHaveURL('/outbound/' + order.id);
  });

test('终态直达编辑地址显示回执入口', async ({ page }) => {
  const order = await shipmentOrder(page);
  const done = await post(page, '/outbound/' + order.id + '/shipments', {
    revision: order.revision,
    digest: order.digest,
    lines: [{ lineId: order.lines[0]!.id, actualPackages: 100, actualWeightGrams: 30000000 }],
  });
  expect(done.status()).toBe(200);
  await page.goto('/outbound/' + order.id + '/edit');
  await expect(page.getByRole('link', { name: '返回计划详情' })).toHaveAttribute('href', '/outbound/' + order.id);
  await expect(page.getByRole('button', { name: '保存修改' })).toHaveCount(0);
});

test('混合差异在行内和复核弹窗按单位独立着色', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto('/outbound/' + order.id);
  await inputShipment(page, 99, '30.3');
  const check = async (area: Locator) => {
    const under = area.getByText('−1 包', { exact: true }),
      over = area.getByText('+0.3000 吨', { exact: true });
    await expect(under).toBeVisible();
    const color = (el: Locator) => el.evaluate((n) => getComputedStyle(n).color);
    expect(await color(under)).toBe(await color(area.getByText('包欠发', { exact: true })));
    expect(await color(over)).toBe(await color(area.getByText('吨溢发', { exact: true })));
    expect(await color(under)).not.toBe(await color(over));
    await expect(over).toHaveClass(/ant-typography-warning/);
    await expect(under).not.toHaveClass(/ant-typography-(warning|danger|secondary)/);
  };
  await check(page.getByTestId('actual-lines'));
  await page.getByRole('textbox', { name: '溢发原因 1' }).fill('本车增重');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await check(page.getByRole('dialog'));
});

test('编辑保存丢响应后轮询已更新，仍按原键原正文重试', async ({ page }) => {
  const order = await shipmentOrder(page);
  const path = '/api/v1/outbound/' + order.id;
  await page.goto('/outbound/' + order.id + '/edit');
  await openSupplement(page);
  await page.getByLabel('单据备注（选填）', { exact: true }).fill('本车计划已核对');
  const sent: { key: string | undefined; body: string | null }[] = [];
  let savedRevision = 0;
  await page.route('**' + path, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    sent.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    savedRevision = detailSchema.parse((await response.json()).data).revision;
    if (sent.length === 1) return route.abort('failed');
    await route.fulfill({ response });
  });
  const refreshed = page.waitForResponse(
    async (r) =>
      r.url().endsWith(path) &&
      r.request().method() === 'GET' &&
      savedRevision > 0 &&
      (await r.json()).data.revision === savedRevision,
  );
  await page.getByRole('button', { name: '保存修改' }).click();
  await refreshed;
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(page).toHaveURL('/outbound/' + order.id);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(savedRevision).toBe(order.revision + 1);
});

async function readOrder(page: Page, id: string) {
  const response = await page.request.get(`/api/v1/outbound/${id}`);
  expect(response.status()).toBe(200);
  return detailSchema.parse((await response.json()).data);
}

/** 模拟另一账号 B 直接在编辑接口保存计划修改（同柜号/备注字段的并发修改）。 */
async function patchPlanFromOther(page: Page, order: Awaited<ReturnType<typeof shipmentOrder>>, patch: Record<string, unknown>) {
  const response = await page.request.patch(`/api/v1/outbound/${order.id}`, {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
    data: {
      revision: order.revision,
      digest: order.digest,
      plan: {
        vehicleNo: order.vehicleNo,
        memo: order.memo ?? null,
        ...(order.billType ? { billType: order.billType } : {}),
        containerNo: order.containerNo ?? null,
        customFields: order.customFields,
        lines: order.lines.map((line) => ({
          id: line.id,
          contractNo: line.contractNo ?? null,
          memo: line.memo ?? null,
          measureMode: line.measureMode,
          batchId: line.batchId ?? null,
          grade: line.grade ?? null,
          customFields: line.customFields,
        })),
        ...patch,
      },
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  return detailSchema.parse((await response.json()).data);
}

/** A 保存草稿后取消离开编辑页（保留本机草稿）。 */
async function leaveEditorKeepingDraft(page: Page, id: string) {
  await page.getByRole('button', { name: '保存草稿', exact: true }).click();
  await expect(page.getByText('草稿已保存', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: /^取\s*消$/ }).click();
  const leave = page.getByRole('dialog').filter({ hasText: '有未保存的修改' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: '放弃修改', exact: true }).click();
  await expect(page).toHaveURL(`/outbound/${id}`);
}

test('R02 旧编辑草稿不静默覆盖他人新柜号：显式差异弹窗只合并所选草稿字段', async ({ page }) => {
  test.setTimeout(120000);
  trackR1Owned();
  const order = await shipmentOrder(page);
  r1Owned()?.order(order.id);
  const suffix = randomUUID().slice(0, 6);
  const newContainer = `B-NEW-${suffix}`;
  await page.goto(`/outbound/${order.id}/edit`);
  await openSupplement(page);
  await page.getByLabel('单据备注（选填）', { exact: true }).fill('甲草稿备注');
  await leaveEditorKeepingDraft(page, order.id);
  // B 在另一处把柜号改成新值并保存（revision + 1，digest 变化）。
  const updated = await patchPlanFromOther(page, order, { containerNo: newContainer });
  expect(updated.revision).toBe(order.revision + 1);
  expect(updated.containerNo).toBe(newContainer);

  await page.goto(`/outbound/${order.id}/edit`);
  // 不出现普通“恢复草稿”直接覆盖，而是显式差异弹窗；默认不勾选任何草稿项。
  await expect(page.getByRole('dialog').filter({ hasText: '发现未提交的草稿' })).toHaveCount(0);
  const conflict = page.getByRole('dialog').filter({ hasText: '草稿与当前单据不一致' });
  await expect(conflict).toBeVisible({ timeout: 15000 });
  const containerRow = conflict.locator('tr').filter({ hasText: '柜号' });
  await expect(containerRow).toContainText(newContainer);
  await expect(containerRow).toContainText('保留当前值');
  const memoRow = conflict.locator('tr').filter({ hasText: '单据备注' });
  await expect(memoRow).toContainText('甲草稿备注');
  await expect(memoRow).toContainText('（空）');
  await expect(conflict.getByRole('button', { name: '合并所选修改' })).toBeDisabled();
  // 合并前旧草稿未写入表单：柜号仍是 B 的新值，补充信息未因旧草稿备注自动展开。
  await expect(page.getByLabel('柜号（选填）', { exact: true })).toHaveValue(newContainer);
  await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'false');
  // 只勾选草稿里的备注，不选柜号（柜号也不是可勾选项，仅保留当前值）。
  await conflict.getByRole('checkbox', { name: '采用草稿：单据备注' }).check();
  await expect(conflict.getByRole('checkbox', { name: '采用草稿：柜号' })).toHaveCount(0);
  await conflict.getByRole('button', { name: '合并所选修改' }).click();
  await expect(conflict).toHaveCount(0);
  await expect(page.getByLabel('柜号（选填）', { exact: true })).toHaveValue(newContainer);
  if ((await page.getByRole('button', { name: /^补充信息/ }).getAttribute('aria-expanded')) !== 'true')
    await openSupplement(page);
  await expect(page.getByLabel('单据备注（选填）', { exact: true })).toHaveValue('甲草稿备注');
  const saved = page.waitForResponse(
    (response) => response.url().endsWith(`/api/v1/outbound/${order.id}`) && response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: '保存修改', exact: true }).click();
  expect((await saved).status()).toBe(200);
  await expect(page).toHaveURL(`/outbound/${order.id}`);
  const final = await readOrder(page, order.id);
  expect(final.revision).toBe(order.revision + 2);
  expect(final.containerNo).toBe(newContainer);
  expect(final.memo).toBe('甲草稿备注');
});

test('R02 同字段冲突默认保持当前，显式勾选才采用草稿值', async ({ page }) => {
  test.setTimeout(120000);
  trackR1Owned();
  const order = await shipmentOrder(page);
  r1Owned()?.order(order.id);
  const suffix = randomUUID().slice(0, 6);
  const draftContainer = `A-OLD-${suffix}`;
  const otherContainer = `B-NEW-${suffix}`;
  await page.goto(`/outbound/${order.id}/edit`);
  await page.getByLabel('柜号（选填）', { exact: true }).fill(draftContainer);
  await leaveEditorKeepingDraft(page, order.id);
  const updated = await patchPlanFromOther(page, order, { containerNo: otherContainer });
  expect(updated.revision).toBe(order.revision + 1);

  await page.goto(`/outbound/${order.id}/edit`);
  const conflict = page.getByRole('dialog').filter({ hasText: '草稿与当前单据不一致' });
  await expect(conflict).toBeVisible({ timeout: 15000 });
  const row = conflict.locator('tr').filter({ hasText: '柜号' });
  await expect(row).toContainText(draftContainer);
  await expect(row).toContainText(otherContainer);
  const pick = conflict.getByRole('checkbox', { name: '采用草稿：柜号' });
  await expect(pick).not.toBeChecked();
  await expect(conflict.getByRole('button', { name: '合并所选修改' })).toBeDisabled();
  await expect(page.getByLabel('柜号（选填）', { exact: true })).toHaveValue(otherContainer);
  await pick.check();
  await conflict.getByRole('button', { name: '合并所选修改' }).click();
  await expect(conflict).toHaveCount(0);
  await expect(page.getByLabel('柜号（选填）', { exact: true })).toHaveValue(draftContainer);
  await page.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(page).toHaveURL(`/outbound/${order.id}`);
  const final = await readOrder(page, order.id);
  expect(final.revision).toBe(order.revision + 2);
  expect(final.containerNo).toBe(draftContainer);
});

test('R02 旧版无版本依据草稿不自动恢复，只能放弃且不改单据', async ({ page }) => {
  test.setTimeout(120000);
  trackR1Owned();
  const order = await shipmentOrder(page);
  r1Owned()?.order(order.id);
  await page.goto(`/outbound/${order.id}/edit`);
  const legacyValues = {
    vehicleNo: order.vehicleNo,
    memo: '旧草稿备注不能自动恢复',
    billType: order.billType ?? undefined,
    containerNo: order.containerNo ?? null,
    customFields: order.customFields,
    lines: order.lines.map((line) => ({
      plannedPackages: line.plannedPackages,
      plannedWeightTonnes: line.plannedWeightGrams / 1_000_000,
    })),
    lineExtras: order.lines.map(({ contractNo, memo, customFields, measureMode, batchId, grade }) => ({
      contractNo,
      memo,
      customFields,
      measureMode,
      batchId,
      grade,
    })),
  };
  const key = ['wms-form-draft', 'owner', 'outbound', order.id].map(encodeURIComponent).join(':');
  await page.evaluate(
    ([draftKeyName, values]) =>
      localStorage.setItem(draftKeyName, JSON.stringify({ values: JSON.stringify(values), time: '2026/12/20 10:00:00' })),
    [key, legacyValues],
  );
  await page.reload();
  const legacy = page.getByRole('dialog').filter({ hasText: '旧版本草稿无法自动恢复' });
  await expect(legacy).toBeVisible({ timeout: 15000 });
  await expect(legacy.getByRole('button', { name: '合并所选修改' })).toHaveCount(0);
  await expect(legacy.getByRole('button', { name: '放弃草稿' })).toBeVisible();
  // 旧草稿内容未被自动写入表单。
  await expect(page.getByText('旧草稿备注不能自动恢复')).toHaveCount(0);
  const hasLegacyMemo = await page
    .locator('.plan-editor input, .plan-editor textarea')
    .evaluateAll((nodes) => nodes.some((node) => (node as HTMLInputElement).value === '旧草稿备注不能自动恢复'));
  expect(hasLegacyMemo).toBe(false);
  await legacy.getByRole('button', { name: '放弃草稿' }).click();
  await expect(legacy).toHaveCount(0);
  expect(await page.evaluate((draftKeyName) => localStorage.getItem(draftKeyName), key)).toBeNull();
  const final = await readOrder(page, order.id);
  expect(final.revision).toBe(order.revision);
  expect(final.memo).toBe(order.memo ?? null);
});
