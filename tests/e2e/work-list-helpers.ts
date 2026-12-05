import { expect, type Page } from '@playwright/test';
import {
  detailSchema,
  workListSchema,
  workListWriteResultSchema,
  type Detail,
  type WorkList,
  type WorkListItemInput,
  type WorkListSession,
} from '@wms/contracts';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';

/** 作业清单只能落在未发货的 open 计划上；商品取测试种子里的 ACR-032（目录 v1 有包装条码）。 */
export async function workOrder(page: Page): Promise<Detail> {
  const response = await post(page, '/outbound', {
    warehouseCode: 'DEMO-WH',
    customerCode: 'DEMO-CUST-1',
    vehicleNo: '苏F80807',
    lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3_000_000 }],
  });
  expect(response.status()).toBe(200);
  return detailSchema.parse((await response.json()).data);
}

/** 用于「发货后只读」：临时商品入库库存 200 包，便于按人工实发确认一次发货。 */
export async function stockedWorkOrder(page: Page): Promise<Detail> {
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db);
    await db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code=?", [cell.productCode]);
    const response = await post(page, '/outbound', {
      warehouseCode: cell.warehouseCode,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: '苏F80807',
      lines: [{ productCode: cell.productCode, plannedPackages: 10, plannedWeightGrams: 3_000_000 }],
    });
    expect(response.status()).toBe(200);
    return detailSchema.parse((await response.json()).data);
  } finally {
    await db.close();
  }
}

export async function readWorkList(page: Page, orderId: string): Promise<WorkList> {  const response = await page.request.get(`/api/v1/outbound/${orderId}/work-list`);
  expect(response.status()).toBe(200);
  return workListSchema.parse((await response.json()).data);
}

export async function startWorkSession(page: Page, orderId: string): Promise<WorkListSession> {
  const response = await post(page, `/outbound/${orderId}/work-sessions`, { newAttempt: false });
  expect(response.status()).toBe(200);
  const list = workListWriteResultSchema.parse((await response.json()).data).list;
  expect(list.session).not.toBeNull();
  return list.session!;
}

export async function addWorkItem(
  page: Page,
  orderId: string,
  sessionId: string,
  input: WorkListItemInput,
  key?: string,
) {
  const response = await post(page, `/outbound/${orderId}/work-sessions/${sessionId}/items`, input, key);
  return {
    status: response.status(),
    result: response.ok() ? workListWriteResultSchema.parse((await response.json()).data) : null,
  };
}

export function activeBarcodes(list: WorkList): string[] {
  return list.items
    .filter((item) => item.status === 'active')
    .map((item) => item.barcode ?? `无条码 ${item.unitWeightGrams}`)
    .sort();
}

export async function itemInput(
  page: Page,
  orderId: string,
  body: { barcode?: string; unitWeightGrams?: number; pieceCount?: number; clientKey?: string },
): Promise<WorkListItemInput> {
  const list = await readWorkList(page, orderId);
  return {
    lineId: list.lines[0]!.id,
    barcode: body.barcode ?? null,
    unitWeightGrams: body.unitWeightGrams ?? null,
    pieceCount: body.pieceCount ?? 1,
    scanFactId: null,
    entryMethod: body.barcode ? 'manual' : 'select',
    clientKey: body.clientKey ?? crypto.randomUUID(),
  };
}

/** 作业阶段库存、流水与发货记录的指纹：清单写入不得改变其中任何一项。 */
export async function inventoryFingerprint() {
  const db = e2eDatabase();
  try {
    return {
      stock: await db.all(
        'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
      ),
      journal: await db.all(
        'SELECT id,order_id,warehouse_code,owner_code,product_code,packages_delta,tonnes_delta FROM stock_journal ORDER BY id',
      ),
      shipments: await db.all('SELECT id,order_id FROM outbound_shipments ORDER BY id'),
    };
  } finally {
    await db.close();
  }
}

export async function workListShot(page: Page, name: string): Promise<void> {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({ path: `.local/evidence/work-list/${name}-${width}.png`, animations: 'disabled' });
  }
}
