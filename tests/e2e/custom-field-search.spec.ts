import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { expect, type Locator, type Page, type Route } from '@playwright/test';
import ExcelJS from 'exceljs';
import type { CustomFieldDataType, CustomFieldItem, CustomFieldObjectType } from '@wms/contracts';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';
import { post } from './inventory-helpers';
import {
  autoDisableCreatedCustomFields,
  expectNoPageHorizontalScroll,
  trackCustomFieldCleanup,
} from './custom-field-helpers';

/**
 * P2-5 Web：列表按自定义字段值筛选（可搜索字段、回填中置灰/进度、失败重试）与导出列（可导出字段、中文标签）。
 * 依赖 038 索引与 `/master/custom-fields/index-status`、`/{id}/backfill`；索引是派生数据，不改库存。
 */
autoDisableCreatedCustomFields();

const EVIDENCE = '.local/evidence/p2-5';

interface TestCustomField {
  objectType: CustomFieldObjectType;
  fieldKey: string;
  label: string;
  dataType: CustomFieldDataType;
  unit?: string;
  decimalPlaces?: number;
  required?: boolean;
  searchable?: boolean;
  exportable?: boolean;
  options?: string[];
  sortOrder?: number;
}

async function createField(page: Page, field: TestCustomField): Promise<CustomFieldItem> {
  const response = await post(page, '/master/custom-fields', field);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: CustomFieldItem }).data;
}

async function patchField(page: Page, id: string, body: Record<string, unknown>) {
  const response = await page.request.patch(`/api/v1/master/custom-fields/${id}`, {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: body,
  });
  expect(response.status()).toBe(200);
}

/** 等回填成功：GET index-status 同时推进排队任务，失败/超时给出明确断言。 */
async function waitIndexed(page: Page, objectType: CustomFieldObjectType, fieldKey: string) {
  await expect
    .poll(
      async () => {
        const response = await page.request.get(`/api/v1/master/custom-fields/index-status?objectType=${objectType}`);
        if (!response.ok()) return `http-${response.status()}`;
        const body = (await response.json()) as { data?: { fieldKey: string; indexState: string }[] };
        return body.data?.find((field) => field.fieldKey === fieldKey)?.indexState ?? 'missing';
      },
      { timeout: 30000, intervals: [200, 300, 500, 1000] },
    )
    .toBe('succeeded');
}

/** 先建非可搜索字段，再写业务值，最后开可搜索触发回填（P2-4 会拒绝未定义字段值）。 */
async function enableSearch(page: Page, objectType: CustomFieldObjectType, field: CustomFieldItem) {
  await patchField(page, field.id, { searchable: true });
  await waitIndexed(page, objectType, field.fieldKey);
}

async function createInbound(page: Page, customFields: Record<string, string | number>) {
  const response = await post(page, '/inbound', {
    warehouseCode: 'DEMO-WH',
    supplierCode: 'DEMO-SUPPLIER',
    customFields,
    lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }],
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: { id: string; receiptNo: string } }).data;
}

async function createOutbound(page: Page, customFields: Record<string, string | number>) {
  const response = await post(page, '/outbound', {
    warehouseCode: 'DEMO-WH',
    customerCode: 'DEMO-CUST-1',
    vehicleNo: 'P25-E2E',
    customFields,
    lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500 }],
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: { id: string; orderNo: string } }).data;
}

async function openAdvancedFilters(page: Page): Promise<Locator> {
  await page.locator('.document-query-toolbar').getByRole('button', { name: /筛选/ }).click();
  return page.getByRole('dialog', { name: '高级筛选' });
}

async function submitFilters(page: Page, drawer: Locator) {
  await drawer.getByRole('button', { name: /查\s*询/ }).click();
}

/** 断言本次筛选请求真的带上了 `cf.<fieldKey>`（master-data 列表把查询状态放在本地 state，不改 URL）。 */
async function expectFilterRequest(
  page: Page,
  pathPrefix: string,
  fieldKey: string,
  value: string,
  action: () => Promise<void>,
) {
  const request = page.waitForRequest((candidate) => {
    if (!candidate.url().includes(pathPrefix)) return false;
    return new URL(candidate.url()).searchParams.get(`cf.${fieldKey}`) === value;
  });
  await action();
  await request;
}

