import { expect } from '@playwright/test';
import { inboundReceiptSchema } from '@wms/contracts';
import { test } from './list-test';
import { post, e2eDatabase } from './inventory-helpers';
import { confirmedDocument } from './lifecycle-helpers';

test('数量更正可独立核对，差额回零后仍并列原单与有效量', async ({ page }) => {
  const db = e2eDatabase();
  try {
    const doc = await confirmedDocument(page, db, 'inbound');
    const path = '/inbound/' + doc.id;
    const fetchReceipt = async () =>
      inboundReceiptSchema.parse((await (await page.request.get('/api/v1' + path)).json()).data);
    const correct = async (packages: number, weightGrams: number) => {
      const current = await fetchReceipt();
      const response = await post(page, path + '/corrections', {
        expectedCorrectionRevision: current.corrections!.revision,
        previousCorrectionId: current.corrections!.latest?.id ?? null,
        lines: [{ originalLineId: current.lines[0]!.id, packages, weightGrams }],
        reason: '核对来货数量',
      });
      expect(response.status()).toBe(200);
    };
    await correct(2, 400000);
    const mainPath = '/api/v1' + path;
    let mainReads = 0,
      dateReads = 0,
      failDate = true;
    page.on('request', (req) => {
      if (new URL(req.url()).pathname === mainPath) mainReads++;
    });
    await page.route('**' + mainPath + '/date-corrections', (route) => {
      dateReads++;
      return failDate
        ? route.fulfill({ status: 503, json: { code: 'UNAVAILABLE', message: '日期读取失败' } })
        : route.continue();
    });
    await page.goto(path);
    const facts = page.getByRole('region', { name: '关键信息' });
    const date = page.getByTestId('date-correction-panel');
    await expect(facts.getByText('1 包、0.3025 吨')).toBeVisible();
    await expect(facts.getByText('2 包、0.4000 吨')).toBeVisible();
    await expect(page.locator('.object-main tfoot')).toContainText('原单合计 · 1 行');
    await expect(page.locator('.object-main tfoot td').last()).toHaveText('0.3025');
    await expect(date.locator('summary')).toContainText('有数量更正、业务日期待核对');
    await date.locator('summary').focus();
    await page.keyboard.press('Enter');
    const quantity = page.getByTestId('correction-summary');
    await expect(quantity.getByText(/操作人.*核对来货数量/)).toBeVisible();
    await expect(date.getByRole('button', { name: /重\s*试/ })).toBeVisible();
    const info = page.locator('.object-information');
    await info.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(info).toHaveAttribute('open', '');
    await expect(quantity).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(info).not.toHaveAttribute('open', '');
    const readsBefore = { mainReads, dateReads };
    failDate = false;
    await date.getByRole('button', { name: /重\s*试/ }).click();
    await expect(date.locator('summary')).toHaveText('更正与业务日期 · 有数量更正');
    await expect(date.getByRole('button', { name: '更正业务日期' })).toBeVisible();
    expect(mainReads).toBe(readsBefore.mainReads);
    expect(dateReads).toBe(readsBefore.dateReads + 1);
    await correct(1, 302500);
    await page.reload();
    await expect(facts.getByText('当前有效')).toBeVisible();
    await expect(facts.getByText('1 包、0.3025 吨')).toHaveCount(2);
    await expect(date.locator('summary')).toHaveText('更正与业务日期 · 有数量更正');
  } finally {
    await db.close();
  }
});

test('缺失的数量证据保留未知，长仓名可用键盘查看', async ({ page }) => {
  const db = e2eDatabase();
  try {
    const doc = await confirmedDocument(page, db, 'inbound');
    const path = '/inbound/' + doc.id,
      name = '长名称腈纶原料仓库'.repeat(12);
    await page.route('**/api/v1' + path, async (route) => {
      const response = await route.fetch(),
        data = await response.json();
      await route.fulfill({ json: { ...data, data: { ...data.data, corrections: null, warehouseName: name } } });
    });
    await page.goto(path);
    const facts = page.getByRole('region', { name: '关键信息' });
    await expect(page.getByTestId('date-correction-panel').locator('summary')).toHaveText(
      '更正与业务日期 · 数量更正资料未记录',
    );
    await expect(facts.getByText('当前有效')).toHaveCount(0);
    const warehouse = facts.getByText(name, { exact: true });
    await warehouse.focus();
    await expect(page.getByRole('tooltip')).toHaveText(name);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await warehouse.hover();
    await expect(page.getByRole('tooltip')).toHaveText(name);
  } finally {
    await db.close();
  }
});
