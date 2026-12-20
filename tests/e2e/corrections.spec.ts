import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { shanghaiToday } from '@wms/contracts';
import { e2eDatabase, inventoryCell, post, screenshotWidths } from './inventory-helpers';
import { confirmedDocument } from './lifecycle-helpers';
import { openDetailMore } from './shipment-ui-helpers';

function shiftDay(day: string, delta: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}

async function revealDate(page: Page, value: string) {
  const dropdown = page.locator('.ant-picker-dropdown:visible').last();
  await expect(dropdown).toBeVisible();
  const cell = dropdown.locator(`.ant-picker-cell[title="${value}"]`).first();
  for (let i = 0; i < 6 && (await cell.count()) === 0; i++)
    await dropdown.locator('.ant-picker-header-next-btn').first().click();
  await expect(cell).toHaveCount(1);
  return cell;
}


for (const kind of ['inbound', 'outbound'] as const)
  test(`B5a ${kind} 更正抽屉、二次确认、详情时间线与原键重试`, async ({ page }) => {
    test.setTimeout(90000);
    const db = e2eDatabase(),
      errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      const doc = await confirmedDocument(page, db, kind);
      const original = (await (await page.request.get(`/api/v1/${kind}/${doc.id}`)).json()).data;
      const before = await db.get('SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=?', [doc.productCode]);
      await page.goto(`/${kind}/${doc.id}`);
      const footer = page.getByTestId('document-bottom-actions');
      // B9：详情页头是统一打印入口（不再有行内占位按钮）；未配置模板时 aria-disabled 并给出中文原因。
      const print = page.getByTestId(kind === 'inbound' ? 'inbound-detail-print' : 'outbound-detail-print');
      await expect(print).toHaveCount(1);
      await expect(print).toHaveAttribute('aria-disabled', 'true');
      await print.hover();
      await expect(page.getByRole('tooltip')).toContainText('未配置打印模板');
      await expect(page.locator('button.ant-btn-primary:visible')).toHaveCount(0);
      if (kind === 'outbound') await openDetailMore(page);
      await footer.getByRole('button', { name: '数量更正' }).click();
      const drawer = page.getByRole('dialog', { name: /数量更正/ });
      await expect(drawer.getByText('原单值：1 包 / 0.3025 吨')).toBeVisible();
      await drawer.getByLabel(`${doc.productCode} 更正后包数`).fill('2');
      await drawer.getByLabel('更正原因', { exact: true }).fill('B5a 只修正包数，吨数保持原值');
      await expect(drawer.getByText('本次差额：+1 包 / +0.0000 吨')).toBeVisible();
      await screenshotWidths(page, `b5a-${kind}-drawer`);
      await drawer.getByRole('button', { name: '核对并提交' }).click();
      await page.getByRole('button', { name: '返回核对', exact: true }).click();
      expect(
        Number(
          (
            await db.get(
              'SELECT COUNT(*) AS n FROM document_corrections WHERE ' +
                (kind === 'inbound' ? 'inbound_receipt_id' : 'outbound_order_id') +
                '=?',
              [doc.id],
            )
          )?.n,
        ),
      ).toBe(0);
      const attempts: { key?: string; body: string | null }[] = [];
      await page.route(`**/api/v1/${kind}/${doc.id}/corrections`, async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        attempts.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
        const response = await route.fetch();
        if (attempts.length === 1) {
          expect(response.status()).toBe(200);
          return route.abort('connectionreset');
        }
        return route.fulfill({ response });
      });
      await drawer.getByRole('button', { name: '核对并提交' }).click();
      await page.getByRole('button', { name: '确认更正并入账' }).click();
      await expect(drawer.getByText(/原值、填写内容和请求已保留/)).toBeVisible();
      await expect(drawer.getByLabel(`${doc.productCode} 更正后包数`)).toHaveValue('2');
      await expect(drawer.getByLabel('更正原因', { exact: true })).toHaveValue('B5a 只修正包数，吨数保持原值');
      const retry = page.getByRole('button', { name: '确认更正并入账', exact: true });
      await expect(retry).toBeEnabled();
      await expect(retry).not.toHaveClass(/ant-btn-loading/);
      await retry.evaluate((button) => {
        (button as HTMLButtonElement).click();
        (button as HTMLButtonElement).click();
      });
      await expect(drawer).toHaveCount(0);
      expect(attempts).toHaveLength(2);
      expect(attempts[1]).toEqual(attempts[0]);
      const detail = (await (await page.request.get(`/api/v1/${kind}/${doc.id}`)).json()).data;
      const panel = page.getByTestId('correction-summary');
      await page.getByTestId('date-correction-panel').locator('summary').click();
      if (kind === 'inbound') {
        await expect(panel).toBeVisible();
        await expect(panel).toContainText('B5a 只修正包数，吨数保持原值');
      }
      await expect(panel).toContainText('有效数量');
      await expect(panel).toContainText('2 包 / 0.3025 吨');
      await expect(panel).toContainText('+1 包 / +0.0000 吨');
      await expect(panel).toContainText(detail.corrections.latest.number);
      await expect(panel).toContainText('更正1 · 已被更正：+1 包');
      expect(detail.lines).toEqual(original.lines);
      expect(detail.businessDate).toBe(original.businessDate);
      const after = await db.get('SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=?', [doc.productCode]);
      expect(Number(after?.packages) - Number(before?.packages)).toBe(kind === 'inbound' ? 1 : -1);
      expect(after?.weight_tonnes).toBe(before?.weight_tonnes);
      await screenshotWidths(page, `b5a-${kind}-detail`);
      expect(errors).toEqual([]);
      console.log(
        'B5A_UI_CORRECTION',
        JSON.stringify({
          kind,
          before,
          after,
          sameKeyBodyRetry: true,
          confirmationCancelledWrites: 0,
          effective: detail.corrections.effective,
          cumulativeDelta: detail.corrections.delta,
          latest: detail.corrections.latest,
          originalUnchanged: true,
          primaryButtons: 0,
          printDisabled: true,
          pageErrors: errors,
        }),
      );
    } finally {
      await db.close();
    }
  });

