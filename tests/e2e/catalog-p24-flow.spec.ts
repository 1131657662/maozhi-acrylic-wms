import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import ExcelJS from 'exceljs';
import {
  test,
  expect,
  loginCatalog,
  uploadCatalogFile,
  openCatalogSection,
  closeCatalogManage,
  catalogPost,
  catalogShot,
  CATALOG_OWNER_CODE,
} from './catalog-helpers';

const ORIGIN = 'http://127.0.0.1:5175';

async function createProduct(page: Parameters<typeof loginCatalog>[0], name: string, model: string, externalCode: string) {
  const response = await catalogPost(page, '/master/products', {
    ownerCode: CATALOG_OWNER_CODE,
    name,
    model,
    externalCode,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).data as { code: string; name: string };
}
async function createRule(
  page: Parameters<typeof loginCatalog>[0],
  options: { sheetName?: string; hasHeader?: boolean; columns: Record<string, unknown>; fields: string[] },
) {
  const response = await catalogPost(page, '/catalog/import-rules', {
    ownerCode: CATALOG_OWNER_CODE,
    format: 'xlsx_v1',
    fileOptions: {
      sheetName: options.sheetName ?? null,
      hasHeader: options.hasHeader ?? true,
      headerRow: options.hasHeader === false ? null : 1,
      encoding: null,
      delimiter: null,
    },
    columns: {
      barcode: 3,
      weight: 4,
      description: 1,
      productName: 2,
      productCode: 5,
      model: null,
      batch: null,
      grade: null,
      attributes: [],
      ...options.columns,
    },
    weightUnit: 'kg',
    normalization: { descriptionWhitespace: 'preserve' },
    sourceKey: { keyVersion: 1, fields: options.fields },
    note: 'P24 E2E 规则',
  });
  expect(response.status(), await response.text()).toBe(200);
  const ruleId = ((await response.json()).data.rule as { ruleId: string }).ruleId;
  const activated = await catalogPost(page, `/catalog/import-rules/${ruleId}/activate`, { expectedRevision: 0 });
  expect(activated.status(), await activated.text()).toBe(200);
  return ruleId;
}
async function workbookBuffer(rows: Array<[string, string, string, number | string, string]>, sheetName = '目录') {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  sheet.addRow(['描述', '品名', '条码', '重量', '商品编码']);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from((await workbook.xlsx.writeBuffer()) as ArrayBuffer);
}
async function stockFingerprint(page: Parameters<typeof loginCatalog>[0], db: { all: (sql: string) => Promise<unknown> }) {
  void page;
  return {
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.all('SELECT COUNT(*) AS n FROM stock_journal'),
    facts: await db.all('SELECT COUNT(*) AS n FROM scan_facts'),
    corrections: await db.all('SELECT COUNT(*) AS n FROM catalog_corrections'),
  };
}

test('P24 全页规则上传→来源组唯一候选批量确认→扫码可用发布→纠错全页（库存零变化）', async ({ page, catalogDb }) => {
  await loginCatalog(page);
  const suffix = randomUUID().slice(0, 6);
  const nameA = `P24商品A-${suffix}`;
  const nameB = `P24商品B-${suffix}`;
  const extA = `E2E-A-${suffix}`;
  const extB = `E2E-B-${suffix}`;
  const productA = await createProduct(page, nameA, '1.5D', extA);
  const productB = await createProduct(page, nameB, '2.2D', extB);
  await createRule(page, {
    sheetName: '目录',
    columns: {},
    fields: ['productCode'],
  });
  const before = await stockFingerprint(page, catalogDb);

  // 打开全页「导入与文件规则」：活跃规则可见，选择完整目录并上传 XLSX。
  await openCatalogSection(page, 'import');
  await expect(page.getByTestId('catalog-section-import')).toContainText('当前生效规则');
  await expect(page.getByTestId('catalog-section-import')).toContainText('规则 v1');
  await page.getByTestId('catalog-section-upload').getByRole('radio', { name: '完整目录' }).check();
  await uploadCatalogFile(page, {
    name: 'p24-flow.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await workbookBuffer([
      ['描述A', '品名A', `000${suffix}1`, 300.5, extA],
      ['描述A', '品名A', `000${suffix}2`, 301, extA],
      ['描述B', '品名B', `000${suffix}3`, 60.5, extB],
    ]),
  });
  // 上传成功自动切到差异与发布；候选只读预览，当前目录与库存不变。
  await expect(page).toHaveURL(/section=publish/);
  const card = page.getByTestId('catalog-candidate');
  await expect(card).toContainText('v1 待发布');
  await expect(page.getByTestId('candidate-mapping-counts')).toContainText('未映射商品 3 条');
  await expect(page.getByText(/发布资格（服务端检查） · 参考资料目录：可发布/)).toBeVisible();
  expect(await stockFingerprint(page, catalogDb)).toEqual(before);

  // 来源商品对应：全宽组表、完整目标商品、唯一候选批量确认只写候选草稿。
  await openCatalogSection(page, 'groups');
  await expect(page.getByTestId('catalog-group-counts')).toContainText('共 2 组 · 影响 3 条码');
  const groupsTable = page.getByTestId('catalog-groups-table');
  await expect(groupsTable).toContainText(extA);
  await expect(groupsTable).toContainText(extB);
  await expect(groupsTable).toContainText(nameA);
  await expect(groupsTable).toContainText('1.5D');
  for (const ext of [extA, extB]) {
    const row = groupsTable.locator('tr.ant-table-row').filter({ hasText: ext });
    await row.getByRole('checkbox').check();
  }
  await expect(page.getByTestId('catalog-bulk-toolbar')).toContainText('已选 2 组 · 影响 3 条码');
  await page.getByRole('button', { name: '批量确认唯一候选', exact: true }).click();
  const uniqueModal = page.getByRole('dialog').filter({ hasText: '首次唯一候选' });
  await expect(uniqueModal).toContainText(nameA);
  await expect(uniqueModal).toContainText(nameB);
  await expect(uniqueModal).toContainText('合计 2 组 · 影响 3 条码');
  await uniqueModal.getByRole('button', { name: '确认对应', exact: true }).click();
  await expect(uniqueModal).toHaveCount(0);
  await expect(page.getByTestId('catalog-group-counts')).toContainText('已确认映射 2 组');
  expect(
    Number(
      (await catalogDb.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [CATALOG_OWNER_CODE]))
        ?.n,
    ),
  ).toBe(0);
  expect(
    Number((await catalogDb.get('SELECT COUNT(*) AS n FROM catalog_owner_heads WHERE active_version_id IS NOT NULL'))?.n),
  ).toBe(0);

  // 双发布态：已映射完整后扫码可用可发布；发布确认含货主/发布态/变更/未映射/删除影响。
  await openCatalogSection(page, 'publish');
  await expect(page.getByTestId('candidate-mapping-counts')).toContainText('已映射商品 3 条');
  await expect(page.getByTestId('candidate-mapping-counts')).toContainText('未映射商品 0 条');
  await page.getByRole('radio', { name: '商品扫码可用', exact: true }).check();
  await expect(page.getByText(/发布资格（服务端检查） · 商品扫码可用：可发布/)).toBeVisible();
  await page.getByRole('button', { name: '发布整版', exact: true }).click();
  const confirm = page.getByRole('dialog').filter({ hasText: '原版：' });
  await expect(confirm).toContainText('合成货主');
  await expect(confirm).toContainText('发布态：商品扫码可用');
  await expect(confirm).toContainText('未映射条码：0 条');
  await expect(confirm).toContainText('删除条码数');
  await confirm.getByRole('button', { name: '确认发布整版', exact: true }).click();
  await expect(page.getByText('发布成功：v1（商品扫码可用）', { exact: true }).first()).toBeVisible();
  const publishedVersionId = Number(
    (
      await catalogDb.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [
        CATALOG_OWNER_CODE,
      ])
    )?.active_version_id,
  );
  expect(publishedVersionId).toBeGreaterThan(0);
  await catalogShot(page, 'p24-flow-published');

  // 纠错全页：从已发布条码查原目标/来源组，选新目标，原因必填，创建后显示影响并发布新版本。
  await openCatalogSection(page, 'correction');
  const lookup = page.getByLabel('已发布目录条码', { exact: true });
  await lookup.fill(`000${suffix}3`);
  await lookup.press('Enter');
  await expect(page.getByText(`条码：000${suffix}3`)).toBeVisible();
  await expect(page.getByTestId('catalog-section-correction')).toContainText('对应状态：已映射');
  await expect(page.getByTestId('catalog-section-correction')).toContainText(nameB);
  const newTarget = page.getByLabel('新目标商品', { exact: true });
  await newTarget.click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: nameA }).first().click();
  await page.getByLabel('纠错原因', { exact: true }).fill(`E2E 纠错：改绑 ${suffix}`);
  await page.getByRole('button', { name: '创建纠错候选', exact: true }).click();
  const impact = page.getByTestId('catalog-correction-impact');
  await expect(impact).toContainText('受影响条码：1 条');
  await expect(impact).toContainText('受影响来源组：1 组');
  await expect(impact).toContainText('未知');
  await catalogShot(page, 'p24-flow-correction');
  await page.getByRole('button', { name: '发布纠错版本', exact: true }).click();
  const publishDialog = page.getByRole('dialog').filter({ hasText: '确认发布纠错版本？' });
  await publishDialog.getByRole('button', { name: '确认发布纠错版本', exact: true }).click();
  await expect(page.getByText(/纠错版本已发布：/).first()).toBeVisible();
  // 旧版本与旧商品解释不变；新当前目录指向新目标；库存/流水/扫码事实零变化（A30）。
  const oldEntry = await catalogDb.get(
    'SELECT product_name_snapshot, product_id FROM catalog_entries WHERE version_id=? AND barcode=?',
    [publishedVersionId, `000${suffix}3`],
  );
  expect(String(oldEntry?.product_name_snapshot)).toBe(nameB);
  const oldProductId = await catalogDb.get('SELECT id FROM master_products WHERE code=?', [productB.code]);
  expect(String(oldEntry?.product_id)).toBe(String(oldProductId?.id));
  const newEntry = await catalogDb.get(
    `SELECT e.product_id FROM catalog_entries e JOIN catalog_owner_heads h ON h.active_version_id=e.version_id
     WHERE h.owner_code=? AND e.barcode=?`,
    [CATALOG_OWNER_CODE, `000${suffix}3`],
  );
  const newProductId = await catalogDb.get('SELECT id FROM master_products WHERE code=?', [productA.code]);
  expect(String(newEntry?.product_id)).toBe(String(newProductId?.id));
  const after = await stockFingerprint(page, catalogDb);
  expect({ stock: after.stock, journal: after.journal, facts: after.facts }).toEqual({
    stock: before.stock,
    journal: before.journal,
    facts: before.facts,
  });
  expect(productA.name).toBe(nameA);
  void ORIGIN;
});

