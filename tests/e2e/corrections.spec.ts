import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { test } from './list-test';
import { shanghaiToday } from '@wms/contracts';
import { e2eDatabase, inventoryCell, post, screenshotWidths } from './inventory-helpers';
import { confirmedDocument } from './lifecycle-helpers';
import { openDetailMore } from './shipment-ui-helpers';
import { cleanupTrackedR1Owned, r1Owned, trackR1Owned } from './r1-test-cleanup';

// R1 新增的 F08 只提交变化行用例自建数据 teardown（只清本用例登记的自有商品/仓库/入库单）。
test.afterEach(async () => {
  await cleanupTrackedR1Owned();
});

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
      await expect(
        drawer.getByText(
          /网络连接中断，未收到明确的处理结果；本次操作可能已生效，也可能尚未生效。请先查看相关单据、发货记录或操作记录，核实前不要再次提交。已填写内容会保留。/,
        ),
      ).toBeVisible();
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

test('R1-11/F08 Web 更正只提交真实变化行：仅改原因不发起空更正；多行混合只发变化行，未变化行不发', async ({ page }) => {
  test.setTimeout(120000);
  trackR1Owned();
  const db = e2eDatabase();
  const attempts: Array<{ lines: Array<Record<string, unknown>>; reason?: string }> = [];
  try {
    const suffix = randomUUID().slice(0, 8);
    const makeProduct = async (name: string) => {
      const response = await post(page, '/master/products', {
        ownerCode: 'DEMO-SUPPLIER',
        name,
        model: '1.5dtex * 38mm',
      });
      expect(response.status()).toBe(200);
      const product = (await response.json()).data as { id: string; name: string };
      r1Owned()?.product(product.id);
      return product;
    };
    const productA = await makeProduct(`更正变化行A-${suffix}`);
    const productB = await makeProduct(`更正变化行B-${suffix}`);
    const warehouseResponse = await post(page, '/master/warehouses', { name: `更正变化行仓-${suffix}` });
    expect(warehouseResponse.status()).toBe(200);
    const warehouse = (await warehouseResponse.json()).data as { code: string };
    r1Owned()?.warehouse(warehouse.code);
    const created = await post(page, '/inbound', {
      warehouseCode: warehouse.code,
      supplierCode: 'DEMO-SUPPLIER',
      lines: [
        { productCode: productA.id, packages: 2, weightGrams: 605000 },
        { productCode: productB.id, packages: 3, weightGrams: 900000 },
      ],
    });
    expect(created.status(), await created.text()).toBe(200);
    const receiptId = (await created.json()).data.id as string;
    r1Owned()?.receipt(receiptId);
    expect((await post(page, `/inbound/${receiptId}/confirm`, {})).status()).toBe(200);
    const before = (await (await page.request.get(`/api/v1/inbound/${receiptId}`)).json()).data;
    expect(before.lines).toHaveLength(2);
    const [lineA, lineB] = before.lines as Array<{ id: string }>;

    await page.goto(`/inbound/${receiptId}`);
    const footer = page.getByTestId('document-bottom-actions');
    const action = footer.getByRole('button', { name: '数量更正' });
    await expect(action).toBeVisible({ timeout: 30000 });
    await action.click();
    const drawer = page.getByRole('dialog', { name: /数量更正/ });
    const packageInputs = drawer.getByRole('spinbutton', { name: / 更正后包数$/ });
    await expect(packageInputs).toHaveCount(2);
    // 初始值：A 2 包 / 0.6050 吨，B 3 包 / 0.9000 吨；不改任何行、只填原因。
    await expect(packageInputs.nth(0)).toHaveValue('2');
    await expect(packageInputs.nth(1)).toHaveValue('3');
    await drawer.getByLabel('更正原因', { exact: true }).fill('仅修改原因不构成数量更正');
    await page.route(`**/api/v1/inbound/${receiptId}/corrections`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const postData = route.request().postDataJSON() as { lines: Array<Record<string, unknown>>; reason?: string };
      attempts.push(postData);
      return route.continue();
    });
    await drawer.getByRole('button', { name: '核对并提交' }).click();
    // 全未变化（仅原因变化）：给出提示，不弹二次确认、不发起 POST、不写入。
    await expect(page.locator('.ant-message')).toContainText('更正内容未发生变化，无需提交。');
    await expect(page.getByText('确认提交数量更正？')).toHaveCount(0);
    await expect(drawer).toBeVisible();
    expect(attempts).toHaveLength(0);

    // 只把 A 的包数 2→3（仅改包数，B 保持原值 3 包不提交）。
    await packageInputs.nth(0).fill('3');
    await expect(drawer).toContainText('本次差额：+1 包 / +0.0000 吨');
    const corrected = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/inbound/${receiptId}/corrections`) && response.request().method() === 'POST',
    );
    await drawer.getByRole('button', { name: '核对并提交' }).click();
    const confirm = page.getByRole('dialog').filter({ hasText: '确认提交数量更正？' });
    await expect(confirm).toContainText('差额 +1 包 / +0.0000 吨');
    await confirm.getByRole('button', { name: '确认更正并入账' }).click();
    expect((await corrected).status()).toBe(200);
    await expect(drawer).toHaveCount(0);
    // 网络请求只包含变化的 A 行；未变化的 B 行不发送。
    expect(attempts).toHaveLength(1);
    expect(attempts[0]!.reason).toBe('仅修改原因不构成数量更正');
    expect(attempts[0]!.lines).toHaveLength(1);
    expect(attempts[0]!.lines[0]).toMatchObject({
      originalLineId: lineA!.id,
      packages: 3,
      weightGrams: 605000,
    });
    expect(attempts[0]!.lines[0]!.bucketGroups).toBeUndefined();
    expect(attempts[0]!.lines.some((line) => line.originalLineId === lineB!.id)).toBe(false);
    // 结果正确：A 3 包 / 0.605 吨，B 保持 3 包 / 0.9 吨；仅 A 的包数 +1，吨数不变。
    const detail = (await (await page.request.get(`/api/v1/inbound/${receiptId}`)).json()).data;
    expect(detail.corrections.effective.packages).toBe(6);
    expect(detail.corrections.delta.packages).toBe(1);
    expect(detail.corrections.delta.weightGrams).toBe(0);
    const rows = (await db.all(
      'SELECT product_code AS productCode, packages, weight_tonnes AS weightTonnes FROM stock_aggregate WHERE product_code IN (?,?) ORDER BY product_code',
      [productA.id, productB.id],
    )) as Array<{ productCode: string; packages: number; weightTonnes: string }>;
    expect(
      Object.fromEntries(rows.map((row) => [row.productCode, [Number(row.packages), Number(row.weightTonnes)]])),
    ).toEqual({
      [productA.id]: [3, 0.605],
      [productB.id]: [3, 0.9],
    });
    console.log(
      'R1_F08_CHANGED_LINES_E2E',
      JSON.stringify({ noChangeBlocked: true, requests: 1, sentLines: 1, unchangedLineSent: false, delta: '+1包/0吨' }),
    );
  } finally {
    await db.close();
  }
});