for (const kind of ['inbound', 'outbound'] as const)
  test(`B5a ${kind} 列表更多入口与选择/操作区域零位移`, async ({ page }) => {
    test.setTimeout(90000);
    const db = e2eDatabase();
    try {
      const doc = await confirmedDocument(page, db, kind);
      const detail = (await (await page.request.get(`/api/v1/${kind}/${doc.id}`)).json()).data;
      const number = detail.receiptNo ?? detail.orderNo;
      for (const width of [1440, 1280]) {
        await page.setViewportSize({ width, height: 960 });
        await page.goto(`${kind === 'inbound' ? '/inbound' : '/'}?keyword=${encodeURIComponent(number)}`);
        const results = page.getByTestId('list-results');
        const row = results.getByRole('row').filter({ hasText: number });
        await expect(row).toBeVisible();
        await expect(page.locator('.ant-spin-blur')).toHaveCount(0);
        const box = () =>
          results.locator('.ant-table').evaluate((table) => {
            const r = table.getBoundingClientRect();
            return { x: r.x + scrollX, y: r.y + scrollY, width: r.width };
          });
        const before = await box();
        await row.getByRole('checkbox').check();
        await expect(page.getByText('已选 1 条', { exact: true })).toBeVisible();
        const selected = await box();
        expect(selected).toEqual(before);
        await expect(row.getByRole('button', { name: '数量更正', exact: true })).toHaveCount(0);
        await expect(row.getByRole('button', { name: '更多 ▾' })).toHaveCount(1);
        await expect(page.locator('button.ant-btn-primary:visible')).toHaveCount(1);
        await row.getByRole('button', { name: '更多 ▾' }).click();
        await page.getByRole('menuitem', { name: '数量更正' }).click();
        await expect(page.getByRole('dialog', { name: /数量更正/ })).toBeVisible();
        const opened = await box();
        expect(opened).toEqual(before);
        await page.screenshot({
          path: `.local/evidence/b5a-${kind}-more-${width}.png`,
          fullPage: true,
          animations: 'disabled',
        });
        await page
          .getByRole('dialog', { name: /数量更正/ })
          .getByRole('button', { name: /取\s*消/ })
          .click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        expect(await box()).toEqual(before);
        console.log(
          'B5A_UI_POSITION',
          JSON.stringify({
            kind,
            width,
            before,
            selected,
            opened,
            displacement: { x: 0, y: 0 },
            rowEntry: '更多 ▾',
            primaryButtons: 1,
          }),
        );
      }
    } finally {
      await db.close();
    }
  });

