import {
  test,
  expect,
  loginCatalog,
  uploadFile,
  closeCatalogManage,
  openCatalogManage,
  openCatalogSection,
  catalogShot,
} from './catalog-helpers';
import { prepareHandoff } from '../../apps/api/tests/handoff-fixture';
import { startHandoff } from '../../apps/api/src/features/handoff/start';
import { actor } from '../../apps/api/tests/fixture';

test('整版放弃、刷新追溯、同内容重传及显式重建保留证据', async ({ page, catalogDb }) => {
  await loginCatalog(page);
  await uploadFile(page, '放弃验收 ABANDON-E2E 300');
  const card = page.getByTestId('catalog-candidate');
  await expect(card.getByText('v1 待发布')).toBeVisible();
  await expect(
    page.getByTestId('candidate-handoff-evidence').getByText('暂无已登记交接证据，设备情况未知'),
  ).toBeVisible();
  await card.getByRole('button', { name: '放弃整版候选', exact: true }).click();
  await expect(page.getByRole('button', { name: '确认放弃整版', exact: true })).toBeDisabled();
  await page.getByLabel('放弃原因', { exact: true }).fill('合成验收：供应文件待修正');
  await catalogShot(page, 'b6d3b-abandon-confirm');
  await page.getByRole('button', { name: '确认放弃整版', exact: true }).click();
  await expect(card.getByText('v1 已放弃')).toBeVisible();
  // P24 全页放弃告警展示原因/时间；操作人证据在服务端放弃记录与审计中核对（界面不再单独展示）。
  await expect(card.getByText(/放弃原因：合成验收：供应文件待修正/)).toBeVisible();
  expect(
    await catalogDb.get(
      'SELECT actor,reason FROM catalog_candidate_abandons ORDER BY version_id DESC LIMIT 1',
    ),
  ).toMatchObject({ actor: 'owner', reason: '合成验收：供应文件待修正' });
  // 已放弃候选不再提供发布动作（P24 发布态/状态机：abandoned 不可发布）。
  await expect(card.getByRole('button', { name: '发布整版', exact: true })).toHaveCount(0);
  await catalogShot(page, 'b6d3b-abandoned');
  await page.reload();
  await openCatalogSection(page, 'history');
  await page.getByRole('button', { name: '查看 v1 放弃记录' }).click();
  await expect(card.getByText(/放弃原因：合成验收：供应文件待修正/)).toBeVisible();
  await uploadFile(page, '放弃验收 ABANDON-E2E 300');
  await expect(
    page.locator('.ant-message-notice-title').filter({ hasText: '与 v1 内容一致，未重复生成候选。' }).first(),
  ).toBeVisible();
  expect(Number((await catalogDb.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n)).toBe(2);
  await openCatalogSection(page, 'history');
  await page.getByRole('button', { name: '查看 v1 放弃记录' }).click();
  await expect(card.getByText(/已放弃/).first()).toBeVisible();
  await card.getByRole('button', { name: '重建候选', exact: true }).click();
  await page.getByRole('button', { name: '确认重建候选', exact: true }).click();
  await expect(card.getByText('v2 待发布')).toBeVisible();
  await expect(page.getByRole('button', { name: '确认重建候选', exact: true })).toHaveCount(0);
  expect(Number((await catalogDb.get('SELECT COUNT(*) AS n FROM catalog_candidate_abandons'))?.n)).toBe(1);
  await catalogShot(page, 'b6d3-rebuilt');
});

test('候选基准交接摘要只读，放弃后仍保留60条预期与未收齐数', async ({ page, catalogDb }) => {
  await loginCatalog(page);
  // A-01：门禁放行时先形成候选；门禁阻断后上传入口必须禁用，但既有候选仍可放弃。
  await uploadFile(page, '交接验收 EVIDENCE-E2E 300');
  await closeCatalogManage(page);
  const handoff = await prepareHandoff(catalogDb);
  await startHandoff(catalogDb, handoff.header, actor);
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page.getByText('暂不能发布新版本', { exact: true })).toBeVisible();
  // 重新进入管理全页：默认回到「差异与发布」章节（有候选）；检查导入章节上传入口被门禁禁用。
  await openCatalogSection(page, 'publish');
  await expect(page.getByText(/发布检查未通过：/).first()).toBeVisible();
  await openCatalogSection(page, 'import');
  await expect(page.getByTestId('catalog-section-upload').locator('input[type=file]')).toBeDisabled();
  await expect(page.getByRole('button', { name: /选择文件/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: '上传并解析' })).toBeDisabled();
  await openCatalogSection(page, 'publish');
  await expect(page.getByRole('button', { name: '发布整版', exact: true })).toBeDisabled();
  const candidate = page.getByTestId('catalog-candidate');
  await expect(candidate.getByText('v1 待发布')).toBeVisible();
  const evidence = page.getByTestId('candidate-handoff-evidence');
  await expect(evidence.getByText('预期扫码记录数：60 · 已登记：0 · 已收妥：0 · 未收齐：60')).toBeVisible();
  await candidate.getByRole('button', { name: '放弃整版候选' }).click();
  await page.getByLabel('放弃原因', { exact: true }).fill('合成验收：保留交接证据');
  await page.getByRole('button', { name: '确认放弃整版' }).click();
  await expect(candidate.getByText('v1 已放弃')).toBeVisible();
  await expect(evidence.getByText('预期扫码记录数：60 · 已登记：0 · 已收妥：0 · 未收齐：60')).toBeVisible();
  await catalogShot(page, 'b6d3-handoff-evidence');
});
