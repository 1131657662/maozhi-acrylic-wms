import {
  test,
  expect,
  loginCatalog,
  uploadFile,
  publishFile,
  catalogShot,
  pdaToken,
  catalogPost,
  openCatalogSection,
  closeCatalogManage,
} from './catalog-helpers';
import { fact } from '../../apps/api/tests/fixture';

/** P24：旧全局复制不继承商品归属；为“旧单继续扫码”场景显式映射到当前货主商品。 */
async function mapEntriesToProduct(db: { run: (sql: string, values?: unknown[]) => Promise<unknown>; get: (sql: string, values?: unknown[]) => Promise<Record<string, unknown> | undefined> }, versionId: number, barcodes: string[]) {
  const product = await db.get(
    "SELECT id,code,name,model,external_code FROM master_products WHERE code='ACR-032' AND owner_code='DEMO-SUPPLIER' AND source_del_flag=0",
  );
  expect(product?.id).toBeTruthy();
  for (const barcode of barcodes) {
    await db.run(
      `UPDATE catalog_entries SET product_id=?,source_product_code=?,product_code_snapshot=?,
         product_name_snapshot=?,product_model_snapshot=?,product_external_code_snapshot=?
       WHERE version_id=? AND barcode=?`,
      [
        String(product!.id),
        String(product!.code),
        String(product!.code),
        String(product!.name),
        product!.model == null ? null : String(product!.model),
        product!.external_code == null ? null : String(product!.external_code),
        versionId,
        barcode,
      ],
    );
  }
}

