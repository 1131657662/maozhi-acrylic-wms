import { strict as assert } from 'node:assert';
import test from 'node:test';
import { ApiError } from '../src/api/errors';
import { schemaNotMigratedMessage } from '../src/features/outbound/schema-migration-error';
import { shipmentCopy } from '../src/features/outbound/shipment-copy';

const MIGRATION_061 = '当前数据库未应用 061，趟次柜号暂不可用；请先完成迁移';

test('P21 旧库 061 迁移 409：显示服务端中文迁移原因（含保留输入提示），保留通用冲突兜底', () => {
  const migration = new ApiError(MIGRATION_061, 409, 'p21-old-db');
  assert.equal(schemaNotMigratedMessage(migration), MIGRATION_061);
  assert.equal(migration.message, '该单据已被修改，请刷新后重试');
  assert.equal(shipmentCopy.schemaNotMigratedHint, '请先完成数据库迁移后重试；当前输入已保留。');
});

test('P21 其他 409/422/空值不被迁移提示吞掉', () => {
  assert.equal(schemaNotMigratedMessage(new ApiError('车号未变化，请直接修改当前趟柜号', 409, '')), undefined);
  assert.equal(schemaNotMigratedMessage(new ApiError('该单据已被修改，请刷新后重试', 409, '')), undefined);
  assert.equal(
    schemaNotMigratedMessage(new ApiError('数据库未应用 P6-3 迁移（049），循环盘点暂不可用', 409, '')),
    undefined,
  );
  assert.equal(schemaNotMigratedMessage(new ApiError(MIGRATION_061, 422, '')), undefined);
  assert.equal(schemaNotMigratedMessage(new ApiError(MIGRATION_061, 409, '')), MIGRATION_061);
  assert.equal(schemaNotMigratedMessage(null), undefined);
  assert.equal(schemaNotMigratedMessage(undefined), undefined);
});
