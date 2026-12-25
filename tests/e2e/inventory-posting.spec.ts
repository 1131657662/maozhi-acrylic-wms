import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { inventorySnapshot, failAfter } from '../../apps/api/tests/inventory-fixture';
import {
  e2eDatabase,
  loginInventory,
  inventoryCell,
  receipt,
  post,
  confirmReceipt,
  screenshotWidths,
} from './inventory-helpers';

test('B1a3 入库明确确认与同键重试，创建不入账', async ({ page }) => {
  const db = e2eDatabase();
  try {
    await loginInventory(page);
    const cell = await inventoryCell(db);
    const created = await receipt(page, cell);
    expect((await db.get('SELECT packages FROM stock_aggregate WHERE product_code=?', [cell.productCode]))?.packages).toBe(6);
    await page.goto(`/inbound/${created.id}`);
    await expect(page.getByText('待确认 · 尚未计入库存', { exact: true })).toBeVisible();
    await screenshotWidths(page, 'b1a3-inbound-confirm');
    const request = page.waitForRequest(
      (req) => req.url().endsWith(`/inbound/${created.id}/confirm`) && req.method() === 'POST',
    );
    await confirmReceipt(page, created.id);
    const key = (await request).headers()['idempotency-key']!;
    await expect(page.getByText('已入账，只读；调整请用数量更正', { exact: true })).toBeVisible();
    expect((await post(page, `/inbound/${created.id}/confirm`, {}, key)).status()).toBe(200);
    expect((await db.get('SELECT packages FROM stock_aggregate WHERE product_code=?', [cell.productCode]))?.packages).toBe(7);
    expect((await db.all('SELECT id FROM stock_journal WHERE inbound_receipt_id=?', [created.id])).length).toBe(1);
    console.log('B1A3_E2E repeat_inbound_confirm=200 journal_rows=1 stock=6->7 created_stock_unchanged=true');
  } finally {
    await db.close();
  }
});

test('B1a3 调整空原因 422、库存不足 409；错误保留输入且数据库不变', async ({ page }) => {
  const db = e2eDatabase();
  try {
    await loginInventory(page);
    const cell = await inventoryCell(db);
    const before = await inventorySnapshot(db);
    const empty = await post(page, '/stock/adjustments', {
      ...cell,
      expected: { packages: 6, weightGrams: 1800000 },
      packagesDelta: -1,
      weightDeltaGrams: 0,
      reason: ' ',
    });
    expect(empty.status()).toBe(422);
    await page.goto(`/stock/query?product=${encodeURIComponent(cell.productCode)}`);
    // P25 §3.1.8：库存查询行内仅保留「核对」，调整库存移入「更多」菜单。
    const adjustRow = page.getByTestId('stock-list').locator(`tbody tr[data-row-key*="${cell.productCode}"]`);
    await adjustRow.getByTestId('stock-row-more').click();
    await page.getByRole('menuitem', { name: '调整库存', exact: true }).click();
    await page.getByLabel('包数调整量', { exact: true }).fill('-7');
    await page.getByLabel('调整原因', { exact: true }).fill('核验库存不足时的恢复');
    const response = page.waitForResponse((res) => res.url().endsWith('/stock/adjustments'));
    await page.getByRole('button', { name: '确认调整库存' }).click();
    await page.getByRole('button', { name: '确认提交', exact: true }).click();
    expect((await response).status()).toBe(409);
    await page
      .getByRole('dialog', { name: '确认库存调整' })
      .getByRole('button', { name: /^取\s*消$/ })
      .click();
    // R1/F25·F26：库存不足按稳定业务码 INSUFFICIENT_STOCK 统一呈现（标题+可执行原因），不再直出旧原文。
    await expect(
      page
        .locator('.ant-alert')
        .filter({ hasText: '库存不足' })
        .filter({ hasText: '当前库存的包数或实重不足，本次操作未执行。请核对可用库存后调整本次数量。' }),
    ).toBeVisible();
    await expect(page.getByLabel('调整原因', { exact: true })).toHaveValue('核验库存不足时的恢复');
    expect(await inventorySnapshot(db)).toEqual(before);
    console.log('B1A3_E2E empty_reason=422 insufficient=409 all_tables_unchanged=true input_preserved=true');
  } finally {
    await db.close();
  }
});