test('P2-5 入/出库列表按自定义字段筛选：回填成功可筛选、回填中置灰显示进度、失败可重试', async ({ page }) => {
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 8);
  trackCustomFieldCleanup(suffix);
  const inboundKey = `in_note_${suffix}`;
  const outboundKey = `out_note_${suffix}`;
  const slowKey = `slow_${suffix}`;
  const brokenKey = `broken_${suffix}`;
  const inboundLabel = `入批注-${suffix}`;
  const outboundLabel = `出批注-${suffix}`;
  const slowLabel = `慢回填-${suffix}`;
  const brokenLabel = `坏回填-${suffix}`;
  const inboundValue = `甲-${suffix}`;
  const outboundValue = `乙-${suffix}`;

  const inboundField = await createField(page, {
    objectType: 'inbound_header',
    fieldKey: inboundKey,
    label: inboundLabel,
    dataType: 'text',
    sortOrder: 10,
  });
  const outboundField = await createField(page, {
    objectType: 'outbound_header',
    fieldKey: outboundKey,
    label: outboundLabel,
    dataType: 'text',
    sortOrder: 10,
  });
  const receiptA = await createInbound(page, { [inboundKey]: inboundValue });
  const receiptB = await createInbound(page, { [inboundKey]: `丙-${suffix}` });
  const order = await createOutbound(page, { [outboundKey]: outboundValue });
  await enableSearch(page, 'inbound_header', inboundField);
  await enableSearch(page, 'outbound_header', outboundField);

  // 入库：抽屉里只出现可搜索字段；文本=包含匹配；已用条件用中文标签回显。
  await page.goto('/inbound');
  const inboundDrawer = await openAdvancedFilters(page);
  await expect(inboundDrawer.getByText(inboundLabel)).toBeVisible();
  await inboundDrawer.getByRole('textbox', { name: inboundLabel, exact: true }).fill(inboundValue.slice(0, 1));
  await submitFilters(page, inboundDrawer);
  const inboundRows = page.getByTestId('inbound-list').locator('tbody tr[data-row-key]');
  await expect(inboundRows).toHaveCount(1);
  await expect(inboundRows.first()).toContainText(receiptA.receiptNo);
  await expect(inboundRows.first()).not.toContainText(receiptB.receiptNo);
  expect(new URL(page.url()).searchParams.get(`cf.${inboundKey}`)).toBe(inboundValue.slice(0, 1));
  const chips = page.getByRole('group', { name: '已用筛选条件' });
  await expect(chips).toContainText(`${inboundLabel}：${inboundValue.slice(0, 1)}`);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expectNoPageHorizontalScroll(page);
    await page.screenshot({ path: `${EVIDENCE}/inbound-filter-${width}.png`, animations: 'disabled' });
  }

  // 出库：同一套筛选参数（cf.<key>）在出库列表生效。
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/outbound');
  const outboundDrawer = await openAdvancedFilters(page);
  await outboundDrawer.getByRole('textbox', { name: outboundLabel, exact: true }).fill(outboundValue);
  await submitFilters(page, outboundDrawer);
  const outboundRows = page.getByTestId('outbound-list').locator('tbody tr[data-row-key]');
  await expect(outboundRows).toHaveCount(1);
  await expect(outboundRows.first()).toContainText(order.orderNo);
  await expect(page.getByRole('group', { name: '已用筛选条件' })).toContainText(`${outboundLabel}：${outboundValue}`);

  // 回填状态：真实成功后再用接口回包模拟「回填中」与「回填失败」，界面据此置灰/显示进度/可重试。
  await createField(page, {
    objectType: 'inbound_header',
    fieldKey: slowKey,
    label: slowLabel,
    dataType: 'text',
    searchable: true,
    sortOrder: 20,
  });
  await createField(page, {
    objectType: 'inbound_header',
    fieldKey: brokenKey,
    label: brokenLabel,
    dataType: 'text',
    searchable: true,
    sortOrder: 30,
  });
  await waitIndexed(page, 'inbound_header', slowKey);
  await waitIndexed(page, 'inbound_header', brokenKey);
  const isInboundStatus = (url: URL) =>
    url.pathname.endsWith('/master/custom-fields/index-status') &&
    url.searchParams.get('objectType') === 'inbound_header';
  /**
   * 先取一次真实回包做基线，handler 里只做纯映射后直接 fulfill。
   * 旧写法在 handler 内 `route.fetch()` 再发一次同源请求：应用取消/重发 index-status 的窗口内
   * 该 route 会被 Playwright 先收尾，随后的 fulfill 抛 `Route is already handled!`（FL-25 竞态）。
   * 基线快照 + 直接 fulfill 消除二次请求窗口；mock 未生效时下列 UI 断言会直接失败，不掩盖。
   */
  const baselineResponse = await page.request.get(
    '/api/v1/master/custom-fields/index-status?objectType=inbound_header',
    { headers: { Origin: E2E_WEB_ORIGIN } },
  );
  expect(baselineResponse.ok()).toBe(true);
  const baseline = (await baselineResponse.json()) as {
    data: { fieldKey: string; indexState: string; total: number; processed: number; error: string | null }[];
  };
  const overrideBody = {
    ...baseline,
    data: baseline.data.map((field) => {
      if (field.fieldKey === slowKey) return { ...field, indexState: 'running', total: 10, processed: 3 };
      if (field.fieldKey === brokenKey)
        return { ...field, indexState: 'failed', total: 0, processed: 0, error: '模拟回填失败' };
      return field;
    }),
  };
  const overrideStatus = async (route: Route) => {
    try {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(overrideBody),
      });
    } catch (error) {
      // 应用已取消该次请求时 Playwright 会先把 route 收尾；只吞这一种竞态，其它错误照抛。
      if (!String((error as Error).message).includes('already handled')) throw error;
    }
  };
  await page.route(isInboundStatus, overrideStatus);
  await page.goto('/inbound');
  const statusDrawer = await openAdvancedFilters(page);
  await expect(statusDrawer.getByText('回填中 3/10，暂不能筛选')).toBeVisible();
  await expect(statusDrawer.getByRole('textbox', { name: slowLabel, exact: true })).toBeDisabled();
  await expect(statusDrawer.getByText('回填失败：模拟回填失败')).toBeVisible();
  await expect(statusDrawer.getByRole('textbox', { name: brokenLabel, exact: true })).toBeDisabled();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expectNoPageHorizontalScroll(page);
    await page.screenshot({ path: `${EVIDENCE}/inbound-index-status-${width}.png`, animations: 'disabled' });
  }
  const retried = page.waitForRequest(
    (request) => request.url().includes('/custom-fields/') && request.url().endsWith('/backfill'),
  );
  await statusDrawer.getByRole('button', { name: `重试回填「${brokenLabel}」` }).click();
  expect((await retried).method()).toBe('POST');
  await page.unroute(isInboundStatus, overrideStatus);

  // 去掉模拟回包后重新读取：重试后的字段回到可筛选状态。
  await page.reload();
  const recovered = await openAdvancedFilters(page);
  await expect(recovered.getByRole('textbox', { name: brokenLabel, exact: true })).toBeEnabled({ timeout: 30000 });
  await expect(recovered.getByText('回填中 3/10，暂不能筛选')).toHaveCount(0);
  console.log(
    'P2_5_WEB_FILTER',
    JSON.stringify({ receipt: receiptA.receiptNo, order: order.orderNo, widths: [1440, 1280] }),
  );
});