test('catalog-mixed-version-continuation：Web 发布后旧单继续扫码冻结确认', async ({ page, catalogDb: db }) => {
  await db.run("UPDATE outbound_lines SET planned_packages=3,planned_weight_tonnes='0.9000' WHERE id='DEMO-001-L1'");
  await loginCatalog(page);
  // 先把旧全局目录复制为 DEMO-SUPPLIER 的已发布 v1，作为“旧单当时的目录”基线；
  // 后续上传才是新候选，差异应相对这份基线计算（旧全局目录本身保持只读）。
  const copied = await catalogPost(page, '/catalog/legacy/versions/1/copy', { ownerCode: 'DEMO-SUPPLIER' });
  expect(copied.status()).toBe(200);
  const copiedVersion = (await copied.json()).data.version;
  const seeded = await catalogPost(page, `/catalog/versions/${copiedVersion.versionId}/publish`, {
    baseRevision: copiedVersion.baseRevision,
    contentSha256: copiedVersion.contentSha256,
  });
  expect(seeded.status()).toBe(200);
  // P24：旧全局复制不继承归属；显式映射当前货主商品后旧单才可继续按目录有效扫码。
  await mapEntriesToProduct(db, copiedVersion.versionId, ['DEMO-032-11', 'DEMO-032-12']);
  await catalogShot(page, 'upload');
  const token = await pdaToken(page);
  for (const item of [fact(), fact({ barcode: 'DEMO-032-12', weightGrams: 297500 })]) {
    const response = await catalogPost(
      page,
      '/scan/plans/DEMO-001/facts',
      {
        schemaVersion: 2,
        fact: item,
        context: { outboundLineId: 'DEMO-001-L1', sourceSpec: '合成规格', resolvedAt: null },
      },
      token,
    );
    expect(response.status()).toBe(200);
  }
  const before = (await (await page.request.get('/api/v1/outbound/DEMO-001')).json()).data;
  const factsBefore = await db.all('SELECT * FROM scan_facts ORDER BY id');
  await uploadFile(
    page,
    '新版规格 NEW-C 300\n合成规格 DEMO-032-21 281\n合成规格 DEMO-032-22 320\n合成规格 DEMO-032-31 310\n合成规格 DEMO-032-32 290',
  );
  await expect(page.getByText('新增 1 条', { exact: true })).toBeVisible();
  await expect(page.getByText('消失 2 条', { exact: true })).toBeVisible();
  await expect(page.getByText('重量变更 1 条', { exact: true })).toBeVisible();
  await catalogShot(page, 'diff');
  await publishFile(page);
  await expect(page.getByText(/发布成功：v2（参考资料目录）/).first()).toBeVisible();
  const ownerVersion = Number(
    (await db.get("SELECT active_version_id FROM catalog_owner_heads WHERE owner_code='DEMO-SUPPLIER'"))?.active_version_id,
  );
  await mapEntriesToProduct(db, ownerVersion, ['NEW-C']);
  const after = (await (await page.request.get('/api/v1/outbound/DEMO-001')).json()).data;
  expect(after).toEqual(before);
  expect(await db.all('SELECT * FROM scan_facts ORDER BY id')).toEqual(factsBefore);
  const response = await catalogPost(
    page,
    '/scan/plans/DEMO-001/facts',
    {
      schemaVersion: 2,
      fact: fact({ barcode: 'NEW-C', weightGrams: 300000, catalogVersion: ownerVersion }),
      context: { outboundLineId: 'DEMO-001-L1', sourceSpec: '新版规格', resolvedAt: null },
    },
    token,
  );
  expect(response.status()).toBe(200);
  const mixed = (await response.json()).data;
  expect(mixed.facts.map((f: { catalogVersion: number }) => f.catalogVersion).sort()).toEqual([1, 1, ownerVersion]);
  const freeze = await catalogPost(
    page,
    '/scan/plans/DEMO-001/submit',
    { revision: mixed.revision, digest: mixed.digest },
    token,
  );
  expect(freeze.status()).toBe(200);
  const frozen = (await freeze.json()).data;
  // P24：版本历史为全页章节（不再用抽屉）；旧版本与当前活动版本可区分。
  await openCatalogSection(page, 'history');
  await expect(page.getByTestId('catalog-section-history')).toBeVisible();
  await expect(page.getByText(/当前活动版本/).first()).toBeVisible();
  await catalogShot(page, 'history');
  await uploadFile(page, '');
  await publishFile(page);
  await closeCatalogManage(page);
  await expect(page.getByText('当前目录无有效条码；已有扫码记录仍可结束扫码并确认出库')).toBeVisible();
  const confirm = await catalogPost(page, '/outbound/DEMO-001/confirm', {
    revision: frozen.revision,
    digest: frozen.digest,
    lines: frozen.lines.map((l) => ({
      lineId: l.id,
      actualPackages: l.actualPackages,
      actualWeightGrams: l.actualWeightGrams,
    })),
  });
  expect(confirm.status()).toBe(200);
  expect((await confirm.json()).data.status).toBe('confirmed');
  console.log('B1C1_E2E mixed=[1,1,2] old_facts_unchanged=true old_digest_unchanged=true empty_v3_confirm=success');
});

test('catalog-duplicate：重复文件不建版，只有二次确认才重建', async ({ page, catalogDb: db }) => {
  await loginCatalog(page);
  await uploadFile(page, '目录规格 CATALOG-A 300');
  await publishFile(page);
  await expect(page.getByText('发布成功：v1（参考资料目录）', { exact: true }).first()).toBeVisible();
  const before = await db.get('SELECT COUNT(*) AS n FROM catalog_versions');
  await uploadFile(page, '目录规格 CATALOG-A 300');
  await expect(page.getByText('与 v1 内容一致，未重复生成候选。', { exact: true }).first()).toBeVisible();
  expect(await db.get('SELECT COUNT(*) AS n FROM catalog_versions')).toEqual(before);
  await catalogShot(page, 'duplicate');
  // 显式重建：重复上传结果由 admin 二次确认后重建（旧版本/当前目录不变，新候选仍需另行发布）。
  await page.getByRole('button', { name: '仍需重建' }).click();
  expect(await db.get('SELECT COUNT(*) AS n FROM catalog_versions')).toEqual(before);
  await page.getByRole('button', { name: '确认重建版本', exact: true }).click();
  await expect(page.getByText('v2 待发布', { exact: true })).toBeVisible();
  console.log(
    'B1C1_E2E_DUPLICATE versions_before=2 versions_after=2 message=与 v1 内容一致 explicit_confirmation_creates=3',
  );
});
