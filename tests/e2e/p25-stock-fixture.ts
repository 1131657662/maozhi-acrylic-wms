import { randomUUID } from 'node:crypto';
import type { Database } from '../../apps/api/src/db/mysql';
import { e2eDatabase } from './inventory-helpers';
import { insertStockRows, stockTable } from '../../scripts/stock-fixture';

/**
 * P25 T4 定向 E2E 夹具：所有写入只落到本轮隔离的 maozhi_test_* 临时库，并在用例结束清理。
 * - main：同仓同货主同商品下覆盖 有批号 A/AB（子串碰撞）、无批号、有等级/无等级、不同单件重量；
 *   另在第二个仓库放一条同商品桶，验证严格 rowScope 不跨仓；
 * - bulk：15/50/200 桶三款商品，用于展开高度与件重明细 200 桶分页/加载态。
 */
export interface P25Fixture {
  suffix: string;
  ownerCode: string;
  warehouse: { code: string; name: string };
  otherWarehouse: { code: string; name: string };
  main: { code: string; name: string; id: string };
  bulk: Array<{ code: string; name: string; id: string; count: number }>;
}

export interface P25BucketInput {
  warehouseCode: string;
  ownerCode: string;
  productId: string;
  batchId?: string | null;
  grade?: string | null;
  pieceWeightGrams: number;
  pieces: number;
}

const OWNER = 'DEMO-SUPPLIER';

export async function seedP25Fixture(): Promise<P25Fixture> {
  const db = e2eDatabase();
  const suffix = randomUUID().slice(0, 8);
  const warehouse = { code: `P25W-${suffix}`, name: `P25仓-${suffix}` };
  const otherWarehouse = { code: `P25W2-${suffix}`, name: `P25二仓-${suffix}` };
  try {
    return await db.transaction(async (tx) => {
      for (const wh of [warehouse, otherWarehouse]) {
        await tx.run(
          'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
          [wh.code, wh.name],
        );
      }
      const mainId = await insertProduct(tx, `P25-M-${suffix}`, `P25主商品-${suffix}`);
      const main = { code: `P25-M-${suffix}`, name: `P25主商品-${suffix}`, id: mainId };
      const batchA = await insertBatch(tx, main.id, 'A');
      const batchAB = await insertBatch(tx, main.id, 'AB');
      await insertBucket(tx, {
        warehouseCode: warehouse.code,
        ownerCode: OWNER,
        productId: main.id,
        batchId: batchA,
        grade: '优等品',
        pieceWeightGrams: 305500,
        pieces: 2,
      });
      await insertBucket(tx, {
        warehouseCode: warehouse.code,
        ownerCode: OWNER,
        productId: main.id,
        batchId: batchAB,
        grade: '优等品',
        pieceWeightGrams: 305500,
        pieces: 3,
      });
      await insertBucket(tx, {
        warehouseCode: warehouse.code,
        ownerCode: OWNER,
        productId: main.id,
        batchId: batchA,
        grade: '合格品',
        pieceWeightGrams: 305500,
        pieces: 4,
      });
      // 无批号桶必须无等级（库约束 bucket_grade_batch_chk：有等级必须有批号）。
      await insertBucket(tx, {
        warehouseCode: warehouse.code,
        ownerCode: OWNER,
        productId: main.id,
        batchId: null,
        grade: null,
        pieceWeightGrams: 250000,
        pieces: 5,
      });
      await insertBucket(tx, {
        warehouseCode: warehouse.code,
        ownerCode: OWNER,
        productId: main.id,
        batchId: batchAB,
        grade: null,
        pieceWeightGrams: 500000,
        pieces: 1,
      });
      // 第二个仓库的同商品桶：任何“当前行仓库”范围都不得混入。
      await insertBucket(tx, {
        warehouseCode: otherWarehouse.code,
        ownerCode: OWNER,
        productId: main.id,
        batchId: batchA,
        grade: '优等品',
        pieceWeightGrams: 305500,
        pieces: 7,
      });

      const bulk: P25Fixture['bulk'] = [];
      for (const count of [15, 50, 200]) {
        const code = `P25-N${count}-${suffix}`;
        const name = `P25批量${count}-${suffix}`;
        const id = await insertProduct(tx, code, name);
        for (let i = 0; i < count; i += 1) {
          const batchId = await insertBatch(tx, id, `K${String(i).padStart(3, '0')}`);
          await insertBucket(tx, {
            warehouseCode: warehouse.code,
            ownerCode: OWNER,
            productId: id,
            batchId,
            grade: i % 2 === 0 ? '优等品' : null,
            pieceWeightGrams: 300000 + i * 100,
            pieces: 1,
          });
        }
        bulk.push({ code, name, id, count });
      }
      return { suffix, ownerCode: OWNER, warehouse, otherWarehouse, main, bulk };
    });
  } finally {
    await db.close();
  }
}

