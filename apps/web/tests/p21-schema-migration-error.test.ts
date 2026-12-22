import { strict as assert } from 'node:assert';
import test from 'node:test';
import { ApiError } from '../src/api/errors';
import { schemaNotMigratedMessage } from '../src/features/outbound/schema-migration';
import { shipmentCopy } from '../src/features/outbound/shipment-copy';

const MIGRATION_061 = '当前数据库未应用 061，趟次柜号暂不可用；请先完成迁移';

test('R1/F25·F26 旧库未升级：只认稳定业务码 SCHEMA_NOT_MIGRATED，展示统一业务中文（不显示迁移号/路径）', () => {
  const migration = new ApiError(MIGRATION_061, 409, 'p21-old-db', null, undefined, '/outbound/:record/trips', {
    code: 'SCHEMA_NOT_MIGRATED',
    isWrite: true,
  });
  const message = schemaNotMigratedMessage(migration);
  assert.ok(message);
  assert.match(message!, /该功能暂未就绪/);
  assert.match(message!, /系统还需完成升级后才能使用此功能/);
  assert.match(message!, /本次操作未执行/);
  assert.doesNotMatch(message!, /061|迁移|数据库|\/outbound/);
  assert.doesNotMatch(migration.message, /061|迁移|数据库/);
  assert.doesNotMatch(shipmentCopy.schemaNotMigratedHint, /数据库|迁移/);
});

test('R1/F25·F26 其他 409/422/空值不被迁移提示吞掉：按各自稳定业务码呈现，不再靠原文正则/状态猜测', () => {
  const vehicle = new ApiError('车号未变化，请直接修改当前趟柜号', 409, '', null, undefined, '/outbound/1/trips', {
    code: 'TRIP_VEHICLE_UNCHANGED',
    isWrite: true,
  });
  assert.equal(schemaNotMigratedMessage(vehicle), undefined);
  const legacyNoCode = new ApiError(MIGRATION_061, 409, '');
  assert.equal(schemaNotMigratedMessage(legacyNoCode), undefined);
  const cycle = new ApiError('数据库未应用 P6-3 迁移（049），循环盘点暂不可用', 409, '', null, undefined, '/cycle-counts', {
    code: 'SCHEMA_NOT_MIGRATED',
  });
  const cycleMessage = schemaNotMigratedMessage(cycle);
  assert.ok(cycleMessage);
  assert.doesNotMatch(cycleMessage!, /049|迁移|数据库/);
  assert.equal(schemaNotMigratedMessage(null), undefined);
  assert.equal(schemaNotMigratedMessage(undefined), undefined);
});
