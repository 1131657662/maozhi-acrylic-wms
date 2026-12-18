import {
  test,
  expect,
  loginCatalog,
  uploadFile,
  publishFile,
  catalogShot,
  openCatalogSection,
  closeCatalogManage,
} from './catalog-helpers';
import type { Page } from '@playwright/test';
import { catalogSnapshot } from '../../apps/api/tests/catalog-fixture';
import type { Database } from '../../apps/api/src/db/mysql';

test('catalog-query-first：首屏扫码查重量，上传发布只在管理目录', async ({ page, catalogDb }) => {
  await loginCatalog(page);
  await expectFirstScreenQuery(page);
  await uploadFile(page, await publishedCatalogText());
  await publishFile(page);
  await closeCatalogManage(page);
  // 候选期间扫码仍用当前已发布版本：同码候选重量 302，查询必须仍返回 v1 的 300。
  await uploadFile(page, 'H815B FIBER TRACE-BARCODE-001 302.0\nNEW FIBER CANDIDATE-BARCODE-004 500.0');
  await closeCatalogManage(page);
  await expectFirstScreenQuery(page);
  await expectLookup(page, catalogDb);
  await expectSearchAndTrace(page);
  await catalogShot(page, 'p11-catalog-query');
});

async function expectFirstScreenQuery(page: Page) {
  const overview = page.getByTestId('catalog-section-overview');
  const query = page.getByTestId('catalog-section-query');
  const lookup = page.getByTestId('catalog-barcode-lookup');
  const search = page.getByTestId('catalog-directory-search');
  for (const section of [overview, query, lookup, search]) await expect(section).toBeVisible();
  // 查询态与管理态分离：上传/发布控件不在首屏，入口只有「管理目录」。
  await expect(page.getByRole('button', { name: '上传并解析' })).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await expect(page.getByText('上传全部条码', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '管理目录', exact: true })).toBeVisible();
  // 首屏顺序：版本摘要 → 扫码查询 → 搜索/规格。
  const tops = await Promise.all(
    [overview, lookup, search].map((section) => section.evaluate((element) => element.getBoundingClientRect().top)),
  );
  expect(tops[0]).toBeLessThan(tops[1]!);
  expect(tops[1]).toBeLessThan(tops[2]!);
  await expect(page.getByText('只用于扫码查重量，不参与库存', { exact: true })).toBeVisible();
}

async function expectLookup(page: Page, catalogDb: Database) {
  const before = await catalogSnapshot(catalogDb);
  const lookup = page.getByTestId('catalog-barcode-lookup');
  const input = page.getByLabel('扫码或输入条码');
  await input.fill('TRACE-BARCODE-001');
  await input.press('Enter');
  // P24 规格变更（§10.2/P24-10/11）：旧“未映射也可作为当前目录有效查码”断言失效；
  // 未映射条码仅资料/参考重量，不能作为有效扫码项。
  await expect(lookup.getByText('未映射商品（仅资料，不能作为有效扫码项）', { exact: true })).toBeVisible();
  await expect(lookup.getByText('不能作为有效扫码项', { exact: true })).toBeVisible();
  await expect(lookup.getByText('TRACE-BARCODE-001', { exact: true })).toBeVisible();
  await expect(lookup.getByText('H815B FIBER', { exact: true })).toBeVisible();
  await expect(lookup.getByText('300.000 千克', { exact: true })).toBeVisible();
  await expect(lookup.getByText('当前版本 v1', { exact: true }).first()).toBeVisible();
  // 只读查询：前后业务表行数与内容不变（不写扫码事实、不扣库存）。
  expect(await catalogSnapshot(catalogDb)).toEqual(before);
  await input.fill('ABSENT-BARCODE-999');
  await input.press('Enter');
  await expect(lookup.getByText('当前目录未找到该条码', { exact: true })).toBeVisible();
  expect(await catalogSnapshot(catalogDb)).toEqual(before);
}

async function expectSearchAndTrace(page: Page) {
  await page.getByLabel('搜索条码或规格').fill('TRACE-BARCODE-001');
  await page.keyboard.press('Enter');
  const search = page.getByTestId('catalog-directory-search');
  await expect(search.getByRole('table').getByText('TRACE-BARCODE-001')).toBeVisible();
  await expect(page.getByText('当前目录 · v1')).toBeVisible();
  await page.getByRole('button', { name: '查看版本轨迹 TRACE-BARCODE-001' }).click();
  await expect(page.getByText('条码版本轨迹 · TRACE-BARCODE-001')).toBeVisible();
  const trace = page.getByRole('dialog');
  await expect(trace.getByText('已发布', { exact: true })).toBeVisible();
  await expect(trace.getByText('待发布', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trace).toBeHidden();
  // 管理目录入口仍可用；上传/发布留在全页的「导入与文件规则」章节内。
  await openCatalogSection(page, 'import');
  await expect(page.getByRole('button', { name: '上传并解析' })).toBeVisible();
  await closeCatalogManage(page);
}

async function publishedCatalogText() {
  const pageRows = Array.from(
    { length: 51 },
    (_, index) => `PAGE SPEC PAGE-${String(index + 1).padStart(3, '0')} 400.0`,
  );
  return [
    'H815B FIBER TRACE-BARCODE-001 300.0',
    'H815B FIBER TRACE-BARCODE-002 301.0',
    'N32 FIBER OTHER-BARCODE-003 350.0',
    ...pageRows,
  ].join('\n');
}
