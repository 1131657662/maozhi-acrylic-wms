import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { shanghaiToday } from '@wms/contracts';
import { e2eDatabase, post, receipt, inventoryCell, screenshotWidths } from './inventory-helpers';
import { confirmedDocument, previewFor } from './lifecycle-helpers';
import { openDetailMore } from './shipment-ui-helpers';
import { businessFingerprint, injectLifecycleFailure } from '../../apps/api/tests/lifecycle-fixture';

function shiftDay(day: string, delta: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}

/** 打开日期面板后翻到目标日期所在月份；面板挂载在 body 上，按可见下拉定位。 */
async function revealDate(page: Page, value: string) {
  const dropdown = page.locator('.ant-picker-dropdown:visible').last();
  await expect(dropdown).toBeVisible();
  const target = `${value.slice(0, 4)}年${Number(value.slice(5, 7))}月`;
  for (let i = 0; i < 12; i++) {
    const header = (await dropdown.locator('.ant-picker-header-view').first().innerText()).replace(/\s+/g, '');
    if (header.includes(target)) break;
    await dropdown.locator('.ant-picker-header-next-btn').first().click();
  }
  // 只点当前月份的日期格：相邻月份的 title 相同但会点到错误日期（全量并行时偶发）。
  const cell = dropdown.locator(`.ant-picker-cell-in-view[title="${value}"]`).first();
  await expect(cell).toHaveCount(1);
  return cell;
}


