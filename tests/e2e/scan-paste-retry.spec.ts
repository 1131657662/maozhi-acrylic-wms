import { expect } from '@playwright/test';
import { test } from './list-test';
import { post } from './inventory-helpers';

test('F11 二百条粘贴：校验两批、失败只重试该批；计入仍每批 100 条并复用原键', async ({ page }) => {
  test.setTimeout(120000);
  const result = await post(page, '/outbound', {
    warehouseCode: 'DEMO-WH',
    customerCode: 'DEMO-CUST-1',
    vehicleNo: '批量验收',
    lines: [{ productCode: 'ACR-032', plannedPackages: 200, plannedWeightGrams: 60000000 }],
  });
  expect(result.status()).toBe(200);
  const { id } = (await result.json()).data;
  const barcodes = Array.from({ length: 200 }, (_, index) => `PASTE-${String(index).padStart(6, '0')}`);
  const checks: string[] = [];
  await page.route(`**/outbound/${id}/scan-candidates/check`, (route) => {
    const body = route.request().postData() ?? '';
    checks.push(body);
    if (checks.length === 2) return route.fulfill({ status: 413, body: '' });
    const sent: string[] = JSON.parse(body).barcodes;
    return route.fulfill({
      json: {
        code: 'OK',
        message: '成功',
        data: {
          items: sent.map((barcode) => ({
            barcode,
            acceptable: true,
            reasonCode: 'available',
            reason: '有效',
          })),
        },
      },
    });
  });
  const requests: { key: string | undefined; body: string | null }[] = [];
  await page.route(`**/outbound/${id}/scan-records/batch`, async (route) => {
    const req = route.request();
    requests.push({ key: req.headers()['idempotency-key'], body: req.postData() });
    if (requests.length === 2) return route.fulfill({ status: 413, body: '' });
    const items = req
      .postDataJSON()
      .records.map((item: { barcode: string; productCode: string }) => ({ ...item, ok: true, reason: '已计入' }));
    await route.fulfill({ json: { code: 'OK', message: '成功', data: { items } } });
  });
  await page.goto(`/outbound/${id}`);
  await page.getByRole('button', { name: '清点工作台', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: /清点工作台/ });
  await drawer.getByText('批量粘贴', { exact: true }).click();
  await drawer.getByLabel('每行一个条码', { exact: true }).fill(barcodes.join('\n'));
  await drawer.getByRole('button', { name: '检查并加入待录' }).click();
  // R1/F25·F26：413 明确未提交、保留填写内容；服务端与 Web 预检同一句。
  await expect(
    page.getByText('本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。', { exact: true }).first(),
  ).toBeVisible();
  expect(checks).toHaveLength(2);
  expect(checks.map((body) => JSON.parse(body).barcodes.length)).toEqual([100, 100]);
  await expect(drawer.getByRole('button', { name: '仅计入有效 100 条' })).toBeDisabled();
  await drawer.getByRole('button', { name: '检查并加入待录' }).click();
  await expect(drawer.getByRole('button', { name: '仅计入有效 200 条' })).toBeEnabled();
  expect(checks).toHaveLength(3);
  expect(checks[2]).toEqual(checks[1]);
  await drawer.getByRole('button', { name: '仅计入有效 200 条' }).click();
  await expect(
    page.getByText('本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。', { exact: true }).first(),
  ).toBeVisible();
  await expect(drawer.getByText('已计入', { exact: true }).first()).toBeVisible();
  await expect(drawer.getByRole('button', { name: '仅计入有效 100 条' })).toBeEnabled();
  await drawer.getByRole('button', { name: '仅计入有效 100 条' }).click();
  await expect(drawer.getByRole('button', { name: '仅计入有效 0 条' })).toBeDisabled();
  expect(requests).toHaveLength(3);
  const sent = requests.map((request) =>
    JSON.parse(request.body!).records.map((item: { barcode: string }) => item.barcode),
  );
  expect(sent).toEqual([barcodes.slice(0, 100), barcodes.slice(100), barcodes.slice(100)]);
  expect(requests[0]!.key).toBeTruthy();
  expect(requests[1]!.key).toBeTruthy();
  expect(requests[1]!.key).not.toBe(requests[0]!.key);
  expect(requests[2]).toEqual(requests[1]);
});

test('F11 检查失败后锁窗内再次点击「检查并加入待录」不被静默吞', async ({ page }) => {
  test.setTimeout(120000);
  const result = await post(page, '/outbound', {
    warehouseCode: 'DEMO-WH',
    customerCode: 'DEMO-CUST-1',
    vehicleNo: '锁窗回归',
    lines: [{ productCode: 'ACR-032', plannedPackages: 100, plannedWeightGrams: 30000000 }],
  });
  expect(result.status()).toBe(200);
  const { id } = (await result.json()).data;
  const barcodes = Array.from({ length: 100 }, (_, index) => `LOCK-${String(index).padStart(6, '0')}`);
  let checks = 0;
  await page.route(`**/outbound/${id}/scan-candidates/check`, async (route) => {
    checks += 1;
    if (checks === 1) {
      // 动作本身耗时 300ms：旧实现会在动作结束后继续 busy 到第 500ms，
      // 第二次点击（紧接第一次响应）正好落在锁窗内，被 antd loading 静默吞掉。
      await new Promise((resolve) => setTimeout(resolve, 300));
      return route.fulfill({ status: 413, body: '' });
    }
    const sent: string[] = JSON.parse(route.request().postData() ?? '{}').barcodes;
    return route.fulfill({
      json: {
        code: 'OK',
        message: '成功',
        data: {
          items: sent.map((barcode) => ({
            barcode,
            acceptable: true,
            reasonCode: 'available',
            reason: '有效',
          })),
        },
      },
    });
  });
  await page.goto(`/outbound/${id}`);
  await page.getByRole('button', { name: '清点工作台', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: /清点工作台/ });
  await drawer.getByText('批量粘贴', { exact: true }).click();
  await drawer.getByLabel('每行一个条码', { exact: true }).fill(barcodes.join('\n'));
  const inspect = drawer.getByRole('button', { name: '检查并加入待录' });
  const first = page.waitForResponse((response) => response.url().includes('/scan-candidates/check'));
  await inspect.click();
  expect((await first).status()).toBe(413);
  const second = page.waitForResponse((response) => response.url().includes('/scan-candidates/check'));
  await inspect.click();
  expect((await second).status()).toBe(200);
  await expect(drawer.getByRole('button', { name: '仅计入有效 100 条' })).toBeEnabled();
  expect(checks).toBe(2);
});