export async function cleanupP25Fixture(fixture: P25Fixture): Promise<void> {
  const db = e2eDatabase();
  try {
    const ids = [fixture.main.id, ...fixture.bulk.map((item) => item.id)];
    const marks = ids.map(() => '?').join(',');
    await db.run(`DELETE FROM stock_buckets WHERE product_id IN (${marks})`, ids);
    await db.run(`DELETE FROM product_batches WHERE product_id IN (${marks})`, ids);
    await db.run(`DELETE FROM master_products WHERE id IN (${marks})`, ids);
    await db.run('DELETE FROM master_warehouses WHERE code IN (?,?)', [
      fixture.warehouse.code,
      fixture.otherWarehouse.code,
    ]);
  } finally {
    await db.close();
  }
}

async function insertProduct(db: Database, code: string, name: string): Promise<string> {
  await db.run(
    `INSERT INTO master_products(code,owner_code,name,model,inventory_eligible,active,created_at,updated_at,source_kind,source_del_flag)
     VALUES(?,?,?,?,1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0)`,
    [code, OWNER, name, '1.5dtex * 38mm'],
  );
  const row = await db.get('SELECT id FROM master_products WHERE code=?', [code]);
  if (!row?.id) throw new Error(`P25 fixture product not found: ${code}`);
  return String(row.id);
}

async function insertBatch(db: Database, productId: string, batchNo: string): Promise<string> {
  await db.run(
    `INSERT INTO product_batches(owner_code,product_id,batch_no,created_at,updated_at)
     VALUES(?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [OWNER, productId, batchNo],
  );
  const row = await db.get('SELECT id FROM product_batches WHERE owner_code=? AND product_id=? AND batch_no=?', [
    OWNER,
    productId,
    batchNo,
  ]);
  if (!row?.id) throw new Error(`P25 fixture batch not found: ${batchNo}`);
  return String(row.id);
}

async function insertBucket(db: Database, input: P25BucketInput): Promise<void> {
  await db.run(
    `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,
       is_shadow,switch_run_id,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,0,NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [
      input.warehouseCode,
      input.ownerCode,
      input.productId,
      input.batchId ?? null,
      input.grade ?? null,
      input.pieceWeightGrams,
      input.pieces,
    ],
  );
}

export interface P25PageRows {
  suffix: string;
  codes: string[];
  ownerCode: string;
}

/**
 * A09 分页/排序夹具：独立货主 + 独立编码的 25 条聚合库存行（DEMO-WH，保持合成仓库 facet），
 * 使按 owner 过滤后不受全库前序遗留数据影响；用例结束精确清理，不复用 seedListEvidence。
 */
export async function seedP25PageRows(count = 25): Promise<P25PageRows> {
  const db = e2eDatabase();
  const suffix = randomUUID().slice(0, 8);
  const ownerCode = `P25O-${suffix}`;
  const codes = Array.from({ length: count }, (_, index) => `P25P${suffix}${String(index).padStart(2, '0')}`);
  try {
    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag)
         VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
        [ownerCode, `P25分页货主-${suffix}`],
      );
      for (const code of codes) {
        await tx.run(
          `INSERT INTO master_products(code,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible,origin_kind)
           VALUES(?, ?, ?, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'erp-product', 0, 1, 'legacy')`,
          [code, ownerCode, `P25分页商品-${code}`],
        );
      }
      await insertStockRows(
        tx,
        codes.map((code, index) => ({
          warehouseCode: 'DEMO-WH',
          ownerCode,
          productCode: code,
          packages: index + 1,
          tonnes: ((index + 1) * 0.1).toFixed(4),
        })),
      );
    });
    return { suffix, codes, ownerCode };
  } finally {
    await db.close();
  }
}

export async function cleanupP25PageRows(rowset: P25PageRows): Promise<void> {
  const db = e2eDatabase();
  try {
    const marks = rowset.codes.map(() => '?').join(',');
    const table = await stockTable(db);
    await db.run(`DELETE FROM ${table} WHERE product_code IN (${marks})`, rowset.codes);
    await db.run(`DELETE FROM master_products WHERE code IN (${marks})`, rowset.codes);
    await db.run('DELETE FROM master_owners WHERE code=?', [rowset.ownerCode]);
  } finally {
    await db.close();
  }
}

export interface P25GapRows {
  suffix: string;
  codes: string[];
  orderIds: string[];
}

/**
 * A06 真实 planGap=1 + page=2 前置夹具：
 * 21 款聚合库存商品（DEMO-WH，货主 DEMO-SUPPLIER），每款在库 1 包/0.1t、开放出库计划 2 包/0.2t，
 * 形成 21 个真实「本仓有缺口」行；配合 pageSize=20 时第 2 页有真实行。
 * 只写临时测试库；用例结束精确清理。
 */