for (const kind of ['inbound', 'outbound'] as const) {
  test(`B2a ${kind} 撤销界面/20并发/补偿净零/终态证据`, async ({ page }) => {
    test.setTimeout(90000);
    const db = e2eDatabase();
    try {
      const doc = await confirmedDocument(page, db, kind);
      const original = await db.all('SELECT * FROM scan_facts WHERE plan_id=?', [doc.id]);
      await page.goto(`/${kind}/${doc.id}`);
      if (kind === 'outbound') await openDetailMore(page);
      await page.getByRole('button', { name: '核对撤销误确认' }).click();
      await page.getByLabel('误确认原因', { exact: true }).fill('误点确认，复核原操作后冲回；不涉及实物退货');
      await screenshotWidths(page, `b2a-${kind}-reverse-preview`);
      let failedKey: string | undefined;
      if (kind === 'inbound') {
        const before = await businessFingerprint(db);
        await injectLifecycleFailure(db, 'operation_log', 'INSERT');
        try {
          const failedResponse = page.waitForResponse((r) => r.url().endsWith(`/${kind}/${doc.id}/reverse`));
          await page.getByRole('button', { name: '确认撤销入账', exact: true }).click();
          const failed = await failedResponse;
          expect(failed.status()).toBe(500);
          failedKey = failed.request().headers()['idempotency-key'];
          await expect(page.getByText(/原因与原请求已保留/)).toBeVisible();
          await expect(page.getByLabel('误确认原因', { exact: true })).toHaveValue(
            '误点确认，复核原操作后冲回；不涉及实物退货',
          );
          expect(await businessFingerprint(db)).toEqual(before);
        } finally {
          await db.run('DROP TRIGGER b2a_fail');
        }
      }
      const response = page.waitForResponse(
        (r) => r.url().endsWith(`/${kind}/${doc.id}/reverse`) && r.request().method() === 'POST',
      );
      // AntD's outgoing loading icon can still contribute to the accessible name.
      const submit = page.getByRole('button', { name: /确认撤销入账$/ });
      await expect(submit).toBeEnabled();
      await expect(submit).not.toHaveClass(/\bant-btn-loading\b/);
      await submit.click();
      const saved = await response;
      expect(saved.status()).toBe(200);
      if (failedKey) {
        expect(saved.request().headers()['idempotency-key']).toBe(failedKey);
        console.log('B2A_UI_RECOVERY reason_preserved=true same_key=true failed_transaction_unchanged=true retry=200');
      }
      const replies = await Promise.all(
        Array.from({ length: 20 }, () =>
          post(
            page,
            `/${kind}/${doc.id}/reverse`,
            saved.request().postDataJSON(),
            saved.request().headers()['idempotency-key']!,
          ),
        ),
      );
      expect(replies.map((r) => r.status())).toEqual(Array(20).fill(200));
      expect(
        Number(
          (
            await db.get('SELECT COUNT(*) AS n FROM inventory_operations WHERE operation_type=? AND target_id=?', [
              `${kind}.reverse`,
              doc.id,
            ])
          )?.n,
        ),
      ).toBe(1);
      await expect(page.getByText('已撤销确认 · 原单已终结', { exact: true })).toBeVisible();
      if (kind === 'inbound') {
        await expect(page.getByRole('alert').filter({ hasText: '原单已终结' })).toContainText(
          /误点确认，复核原操作后冲回；不涉及实物退货；操作人：owner；时间：\d{4}-\d{2}-\d{2}/,
        );
        await expect(page.locator('button.ant-btn-primary:visible')).toHaveCount(0);
      }
      await expect(page.getByRole('button', { name: /核对并确认|核对撤销|编辑计划/ })).toHaveCount(0);
      await screenshotWidths(page, `b2a-${kind}-cancelled`);
      expect(await db.all('SELECT * FROM scan_facts WHERE plan_id=?', [doc.id])).toEqual(original);
      const sql = readFileSync('scripts/sql/verify-document-lifecycle.sql', 'utf8'),
        evidence = [];
      for (const statement of sql
        .replace(/^--.*$/gm, '')
        .split(';')
        .filter((s) => s.trim())) {
        const rows = await db.all(statement);
        expect(
          rows.every((r) => ('balanced' in r ? Number(r.balanced) === 1 : Number(r.mismatches) === 0)),
        ).toBeTruthy();
        evidence.push(rows);
        console.log(`B2A_E2E_SQL ${JSON.stringify(rows)}`);
      }
      writeFileSync(`.local/evidence/b2a-${kind}-sql.json`, JSON.stringify(evidence, null, 2));
      console.log(
        `B2A_E2E ${kind} repeat_concurrent=20 statuses=${replies.map((r) => r.status()).join(',')} compensation=1 delta_net=0 facts_unchanged=true`,
      );
    } finally {
      await db.close();
    }
  });
  test(`B2a ${kind} HTTP逐阶段故障回滚及原键恢复`, async ({ page }) => {
    test.setTimeout(90000);
    const db = e2eDatabase();
    try {
      const doc = await confirmedDocument(page, db, kind),
        preview = await previewFor(page, kind, doc.id);
      const input = { reason: '隔离故障恢复验收', expectedToken: preview.token },
        key = randomUUID();
      const before = await businessFingerprint(db);
      const stages: [string, 'INSERT' | 'UPDATE'][] = [
        ['inventory_operations', 'INSERT'],
        ['stock', 'UPDATE'],
        ['stock_journal', 'INSERT'],
        [kind === 'inbound' ? 'inbound_receipts' : 'outbound_orders', 'UPDATE'],
        ['document_closures', 'INSERT'],
        ['operation_log', 'INSERT'],
        ['idempotent_commands', 'INSERT'],
      ];
      for (const [table, event] of stages) {
        await injectLifecycleFailure(db, table, event);
        try {
          expect((await post(page, `/${kind}/${doc.id}/reverse`, input, key)).status()).toBe(500);
        } finally {
          await db.run('DROP TRIGGER b2a_fail');
        }
        expect(await businessFingerprint(db)).toEqual(before);
        console.log(`B2A_E2E_FAILURE ${kind} after=${table} status=500 partial_writes=0 database_unchanged=true`);
      }
      expect((await post(page, `/${kind}/${doc.id}/reverse`, input, key)).status()).toBe(200);
      console.log(`B2A_E2E_RECOVERY ${kind} original_key_retry=200`);
    } finally {
      await db.close();
    }
  });
}
test('B2a 下游依赖可见且零写入；未入账作废不占库存/不复用原号', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  try {
    const doc = await confirmedDocument(page, db, 'inbound'),
      old = await previewFor(page, 'inbound', doc.id);
    const later = await receipt(page, doc);
    expect((await post(page, `/inbound/${later.id}/confirm`, {})).status()).toBe(200);
    const before = await businessFingerprint(db);
    const rejected = await post(page, `/inbound/${doc.id}/reverse`, {
      reason: '下游阻断验收',
      expectedToken: old.token,
    });
    expect(rejected.status()).toBe(409);
    expect((await rejected.json()).code).toBe('DOWNSTREAM_DEPENDENCY');
    expect(await businessFingerprint(db)).toEqual(before);
    await page.goto(`/inbound/${doc.id}`);
    // P15-B：阻断原因改由 document-lifecycle/reason-copy 的中文映射渲染，不再直拼服务端 message
    //（旧 message 里带仓库/货主/商品内部标识与流水号）。
    await expect(page.getByTestId('document-bottom-actions').getByText(/已有后续库存动作，禁止自动撤销/)).toBeVisible();
    await expect(page.getByRole('button', { name: '核对撤销误确认' })).toHaveCount(0);
    await screenshotWidths(page, 'b2a-dependency-blocked');
    const cell = await inventoryCell(db),
      pending = await receipt(page, cell);
    await page.goto(`/inbound/${pending.id}`);
    await page.getByRole('button', { name: '核对并作废' }).click();
    await page.getByLabel('作废原因', { exact: true }).fill('重复登记，尚未确认入账');
    await screenshotWidths(page, 'b2a-void-preview');
    await page.getByRole('button', { name: '确认作废', exact: true }).click();
    await expect(page.getByText('已作废 · 未入账', { exact: true })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: '已作废 · 未入账' })).toContainText(
      /重复登记，尚未确认入账；操作人：owner；时间：\d{4}-\d{2}-\d{2}/,
    );
    await expect(page.locator('button.ant-btn-primary:visible')).toHaveCount(0);
    expect(
      Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE inbound_receipt_id=?', [pending.id]))?.n),
    ).toBe(0);
    expect((await db.get('SELECT packages FROM stock_aggregate WHERE product_code=?', [cell.productCode]))?.packages).toBe(6);
    await screenshotWidths(page, 'b2a-voided');
    console.log(
      'B2A_E2E dependency=409 all_tables_unchanged=true blocker_visible=true void_stock_unchanged=true void_journal=0',
    );
  } finally {
    await db.close();
  }
});

