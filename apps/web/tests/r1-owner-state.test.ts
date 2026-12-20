import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ownerFilterCopy } from '@wms/contracts';
import { ApiError } from '../src/api/errors';
import {
  UNKNOWN_OWNER_FILTER_CODE,
  isUnknownOwnerError,
} from '../src/components/owner-filter/owner-error';

const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('R1/F25·F26 未知货主筛选按稳定业务码 OWNER_NOT_FOUND 识别，不依赖展示文案', () => {
  assert.equal(UNKNOWN_OWNER_FILTER_CODE, 'OWNER_NOT_FOUND');

  // 新对象：stock movement 接口 422 OWNER_NOT_FOUND，原文为既有业务句。
  const movementError = new ApiError(ownerFilterCopy.unknown, 422, 'trace-1', null, undefined, '/stock/movements', {
    code: 'OWNER_NOT_FOUND',
    isWrite: false,
  });
  assert.equal(isUnknownOwnerError(movementError), true);

  // 新对象：业务码正确但展示文案/服务端原文已变化（例如未来统一文案或同码不同上下文），仍按码识别。
  const changedMessage = new ApiError('所选货主不在可选范围内', 422, '', null, undefined, '/stock/movements', {
    code: 'OWNER_NOT_FOUND',
    isWrite: false,
  });
  assert.equal(isUnknownOwnerError(changedMessage), true);
  const catalogLike = new ApiError('货主不存在', 404, '', null, undefined, '/catalog', { code: 'OWNER_NOT_FOUND' });
  assert.equal(isUnknownOwnerError(catalogLike), true);

  // 仅文案相同但带其它稳定业务码：不按消息猜（不再仅依赖精确中文）。
  const otherCodeSameText = new ApiError(ownerFilterCopy.unknown, 422, '', null, undefined, '/stock/movements', {
    code: 'VALIDATION_ERROR',
    isWrite: false,
  });
  assert.equal(isUnknownOwnerError(otherCodeSameText), false);
  const otherOwnerCode = new ApiError(ownerFilterCopy.unknown, 422, '', null, undefined, '/billing', {
    code: 'BILLING_OWNER_NOT_FOUND',
    isWrite: false,
  });
  assert.equal(isUnknownOwnerError(otherOwnerCode), false);
  const similarPrefix = new ApiError(ownerFilterCopy.unknown, 422, '', null, undefined, '/stock/movements', {
    code: 'OWNER_NOT_FOUND_EXTRA',
    isWrite: false,
  });
  assert.equal(isUnknownOwnerError(similarPrefix), false);
});

test('R1/F25·F26 未知货主筛选兼容旧错误对象：无业务码的旧 ApiError 与旧普通 Error 仍可识别，其他错误不误判', () => {
  // 旧 ApiError：t13 前构造器不保留业务码，只有原文；message 已是统一呈现文本，但 serverMessage 保留原文。
  const legacyApiError = new ApiError(ownerFilterCopy.unknown, 422, '', null, undefined, '/stock/movements');
  assert.equal(legacyApiError.code, '');
  assert.equal(legacyApiError.serverMessage, ownerFilterCopy.unknown);
  assert.notEqual(legacyApiError.message, ownerFilterCopy.unknown);
  assert.equal(isUnknownOwnerError(legacyApiError), true);

  // 旧普通 Error：旧页面直接抛出既有中文业务句。
  assert.equal(isUnknownOwnerError(new Error(ownerFilterCopy.unknown)), true);

  // 旧对象但文本不同、带空白、或无业务码的其它错误 → 不误判。
  assert.equal(isUnknownOwnerError(new Error('货主不存在')), false);
  assert.equal(isUnknownOwnerError(new Error(` ${ownerFilterCopy.unknown} `)), true);
  assert.equal(isUnknownOwnerError(new Error(`其他：${ownerFilterCopy.unknown}`)), false);
  const legacyOther = new ApiError('货主不存在', 404, '');
  assert.equal(isUnknownOwnerError(legacyOther), false);
  const legacyConflict = new ApiError('该单据已被修改', 409, '');
  assert.equal(isUnknownOwnerError(legacyConflict), false);

  // 空值/非 Error 值：不崩溃、不误判。
  assert.equal(isUnknownOwnerError(null), false);
  assert.equal(isUnknownOwnerError(undefined), false);
  assert.equal(isUnknownOwnerError(''), false);
  assert.equal(isUnknownOwnerError({ message: ownerFilterCopy.unknown }), false);
  assert.equal(isUnknownOwnerError({ code: 'OWNER_NOT_FOUND' }), false);
});

test('R1/F25·F26 stock movement 未知货主空态/清除入口保持，错误呈现已由稳定码 helper 判断', () => {
  const movement = source('features/stock/movement-page.tsx');
  // 仍先识别未知货主 → 既有业务提示 + 清除货主筛选按钮；其他错误走统一 RequestError。
  assert.match(movement, /import \{ isUnknownOwnerError, ownerLabel \} from '\.\.\/\.\.\/components\/owner-filter\/owner-state'/);
  assert.match(movement, /\) : isUnknownOwnerError\(query\.error\) \? \(/);
  assert.match(movement, /data-testid="owner-filter-error"/);
  assert.match(movement, /title=\{ownerFilterCopy\.unknown\}/);
  assert.match(movement, /action=\{<Button onClick=\{clearOwner\}>\{ownerFilterCopy\.clear\}<\/Button>\}/);
  assert.match(movement, /\) : query\.error \? \(\s*<RequestError error=\{query\.error\} retry=\{query\.refetch\} \/>/);
  assert.doesNotMatch(movement, /\.message\s*===|serverMessage|status ===|friendlyError/);

  const ownerError = source('components/owner-filter/owner-error.ts');
  assert.match(ownerError, /UNKNOWN_OWNER_FILTER_CODE = 'OWNER_NOT_FOUND'/);
  assert.match(ownerError, /info\.code === UNKNOWN_OWNER_FILTER_CODE/);
  assert.doesNotMatch(ownerError, /return Boolean\(error\) && friendlyError\(error\)\.message === ownerFilterCopy\.unknown/);
  // owner-state 保留既有导出（movement-page 仍从 owner-state 引入），页面调用点无需改动。
  const ownerState = source('components/owner-filter/owner-state.tsx');
  assert.match(ownerState, /export \{ UNKNOWN_OWNER_FILTER_CODE, isUnknownOwnerError \} from '\.\/owner-error'/);
  assert.doesNotMatch(ownerState, /friendlyError\(error\)\.message === ownerFilterCopy\.unknown/);
  // 存量提示/空态文案保持：unknown / clear / emptyForOwner / inactiveEmpty / viewAll 仍来自既有 ownerFilterCopy。
  assert.match(ownerState, /description=\{allInactive \? ownerFilterCopy\.inactiveEmpty : \(description \?\? ownerFilterCopy\.emptyForOwner\)\}/);
});
