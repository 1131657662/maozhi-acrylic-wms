import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import ExcelJS from 'exceljs';
import {
  test,
  expect,
  loginCatalog,
  uploadCatalogFile,
  publishFile,
  openCatalogSection,
  closeCatalogManage,
  catalogPost,
  catalogShot,
  CATALOG_OWNER_CODE,
} from './catalog-helpers';
import type { Database } from '../../apps/api/src/db/mysql';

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
/** F-05/F-02 夹具：按指定系统商品编码建档（用于验证非内部 UUID 业务编码 003 的展示/映射）。 */
async function insertProduct(db: Database, code: string, name: string, model = '1.5D') {
  const id = randomUUID();
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
     VALUES(?,?,?,?,?,NULL,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
    [code, id, CATALOG_OWNER_CODE, name, model],
  );
  return { id, code, name, model };
}
async function createCsvRule(
  page: Parameters<typeof loginCatalog>[0],
  fields: string[],
  note: string,
): Promise<{ ruleId: string; ruleVersion: number }> {
  const response = await catalogPost(page, '/catalog/import-rules', {
    ownerCode: CATALOG_OWNER_CODE,
    format: 'csv_v1',
    fileOptions: { sheetName: null, hasHeader: true, headerRow: 1, encoding: 'utf-8', delimiter: ',' },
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
    },
    weightUnit: 'kg',
    normalization: { descriptionWhitespace: 'preserve' },
    sourceKey: { keyVersion: 1, fields },
    note,
  });
  expect(response.status(), await response.text()).toBe(200);
  return ((await response.json()).data.rule as { ruleId: string; ruleVersion: number });
}
async function uploadCsv(
  page: Parameters<typeof loginCatalog>[0],
  ruleId: string,
  csv: string,
  fileName: string,
): Promise<{ version: { versionId: number; [key: string]: unknown } }> {
  const response = await page.request.post(
    `/api/v1/catalog/uploads?ownerCode=${CATALOG_OWNER_CODE}&fileName=${encodeURIComponent(fileName)}&ruleId=${ruleId}&importScope=full`,
    {
      headers: { Origin: ORIGIN, 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/octet-stream' },
      data: Buffer.from(csv),
    },
  );
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).data as { version: { versionId: number; [key: string]: unknown } };
}
async function candidateDetail(page: Parameters<typeof loginCatalog>[0], versionId: number) {
  const response = await page.request.get(`/api/v1/catalog/candidates/${versionId}`);
  expect(response.status()).toBe(200);
  return (await response.json()).data as {
    headRevision: number;
    candidateRevision: number;
    version: { contentSha256: string; versionId: number };
  };
}
async function publishReference(page: Parameters<typeof loginCatalog>[0], versionId: number, expectedRevision: number) {
  return publishCandidate(page, versionId, 'reference', expectedRevision);
}
async function publishCandidate(
  page: Parameters<typeof loginCatalog>[0],
  versionId: number,
  publishKind: 'reference' | 'scan_ready',
  expectedRevision: number,
) {
  const detail = await candidateDetail(page, versionId);
  const response = await catalogPost(page, `/catalog/versions/${versionId}/publish`, {
    baseRevision: detail.headRevision,
    contentSha256: detail.version.contentSha256,
    publishKind,
    expectedRevision,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).data as { activeVersion: number };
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
  // F-10：发布成功后上传结果标签随服务端状态同步，不再显示旧“待发布”。
  await openCatalogSection(page, 'import');
  const uploadSection = page.getByTestId('catalog-section-upload');
  // 发布成功后旧上传结果被清理（或同步为“已发布当前版本”），不得残留“待发布”标签。
  await expect(uploadSection.getByText(/待发布/)).toHaveCount(0);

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
  await expect(lookup).toContainText('已查到条码，但还没对应商品。只能查看资料，不能计入装车清单。');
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

test('P24 F-02/F-01 目标展示系统商品编码 003（非内部 UUID），面板/查码不泄露内部 ID', async ({ page, catalogDb }) => {
  await loginCatalog(page);
  const suffix = randomUUID().slice(0, 6);
  const name = `P24编码商品003-${suffix}`;
  const product = await insertProduct(catalogDb, '003', name, '1.5D');
  const barcode = `003-${suffix}-1`;
  await createRule(page, { sheetName: '目录', columns: {}, fields: ['productCode'] });
  await openCatalogSection(page, 'import');
  await page.getByTestId('catalog-section-upload').getByRole('radio', { name: '完整目录' }).check();
  await uploadCatalogFile(page, {
    name: 'p24-003.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await workbookBuffer([['描述003', '品名003', barcode, 300.5, '003']]),
  });
  await expect(page).toHaveURL(/section=publish/);
  await openCatalogSection(page, 'groups');
  const groupsTable = page.getByTestId('catalog-groups-table');
  await expect(groupsTable).toContainText('商品编码 003');
  const row = groupsTable.locator('tr.ant-table-row').filter({ hasText: '描述003' });
  await row.getByRole('checkbox').check();
  await page.getByRole('button', { name: '批量确认唯一候选', exact: true }).click();
  const uniqueModal = page.getByRole('dialog').filter({ hasText: '首次唯一候选' });
  await expect(uniqueModal).toContainText('商品编码 003');
  await uniqueModal.getByRole('button', { name: '确认对应', exact: true }).click();
  await expect(uniqueModal).toHaveCount(0);
  await expect(page.getByTestId('catalog-group-counts')).toContainText('已确认映射 1 组');
  // F-01：内部 UUID 不进入面板展示。
  await expect(page.getByTestId('catalog-manage-panel')).not.toContainText(product.id);
  await openCatalogSection(page, 'publish');
  await page.getByRole('radio', { name: '商品扫码可用', exact: true }).check();
  await publishFile(page);
  await expect(page.getByText('发布成功：v1（商品扫码可用）', { exact: true }).first()).toBeVisible();
  await closeCatalogManage(page);
  const lookup = page.getByTestId('catalog-barcode-lookup');
  await page.getByLabel('扫码或输入条码', { exact: true }).fill(barcode);
  await page.getByLabel('扫码或输入条码', { exact: true }).press('Enter');
  await expect(lookup).toContainText('可作为有效扫码项');
  await expect(lookup).toContainText(name);
  await expect(lookup).toContainText('商品编码 003');
  await expect(lookup).not.toContainText(product.id);
  // F-03/F-01：目录导出含商品编码列且输出业务编码 003，不泄露内部 UUID。
  await page.getByLabel('搜索条码或规格').fill(barcode);
  await page.getByLabel('搜索条码或规格').press('Enter');
  const directory = page.getByTestId('catalog-directory-search');
  await expect(directory.getByRole('table').getByText(barcode)).toBeVisible();
  const pendingDownload = page.waitForEvent('download');
  await directory.getByRole('button', { name: '导出当前视图' }).click();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile((await (await pendingDownload).path())!);
  const sheet = workbook.getWorksheet('导出记录')!;
  expect(sheet.getRow(1).values.slice(1)).toEqual(['条码', '规格', '商品编码', '单件重量（千克）', '版本']);
  expect(sheet.getRow(2).getCell(3).value).toBe('003');
  expect(JSON.stringify(sheet.getSheetValues())).not.toContain(product.id);
});

test('P24 F-04 stale：目录基准变化后候选过期只读、发布禁用；重建候选恢复并发布', async ({ page, catalogDb }) => {
  await loginCatalog(page);
  const suffix = randomUUID().slice(0, 6);
  await createRule(page, { sheetName: '目录', columns: {}, fields: ['productCode'] });
  await openCatalogSection(page, 'import');
  await page.getByTestId('catalog-section-upload').getByRole('radio', { name: '完整目录' }).check();
  await uploadCatalogFile(page, {
    name: 'p24-stale-a.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await workbookBuffer([['描述A', '品名A', `STALE-A-${suffix}`, 300.5, `NONE-A-${suffix}`]]),
  });
  await expect(page).toHaveURL(/section=publish/);
  const versionA = Number(
    (
      await catalogDb.get(
        'SELECT version_id FROM catalog_versions WHERE owner_code=? ORDER BY version_id DESC LIMIT 1',
        [CATALOG_OWNER_CODE],
      )
    )?.version_id,
  );
  await expect(page.getByTestId('catalog-candidate')).toContainText('v1 待发布');
  // 上传并发布新候选，旧候选基准变为非当前 head → stale。
  await uploadCatalogFile(page, {
    name: 'p24-stale-b.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await workbookBuffer([['描述B', '品名B', `STALE-B-${suffix}`, 300.5, `NONE-B-${suffix}`]]),
  });
  await expect(page).toHaveURL(/section=publish/);
  await publishFile(page);
  await expect(page.getByText('发布成功：v2（参考资料目录）', { exact: true }).first()).toBeVisible();
  // 恢复旧候选：显示过期提示，只读且不能发布；管理员重建候选后恢复可发布。
  await openCatalogSection(page, 'recovery');
  const recoveryItem = page.getByTestId(`catalog-recovery-item-${versionA}`);
  await expect(recoveryItem).toBeVisible();
  await recoveryItem.getByRole('button', { name: '继续核对 v1', exact: true }).click();
  const staleNotice = page.getByTestId('catalog-stale-notice');
  await expect(staleNotice).toBeVisible();
  await expect(staleNotice).toContainText('候选已过期');
  await expect(page.getByTestId('catalog-candidate')).toContainText('已过期');
  await expect(page.getByRole('button', { name: '发布整版', exact: true })).toBeDisabled();
  await catalogShot(page, 'p24-stale');
  await page.getByRole('button', { name: '重建候选', exact: true }).click();
  // O4b/A26：stale 候选重建由 useLockedConfirm Modal 改为锚定 Popconfirm（非 dialog 角色）。
  const rebuildPop = page.locator('.ant-popconfirm:visible').filter({ hasText: '确认重建候选' });
  await expect(rebuildPop).toBeVisible();
  await expect(rebuildPop).toContainText('旧版本与放弃记录保留');
  const rebuildResponsePromise = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes('/rebuild'),
  );
  await rebuildPop.getByRole('button', { name: '确认重建候选', exact: true }).click();
  const rebuildResponse = await rebuildResponsePromise;
  expect(rebuildResponse.status()).toBe(200);
  const rebuildBody = (await rebuildResponse.json()).data as {
    duplicate: boolean;
    version: { versionId: number; status: string } | null;
  };
  // F-04 回归：stale 候选重建必须生成基于当前 head 的新候选，不能命中自身 duplicate。
  expect(rebuildBody.duplicate).toBe(false);
  expect(rebuildBody.version?.versionId).toBeGreaterThan(0);
  expect(rebuildBody.version?.versionId).not.toBe(versionA);
  expect(rebuildBody.version?.status).not.toBe('published');
  const rebuiltRow = await catalogDb.get('SELECT workflow_stage,base_version_id FROM catalog_versions WHERE version_id=?', [
    rebuildBody.version!.versionId,
  ]);
  expect(String(rebuiltRow?.workflow_stage)).not.toBe('stale');
  await expect(staleNotice).toHaveCount(0);
  await expect(page.getByTestId('catalog-candidate')).toBeVisible();
  const publish = page.getByRole('button', { name: '发布整版', exact: true });
  await expect(publish).toBeEnabled();
  await publish.click();
  const confirm = page.getByRole('dialog').filter({ hasText: '原版：' });
  await confirm.getByRole('button', { name: '确认发布整版', exact: true }).click();
  await expect(page.getByText(/发布成功：/).first()).toBeVisible();
});

test('P24 F-05 规则来源键变化：只读预演安全/冲突、默认不迁移、确认后仅迁移安全组，冲突不迁移', async ({ page, catalogDb }) => {
  await loginCatalog(page);
  const suffix = randomUUID().slice(0, 6);
  const p1 = await insertProduct(catalogDb, `F05-A-${suffix}`, `F05商品A-${suffix}`);
  const p3 = await insertProduct(catalogDb, `F05-C-${suffix}`, `F05商品C-${suffix}`);
  const p4 = await insertProduct(catalogDb, `F05-D-${suffix}`, `F05商品D-${suffix}`);
  const r1 = await createCsvRule(page, ['description', 'productName'], 'P24 F-05 旧规则');
  const activate1 = await catalogPost(page, `/catalog/import-rules/${r1.ruleId}/activate`, { expectedRevision: 0 });
  expect(activate1.status(), await activate1.text()).toBe(200);
  const csv = [
    '描述,品名,条码,重量,商品编码',
    `D1,N1,F05-${suffix}-1,300.5,${p1.code}`,
    `D1,N2,F05-${suffix}-2,300.5,${suffix}-NONE`,
    `D2,N3,F05-${suffix}-3,300.5,${p3.code}`,
    `D2,N4,F05-${suffix}-4,300.5,${p3.code}`,
  ].join('\n');
  const uploaded = await uploadCsv(page, r1.ruleId, csv, 'f05-old.csv');
  const versionId = uploaded.version.versionId;
  const groupsResponse = await page.request.get(`/api/v1/catalog/candidates/${versionId}/groups`);
  expect(groupsResponse.status()).toBe(200);
  const groups = ((await groupsResponse.json()).data.items ?? []) as Array<{
    sourceKeySha256: string;
    sourceFields: Array<{ fieldKey: string; value: string | null }>;
  }>;
  const field = (group: (typeof groups)[number], key: string) =>
    group.sourceFields.find((item) => item.fieldKey === key)?.value ?? null;
  const groupOf = (desc: string, name: string) =>
    groups.find((group) => field(group, 'description') === desc && field(group, 'productName') === name);
  const mappingItems = [
    { sourceKeySha256: groupOf('D1', 'N1')!.sourceKeySha256, productId: p1.id },
    { sourceKeySha256: groupOf('D2', 'N3')!.sourceKeySha256, productId: p3.id },
    { sourceKeySha256: groupOf('D2', 'N4')!.sourceKeySha256, productId: p4.id },
  ];
  const mapped = await catalogPost(page, `/catalog/candidates/${versionId}/mappings`, {
    expectedRevision: 0,
    items: mappingItems,
  });
  expect(mapped.status(), await mapped.text()).toBe(200);
  await publishReference(page, versionId, 1);
  expect(
    Number(
      (await catalogDb.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [CATALOG_OWNER_CODE]))
        ?.n,
    ),
  ).toBe(3);

  // 新规则只改来源键定义（描述+商品编码）；不启用，仅作为草稿在 UI 预演并确认迁移。
  const r2 = await createCsvRule(page, ['description', 'productCode'], 'P24 F-05 新规则');
  expect(r2.ruleVersion).toBe(2);
  await openCatalogSection(page, 'import');
  await page.getByTestId(`catalog-rule-activate-${r2.ruleVersion}`).click();
  const dialog = page.getByTestId('catalog-rule-activate-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('catalog-rule-key-impact')).toBeVisible();
  const counts = dialog.getByTestId('catalog-key-impact-counts');
  await expect(counts).toContainText('可安全迁移 1 组 / 1 条码');
  await expect(counts).toContainText('冲突 1 组 / 2 条码（不自动迁移）');
  await expect(dialog.getByTestId('catalog-key-impact-conflicts')).toBeVisible();
  await expect(dialog.getByTestId('catalog-key-migration-notice')).toContainText('来源键定义已变化');
  const migrationCheckbox = dialog.getByRole('checkbox');
  await expect(migrationCheckbox).not.toBeChecked();
  await expect(dialog).toContainText('确认迁移无冲突旧映射到新来源键（不自动套用冲突组）');
  await migrationCheckbox.check();
  await expect(migrationCheckbox).toBeChecked();
  // 确认按钮位于 Modal 底部（content 的 data-testid 之外）。
  await page.getByRole('button', { name: '确认启用规则', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const outcome = page.getByTestId('catalog-rule-activation-result');
  await expect(outcome).toBeVisible();
  await expect(outcome).toContainText('已迁移无冲突旧映射：1 组 / 1 条码');
  await expect(outcome).toContainText('冲突未迁移 1 组 / 2 条码');
  // 旧键保留 + 只新增 1 条安全迁移新键；冲突旧映射不得迁移。
  expect(
    Number(
      (await catalogDb.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [CATALOG_OWNER_CODE]))
        ?.n,
    ),
  ).toBe(4);
  expect(
    Number(
      (
        await catalogDb.get(
          "SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=? AND mapping_source='key_migration'",
          [CATALOG_OWNER_CODE],
        )
      )?.n,
    ),
  ).toBe(1);
  await catalogShot(page, 'p24-key-migration');
});

test('R04 模板校验结果绑定当前文件：在途换/删文件旧结果失效，乱序不覆盖，应用前复检', async ({ page, catalogDb }) => {
  test.setTimeout(240000);
  await loginCatalog(page);
  const suffix = randomUUID().slice(0, 6);
  const nameA = `R04模板商品A-${suffix}`;
  const nameB = `R04模板商品B-${suffix}`;
  const extA = `R04-A-${suffix}`;
  const extB = `R04-B-${suffix}`;
  await createProduct(page, nameA, '1.5D', extA);
  await createProduct(page, nameB, '2.2D', extB);
  await createRule(page, { sheetName: '目录', columns: {}, fields: ['productCode'] });
  const barcodeA = `005${suffix}1`;
  const barcodeB = `005${suffix}2`;
  await openCatalogSection(page, 'import');
  await page.getByTestId('catalog-section-upload').getByRole('radio', { name: '完整目录' }).check();
  await uploadCatalogFile(page, {
    name: 'r04-template.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await workbookBuffer([
      ['描述A', '品名A', barcodeA, 300.5, extA],
      ['描述B', '品名B', barcodeB, 60.5, extB],
    ]),
  });
  await expect(page).toHaveURL(/section=publish/);
  const versionId = Number(
    (
      await catalogDb.get('SELECT version_id FROM catalog_versions WHERE owner_code=? ORDER BY version_id DESC LIMIT 1', [
        CATALOG_OWNER_CODE,
      ])
    )?.version_id,
  );
  expect(versionId).toBeGreaterThan(0);
  const revisionNow = async () =>
    Number((await catalogDb.get('SELECT candidate_revision FROM catalog_versions WHERE version_id=?', [versionId]))?.candidate_revision);
  expect(await revisionNow()).toBe(0);

  // 下载全部待处理模板（XLSX），据此准备两份合法文件：
  // A：两行都填对应外部编码（2 组通过）；B：只填 A 行、B 行留空（1 组通过 / 1 组错误）。
  await openCatalogSection(page, 'groups');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: /下载全部待处理模板/ }).click();
  const templatePath = await (await downloading).path();
  expect(templatePath).toBeTruthy();
  const wbA = new ExcelJS.Workbook();
  await wbA.xlsx.readFile(templatePath!);
  const wbB = new ExcelJS.Workbook();
  await wbB.xlsx.readFile(templatePath!);
  const sheetA = wbA.worksheets[0]!;
  const sheetB = wbB.worksheets[0]!;
  const headers = sheetA.getRow(1).values as unknown[];
  const sourceIndex = headers.indexOf('来源编码');
  const targetIndex = headers.indexOf('商品外部编码');
  expect(sourceIndex).toBeGreaterThan(0);
  expect(targetIndex).toBeGreaterThan(0);
  for (let row = 2; row <= sheetA.rowCount; row += 1) {
    const sourceCode = String(sheetA.getRow(row).getCell(sourceIndex).value ?? '');
    if (sourceCode === extA) {
      sheetA.getRow(row).getCell(targetIndex).value = extA;
      sheetB.getRow(row).getCell(targetIndex).value = extA;
    }
    if (sourceCode === extB) sheetA.getRow(row).getCell(targetIndex).value = extB;
  }
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const bufferA = Buffer.from(await wbA.xlsx.writeBuffer());
  const bufferB = Buffer.from(await wbB.xlsx.writeBuffer());

  await openCatalogSection(page, 'template');
  await expect(page.getByTestId('catalog-template-context')).toBeVisible();
  const section = page.getByTestId('catalog-section-template');
  const input = section.locator('input[type=file]');
  const summary = page.getByTestId('catalog-template-summary');
  const invalidatedNotice = page.getByTestId('catalog-template-invalidated');
  const validateRequests: string[] = [];
  let holdA: Promise<void> | null = null;
  let applyRequests = 0;
  await page.route(/\/api\/v1\/catalog\/candidates\/\d+\/templates\/[^/]+\/validate(\?|$)/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const fileName = new URL(route.request().url()).searchParams.get('fileName') ?? '';
    validateRequests.push(fileName);
    if (fileName === 'R04-A-filled.xlsx' && holdA) {
      // 服务器已返回 A 的校验结果，但响应暂不交付页面（模拟慢请求/迟到响应）。
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      const wait = holdA;
      holdA = null;
      await wait;
      return route.fulfill({ response });
    }
    return route.continue();
  });
  await page.route(/\/api\/v1\/catalog\/candidates\/\d+\/templates\/[^/]+\/apply(\?|$)/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    applyRequests += 1;
    return route.continue();
  });

  // ── 场景 1：A 校验在途 → 换 B → B 快速校验完成（乱序：A 后返回） ──
  const releaseA = Promise.withResolvers<void>();
  holdA = releaseA.promise;
  await input.setInputFiles({ name: 'R04-A-filled.xlsx', mimeType: mime, buffer: bufferA });
  await page.getByRole('button', { name: '预览检查', exact: true }).click();
  await expect.poll(() => validateRequests.length).toBe(1);
  await expect(summary).toHaveCount(0);
  await input.setInputFiles({ name: 'R04-B-filled.xlsx', mimeType: mime, buffer: bufferB });
  await page.getByRole('button', { name: '预览检查', exact: true }).click();
  await expect(summary).toContainText('通过：1 组 / 1 条码');
  await expect(summary).toContainText('错误：1 组 / 1 条码');
  const aDelivered = page.waitForResponse(
    (response) => response.url().includes('fileName=R04-A-filled.xlsx') && response.request().method() === 'POST',
  );
  releaseA.resolve();
  await aDelivered;
  // A 的迟到响应不得把摘要覆盖为 A 的 2 组通过；页面仍是 B 的结果（应用后应为 1 组）。
  await expect(summary).toContainText('通过：1 组 / 1 条码');
  await expect(summary).not.toContainText('通过：2 组');
  expect(validateRequests.slice(0, 2)).toEqual(['R04-A-filled.xlsx', 'R04-B-filled.xlsx']);
  await expect(page.getByRole('button', { name: '应用通过项', exact: true })).toBeEnabled();

  // ── 场景 2：应用确认弹窗打开后换文件 → 点击确认不发 apply、候选修订不变 ──
  await page.getByRole('button', { name: '应用通过项', exact: true }).click();
  const applyDialog = page.getByRole('dialog').filter({ hasText: '确认应用通过项到当前候选？' });
  await expect(applyDialog).toBeVisible();
  await input.setInputFiles({ name: 'R04-A-filled.xlsx', mimeType: mime, buffer: bufferA });
  await expect(invalidatedNotice).toBeVisible();
  await expect(summary).toHaveCount(0);
  await applyDialog.getByRole('button', { name: '确认应用通过项', exact: true }).click();
  await expect(applyDialog).toHaveCount(0);
  await expect(page.getByText('文件或模板已更换，请重新预览检查后再应用。').first()).toBeVisible();
  expect(applyRequests).toBe(0);
  expect(await revisionNow()).toBe(0);

  // ── 场景 3：重新选当前文件 A 并校验（2 组通过）→ 正常应用成功（验证正常路径未回退） ──
  await page.getByRole('button', { name: '预览检查', exact: true }).click();
  await expect(summary).toContainText('通过：2 组 / 2 条码');
  await expect(summary).toContainText('错误：0 组 / 0 条码');
  await page.getByRole('button', { name: '应用通过项', exact: true }).click();
  const applyDialog2 = page.getByRole('dialog').filter({ hasText: '确认应用通过项到当前候选？' });
  await expect(applyDialog2).toBeVisible();
  await applyDialog2.getByRole('button', { name: '确认应用通过项', exact: true }).click();
  await expect(page.getByText('已应用通过项：2 组、影响 2 条码').first()).toBeVisible();
  expect(applyRequests).toBe(1);
  expect(await revisionNow()).toBe(1);

  // ── 场景 4：A 校验在途 → 移除文件 → 迟到 A 响应不复活；不可应用 ──
  const releaseA2 = Promise.withResolvers<void>();
  holdA = releaseA2.promise;
  const beforeRemoval = validateRequests.length;
  await page.getByRole('button', { name: '预览检查', exact: true }).click();
  await expect.poll(() => validateRequests.length).toBe(beforeRemoval + 1);
  expect(validateRequests[beforeRemoval]).toBe('R04-A-filled.xlsx');
  await section.locator('.ant-upload-list-item-action').first().click();
  await expect(invalidatedNotice).toBeVisible();
  await expect(summary).toHaveCount(0);
  const a2Delivered = page.waitForResponse(
    (response) => response.url().includes('fileName=R04-A-filled.xlsx') && response.request().method() === 'POST',
  );
  releaseA2.resolve();
  await a2Delivered;
  await expect(summary).toHaveCount(0);
  // 旧结果不再绑定当前文件：摘要与“应用通过项”入口都不得出现/生效。
  await expect(page.getByRole('button', { name: '应用通过项', exact: true })).toHaveCount(0);
  expect(applyRequests).toBe(1);
  expect(await revisionNow()).toBe(1);
  await catalogShot(page, 'r04-template-validation-binding');
});