export async function seedP25GapRows(count = 21): Promise<P25GapRows> {
  const db = e2eDatabase();
  const suffix = randomUUID().slice(0, 8);
  const codes = Array.from({ length: count }, (_, index) => `P25G${suffix}${String(index).padStart(2, '0')}`);
  const orderIds = codes.map((_, index) => `p25g-${suffix}-${index}`);
  try {
    await db.transaction(async (tx) => {
      for (let index = 0; index < codes.length; index += 1) {
        const code = codes[index]!;
        await tx.run(
          `INSERT INTO master_products(code,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible,origin_kind)
           VALUES(?, 'DEMO-SUPPLIER', ?, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'erp-product', 0, 1, 'legacy')`,
          [code, `P25缺口商品-${code}`],
        );
      }
      await insertStockRows(
        tx,
        codes.map((code) => ({
          warehouseCode: 'DEMO-WH',
          ownerCode: 'DEMO-SUPPLIER',
          productCode: code,
          packages: 1,
          tonnes: '0.1000',
        })),
      );
      const productIds = new Map(
        (await tx.all('SELECT code,id FROM master_products WHERE code IN (' + codes.map(() => '?').join(',') + ')', codes)).map(
          (row) => [String(row.code), String(row.id)],
        ),
      );
      for (let index = 0; index < codes.length; index += 1) {
        const code = codes[index]!;
        const orderId = orderIds[index]!;
        const productName = `P25缺口商品-${code}`;
        await tx.run(
          `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,created_at)
           VALUES(?,?,?,?,?,?,?,?,?,?)`,
          [
            orderId,
            `P25GO-${suffix}-${index}`,
            '合成客户 1',
            'DEMO-CUST-1',
            'DEMO-SUPPLIER',
            '合成货主',
            'DEMO-WH',
            `P25车-${suffix}-${index}`,
            'open',
            '2026-12-20 00:00:00.000',
          ],
        );
        await tx.run(
          `INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,source_del_flag)
           VALUES(?,?,?,?,?,?,?,?,0)`,
          [orderId + '-L1', orderId, 'DEMO-SUPPLIER', code, productIds.get(code)!, productName, 2, '0.2000'],
        );
      }
    });
    return { suffix, codes, orderIds };
  } finally {
    await db.close();
  }
}

export async function cleanupP25GapRows(rowset: P25GapRows): Promise<void> {
  const db = e2eDatabase();
  try {
    const orderMarks = rowset.orderIds.map(() => '?').join(',');
    const codeMarks = rowset.codes.map(() => '?').join(',');
    const table = await stockTable(db);
    await db.run(`DELETE FROM outbound_lines WHERE order_id IN (${orderMarks})`, rowset.orderIds);
    await db.run(`DELETE FROM outbound_orders WHERE id IN (${orderMarks})`, rowset.orderIds);
    await db.run(`DELETE FROM ${table} WHERE product_code IN (${codeMarks})`, rowset.codes);
    await db.run(`DELETE FROM master_products WHERE code IN (${codeMarks})`, rowset.codes);
  } finally {
    await db.close();
  }
}

export interface P25AggregateScope {
  suffix: string;
  ownerCode: string;
  warehouse: { code: string; name: string };
  codes: string[];
}

/**
 * A02/V-04/A06 独立确定性范围：单货主单仓的单款聚合库存（默认 10 条，均无流水→不可归龄 14px 两行、行高 57）。
 * 配合 URL `warehouseCodes=<warehouse.code>` 使用，不受全库默认列表/前序遗留数据影响；用例结束精确清理。
 */
export async function seedP25AggregateScope(count = 10, prefix = 'P25FS'): Promise<P25AggregateScope> {
  const db = e2eDatabase();
  const suffix = randomUUID().slice(0, 8);
  const warehouse = { code: `${prefix}W-${suffix}`, name: `${prefix}仓-${suffix}` };
  const codes = Array.from({ length: count }, (_, index) => `${prefix}-${suffix}-${String(index).padStart(2, '0')}`);
  try {
    await db.transaction(async (tx) => {
      await tx.run(
        'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
        [warehouse.code, warehouse.name],
      );
      for (const code of codes) {
        await tx.run(
          `INSERT INTO master_products(code,owner_code,name,model,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible,origin_kind)
           VALUES(?, 'DEMO-SUPPLIER', ?, '1.5dtex * 38mm', 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'erp-product', 0, 1, 'legacy')`,
          [code, `P25首屏商品-${code}`],
        );
      }
      await insertStockRows(
        tx,
        codes.map((code) => ({
          warehouseCode: warehouse.code,
          ownerCode: 'DEMO-SUPPLIER',
          productCode: code,
          packages: 2,
          tonnes: '0.6000',
        })),
      );
    });
    return { suffix, ownerCode: 'DEMO-SUPPLIER', warehouse, codes };
  } finally {
    await db.close();
  }
}

