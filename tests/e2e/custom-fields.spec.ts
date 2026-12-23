import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './list-test';
import { post } from './inventory-helpers';
import { autoDisableCreatedCustomFields, trackCustomFieldCleanup } from './custom-field-helpers';

// 主套件共享同一个临时库：本轮建的字段定义在用例结束后停用，避免后续 spec 的新表单被必填字段拦成 422。
autoDisableCreatedCustomFields();

const TAB = '字段配置';
const FIELD_ROW = (page: Page, text: string) => page.getByRole('row').filter({ hasText: text });

async function pickOption(page: Page, trigger: Locator, option: string) {
  await trigger.click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: option }).first().click();
}

async function createProductNumberField(page: Page, suffix: string) {
  const fieldKey = `dtex_${suffix}`;
  const label = `旦数-${suffix}`;
  await page.getByRole('button', { name: '新增字段', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await pickOption(page, drawer.getByLabel('对象类型', { exact: true }), '商品');
  await drawer.getByLabel('字段键', { exact: true }).fill(fieldKey);
  await drawer.getByLabel('字段标签', { exact: true }).fill(label);
  await pickOption(page, drawer.getByLabel('数据类型', { exact: true }), '数字');
  await drawer.getByLabel('单位', { exact: true }).fill('dtex');
  await drawer.getByLabel('小数位', { exact: true }).fill('2');
  await drawer.getByRole('switch', { name: '必填' }).click();
  await drawer.getByLabel('排序', { exact: true }).fill('10');
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  return { fieldKey, label };
}

test('P2-3 第 7 页签：?tab=custom-fields 直达、建字段、重复键拦截、编辑只读身份、停用与双宽', async ({ page }) => {
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 8);
  trackCustomFieldCleanup(suffix);
  await page.goto('/master-data?tab=custom-fields');
  await expect(page.getByRole('tab', { name: TAB, exact: true })).toHaveAttribute('aria-selected', 'true');
  // 不新增侧栏项。
  await expect(page.getByRole('menuitem', { name: TAB, exact: true })).toHaveCount(0);

  const { fieldKey, label } = await createProductNumberField(page, suffix);
  const row = FIELD_ROW(page, fieldKey);
  await expect(row).toBeVisible();
  await expect(row).toContainText(label);
  await expect(row).toContainText('商品');
  await expect(row).toContainText('数字');
  await expect(row).toContainText('dtex');
  await expect(row).toContainText('2');

  // 同对象同字段键 422：中文提示，抽屉保留未保存内容。
  await page.getByRole('button', { name: '新增字段', exact: true }).click();
  const duplicate = page.getByRole('dialog');
  await pickOption(page, duplicate.getByLabel('对象类型', { exact: true }), '商品');
  await duplicate.getByLabel('字段键', { exact: true }).fill(fieldKey);
  await duplicate.getByLabel('字段标签', { exact: true }).fill(`${label}-重复`);
  await pickOption(page, duplicate.getByLabel('数据类型', { exact: true }), '文本');
  await duplicate.getByRole('button', { name: /保\s*存/ }).click();
  await expect(page.getByText('该对象下已存在相同键名').first()).toBeVisible();
  await page.reload();

  // 编辑：对象类型/字段键/数据类型只读；标签可改。
  await FIELD_ROW(page, fieldKey).getByRole('button', { name: `编辑 ${label}`, exact: true }).click();
  const editor = page.getByRole('dialog');
  await expect(editor.getByLabel('对象类型', { exact: true })).toBeDisabled();
  await expect(editor.getByLabel('字段键', { exact: true })).toBeDisabled();
  await expect(editor.getByLabel('数据类型', { exact: true })).toBeDisabled();
  const renamed = `${label}-改`;
  await editor.getByLabel('字段标签', { exact: true }).fill(renamed);
  await editor.getByRole('button', { name: /保\s*存/ }).click();
  await expect(editor).toHaveCount(0);
  await expect(FIELD_ROW(page, fieldKey)).toContainText(renamed);

  // 停用二次确认：历史仍可查，启用筛选看不到，再启用恢复。
  const patched = page.waitForResponse(
    (response) => response.url().includes('/master/custom-fields/') && response.request().method() === 'PATCH',
  );
  await FIELD_ROW(page, fieldKey).getByRole('button', { name: `停用 ${renamed}`, exact: true }).click();
  const confirm = page.locator('.ant-popconfirm');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('确认停用该字段？');
  await expect(confirm).toContainText('历史值保留');
  await confirm.getByRole('button', { name: /确\s*认/ }).click();
  expect((await patched).ok()).toBeTruthy();
  await expect(FIELD_ROW(page, fieldKey).getByRole('button', { name: `启用 ${renamed}`, exact: true })).toBeVisible({ timeout: 15000 });
  await expect(FIELD_ROW(page, fieldKey)).toContainText('停用');
  await pickOption(page, page.getByLabel('状态', { exact: true }), '启用');
  await expect(FIELD_ROW(page, fieldKey)).toHaveCount(0);
  await pickOption(page, page.getByLabel('状态', { exact: true }), '全部状态');
  await expect(FIELD_ROW(page, fieldKey)).toBeVisible();
  await FIELD_ROW(page, fieldKey).getByRole('button', { name: `启用 ${renamed}`, exact: true }).click();
  const enableConfirm = page.locator('.ant-popconfirm');
  await expect(enableConfirm).toBeVisible();
  await expect(enableConfirm).toContainText('确认启用该字段？');
  await enableConfirm.getByRole('button', { name: /确\s*认/ }).click();
  await expect(FIELD_ROW(page, fieldKey).getByRole('button', { name: `停用 ${renamed}`, exact: true })).toBeVisible({ timeout: 15000 });
  await expect(FIELD_ROW(page, fieldKey)).toContainText('启用');

  // 关键字与对象类型筛选；无命中显示空态。
  await page.getByLabel('字段标签或字段键').fill(fieldKey);
  await page.getByLabel('字段标签或字段键').press('Enter');
  await expect(FIELD_ROW(page, fieldKey)).toBeVisible();
  await pickOption(page, page.getByLabel('对象类型', { exact: true }), '批次');
  // P23-18：有筛选的空结果给“没有匹配的字段”+「清除筛选」，不再引导点击新增。
  await expect(page.getByText('没有匹配的字段', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '清除筛选', exact: true })).toBeVisible();
  await pickOption(page, page.getByLabel('对象类型', { exact: true }), '商品');
  await expect(FIELD_ROW(page, fieldKey)).toBeVisible();

  // 导出字段清单：跟随当前筛选（商品 + 关键字），中文表头，不含内部 UUID/字段键。
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出字段清单', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('自定义字段清单.csv');
  const filePath = await download.path();
  expect(filePath).not.toBeNull();
  const csv = readFileSync(filePath!, 'utf8');
  expect(csv).toContain('对象类型,自定义字段名称,数据类型');
  expect(csv).toContain(renamed);
  expect(csv).toContain('商品');
  expect(csv).toContain('dtex');
  expect(csv).toContain('数字');
  expect(csv).not.toContain(fieldKey);
  expect(csv).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  expect(csv.split('\r\n').filter(Boolean)).toHaveLength(2);

  // 公式注入防护：标签 =E2E、说明 @cmd 下载时带 ' 前缀。
  await post(page, '/master/custom-fields', {
    objectType: 'owner',
    fieldKey: `formula_${suffix}`,
    label: '=E2E',
    dataType: 'text',
    description: '@cmd',
  });
  await page.goto('/master-data?tab=custom-fields');
  const formulaDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出字段清单', exact: true }).click();
  const formulaDownload = await formulaDownloadPromise;
  const formulaPath = await formulaDownload.path();
  expect(formulaPath).not.toBeNull();
  const formulaCsv = readFileSync(formulaPath!, 'utf8');
  expect(formulaCsv).toContain("'=E2E");
  expect(formulaCsv).toContain("'@cmd");
  expect(formulaCsv).not.toContain(',=E2E,');

  // 关闭态下拉动画结束后再量宽度，避免把动画帧当成页面溢出。
  await page.waitForFunction(
    () => !document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)'),
  );
  await expect(page.locator('.ant-message-notice')).toHaveCount(0, { timeout: 8000 });
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('button', { name: '新增字段', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p2-3/custom-fields-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  console.log('P2_3_UI_FIELDS', JSON.stringify({ fieldKey, label: renamed, widths: [1440, 1280] }));
});

test('P2-3 7 类对象各建 1 个字段：对象类型/数据类型/单位/小数位与无侧栏入口', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 8);
  trackCustomFieldCleanup(suffix);
  const cases = [
    { objectType: 'inbound_header', dataType: 'text', fieldKey: `in_h_${suffix}`, label: `入库主表-${suffix}` },
    { objectType: 'inbound_line', dataType: 'text', fieldKey: `in_l_${suffix}`, label: `入库明细-${suffix}` },
    { objectType: 'outbound_header', dataType: 'date', fieldKey: `out_h_${suffix}`, label: `出库主表-${suffix}` },
    { objectType: 'outbound_line', dataType: 'boolean', fieldKey: `out_l_${suffix}`, label: `出库明细-${suffix}` },
    {
      objectType: 'product',
      dataType: 'number',
      fieldKey: `prod_${suffix}`,
      label: `商品-${suffix}`,
      unit: 'dtex',
      decimalPlaces: 2,
    },
    {
      objectType: 'batch',
      dataType: 'select',
      fieldKey: `batch_${suffix}`,
      label: `批次-${suffix}`,
      options: ['优等品', '一等品'],
    },
    { objectType: 'owner', dataType: 'text', fieldKey: `owner_${suffix}`, label: `货主-${suffix}` },
  ];
  for (const item of cases) {
    const response = await post(page, '/master/custom-fields', item);
    expect(response.status()).toBe(200);
  }
  const objectLabels = ['入库主表', '入库明细', '出库主表', '出库明细', '商品', '批次', '货主'];
  const typeLabels = ['文本', '文本', '日期', '布尔', '数字', '下拉', '文本'];
  await page.goto('/master-data?tab=custom-fields');
  await expect(page.getByRole('tab', { name: TAB, exact: true })).toHaveAttribute('aria-selected', 'true');
  // P11：字段配置迁入业务配置；旧 URL 重定向后，离开默认页签不留下 tab 参数，再回来仍可直达。
  await expect(page).toHaveURL(/\/configuration\?tab=fields$/);
  await page.getByRole('tab', { name: '业务字典', exact: true }).click();
  await expect(page).toHaveURL(/\/configuration$/);
  await page.getByRole('tab', { name: TAB, exact: true }).click();
  await expect(page).toHaveURL(/tab=fields/);

  for (const [index, item] of cases.entries()) {
    await pickOption(page, page.getByLabel('对象类型', { exact: true }), objectLabels[index]!);
    const row = FIELD_ROW(page, item.fieldKey);
    await expect(row).toBeVisible();
    await expect(row).toContainText(item.label);
    await expect(row).toContainText(typeLabels[index]!);
    if (item.dataType === 'number') {
      await expect(row).toContainText('dtex');
      await expect(row).toContainText('2');
    }
  }
  // 文本字段在 B 合列中只显示类型（不出现“位小数”），行详情的小数位/单位为“不适用”。
  await page.goto('/master-data?tab=custom-fields');
  await pickOption(page, page.getByLabel('数据类型', { exact: true }), '文本');
  await expect(FIELD_ROW(page, cases[0]!.fieldKey)).toBeVisible();
  await expect(FIELD_ROW(page, cases[0]!.fieldKey)).toContainText('文本');
  await expect(FIELD_ROW(page, cases[0]!.fieldKey)).not.toContainText('位小数');
  await FIELD_ROW(page, cases[0]!.fieldKey)
    .getByRole('button', { name: `详情 ${cases[0]!.label}`, exact: true })
    .click();
  const detail = page.getByRole('region', { name: `${cases[0]!.label} 详情` });
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('更新时间');
  await expect(detail).toContainText('不适用');
  console.log('P2_3_UI_SEVEN_OBJECTS', JSON.stringify({ suffix, fields: cases.length }));
});
