import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { detailSchema, inboundReceiptSchema, masterItemSchema, type BatchItem } from '@wms/contracts';
import { test } from './list-test';
import { autoDisableCreatedCustomFields, createCustomField, disableCustomFieldsByKeyword, expectNoPageHorizontalScroll, trackCustomFieldCleanup } from './custom-field-helpers';
import { masterOption } from './master-search-helpers';

autoDisableCreatedCustomFields();

const EVIDENCE = '.local/evidence/p2-4';

/** 不重新导航（避免触发草稿恢复弹窗），只在当前登记表单里填基础字段。 */
async function fillInboundBasics(page: Page) {
  // P15-C：补充信息展开后页面可能停在折叠区，先回到顶部与首屏字段同屏（不改变断言强度）。
  await page.evaluate(() => window.scrollTo(0, 0));
  const owner = page.getByLabel('货主', { exact: true });
  await owner.click();
  // 与真实用户一致：点开下拉、确认候选已加载，再输入筛选。
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(1);
  await owner.fill('DEMO-SUPPLIER');
  await masterOption(page, '合成货主').click();
  await page.getByLabel('仓库', { exact: true }).fill('DEMO-WH');
  await masterOption(page, '合成仓库', 'DEMO-WH').click();
  await page.getByLabel('商品', { exact: true }).fill('ACR-032');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByLabel('包数', { exact: true }).fill('1');
  await page.getByLabel('本次总重量（吨）').fill('0.3025');
}

async function pickOption(page: Page, trigger: Locator, option: string) {
  await trigger.click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: option }).first().click();
}

/**
 * 先加载一次工作台再建字段：Umi 开发服务刚启动时代理还没就绪，
 * 直接对 /api 发请求会拿到 index.html；这里轮询健康检查，确认代理已转发到 API。
 */
async function warmUp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible();
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/api/v1/health');
        return response.ok() && (response.headers()['content-type'] ?? '').includes('application/json');
      },
      { timeout: 60000, message: 'Web 开发服务 /api 代理未就绪' },
    )
    .toBe(true);
}

function formItem(page: Page, label: string) {
  return page.locator('.ant-form-item').filter({ hasText: label }).first();
}

async function pickDate(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true });
  await input.click();
  await input.fill(value);
  // 不用 Enter：日期输入框里的 Enter 会顺带提交整个表单。
  await input.press('Tab');
  await expect(input).toHaveValue(value);
}