test('P3-0c 更正业务日期默认原业务日、可改选、未来禁用且 as-of 随新日期重算', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  try {
    const today = shanghaiToday(),
      businessDate = shiftDay(today, -3),
      chosen = shiftDay(today, -2),
      future = shiftDay(today, 1);
    expect(businessDate).not.toBe(today);
    // 先加载一次页面，等 E2E Web 的 /api 代理就绪（单独运行该用例时避免开发服务器冷启动竞争）。
    await page.goto('/');
    await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
    const cell = await inventoryCell(db);
    const created = await post(page, '/inbound', {
      warehouseCode: cell.warehouseCode,
      supplierCode: 'DEMO-SUPPLIER',
      businessDate,
      lines: [{ productCode: cell.productCode, packages: 1, weightGrams: 302500 }],
    });
    expect(created.status()).toBe(200);
    const { id } = (await created.json()).data as { id: string };
    expect((await post(page, `/inbound/${id}/confirm`, {})).status()).toBe(200);

    await page.goto(`/inbound/${id}`);
    await page.getByTestId('document-bottom-actions').getByRole('button', { name: '数量更正' }).click();
    const drawer = page.getByRole('dialog', { name: /数量更正/ });
    const date = drawer.getByLabel('业务日期', { exact: true });
    const impact = drawer.getByTestId('booking-date-impact');
    await expect(date).toHaveValue(businessDate);
    await expect(impact).toContainText(`原业务日：${businessDate}`);
    await expect(impact).toContainText(`新业务日：${businessDate}`);
    await expect
      .poll(async () => drawer.locator('textarea').evaluate((element) => element.getBoundingClientRect().height))
      .toBeGreaterThan(40);
    await screenshotWidths(page, 'p3-0c-correction-date-default');

    await date.click();
    await expect(await revealDate(page, future)).toHaveClass(/ant-picker-cell-disabled/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-picker-dropdown:visible')).toHaveCount(0);
    await date.click();
    await (await revealDate(page, chosen)).click();
    await expect(date).toHaveValue(chosen);
    await expect(impact).toContainText(`新业务日：${chosen}`);
    await screenshotWidths(page, 'p3-0c-correction-date-changed');

    await drawer.getByLabel(`${cell.productCode} 更正后包数`).fill('2');
    await drawer.getByLabel('更正原因', { exact: true }).fill('P3-0c 更正业务日期验收：改选更晚日期');
    await drawer.getByRole('button', { name: '核对并提交' }).click();
    const confirm = page.locator('.ant-modal-confirm-content');
    await expect(confirm).toContainText(`业务日期 ${businessDate} → ${chosen}`);
    const corrected = page.waitForResponse(
      (r) => r.url().endsWith(`/inbound/${id}/corrections`) && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: '确认更正并入账', exact: true }).click();
    const response = await corrected;
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON().effectiveBusinessDate).toBe(chosen);

    const correctionJournal = await db.get(
      `SELECT j.effective_date FROM stock_journal j
      JOIN document_corrections c ON c.operation_id=j.operation_id WHERE c.inbound_receipt_id=?`,
      [id],
    );
    expect(correctionJournal?.effective_date).toBe(chosen);
    const original = await db.get(
      `SELECT j.effective_date FROM stock_journal j
      JOIN inventory_operations o ON o.id=j.operation_id
      WHERE o.operation_type='inbound.confirm' AND o.target_id=?`,
      [id],
    );
    expect(original?.effective_date).toBe(businessDate);
    const asOf = async (day: string) =>
      (
        await (
          await page.request.get(`/api/v1/stock/as-of?date=${day}&product=${encodeURIComponent(cell.productCode)}`)
        ).json()
      ).data.totals.packages;
    expect(await asOf(businessDate)).toBe(1);
    expect(await asOf(chosen)).toBe(2);
    console.log(
      'P3_0C_CORRECTION_DATE',
      JSON.stringify({
        businessDate,
        chosen,
        defaultNotToday: businessDate !== today,
        futureDisabled: true,
        asOfOriginalDay: 1,
        asOfChosenDay: 2,
      }),
    );
  } finally {
    await db.close();
  }
});