test('P2-5 商品/批次/货主列表按可搜索自定义字段筛选，中文标签且不显示内部键', async ({ page }) => {
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 8);
  trackCustomFieldCleanup(suffix);
  const productKey = `p_note_${suffix}`;
  const batchKey = `b_grade_${suffix}`;
  const ownerKey = `o_src_${suffix}`;
  const productLabel = `商品批注-${suffix}`;
  const batchLabel = `批次等级-${suffix}`;
  const ownerLabel = `货主来源-${suffix}`;
  const productValue = `P25商品-${suffix}`;
  const batchValue = `甲等-${suffix}`;
  const ownerValue = `华东-${suffix}`;

  const productField = await createField(page, {
    objectType: 'product',
    fieldKey: productKey,
    label: productLabel,
    dataType: 'text',
    sortOrder: 10,
  });
  const batchField = await createField(page, {
    objectType: 'batch',
    fieldKey: batchKey,
    label: batchLabel,
    dataType: 'select',
    options: [batchValue, `乙等-${suffix}`],
    sortOrder: 10,
  });
  const ownerField = await createField(page, {
    objectType: 'owner',
    fieldKey: ownerKey,
    label: ownerLabel,
    dataType: 'text',
    sortOrder: 10,
  });

  const productName = `P25筛选商品-${suffix}`;
  const productResponse = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name: productName,
    model: `P25-${suffix}`,
    customFields: { [productKey]: productValue },
  });
  expect(productResponse.status()).toBe(200);
  const product = ((await productResponse.json()) as { data: { id: string; name: string } }).data;
  const batchNo = `P25-${suffix}`;
  const batchResponse = await post(page, '/master/batches', {
    ownerCode: 'DEMO-SUPPLIER',
    productId: product.id,
    batchNo,
    customFields: { [batchKey]: batchValue },
  });
  expect(batchResponse.status()).toBe(200);
  const ownerName = `P25筛选货主-${suffix}`;
  const ownerResponse = await post(page, '/master/owners', {
    name: ownerName,
    customFields: { [ownerKey]: ownerValue },
  });
  expect(ownerResponse.status()).toBe(200);

  await enableSearch(page, 'product', productField);
  await enableSearch(page, 'batch', batchField);
  await enableSearch(page, 'owner', ownerField);

  // 商品页签：抽屉里的控件只用中文标签，内部字段键不出现在界面。
  await page.goto('/master-data');
  await page.getByTestId('custom-field-filter-trigger').click();
  const productDrawer = page.getByRole('dialog', { name: '自定义字段筛选' });
  await expect(productDrawer.getByText(productLabel)).toBeVisible();
  await expect(productDrawer.getByText(productKey)).toHaveCount(0);
  await productDrawer.getByRole('textbox', { name: productLabel, exact: true }).fill(productValue);
  await expectFilterRequest(page, '/master/products?', productKey, productValue, () =>
    productDrawer.getByRole('button', { name: /查\s*询/ }).click(),
  );
  await expect(page.getByRole('row').filter({ hasText: productName })).toBeVisible();
  await expect(page.getByRole('button', { name: '自定义字段 1' })).toBeVisible();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expectNoPageHorizontalScroll(page);
    await page.screenshot({ path: `${EVIDENCE}/product-filter-${width}.png`, animations: 'disabled' });
  }

  // 批次抽屉：下拉字段精确匹配。
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(`/master-data?view=batches&productId=${product.id}`);
  const batchPanel = page.getByRole('dialog').filter({ hasText: '批次' });
  await batchPanel.getByTestId('custom-field-filter-trigger').click();
  const batchDrawer = page.getByRole('dialog', { name: '自定义字段筛选' });
  await batchDrawer.getByLabel(batchLabel).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: batchValue }).click();
  await expectFilterRequest(page, '/master/batches?', batchKey, batchValue, () =>
    batchDrawer.getByRole('button', { name: /查\s*询/ }).click(),
  );
  await expect(batchPanel.getByRole('row').filter({ hasText: batchNo })).toBeVisible();
  await expect(batchPanel.getByTestId('custom-field-filter-trigger')).toHaveText('自定义字段 1');

  // 货主页签：按文本字段筛选。
  await page.goto('/master-data?tab=owners');
  await page.getByTestId('custom-field-filter-trigger').click();
  const ownerDrawer = page.getByRole('dialog', { name: '自定义字段筛选' });
  await ownerDrawer.getByRole('textbox', { name: ownerLabel, exact: true }).fill(ownerValue);
  await expectFilterRequest(page, '/master/owners?', ownerKey, ownerValue, () =>
    ownerDrawer.getByRole('button', { name: /查\s*询/ }).click(),
  );
  await expect(page.getByRole('row').filter({ hasText: ownerName })).toBeVisible();
  await expect(page.getByTestId('custom-field-filter-trigger')).toHaveText('自定义字段 1');
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expectNoPageHorizontalScroll(page);
    await page.screenshot({ path: `${EVIDENCE}/owner-filter-${width}.png`, animations: 'disabled' });
  }
  console.log(
    'P2_5_WEB_MASTER_FILTER',
    JSON.stringify({ product: product.name, batch: batchNo, owner: ownerName, widths: [1440, 1280] }),
  );
});