/**
 * P15-C B 顺序：① 往来方与运输 → ② 明细 → ③ 补充信息；主表自定义字段区随
 * 「自定义字段」收进默认折叠的补充信息（P15_SPEC §2.1，取代 P2_SPEC §3.5 的旧顺序）。
 * 断言方式同步为「展开补充信息 → 三张卡纵向顺序 + 自定义字段标题在补充信息卡内」。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

async function expectSectionOrder(page: Page, detailTitle: string, partiesTitle = '货主与运输信息') {
  await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'false');
  await openSupplement(page);
  await expect(page.getByRole('heading', { name: '自定义字段', exact: true })).toBeVisible();
  const layout = await page.evaluate(() => {
    const sections = Array.from(document.querySelectorAll('.receipt-editor .receipt-section'));
    const supplement = sections.find((section) => section.classList.contains('receipt-supplement')) ?? null;
    const fieldHeading = Array.from(supplement?.querySelectorAll('h5') ?? []).find(
      (heading) => heading.textContent?.trim() === '自定义字段',
    );
    return {
      titles: sections.map((section) => section.querySelector('h2')?.textContent?.trim() ?? null),
      tops: sections.map((section) => Math.round(section.getBoundingClientRect().top)),
      fieldHeadingInSupplement: Boolean(fieldHeading),
    };
  });
  expect(layout.titles, layout.titles.join('|')).toEqual([partiesTitle, detailTitle, null]);
  expect(layout.fieldHeadingInSupplement).toBe(true);
  expect(layout.tops[0]!, layout.titles.join('|')).toBeLessThan(layout.tops[1]!);
  expect(layout.tops[1]!, layout.titles.join('|')).toBeLessThan(layout.tops[2]!);
}

test('P2-4 入库主表/明细动态字段：必填拦截、数字单位与小数位、详情只读与停用历史', async ({ page }) => {
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 8);
  trackCustomFieldCleanup(suffix);
  const noteKey = `note_${suffix}`;
  const moistureKey = `moist_${suffix}`;
  const gradeKey = `grade_${suffix}`;
  const noteLabel = `批注-${suffix}`;
  const moistureLabel = `回潮-${suffix}`;
  const gradeLabel = `等级-${suffix}`;
  await warmUp(page);
  await createCustomField(page, {
    objectType: 'inbound_header',
    fieldKey: noteKey,
    label: noteLabel,
    dataType: 'text',
    sortOrder: 30,
  });
  await createCustomField(page, {
    objectType: 'inbound_header',
    fieldKey: moistureKey,
    label: moistureLabel,
    dataType: 'number',
    unit: '%',
    decimalPlaces: 1,
    required: true,
    sortOrder: 10,
  });
  await createCustomField(page, {
    objectType: 'inbound_line',
    fieldKey: gradeKey,
    label: gradeLabel,
    dataType: 'select',
    options: ['优等品', '一等品'],
    required: true,
    sortOrder: 10,
  });

  await page.goto('/inbound/new');
  await expectSectionOrder(page, '商品明细');
  // 数字字段右侧显示单位，且按定义精度输入。
  await expect(page.locator('.ant-input-number-suffix').filter({ hasText: '%' })).toHaveCount(1);
  await page.getByLabel(moistureLabel, { exact: true }).fill('12.55');
  await page.getByLabel(moistureLabel, { exact: true }).blur();
  // 输入框按 decimal_places=1 收敛小数位（浏览器浮点取整可能落到 12.5/12.6 任一侧）。
  expect(await page.getByLabel(moistureLabel, { exact: true }).inputValue()).toMatch(/^12\.[56]$/);
  await page.getByLabel(moistureLabel, { exact: true }).fill('');

  await fillInboundBasics(page);
  // 必填字段为空时前端拦截，不发请求。
  let posts = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/v1/inbound') && request.method() === 'POST') posts += 1;
  });
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  await expect(page.getByText(`「${moistureLabel}」为必填项`)).toBeVisible();
  await expect(page.getByText(`「${gradeLabel}」为必填项`)).toBeVisible();
  expect(posts).toBe(0);
  await expect(page).toHaveURL(/\/inbound\/new$/);

  await page.getByLabel(moistureLabel, { exact: true }).fill('12.5');
  await pickOption(page, page.getByLabel(gradeLabel, { exact: true }), '优等品');
  await expectNoPageHorizontalScroll(page);
  await page.screenshot({ path: `${EVIDENCE}/inbound-form-1440.png`, fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expectNoPageHorizontalScroll(page);
  await page.screenshot({ path: `${EVIDENCE}/inbound-form-1280.png`, fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 1440, height: 960 });

  const pending = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/inbound') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  const response = await pending;
  expect(response.status()).toBe(200);
  const receipt = inboundReceiptSchema.parse((await response.json()).data);
  // 未填写的可选字段不落值；数字按 number 提交，明细行字段落在行上。
  expect(receipt.customFields).toEqual({ [moistureKey]: 12.5 });
  expect(receipt.lines[0]!.customFields).toEqual({ [gradeKey]: '优等品' });
  await expect(page).toHaveURL(`/inbound/${receipt.id}`);

  const headerValues = page.getByTestId('custom-field-section');
  await expect(headerValues).toContainText(moistureLabel);
  await expect(headerValues).toContainText('12.5 %');
  await expect(headerValues).toContainText(noteLabel);
  // 空值统一「—」（按 sort_order：回潮在前、批注在后）。
  await expect(headerValues.getByTestId('custom-field-values').locator('div').filter({ hasText: noteLabel })).toContainText('—');
  const lineValues = page.locator('.custom-field-line-values');
  await expect(lineValues).toContainText('明细自定义字段');
  await expect(lineValues).toContainText(gradeLabel);
  await expect(lineValues).toContainText('优等品');
  await page.waitForFunction(
    () => !document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)'),
  );
  await expectNoPageHorizontalScroll(page);
  await page.screenshot({ path: `${EVIDENCE}/inbound-detail-1440.png`, fullPage: true, animations: 'disabled' });

  // 停用后：新表单不再出现；详情仍按定义展示历史值，并标「已停用」。
  await disableCustomFieldsByKeyword(page, suffix);
  await page.reload();
  await expect(page.getByTestId('custom-field-section')).toContainText('已停用');
  await expect(page.getByTestId('custom-field-section')).toContainText('12.5 %');
  await expect(page.locator('.custom-field-line-values')).toContainText('优等品');
  await page.screenshot({ path: `${EVIDENCE}/inbound-detail-inactive-1440.png`, fullPage: true, animations: 'disabled' });
  await page.goto('/inbound/new');
  await expect(page.getByText(moistureLabel)).toHaveCount(0);
  await expect(page.getByText(gradeLabel)).toHaveCount(0);
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expectNoPageHorizontalScroll(page);
    await page.screenshot({ path: `${EVIDENCE}/inbound-new-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  console.log('P2_4_UI_INBOUND', JSON.stringify({ receiptNo: receipt.receiptNo, fields: receipt.customFields, widths: [1440, 1280] }));
});

async function fillPlan(page: Page) {
  await page.goto('/outbound/new');
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await masterOption(page, '合成货主').click();
  await page.getByLabel('客户', { exact: true }).fill('DEMO-CUST-1');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'DEMO-CUST-1' }).click();
  await page.getByLabel('仓库', { exact: true }).fill('DEMO-WH');
  await masterOption(page, '合成仓库', 'DEMO-WH').click();
  await page.getByLabel('商品', { exact: true }).fill('ACR-032');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByLabel('计划包数', { exact: true }).fill('1');
  await page.getByLabel('计划吨数', { exact: true }).fill('0.3025');
  await page.getByLabel('车号', { exact: true }).fill('P24-出库车');
}

test('P2-4 出库主表/明细动态字段：日期/布尔必填与回填、编辑保存、详情只读', async ({ page }) => {
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 8);
  trackCustomFieldCleanup(suffix);
  const shipKey = `ship_${suffix}`;
  const urgentKey = `urgent_${suffix}`;
  const shipLabel = `发运日期-${suffix}`;
  const urgentLabel = `加急-${suffix}`;
  await warmUp(page);
  await createCustomField(page, {
    objectType: 'outbound_header',
    fieldKey: shipKey,
    label: shipLabel,
    dataType: 'date',
    required: true,
    sortOrder: 10,
  });
  await createCustomField(page, {
    objectType: 'outbound_line',
    fieldKey: urgentKey,
    label: urgentLabel,
    dataType: 'boolean',
    sortOrder: 10,
  });

  await fillPlan(page);
  await expectSectionOrder(page, '计划明细', '往来方与运输');
  let posts = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/v1/outbound') && request.method() === 'POST') posts += 1;
  });
  await page.getByRole('button', { name: '创建出库计划', exact: true }).click();
  await expect(page.getByText(`「${shipLabel}」为必填项`)).toBeVisible();
  expect(posts).toBe(0);
  await expect(page).toHaveURL(/\/outbound\/new$/);

  await pickDate(page, shipLabel, '2026-11-30');
  await formItem(page, urgentLabel).getByRole('radio', { name: '是' }).click();
  await expectNoPageHorizontalScroll(page);
  await page.screenshot({ path: `${EVIDENCE}/outbound-form-1440.png`, fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expectNoPageHorizontalScroll(page);
  await page.screenshot({ path: `${EVIDENCE}/outbound-form-1280.png`, fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 1440, height: 960 });
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/outbound') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: '创建出库计划', exact: true }).click();
  const response = await saved;
  expect(response.status()).toBe(200);
  const order = detailSchema.parse((await response.json()).data);
  expect(order.customFields).toEqual({ [shipKey]: '2026-11-30' });
  expect(order.lines[0]!.customFields).toEqual({ [urgentKey]: true });
  await expect(page).toHaveURL(`/outbound/${order.id}`);
  await expect(page.getByTestId('custom-field-section')).toContainText('2026-11-30');
  await expect(page.locator('.custom-field-line-values')).toContainText(urgentLabel);
  await expect(page.locator('.custom-field-line-values')).toContainText('是');
  await page.waitForFunction(
    () => !document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)'),
  );
  await expectNoPageHorizontalScroll(page);
  await page.screenshot({ path: `${EVIDENCE}/outbound-detail-1440.png`, fullPage: true, animations: 'disabled' });

  // 编辑回填：日期与布尔按已存值显示，改完保存后详情更新。
  await page.getByRole('link', { name: '编辑计划', exact: true }).click();
  await openSupplement(page);
  await expect(page.getByLabel(shipLabel, { exact: true })).toHaveValue('2026-11-30');
  await expect(formItem(page, urgentLabel).getByRole('radio', { name: '是' })).toBeChecked();
  await pickDate(page, shipLabel, '2026-12-01');
  await formItem(page, urgentLabel).getByRole('radio', { name: '否' }).click();
  const updating = page.waitForResponse(
    (response) => response.url().endsWith(`/api/v1/outbound/${order.id}`) && response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: '保存修改', exact: true }).click();
  const updated = await updating;
  expect(updated.status()).toBe(200);
  const edited = detailSchema.parse((await updated.json()).data);
  expect(edited.customFields).toEqual({ [shipKey]: '2026-12-01' });
  expect(edited.lines[0]!.customFields).toEqual({ [urgentKey]: false });
  await expect(page.getByTestId('custom-field-section')).toContainText('2026-12-01');
  await expect(page.locator('.custom-field-line-values')).toContainText('否');
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expectNoPageHorizontalScroll(page);
    await page.screenshot({ path: `${EVIDENCE}/outbound-detail-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  console.log('P2_4_UI_OUTBOUND', JSON.stringify({ orderNo: order.orderNo, fields: edited.customFields, widths: [1440, 1280] }));
});

test('P2-4 商品/批次/货主抽屉动态字段与停用后历史只读', async ({ page }) => {
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 8);
  trackCustomFieldCleanup(suffix);
  const dtexKey = `dtex24_${suffix}`;
  const batchKey = `bgrade_${suffix}`;
  const ownerKey = `osource_${suffix}`;
  const dtexLabel = `旦数-${suffix}`;
  const batchLabel = `批等级-${suffix}`;
  const ownerLabel = `来源-${suffix}`;
  await warmUp(page);
  await createCustomField(page, {
    objectType: 'product',
    fieldKey: dtexKey,
    label: dtexLabel,
    dataType: 'number',
    unit: 'dtex',
    decimalPlaces: 2,
    sortOrder: 10,
  });
  await createCustomField(page, {
    objectType: 'batch',
    fieldKey: batchKey,
    label: batchLabel,
    dataType: 'select',
    options: ['优等品', '一等品'],
    sortOrder: 10,
  });
  await createCustomField(page, {
    objectType: 'owner',
    fieldKey: ownerKey,
    label: ownerLabel,
    dataType: 'text',
    sortOrder: 10,
  });

  // 商品抽屉：数字字段带单位/小数位，保存后回开可见。
  const productName = `P2-4动态字段-${suffix}`;
  await page.goto('/master-data');
  await page.getByRole('button', { name: '新增商品', exact: true }).click();
  let drawer = page.getByRole('dialog');
  await drawer.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await masterOption(page, '合成货主').click();
  await drawer.getByLabel('品名', { exact: true }).fill(productName);
  await drawer.getByLabel('规格', { exact: true }).fill(`MX-${suffix}`);
  await drawer.getByLabel(dtexLabel, { exact: true }).fill('12.3');
  await expect(page.locator('.ant-input-number-suffix').filter({ hasText: 'dtex' })).toBeVisible();
  const created = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/master/products') && response.request().method() === 'POST',
  );
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  const productResponse = await created;
  expect(productResponse.status()).toBe(200);
  const product = masterItemSchema.parse((await productResponse.json()).data);
  expect(product.customFields).toEqual({ [dtexKey]: 12.3 });
  await expect(drawer).toHaveCount(0);

  await page.getByLabel('搜索基础资料').fill(productName);
  await page.getByLabel('搜索基础资料').press('Enter');
  const productRow = page.getByRole('row').filter({ hasText: productName });
  await productRow.getByRole('button', { name: `编辑 ${productName}`, exact: true }).click();
  drawer = page.getByRole('dialog');
  // 抽屉回开按 decimal_places 补零显示。
  await expect(drawer.getByLabel(dtexLabel, { exact: true })).toHaveValue('12.30');
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  await expect(drawer).toHaveCount(0);

  // 批次抽屉：下拉字段按定义选项保存。商品用本用例新建的商品（id 是 UUID）。
  await page.goto(`/master-data?view=batches&productId=${product.id}`);
  await page.getByRole('button', { name: '新增批次', exact: true }).click();
  drawer = page.getByRole('dialog', { name: '新增批次', exact: true });
  // P23-06：从商品行进入的新批次沿用当前商品上下文，货主/商品锁定为已填的禁用控件（不再手选，避免保存到别的商品）。
  await expect(drawer.getByLabel('货主', { exact: true })).toBeDisabled();
  await expect(drawer.getByLabel('商品', { exact: true })).toBeDisabled();
  await expect(drawer).toContainText('合成货主');
  await expect(drawer).toContainText(productName);
  await drawer.getByLabel('批号', { exact: true }).fill(`P24-${suffix}`);
  await pickOption(page, drawer.getByLabel(batchLabel, { exact: true }), '优等品');
  const batchCreated = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/master/batches') && response.request().method() === 'POST',
  );
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  const batchResponse = await batchCreated;
  expect(batchResponse.status()).toBe(200);
  const batch = (await batchResponse.json()).data as BatchItem;
  expect(batch.customFields).toEqual({ [batchKey]: '优等品' });
  await expect(drawer).toHaveCount(0);

  // 货主抽屉：文本字段保存与回读。
  await page.goto('/master-data?tab=owners');
  await page.getByRole('button', { name: '新增基础资料', exact: true }).click();
  drawer = page.getByRole('dialog');
  const ownerName = `P2-4货主-${suffix}`;
  await drawer.getByLabel('名称', { exact: true }).fill(ownerName);
  await drawer.getByLabel(ownerLabel, { exact: true }).fill('华东');
  const ownerCreated = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/master/owners') && response.request().method() === 'POST',
  );
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  const ownerResponse = await ownerCreated;
  expect(ownerResponse.status()).toBe(200);
  const owner = masterItemSchema.parse((await ownerResponse.json()).data);
  expect(owner.customFields).toEqual({ [ownerKey]: '华东' });
  await expect(drawer).toHaveCount(0);

  // 停用商品字段：新表单不再出现，编辑抽屉以「停用字段历史值」只读展示（数字带单位与小数位）。
  await disableCustomFieldsByKeyword(page, suffix);
  await page.goto('/master-data');
  await page.getByLabel('搜索基础资料').fill(productName);
  await page.getByLabel('搜索基础资料').press('Enter');
  await page
    .getByRole('row')
    .filter({ hasText: productName })
    .getByRole('button', { name: `编辑 ${productName}`, exact: true })
    .click();
  drawer = page.getByRole('dialog');
  await expect(drawer.getByLabel(dtexLabel, { exact: true })).toHaveCount(0);
  await expect(drawer.getByText('停用字段历史值')).toBeVisible();
  await expect(drawer.getByText('12.30 dtex')).toBeVisible();
  await expect(drawer.getByText('已停用', { exact: true })).toBeVisible();
  await drawer.locator('.ant-drawer-body').evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await page.screenshot({ path: `${EVIDENCE}/master-product-history-1440.png`, fullPage: true, animations: 'disabled' });
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  await expect(drawer).toHaveCount(0);

  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expectNoPageHorizontalScroll(page);
    await page.screenshot({ path: `${EVIDENCE}/master-products-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  console.log(
    'P2_4_UI_MASTER',
    JSON.stringify({ product: product.name, batch: batch.batchNo, owner: owner.name, widths: [1440, 1280] }),
  );
});
