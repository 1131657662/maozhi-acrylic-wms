import { test, expect, loginCatalog, openCatalogSection } from './catalog-helpers';
import { prepareHandoff, handoffPlan } from '../../apps/api/tests/handoff-fixture';
import { startHandoff } from '../../apps/api/src/features/handoff/start';
import { registerRecords } from '../../apps/api/src/features/handoff/records';
import { hash } from '../../apps/api/src/shared/hash';
import { actor } from '../../apps/api/tests/fixture';
import { recordFact } from '../../apps/api/src/features/scan/service';
import { handoffDetail } from '../../apps/api/src/features/handoff/read';
import { publicationGate } from '../../apps/api/src/features/catalog/gate';
import { seedOwnerCatalogFor } from '../../apps/api/tests/catalog-fixture';
import type { Page } from '@playwright/test';

async function shot(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    if (await page.getByRole('dialog', { name: '设备交接明细 · 扫码记录保留', exact: true }).isVisible())
      await page.getByText('设备交接明细 · 扫码记录保留', { exact: true }).click();
    else await page.getByText('发布前检查 · 设备与待上传记录', { exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `.local/evidence/b1c2-${name}-${width}.png`, fullPage: true });
  }
}
test('catalog-handoff-batch：60条按原单批量交接，门禁展示未收妥与解除条件', async ({ page, catalogDb: db }) => {
  // P24：旧全局目录不参与新作业写路径；为默认货主建立当前目录后，交接夹具会将其条码映射到 TEST-ERP。
  await seedOwnerCatalogFor(db, 'DEMO-SUPPLIER');
  const { header, records, facts } = await prepareHandoff(db);
  await startHandoff(db, header, actor);
  for (let i = 0; i < 60; i += 3)
    await registerRecords(
      db,
      header.id,
      records.slice(i, i + 3).map((r) => ({
        planId: handoffPlan,
        rawPayload: r.payload,
        payloadSha: hash(r.payload),
        localState: r.state as 'pending' | 'failed',
      })),
    );
  await loginCatalog(page);
  await openCatalogSection(page, 'handoff');
  await expect(page.getByText('发布前检查 · 设备与待上传记录', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '确认交接', exact: true })).toBeDisabled();
  await shot(page, 'handoff-blocked');
  await page.getByRole('button', { name: '查看记录', exact: true }).click();
  await expect(page.getByText('已收妥 2/60 · 未收妥 58', { exact: true })).toBeVisible();
  await page.getByLabel('原出库单', { exact: true }).click();
  await page.getByTitle(handoffPlan, { exact: true }).click();
  await page.getByLabel('本单商品行', { exact: true }).click();
  // P2-1：商品显示顺序是「品名 · 历史编码 · 包数」，新商品的内部 UUID 不展示（不能回退成编码在前）。
  await page.getByTitle('隔离验证商品 · TEST-ERP · 61 包', { exact: true }).click();
  await page.getByRole('button', { name: '批量确认本单 58 条', exact: true }).click();
  // R1-10：整套件负载下 bind POST 可达 5.2s，超过 not.toBeVisible 的默认 5s 期望窗口。
  // 先等待 bind 响应与其触发的明细重取（条件/响应等待，不改业务阈值、不 retry），再断言提醒/确认框消失。
  let bindSettled = false;
  const bindResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/api\/v1\/catalog\/handoffs\/[^/]+\/bind$/.test(new URL(response.url()).pathname),
  );
  const bindDetailRefresh = page.waitForResponse(
    (response) =>
      bindSettled &&
      response.request().method() === 'GET' &&
      /\/api\/v1\/catalog\/handoffs\/[^/]+$/.test(new URL(response.url()).pathname),
  );
  await page.getByRole('button', { name: '批量确认原单商品行', exact: true }).click();
  const bindResult = await bindResponse;
  bindSettled = true;
  expect(bindResult.status()).toBe(200);
  await bindDetailRefresh;
  await expect(page.getByText('待确认商品行 58 条：可按单批量处理，无需逐条点击')).not.toBeVisible();
  await expect(page.getByRole('dialog', { name: /^将原单 / })).not.toBeVisible();
  await shot(page, 'handoff-records');
  const detail = await handoffDetail(db, header.id);
  for (const fact of facts)
    await recordFact(db, {
      planId: handoffPlan,
      fact,
      actor,
      context: detail.items.find((r) => r.factId === fact.id)!.context!,
    });
  await page.getByRole('button', { name: '刷新收妥结果', exact: true }).click();
  await expect(page.getByText('已收妥 60/60 · 未收妥 0', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '设备交接明细 · 扫码记录保留', exact: true })).toBeHidden();
  await page.getByRole('button', { name: '刷新交接清单', exact: true }).click();
  await page.getByRole('button', { name: '确认交接', exact: true }).click();
  await page.getByRole('button', { name: '确认交接完成', exact: true }).click();
  await expect(page.getByText('已确认交接', { exact: true })).toBeVisible();
  expect((await publicationGate(db, true)).allowed).toBe(true);
  await shot(page, 'handoff-ready');
  console.log(
    'B1C2_E2E manifest=60 received_before=2 unresolved=58 batch_action=1 received_after=60 gate=allowed widths=1440,1280',
  );
});