test('B1a3 事务末段失败：状态、库存、流水、审计及幂等全回滚，原键恢复', async ({ page }) => {
  const db = e2eDatabase();
  try {
    await loginInventory(page);
    const cell = await inventoryCell(db);
    const created = await receipt(page, cell);
    const before = await inventorySnapshot(db);
    await failAfter(db, 'idempotent_commands', 'INSERT');
    const response = page.waitForResponse((res) => res.url().endsWith(`/inbound/${created.id}/confirm`));
    try {
      await confirmReceipt(page, created.id);
      expect((await response).status()).toBe(500);
    } finally {
      await db.run('DROP TRIGGER b1a_fail');
    }
    // R1/F25：事务末段失败 500 无法确认是否已入账 → 结果暂时无法确认（不再承诺“失败可重试/未保存”）。
    await expect(page.getByText('操作结果暂时无法确认', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/操作失败可重试|未提交成功|不会重复/)).toHaveCount(0);
    expect(await inventorySnapshot(db)).toEqual(before);
    const originalKey = (await response).request().headers()['idempotency-key']!;
    expect((await post(page, `/inbound/${created.id}/confirm`, {}, originalKey)).status()).toBe(200);
    console.log('B1A3_E2E fail_after=idempotent_commands status=500 all_tables_unchanged=true same_key_retry=200');
  } finally {
    await db.close();
  }
});

test('B1a3 跨单调整：不改两张单据，调整前后值与 SQL delta 一致', async ({ page }) => {
  const db = e2eDatabase();
  try {
    await loginInventory(page);
    const cell = await inventoryCell(db);
    const first = await receipt(page, cell);
    const second = await receipt(page, cell);
    expect((await post(page, `/inbound/${first.id}/confirm`, {})).status()).toBe(200);
    await page.goto(`/stock/query?product=${encodeURIComponent(cell.productCode)}`);
    const adjustRow = page.getByTestId('stock-list').locator(`tbody tr[data-row-key*="${cell.productCode}"]`);
    await adjustRow.getByTestId('stock-row-more').click();
    await page.getByRole('menuitem', { name: '调整库存', exact: true }).click();
    await page.getByLabel('包数调整量', { exact: true }).fill('-1');
    await page.getByLabel('重量调整量（吨）', { exact: true }).fill('-0.2103');
    await page.getByLabel('调整原因', { exact: true }).fill('现场复核：按实物记录包数与总重量差异');
    await screenshotWidths(page, 'b1a3-stock-adjustment');
    const response = page.waitForResponse((res) => res.url().endsWith('/stock/adjustments'));
    await page.getByRole('button', { name: '确认调整库存' }).click();
    await page.getByRole('button', { name: '确认提交', exact: true }).click();
    const saved = await response;
    expect(saved.status()).toBe(200);
    await expect(page.getByRole('dialog', { name: '库存调整 · 库存商品' })).toBeHidden();
    expect(
      (
        await post(
          page,
          '/stock/adjustments',
          saved.request().postDataJSON(),
          saved.request().headers()['idempotency-key']!,
        )
      ).status(),
    ).toBe(200);
    expect((await post(page, `/inbound/${second.id}/confirm`, {})).status()).toBe(200);
    expect(
      (await db.all('SELECT packages FROM inbound_lines WHERE receipt_id IN (?,?)', [first.id, second.id])).map(
        (row) => row.packages,
      ),
    ).toEqual([1, 1]);
    const sql = readFileSync('scripts/sql/verify-inventory-posting.sql', 'utf8');
    const statements = sql
      .replace(/^--.*$/gm, '')
      .split(';')
      .filter((part) => part.trim());
    expect(statements).toHaveLength(3);
    for (const [index, statement] of statements.entries()) {
      const rows = await db.all(statement);
      if (index === 2) expect(rows).toHaveLength(0);
      else expect(rows.length).toBeGreaterThan(0);
      expect(
        rows.every((row) => ('balanced' in row ? Number(row.balanced) === 1 : Number(row.mismatches) === 0)),
      ).toBeTruthy();
      console.log(`B1A3_E2E_SQL ${JSON.stringify(rows)}`);
    }
    console.log(`B1A3_E2E cross_document_adjustment=true operation=${(await saved.json()).data.operationId}`);
  } finally {
    await db.close();
  }
});
