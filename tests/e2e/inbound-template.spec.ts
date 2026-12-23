import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';

/**
 * P15-C：随货单号/单据备注收进默认折叠的「补充信息」（P15_SPEC §2.1–2.2）。
 * 模板带入或草稿恢复的已填值会自动展开；已在展开态时不重复点击。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

async function collapseSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  if ((await header.getAttribute('aria-expanded')) === 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
}

for (const entry of ['list', 'detail'] as const)
  test('从' + entry + '复制入库单，保留业务字段而不复用原单身份', async ({ page }) => {
    const db = e2eDatabase();
    try {
      const cell = await inventoryCell(db);
      const line = { productCode: cell.productCode, packages: 3, weightGrams: 432100, memo: '原行备注' };
      const sourceKey = randomUUID();
      const source = (
        await (
          await post(
            page,
            '/inbound',
            {
              supplierCode: 'DEMO-SUPPLIER',
              warehouseCode: cell.warehouseCode,
              deliveryNo: '送货-样本',
              billType: 'return',
              memo: '整单备注',
              containerNo: '箱-01',
              lines: [line],
            },
            sourceKey,
          )
        ).json()
      ).data;
      const fingerprint = async () => [
        await db.get('SELECT * FROM inbound_receipts WHERE id=?', [source.id]),
        await db.all('SELECT * FROM inbound_lines WHERE receipt_id=?', [source.id]),
        await db.all('SELECT * FROM operation_log WHERE target_id=? ORDER BY id', [source.id]),
        await db.get('SELECT * FROM stock_aggregate WHERE product_code=?', [cell.productCode]),
      ];
      const before = await fingerprint();
      await page.goto(entry === 'list' ? '/inbound?keyword=' + source.receiptNo : '/inbound/' + source.id);
      const slot = 'wms-form-draft:owner:v1:inbound-new';
      const ordinary = JSON.stringify({source:'new', updatedAt:Date.now(), values:JSON.stringify({memo:'另一张草稿',lines:[{}]})});
      await page.evaluate(([key, data]) => localStorage.setItem(key!, data!), [slot, ordinary]);
      if (entry === 'list') await page.getByRole('button', { name: '更多 ▾' }).click();
      await page.getByRole('link', { name: entry === 'list' ? '复制为新单' : '以此单为模板新建', exact: true }).click();
      await expect(page).toHaveURL('/inbound/new?from=' + source.id);
      // P21：复制历史入库新建时清空柜号（字段在首屏车号旁），不把原单柜号带入新单。
      await expect(page.getByLabel('柜号（选填）', { exact: true })).toHaveValue('');
      // P15-C：模板带入的已填值自动展开补充信息；折叠再展开不丢值。
      await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'true');
      await openSupplement(page);
      await expect(page.getByLabel('随货单号（选填）')).toHaveValue('送货-样本');
      await expect(page.getByLabel('单据备注（选填）')).toHaveValue('整单备注');
      await collapseSupplement(page);
      await openSupplement(page);
      await expect(page.getByLabel('随货单号（选填）')).toHaveValue('送货-样本');
      await expect(page.getByLabel('单据备注（选填）')).toHaveValue('整单备注');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await page.evaluate(k => localStorage.getItem(k),slot)).toBe(ordinary);
      await page.getByRole('button', { name: '复制第 1 行' }).click();
      await expect(page.getByRole('rowheader')).toHaveText(['1', '2']);
      await expect(page.getByLabel('行备注', { exact: true }).nth(1)).toHaveValue('原行备注');
      await page.getByRole('link', {name:'返回入库记录'}).click();
      const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), slot);
      expect(stored).toMatchObject({source:'copy', sourceNo:source.receiptNo, updatedAt:expect.any(Number)});
      await page.getByRole('button', {name:'登记入库', exact:true}).click();
      await page.getByRole('button', {name:'继续上次填写（复制自 ' + source.receiptNo + '）', exact:true}).click();
      await expect(page.getByRole('rowheader')).toHaveText(['1', '2']);
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/inbound',
      );
      await page.getByRole('button', { name: '创建待确认入库单' }).click();
      const response = await saved;
      expect(response.request().postDataJSON()).not.toHaveProperty('receiptNo');
      const copy = (await response.json()).data;
      expect(copy).toMatchObject({
        status: 'pending',
        postingState: 'pending',
        deliveryNo: source.deliveryNo,
        packages: 6,
        weightGrams: 864200,
      });
      const copyKey = response.request().headers()['idempotency-key'];
      expect(copyKey).toBeTruthy();
      expect(copyKey).not.toBe(sourceKey);
      expect(copy.receiptNo).not.toBe(source.receiptNo);
      await expect(page).toHaveURL('/inbound/' + copy.id);
      // P15-D：详情「单据信息」默认只显示前 6 行，随货单号在第 7 行，需先「展开全部」。
      const info = page.locator('details.object-information');
      await info.locator('summary').click();
      await info.getByRole('button', { name: '展开全部', exact: true }).click();
      await expect(page.getByText('送货-样本', { exact: true })).toBeVisible();
      expect(new Set([...source.lines, ...copy.lines].map((row) => row.id)).size).toBe(3);
      expect(await fingerprint()).toEqual(before);
    } finally {
      await db.close();
    }
  });

test('复制历史入库清空柜号且不因柜号触发补充信息展开', async ({ page }) => {
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db);
    const response = await post(page, '/inbound', {
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: cell.warehouseCode,
      containerNo: '仅柜号-模板',
      lines: [{ productCode: cell.productCode, packages: 1, weightGrams: 100000 }],
    });
    expect(response.status()).toBe(200);
    const source = (await response.json()).data;
    await page.goto('/inbound/new?from=' + source.id);
    await expect(page.getByLabel('柜号（选填）', { exact: true })).toHaveValue('');
    await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.receipt-supplement')).not.toContainText('柜号');
  } finally {
    await db.close();
  }
});

test('已停用的模板商品保留在原行且阻止提交', async ({ page }) => {
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db);
    const source = (
      await (
        await post(page, '/inbound', {
          supplierCode: 'DEMO-SUPPLIER',
          warehouseCode: cell.warehouseCode,
          lines: [{ productCode: cell.productCode, packages: 1, weightGrams: 100000 }],
        })
      ).json()
    ).data;
    await db.run('UPDATE master_products SET active=0 WHERE code=?', [cell.productCode]);
    await page.goto('/inbound/new?from=' + source.id);
    const row = page.getByRole('row').nth(1);
  await expect(row.locator('.receipt-inactive')).toHaveText('该商品已停用，请换选商品或删除这一行。');
    let requests = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/inbound') requests++;
    });
    await page.getByRole('button', { name: '创建待确认入库单' }).click();
  await expect(row.locator('.ant-form-item-explain-error')).toHaveText('该商品已停用，请换选商品或删除这一行。');
    await expect(row.getByRole('combobox')).toBeFocused();
    expect(requests).toBe(0);
  } finally {
    await db.close();
  }
});

test('五行相同商品全键盘录入并累计', async ({ page }) => {
  await page.goto('/inbound/new');
  // P5-0：商品候选按货主过滤，未选货主时商品下拉禁用。
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '合成货主' })
    .first()
    .click();
  await page.getByLabel('商品', { exact: true }).focus();
  for (let index = 0; index < 5; index++) {
    const row = page.locator('.receipt-line').nth(index);
    await expect(row.getByRole('combobox')).toBeFocused();
    await page.keyboard.type('ACR-032');
    await expect(page.locator('.ant-select-dropdown:visible .ant-select-item-option').first()).toContainText('ACR-032');
    await page.keyboard.press('Enter');
    for (const [label, value] of [
      ['包数', '1'],
      ['本次总重量（吨）', '0.2000'],
      ['行备注', 'sample'],
    ]) {
      await page.keyboard.press('Tab');
      await expect(row.getByLabel(label!, { exact: true })).toBeFocused();
      await page.keyboard.type(value!);
    }
    if (index < 4) await page.keyboard.press('Enter');
  }
  await expect(page.locator('.receipt-totals')).toHaveText(/5 包1.0000 吨/);
});

for (const status of [403, 404])
  test('模板读取失败 ' + status + ' 时保留列表返回入口', async ({ page }) => {
    await page.route('**/api/v1/inbound/unavailable-source', (route) =>
      route.fulfill({ status, json: { message: '模板不可用' } }),
    );
    await page.goto('/inbound/new?from=unavailable-source');
    await expect(page.getByRole('link', { name: '返回入库记录' })).toHaveAttribute('href', '/inbound');
    await expect(page.getByRole('button', { name: '创建待确认入库单' })).toHaveCount(0);
  });