test('P2-5 导出自定义字段列：仅可导出字段、中文标签、数字带单位与小数位、不含内部键', async ({ page }) => {
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 8);
  trackCustomFieldCleanup(suffix);
  const textKey = `exp_note_${suffix}`;
  const numberKey = `exp_weight_${suffix}`;
  const hiddenKey = `exp_hidden_${suffix}`;
  const textLabel = `出口批注-${suffix}`;
  const numberLabel = `出口净重-${suffix}`;
  const hiddenLabel = `不导出-${suffix}`;
  const textValue = `外发-${suffix}`;

  const textField = await createField(page, {
    objectType: 'inbound_header',
    fieldKey: textKey,
    label: textLabel,
    dataType: 'text',
    exportable: true,
    sortOrder: 10,
  });
  await createField(page, {
    objectType: 'inbound_header',
    fieldKey: numberKey,
    label: numberLabel,
    dataType: 'number',
    unit: 'kg',
    decimalPlaces: 1,
    exportable: true,
    sortOrder: 20,
  });
  await createField(page, {
    objectType: 'inbound_header',
    fieldKey: hiddenKey,
    label: hiddenLabel,
    dataType: 'text',
    exportable: false,
    sortOrder: 30,
  });
  const receipt = await createInbound(page, { [textKey]: textValue, [numberKey]: 12.3, [hiddenKey]: '内部值' });
  await enableSearch(page, 'inbound_header', textField);

  await page.goto(`/inbound?cf.${textKey}=${encodeURIComponent(textValue)}`);
  const rows = page.getByTestId('inbound-list').locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(receipt.receiptNo);
  await page.getByTestId('inbound-list').getByRole('button', { name: '导出', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '导出当前列表' });
  const custom = drawer.getByTestId('custom-export-fields');
  await expect(custom).toContainText(textLabel);
  await expect(custom).toContainText(numberLabel);
  await expect(custom).not.toContainText(hiddenLabel);
  await expect(custom).not.toContainText(textKey);
  await drawer.getByRole('checkbox', { name: textLabel }).check();
  await drawer.getByRole('checkbox', { name: numberLabel }).check();
  const fieldsLine = drawer.getByTestId('export-fields');
  await expect(fieldsLine).toContainText(textLabel);
  await expect(fieldsLine).toContainText(numberLabel);
  await expect(fieldsLine).not.toContainText(textKey);
  await expect(fieldsLine).not.toContainText(hiddenLabel);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expectNoPageHorizontalScroll(page);
    await page.screenshot({ path: `${EVIDENCE}/export-custom-fields-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 960 });

  const created = page.waitForResponse(
    (response) => response.url().endsWith('/web/exports') && response.request().method() === 'POST',
  );
  await drawer.getByRole('button', { name: '生成 XLSX' }).click();
  const response = await created;
  expect(response.status()).toBe(202);
  const requestColumns = (response.request().postDataJSON() as { columns: string[] }).columns;
  expect(requestColumns).toContain(`custom:${textKey}`);
  expect(requestColumns).toContain(`custom:${numberKey}`);
  expect(requestColumns).not.toContain(`custom:${hiddenKey}`);
  await expect(page.getByRole('link', { name: '下载 XLSX' })).toBeVisible({ timeout: 30000 });
  await mkdir(EVIDENCE, { recursive: true });
  const pending = page.waitForEvent('download');
  await page.getByRole('link', { name: '下载 XLSX' }).click();
  const download = await pending;
  const file = `${EVIDENCE}/custom-columns.xlsx`;
  await download.saveAs(file);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const sheet = book.worksheets[0]!;
  const headers = (sheet.getRow(1).values as (string | undefined)[]).slice(1).map(String);
  expect(headers).toContain(textLabel);
  expect(headers).toContain(numberLabel);
  expect(headers).not.toContain(hiddenLabel);
  for (const key of [textKey, numberKey, hiddenKey]) expect(headers).not.toContain(key);
  const cells = (label: string) => {
    const index = headers.indexOf(label);
    expect(index, headers.join('、')).toBeGreaterThanOrEqual(0);
    return sheet.getCell(2, index + 1).text;
  };
  expect(cells(textLabel)).toBe(textValue);
  expect(cells(numberLabel)).toBe('12.3 kg');

  // 不勾选时导出列不追加自定义字段。
  await drawer.getByRole('checkbox', { name: textLabel }).uncheck();
  await drawer.getByRole('checkbox', { name: numberLabel }).uncheck();
  const plain = page.waitForResponse(
    (response) => response.url().endsWith('/web/exports') && response.request().method() === 'POST',
  );
  await drawer.getByRole('button', { name: '生成 XLSX' }).click();
  const plainResponse = await plain;
  const plainColumns = (plainResponse.request().postDataJSON() as { columns: string[] }).columns;
  expect(plainColumns.some((column) => column.startsWith('custom:'))).toBe(false);
  await expect(drawer.getByTestId('export-fields')).not.toContainText(textLabel);
  console.log(
    'P2_5_WEB_EXPORT',
    JSON.stringify({
      receipt: receipt.receiptNo,
      headers: headers.filter((h) => h.endsWith(suffix)),
      widths: [1440, 1280],
    }),
  );
});