test('P3-0c 撤销业务日期默认原业务日、可改选、未来禁用且 as-of 随新日期重算', async ({ page }) => {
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
    await page.getByRole('button', { name: '核对撤销误确认', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: /撤销误确认/ });
    const date = dialog.getByLabel('业务日期', { exact: true });
    const impact = dialog.getByTestId('booking-date-impact');
    await expect(date).toHaveValue(businessDate);
    await expect(impact).toContainText(`原业务日：${businessDate}`);
    await expect(impact).toContainText(`新业务日：${businessDate}`);
    // 等自动高度文本域完成首次测量，避免 1440 截图截到折叠中的原因框。
    await expect
      .poll(async () => dialog.locator('textarea').evaluate((element) => element.getBoundingClientRect().height))
      .toBeGreaterThan(40);
    await screenshotWidths(page, 'p3-0c-reverse-date-default');

    await date.click();
    await expect(await revealDate(page, future)).toHaveClass(/ant-picker-cell-disabled/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-picker-dropdown:visible')).toHaveCount(0);
    // 改选：键入日期 + 回车。日期格点击依赖浮层坐标，而页面滚动/抽屉重排会让浮层二次定位，
    // 全量慢跑时点击会在位移瞬间落空（R1 失败）；键入路径不依赖坐标，仍覆盖「可改选」。
    await date.click();
    await expect(page.locator('.ant-picker-dropdown:visible')).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(chosen);
    await page.keyboard.press('Enter');
    await expect(page.locator('.ant-picker-dropdown:visible')).toHaveCount(0);
    await expect(date).toHaveValue(chosen);
    await expect(impact).toContainText(`原业务日：${businessDate}`);
    await expect(impact).toContainText(`新业务日：${chosen}`);
    await screenshotWidths(page, 'p3-0c-reverse-date-changed');

    await page.getByLabel('误确认原因', { exact: true }).fill('P3-0c 撤销业务日期验收：改选更晚日期');
    const reversed = page.waitForResponse(
      (r) => r.url().endsWith(`/inbound/${id}/reverse`) && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: '确认撤销入账', exact: true }).click();
    const response = await reversed;
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON().effectiveBusinessDate).toBe(chosen);

    const reversal = await db.get(
      `SELECT j.effective_date FROM stock_journal j
      JOIN document_closures c ON c.compensation_operation_id=j.operation_id WHERE c.inbound_receipt_id=?`,
      [id],
    );
    expect(reversal?.effective_date).toBe(chosen);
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
    expect(await asOf(chosen)).toBe(0);
    // 截止库存独立页：撤销后按新业务日重算（不读当前库存快照），原业务日仍保留当日事实。
    await page.goto(`/stock/as-of?date=${businessDate}&product=${encodeURIComponent(cell.productCode)}`);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.3025 吨');
    await page.goto(`/stock/as-of?date=${chosen}&product=${encodeURIComponent(cell.productCode)}`);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('0.0000 吨');
    await screenshotWidths(page, 'p3-0c-reverse-as-of');
    console.log(
      'P3_0C_REVERSE_DATE',
      JSON.stringify({
        businessDate,
        chosen,
        defaultNotToday: businessDate !== today,
        futureDisabled: true,
        asOfOriginalDay: 1,
        asOfChosenDay: 0,
      }),
    );
  } finally {
    await db.close();
  }
});