test('P24 模板预览/应用/错误清单/修订变化重新预览 + 参考发布未映射仅资料不可扫码', async ({ page, catalogDb }) => {
  await loginCatalog(page);
  const suffix = randomUUID().slice(0, 6);
  const nameA = `P24模板商品A-${suffix}`;
  const nameB = `P24模板商品B-${suffix}`;
  const extA = `TMP-A-${suffix}`;
  const extB = `TMP-B-${suffix}`;
  const extMissing = `TMP-NONE-${suffix}`;
  await createProduct(page, nameA, '1.5D', extA);
  await createProduct(page, nameB, '2.2D', extB);
  await createRule(page, { sheetName: '目录', columns: {}, fields: ['productCode'] });
  const barcodeA = `000${suffix}1`;
  const barcodeA2 = `000${suffix}2`;
  const barcodeB = `000${suffix}3`;
  const barcodeMissing = `000${suffix}4`;
  const before = await stockFingerprint(page, catalogDb);

  await openCatalogSection(page, 'import');
  await page.getByTestId('catalog-section-upload').getByRole('radio', { name: '完整目录' }).check();
  await uploadCatalogFile(page, {
    name: 'p24-template.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await workbookBuffer([
      ['描述A', '品名A', barcodeA, 300.5, extA],
      ['描述A', '品名A', barcodeA2, 301, extA],
      ['描述B', '品名B', barcodeB, 60.5, extB],
      ['描述C', '品名C', barcodeMissing, 95, extMissing],
    ]),
  });
  await expect(page).toHaveURL(/section=publish/);

  // 来源组下载全部待处理模板（XLSX），填写两组的系统商品外部编码，第三组留空（错误项）。
  await openCatalogSection(page, 'groups');
  await expect(page.getByTestId('catalog-group-counts')).toContainText('共 3 组 · 影响 4 条码');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: /下载全部待处理模板/ }).click();
  const download = await downloading;
  const templatePath = await download.path();
  expect(templatePath).toBeTruthy();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(templatePath!);
  const sheet = workbook.worksheets[0]!;
  const headers = sheet.getRow(1).values as unknown[];
  const sourceIndex = headers.indexOf('来源编码');
  const targetIndex = headers.indexOf('商品外部编码');
  expect(sourceIndex).toBeGreaterThan(0);
  expect(targetIndex).toBeGreaterThan(0);
  for (let row = 2; row <= sheet.rowCount; row += 1) {
    const sourceCode = String(sheet.getRow(row).getCell(sourceIndex).value ?? '');
    if (sourceCode === extA) sheet.getRow(row).getCell(targetIndex).value = extA;
    if (sourceCode === extB) sheet.getRow(row).getCell(targetIndex).value = extB;
  }
  mkdirSync('.local/evidence/p24/e2e', { recursive: true });
  const filledPath = `.local/evidence/p24/e2e/filled-template-${suffix}.xlsx`;
  await workbook.xlsx.writeFile(filledPath);
  const filled = await readFile(filledPath);

  // 模板预览检查（只读不写候选）；错误项保留，通过项应用为候选草稿。
  await openCatalogSection(page, 'template');
  await expect(page.getByTestId('catalog-template-context')).toBeVisible();
  await page
    .getByTestId('catalog-section-template')
    .locator('input[type=file]')
    .setInputFiles({
      name: 'filled.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: filled,
    });
  await page.getByRole('button', { name: '预览检查', exact: true }).click();
  await expect(page.getByTestId('catalog-template-summary')).toContainText('通过：2 组 / 3 条码');
  await expect(page.getByTestId('catalog-template-summary')).toContainText('错误：1 组 / 1 条码');
  const candidateRevisionAfterValidate = Number(
    (await catalogDb.get('SELECT candidate_revision FROM catalog_versions WHERE owner_code=? ORDER BY version_id DESC LIMIT 1', [
      CATALOG_OWNER_CODE,
    ]))?.candidate_revision,
  );
  expect(candidateRevisionAfterValidate).toBe(0);
  await expect(page.getByRole('button', { name: /下载错误组（XLSX）/ })).toBeVisible();
  await page.getByRole('button', { name: '应用通过项', exact: true }).click();
  const applyDialog = page.getByRole('dialog').filter({ hasText: '确认应用通过项到当前候选？' });
  await expect(applyDialog).toContainText('通过 2 组、影响 3 条码；错误 1 组');
  await applyDialog.getByRole('button', { name: '确认应用通过项', exact: true }).click();
  await expect(page.getByText('已应用通过项：2 组、影响 3 条码').first()).toBeVisible();
  const revisionAfterApply = Number(
    (await catalogDb.get('SELECT candidate_revision FROM catalog_versions WHERE owner_code=? ORDER BY version_id DESC LIMIT 1', [
      CATALOG_OWNER_CODE,
    ]))?.candidate_revision,
  );
  expect(revisionAfterApply).toBe(1);
  // 候选修订变化：需重新预览检查后应用（同快照/键定义/模板版本下模板与错误补丁仍可复用）。
  await expect(page.getByText(/候选修订已变化，请重新预览检查后再应用/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '应用通过项', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: /重新预览检查/ }).click();
  await expect(page.getByText('上下文已核对', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '应用通过项', exact: true })).toBeEnabled();
  await catalogShot(page, 'p24-template');

  // 参考发布允许未映射，但确认须明示“未映射条码只能查资料，不能作为有效商品扫码项”。
  await openCatalogSection(page, 'publish');
  await expect(page.getByTestId('candidate-mapping-counts')).toContainText('已映射商品 3 条');
  await expect(page.getByTestId('candidate-mapping-counts')).toContainText('未映射商品 1 条');
  await expect(page.getByText(/发布资格（服务端检查） · 参考资料目录：可发布/)).toBeVisible();
  await page.getByRole('radio', { name: '商品扫码可用', exact: true }).check();
  await expect(page.getByText(/发布资格（服务端检查） · 商品扫码可用：暂不可发布/)).toBeVisible();
  await page.getByRole('radio', { name: '参考资料目录', exact: true }).check();
  await page.getByRole('button', { name: '发布整版', exact: true }).click();
  const confirm = page.getByRole('dialog').filter({ hasText: '原版：' });
  await expect(confirm).toContainText('发布态：参考资料目录');
  await expect(confirm).toContainText('未映射条码：1 条');
  await expect(confirm).toContainText('未映射条码只能查资料，不能作为有效商品扫码项');
  await confirm.getByRole('button', { name: '确认发布整版', exact: true }).click();
  await expect(page.getByText('发布成功：v1（参考资料目录）', { exact: true }).first()).toBeVisible();
  await closeCatalogManage(page);

  // 未映射查码：仅资料，不能作为有效扫码项，不展示商品/可扫码标签。
  const lookup = page.getByTestId('catalog-barcode-lookup');
  await page.getByLabel('扫码或输入条码', { exact: true }).fill(barcodeMissing);
  await page.getByLabel('扫码或输入条码', { exact: true }).press('Enter');
  await expect(lookup).toContainText('未映射商品（仅资料，不能作为有效扫码项）');
  await expect(lookup).toContainText('不能作为有效扫码项');
  await expect(lookup).toContainText('参考资料：该条码在当前目录可用，但未映射商品，仅资料，不能作为有效扫码项。');
  await expect(lookup).not.toContainText('可作为有效扫码项');
  await expect(lookup).toContainText('参考资料');
  // 已映射查码：可作有效扫码项，并显示完整目标商品。
  await page.getByLabel('扫码或输入条码', { exact: true }).fill(barcodeA);
  await page.getByLabel('扫码或输入条码', { exact: true }).press('Enter');
  await expect(lookup).toContainText('可作为有效扫码项');
  await expect(lookup).toContainText(nameA);
  await catalogShot(page, 'p24-unmapped-lookup');
  expect(await stockFingerprint(page, catalogDb)).toEqual(before);
});
