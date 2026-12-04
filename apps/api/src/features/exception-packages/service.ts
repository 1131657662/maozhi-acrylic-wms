import { randomUUID } from 'node:crypto';
import {
  createExceptionPackageSchema,
  exceptionPackageListSchema,
  exceptionPackageReasonLabels,
  exceptionPackageRowSchema,
  shanghaiToday,
  voidExceptionPackageSchema,
  type ExceptionPackageQuery,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';

const notMigrated = () =>
  new AppError('SCHEMA_NOT_MIGRATED', '数据库未应用 P3-0e 迁移（049），该功能暂不可用', 409);

const from = `FROM exception_packages e
  JOIN master_owners o ON o.code=e.owner_code
  JOIN master_warehouses w ON w.code=e.warehouse_code
  JOIN master_products p ON p.code=e.product_code`;
const select = `SELECT e.*,o.name AS owner_name,w.name AS warehouse_name,p.name AS product_name,p.model AS product_model ${from}`;

function rowValue(row: Row) {
  return exceptionPackageRowSchema.parse({
    id: row.id,
    number: row.number,
    businessDate: String(row.business_date).slice(0, 10),
    ownerCode: row.owner_code,
    ownerName: row.owner_name,
    warehouseCode: row.warehouse_code,
    warehouseName: row.warehouse_name,
    productCode: row.product_code,
    productName: row.product_name,
    productModel: row.product_model == null ? null : String(row.product_model),
    batchNo: row.batch_no_snapshot == null ? null : String(row.batch_no_snapshot),
    grade: row.grade == null ? null : String(row.grade),
    packages: Number(row.packages),
    reason: row.reason_code,
    remark: row.remark == null ? null : String(row.remark),
    status: row.voided_at == null ? 'active' : 'voided',
    voidedAt: row.voided_at == null ? null : isoDate(row.voided_at),
    voidReason: row.void_reason == null ? null : String(row.void_reason),
    voidedBy: row.voided_by == null ? null : String(row.voided_by),
    createdBy: row.created_by,
    createdAt: isoDate(row.created_at),
  });
}

export async function getExceptionPackage(db: Database, id: string) {
  const row = await db.get(`${select} WHERE e.id=?`, [id]);
  if (!row) throw new AppError('EXCEPTION_PACKAGE_NOT_FOUND', '异常包记录不存在', 404);
  return rowValue(row);
}

export async function listExceptionPackages(db: Database, query: ExceptionPackageQuery) {
  if (!(await p3_0eReady(db))) throw notMigrated();
  return db.transaction(async (tx) => {
    const where = ['1=1'],
      values: (string | number)[] = [];
    if (query.dateFrom) {
      where.push('e.business_date>=?');
      values.push(query.dateFrom);
    }
    if (query.dateTo) {
      where.push('e.business_date<=?');
      values.push(query.dateTo);
    }
    if (query.warehouseCode) {
      where.push('e.warehouse_code=?');
      values.push(query.warehouseCode);
    }
    if (query.ownerCode) {
      where.push('e.owner_code=?');
      values.push(query.ownerCode);
    }
    if (query.productKeyword) {
      where.push('(e.product_code LIKE ? OR p.name LIKE ? OR p.model LIKE ?)');
      const like = `%${query.productKeyword}%`;
      values.push(like, like, like);
    }
    if (query.reason) {
      where.push('e.reason_code=?');
      values.push(query.reason);
    }
    if (query.status) where.push(query.status === 'voided' ? 'e.voided_at IS NOT NULL' : 'e.voided_at IS NULL');
    const filter = where.join(' AND ');
    const order =
      query.sortBy === 'packages'
        ? `e.packages ${query.direction},e.business_date DESC,e.id DESC`
        : `e.business_date ${query.direction},e.created_at DESC,e.id DESC`;
    // F7：合计只含有效（未作废）行；total 仍按筛选（可含已作废）。
    const count = await tx.get(
      `SELECT COUNT(*) AS n,COALESCE(SUM(IF(e.voided_at IS NULL,e.packages,0)),0) AS packages ${from} WHERE ${filter}`,
      values,
    );
    const rows = await tx.all(`${select} WHERE ${filter} ORDER BY ${order} LIMIT ? OFFSET ?`, [
      ...values,
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ]);
    return exceptionPackageListSchema.parse({
      items: rows.map(rowValue),
      total: Number(count?.n ?? 0),
      summary: { packages: Number(count?.packages ?? 0) },
    });
  });
}

export async function createExceptionPackage(db: Database, input: unknown, key: string, actor: Actor) {
  const payload = createExceptionPackageSchema.parse(input);
  return db.transaction(async (tx) => {
    if (!(await p3_0eReady(tx))) throw notMigrated();
    const replay = await replayCommand(tx, 'exception_package.create', key, payload, actor, exceptionPackageRowSchema);
    if (replay) return replay;
    const today = shanghaiToday();
    ensure(payload.businessDate <= today, 'EXCEPTION_PACKAGE_INVALID', '异常包日期不能晚于今天');
    ensure(
      payload.reason !== 'other' || (payload.remark !== null && payload.remark.length > 0),
      'EXCEPTION_PACKAGE_INVALID',
      '原因为「其他」时必须填写备注',
    );
    const product = await tx.get(
      `SELECT id,code,name,active,owner_code,source_del_flag FROM master_products WHERE code=?`,
      [payload.productCode],
    );
    ensure(product, 'EXCEPTION_PACKAGE_INVALID', '商品不存在');
    ensure(Number(product.active) === 1 && Number(product.source_del_flag) === 0, 'EXCEPTION_PACKAGE_INVALID', '商品已停用或删除');
    ensure(String(product.owner_code) === payload.ownerCode, 'EXCEPTION_PACKAGE_INVALID', '商品不属于所选货主');
    const owner = await tx.get('SELECT active FROM master_owners WHERE code=?', [payload.ownerCode]);
    ensure(owner && Number(owner.active) === 1, 'EXCEPTION_PACKAGE_INVALID', '货主不存在或已停用');
    const warehouse = await tx.get('SELECT active FROM master_warehouses WHERE code=?', [payload.warehouseCode]);
    ensure(warehouse && Number(warehouse.active) === 1, 'EXCEPTION_PACKAGE_INVALID', '仓库不存在或已停用');
    let batchNo: string | null = null;
    if (payload.batchId) {
      const batch = await tx.get('SELECT batch_no,product_id,owner_code FROM product_batches WHERE id=?', [
        payload.batchId,
      ]);
      ensure(batch, 'EXCEPTION_PACKAGE_INVALID', '批次不存在');
      ensure(String(batch.product_id) === String(product.id), 'EXCEPTION_PACKAGE_INVALID', '批次不属于该商品');
      ensure(String(batch.owner_code) === payload.ownerCode, 'EXCEPTION_PACKAGE_INVALID', '批次不属于该货主');
      batchNo = String(batch.batch_no);
    } else {
      ensure(payload.grade === null, 'EXCEPTION_PACKAGE_INVALID', '没有批次时不能填等级');
    }
    const id = randomUUID();
    const now = String((await tx.get('SELECT UTC_TIMESTAMP(3) AS time'))?.time);
    const number = `YC-${now.slice(0, 10).replaceAll('-', '')}-${id.replaceAll('-', '').slice(0, 10).toUpperCase()}`;
    await tx.run(
      `INSERT INTO exception_packages(id,number,owner_code,warehouse_code,product_id,product_code,product_name_snapshot,
        batch_id,batch_no_snapshot,grade,packages,reason_code,business_date,remark,created_by,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        number,
        payload.ownerCode,
        payload.warehouseCode,
        String(product.id),
        payload.productCode,
        String(product.name),
        payload.batchId,
        batchNo,
        payload.grade,
        payload.packages,
        payload.reason,
        payload.businessDate,
        payload.remark,
        actor.username,
        now,
        now,
      ],
    );
    const after = await getExceptionPackage(tx, id);
    await audit(tx, actor, {
      action: 'exception_package.create',
      targetId: id,
      before: null,
      after: {
        number,
        businessDate: payload.businessDate,
        ownerName: String((await tx.get('SELECT name FROM master_owners WHERE code=?', [payload.ownerCode]))?.name ?? ''),
        warehouseName: String(
          (await tx.get('SELECT name FROM master_warehouses WHERE code=?', [payload.warehouseCode]))?.name ?? '',
        ),
        productName: String(product.name),
        batchNo,
        grade: payload.grade,
        packages: payload.packages,
        reason: exceptionPackageReasonLabels[payload.reason],
        remark: payload.remark,
      },
    });
    await saveCommand(tx, 'exception_package.create', key, payload, actor, after);
    return after;
  });
}

export async function voidExceptionPackage(db: Database, id: string, input: unknown, key: string, actor: Actor) {
  const payload = voidExceptionPackageSchema.parse(input);
  return db.transaction(async (tx) => {
    if (!(await p3_0eReady(tx))) throw notMigrated();
    const replay = await replayCommand(tx, 'exception_package.void', key, { id, ...payload }, actor, exceptionPackageRowSchema);
    if (replay) return replay;
    await tx.get('SELECT id FROM exception_packages WHERE id=? FOR UPDATE', [id]);
    const before = await getExceptionPackage(tx, id);
    ensure(before.status === 'active', 'EXCEPTION_PACKAGE_VOIDED', '该异常包记录已作废');
    await tx.run(
      `UPDATE exception_packages SET voided_at=UTC_TIMESTAMP(3),void_reason=?,voided_by=?,updated_at=UTC_TIMESTAMP(3)
       WHERE id=? AND voided_at IS NULL`,
      [payload.reason, actor.username, id],
    );
    const after = await getExceptionPackage(tx, id);
    await audit(tx, actor, {
      action: 'exception_package.void',
      targetId: id,
      before: { status: 'active' },
      after: { status: 'voided', reason: payload.reason },
    });
    await saveCommand(tx, 'exception_package.void', key, { id, ...payload }, actor, after);
    return after;
  });
}