export async function cleanupP25AggregateScope(scope: P25AggregateScope): Promise<void> {
  const db = e2eDatabase();
  try {
    const marks = scope.codes.map(() => '?').join(',');
    const table = await stockTable(db);
    await db.run(`DELETE FROM ${table} WHERE product_code IN (${marks})`, scope.codes);
    await db.run(`DELETE FROM master_products WHERE code IN (${marks})`, scope.codes);
    await db.run('DELETE FROM master_warehouses WHERE code=?', [scope.warehouse.code]);
  } finally {
    await db.close();
  }
}

export interface P25SummaryStress {
  suffix: string;
  keyword: string;
  codes: string[];
  ownerCode: string;
  ownerName: string;
  warehouseCodes: string[];
  warehouseNames: string[];
}

/**
 * T19/T20 多货主多仓摘要边界夹具：2 货主 × 24 款 × 18 仓 = 432 条真实库存行，
 * summary 应为 ownerCount=2 / warehouseCount=18 / productCount=24；不写任何其他既有商品/仓库。
 * 配合 URL `keyword=<keyword>` 限定到本夹具，避免受全库前序遗留数据影响；用例结束精确清理。
 */
export async function seedP25SummaryStress(): Promise<P25SummaryStress> {
  const db = e2eDatabase();
  const suffix = randomUUID().slice(0, 8);
  const keyword = `P25压力商品-${suffix}`;
  const secondOwner = `P25O2-${suffix}`;
  // 短货主名（单行）与 T23 LEGO1 夹具一致：避免货主单元格换行把行高从 57 拉到 75，掩盖页脚紧凑化后的 7/5 行门槛。
  const secondOwnerName = `压测货主${suffix.slice(0, 2)}`;
  const codes = Array.from({ length: 24 }, (_, index) => `P25ST${suffix}-${String(index).padStart(2, '0')}`);
  const warehouseCodes = Array.from({ length: 18 }, (_, index) => `P25SW-${suffix}-${String(index).padStart(2, '0')}`);
  const warehouseNames = warehouseCodes.map((code) => `压测仓${suffix.slice(0, 4)}-${code.slice(-2)}`);
  try {
    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag)
         VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
        [secondOwner, secondOwnerName],
      );
      for (let index = 0; index < warehouseCodes.length; index += 1) {
        const code = warehouseCodes[index]!;
        await tx.run(
          'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
          // 短名（单行）与 T19 夹具一致，避免仓库名换行改变行高、影响 1440 7 行门槛。
          [code, warehouseNames[index]!],
        );
      }
      for (let index = 0; index < codes.length; index += 1) {
        const code = codes[index]!;
        const ownerCode = index < 12 ? 'DEMO-SUPPLIER' : secondOwner;
        await tx.run(
          `INSERT INTO master_products(code,owner_code,name,model,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible,origin_kind)
           VALUES(?, ?, ?, NULL, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'erp-product', 0, 1, 'legacy')`,
          [code, ownerCode, `压测商品${suffix.slice(0, 4)}-${String(index).padStart(2, '0')}`],
        );
      }
      const cells = codes.flatMap((code, index) =>
        warehouseCodes.map((warehouseCode) => ({
          warehouseCode,
          ownerCode: index < 12 ? 'DEMO-SUPPLIER' : secondOwner,
          productCode: code,
          packages: 1,
          tonnes: '0.1000',
        })),
      );
      await insertStockRows(tx, cells);
    });
    return { suffix, keyword, codes, ownerCode: secondOwner, ownerName: secondOwnerName, warehouseCodes, warehouseNames };
  } finally {
    await db.close();
  }
}

export async function cleanupP25SummaryStress(stress: P25SummaryStress): Promise<void> {
  const db = e2eDatabase();
  try {
    const codeMarks = stress.codes.map(() => '?').join(',');
    const whMarks = stress.warehouseCodes.map(() => '?').join(',');
    const table = await stockTable(db);
    await db.run(`DELETE FROM ${table} WHERE product_code IN (${codeMarks})`, stress.codes);
    await db.run(`DELETE FROM master_products WHERE code IN (${codeMarks})`, stress.codes);
    await db.run(`DELETE FROM master_warehouses WHERE code IN (${whMarks})`, stress.warehouseCodes);
    await db.run('DELETE FROM master_owners WHERE code=?', [stress.ownerCode]);
  } finally {
    await db.close();
  }
}
