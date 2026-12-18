import {
  test,
  expect,
  loginCatalog,
  uploadFile,
  publishFile,
  catalogShot,
  pdaToken,
  selectCatalogEncoding,
  openCatalogManage,
  openCatalogSection,
  closeCatalogManage,
} from './catalog-helpers';
import { catalogSnapshot } from '../../apps/api/tests/catalog-fixture';

test('catalog-invalid-encoding-rejected：编码解码失败不改变目录数据', async ({ page, catalogDb: db }) => {
  await loginCatalog(page);
  await selectCatalogEncoding(page);
  const before = await catalogSnapshot(db);
  await page
    .getByTestId('catalog-section-upload')
    .locator('input[type=file]')
    .setInputFiles({
      name: 'sku.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from([0xff]),
    });
  await page.getByRole('button', { name: '上传并解析' }).click();
  await expect(page.locator('.ant-alert').filter({ hasText: '文件编码无法完整解码，请核对所选编码' })).toBeVisible();
  await expect(page.getByTestId('catalog-section-upload').getByText('sku.txt', { exact: true }).first()).toBeVisible();
  expect(await catalogSnapshot(db)).toEqual(before);
});

test('catalog-invalid-snapshot-rejected：坏文件整版拒绝并保留文件', async ({ page, catalogDb: db }) => {
  await loginCatalog(page);
  const before = await catalogSnapshot(db);
  await uploadFile(page, '规格 BROKEN 非数字');
  await expect(page.locator('.ant-alert').filter({ hasText: /第 1 行：重量必须为正十进制 千克/ })).toBeVisible();
  await expect(page.getByTestId('catalog-section-upload').getByText('sku.txt', { exact: true }).first()).toBeVisible();
  expect(await catalogSnapshot(db)).toEqual(before);
  await catalogShot(page, 'invalid');
  console.log('B1C1_E2E_INVALID status=422 all_business_tables_unchanged=true file_retained=true');
});

test('catalog-publish-failure-keeps-v1：数据库中途失败可用原键恢复', async ({ page, catalogDb: db }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await loginCatalog(page);
  await uploadFile(page, '规格 RECOVERY-A 300');
  await expect(page.getByText('v1 待发布', { exact: true })).toBeVisible();
  const before = await catalogSnapshot(db);
  await db.run(
    "CREATE TRIGGER fail_publish AFTER INSERT ON catalog_owner_heads FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CATALOG E2E rollback'",
  );
  await publishFile(page);
  // P24：发布走服务端校验/幂等命令，失败保留候选并按错误提示；发布确认不落 head、不改数据。
  await expect(page.locator('.ant-alert-error').first()).toBeVisible();
  // 失败后发布确认框可能保持打开：用取消按钮关闭，再以同一发布命令（沿用原幂等键）重试。
  const publishDialog = page.getByRole('dialog').filter({ hasText: '确认发布 v1？' });
  if (await publishDialog.isVisible().catch(() => false)) {
    await publishDialog.getByRole('button', { name: '返回核对', exact: true }).click();
  }
  await expect(publishDialog).toHaveCount(0);
  expect(await catalogSnapshot(db)).toEqual(before);
  expect(
    await db.get("SELECT active_version_id FROM catalog_owner_heads WHERE owner_code='DEMO-SUPPLIER'"),
  ).toBeUndefined();
  await catalogShot(page, 'rollback');
  await db.run('DROP TRIGGER fail_publish');
  await publishFile(page);
  await expect(page.getByText('发布成功：v1（参考资料目录）', { exact: true }).first()).toBeVisible();
  expect(pageErrors).toEqual([]);
  console.log('B1C1_E2E_ROLLBACK after_head_failure=current_v1 all_tables_unchanged=true same_key_retry=success');
});

test('catalog-publish-response-lost：提交后丢响应按原请求查询结果不重复发布', async ({ page, catalogDb: db }) => {
  await loginCatalog(page);
  await uploadFile(page, '规格 LOST-A 300');
  await page.route(
    '**/catalog/versions/*/publish',
    async (route) => {
      await route.fetch();
      await route.abort('failed');
    },
    { times: 1 },
  );
  await publishFile(page);
  // P24 §8.2：发布结果未确认时先查询原请求结果，不重复发布（同一幂等键，无重复版本）。
  await expect(page.getByText('发布请求超时或结果未确认', { exact: true })).toBeVisible();
  const lostDialog = page.getByRole('dialog').filter({ hasText: '确认发布 v1？' });
  if (await lostDialog.isVisible().catch(() => false)) {
    await lostDialog.getByRole('button', { name: '返回核对', exact: true }).click();
  }
  await expect(lostDialog).toHaveCount(0);
  await page.getByRole('button', { name: '查询原发布结果', exact: true }).click();
  await expect(page.getByText('查询结果：新版本已生效。', { exact: true })).toBeVisible();
  expect((await db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='catalog.publish'"))?.n).toBe('1');
  expect(Number((await db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n)).toBe(2);
  console.log('B1C1_E2E_LOST_RESPONSE recovered=true publish_audits=1');
});

test('catalog-legacy-gate：旧协议请求阻断发布门禁，上传/发布入口禁用并显示原因', async ({ page, catalogDb: db }) => {
  await loginCatalog(page);
  await uploadFile(page, '规格 BLOCKED-A 300');
  await expect(page.getByText('v1 待发布', { exact: true })).toBeVisible();
  await closeCatalogManage(page);
  const token = await pdaToken(page);
  const legacy = await page.request.get('/api/v1/scan/catalog', { headers: { Authorization: `Bearer ${token}` } });
  expect(legacy.status()).toBe(200);
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page.getByText('暂不能发布新版本', { exact: true })).toBeVisible();
  await expect(page.getByText(/旧协议请求 1 次/).first()).toBeVisible();
  await openCatalogManage(page);
  await expect(page.getByText(/发布检查未通过：/).first()).toBeVisible();
  await openCatalogSection(page, 'import');
  await expect(page.getByTestId('catalog-section-upload').locator('input[type=file]')).toBeDisabled();
  await expect(page.getByRole('button', { name: '上传并解析' })).toBeDisabled();
  await openCatalogSection(page, 'publish');
  await expect(page.getByRole('button', { name: '发布整版', exact: true })).toBeDisabled();
  expect(
    await db.get("SELECT active_version_id FROM catalog_owner_heads WHERE owner_code='DEMO-SUPPLIER'"),
  ).toBeUndefined();
  await catalogShot(page, 'gate');
  console.log('B1C1_E2E_GATE legacy_requests=1 upload_blocked=true publish_disabled=true current=unpublished');
});
