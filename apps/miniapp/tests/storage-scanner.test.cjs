const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx } = require('./helpers.cjs');
const { REQUEST, STORAGE_KEYS } = require('../utils/constants');
const { readRecent, recordRecent, removeRecent } = require('../utils/recent');
const { savePendingAction, getPendingAction, clearPendingAction } = require('../utils/pending-action');
const {
  mergeOwnerOptions,
  ownerNames,
  catalogOwnerOptions,
  mergeCatalogOwnerOptions,
} = require('../utils/owner-directory');
const { scanBarcode } = require('../utils/scanner');
const { validateBarcodeInput } = require('../utils/barcode-entry');

afterEach(() => {
  clearPendingAction();
  delete global.wx;
});

test('最近查看只在本机保存单据引用 type + id + viewedAt，旧调用按出库单处理，去重、排序、限量且可移除', () => {
  const env = installWx();
  recordRecent('order-1');
  recordRecent('order-2');
  recordRecent('order-1');
  let list = readRecent();
  assert.deepEqual(list.map((entry) => entry.id), ['order-1', 'order-2']);
  for (const entry of list) {
    assert.deepEqual(Object.keys(entry).sort(), ['id', 'type', 'viewedAt']);
    assert.equal(entry.type, 'outbound');
    assert.equal(typeof entry.viewedAt, 'string');
  }
  assert.equal(JSON.stringify(list).includes('orderNo'), false);
  assert.equal(REQUEST.recentLimit, 8);
  for (let i = 0; i < REQUEST.recentLimit + 4; i += 1) recordRecent(`extra-${i}`);
  list = readRecent();
  assert.equal(list.length, REQUEST.recentLimit);
  assert.equal(list[0].id, `extra-${REQUEST.recentLimit + 3}`);
  removeRecent(list[0].id);
  assert.equal(readRecent().some((entry) => entry.id === list[0].id), false);
  assert.ok(env.store.has(STORAGE_KEYS.recentOrders));
});

test('待确认动作单槽持久化：保存/读取/清除；存储不可用时保留内存态', () => {
  const action = {
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 's1',
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
    clientKey: '11111111-1111-4111-8111-111111111111',
    body: { lineId: 'line-1', barcode: '0012aB' },
  };
  const env = installWx();
  savePendingAction(action);
  assert.deepEqual(getPendingAction(), action);
  assert.deepEqual(env.store.get(STORAGE_KEYS.pendingAction), action);
  clearPendingAction();
  assert.equal(getPendingAction(), null);
  assert.equal(env.store.has(STORAGE_KEYS.pendingAction), false);

  global.wx.setStorageSync = () => {
    throw new Error('quota');
  };
  savePendingAction(action);
  assert.deepEqual(getPendingAction(), action);
  clearPendingAction();
  assert.equal(getPendingAction(), null);
});

test('货主候选来自真实返回数据，按名去重、排序，展示数组只有名称', () => {
  let owners = mergeOwnerOptions([], [
    { ownerCode: 'S0002', ownerName: '乙货主' },
    { ownerCode: 'S0001', ownerName: '甲货主' },
    { ownerCode: 'S0001', ownerName: '甲货主' },
  ]);
  owners = mergeOwnerOptions(owners, [{ ownerCode: 'S0003', ownerName: '丙货主' }]);
  assert.equal(owners.length, 3);
  assert.deepEqual(ownerNames(owners), ['丙货主', '甲货主', '乙货主']);
  assert.equal(owners[1].code, 'S0001');
  assert.equal(JSON.stringify(ownerNames(owners)).includes('S0001'), false);
});

test('已发布目录货主候选：只取候选接口返回、按内部引用去重、total 以服务端为准，展示只有名称', () => {
  const parsed = catalogOwnerOptions({
    items: [
      { ownerCode: 'S9001', ownerName: ' 仅目录货主 ' },
      { ownerCode: 'S9001', ownerName: '仅目录货主' },
      { ownerCode: 'S9002', ownerName: '无库存货主' },
      { ownerCode: '', ownerName: '缺引用不应显示' },
      { ownerCode: 'S9003', ownerName: '   ' },
      { ownerCode: 'S9004' },
    ],
    total: 5,
  });
  assert.equal(parsed.total, 5);
  assert.deepEqual(parsed.options, [
    { code: 'S9001', name: '仅目录货主' },
    { code: 'S9002', name: '无库存货主' },
  ]);
  assert.deepEqual(ownerNames(parsed.options), ['仅目录货主', '无库存货主']);
  assert.equal(JSON.stringify(ownerNames(parsed.options)).includes('S9001'), false);
  assert.deepEqual(catalogOwnerOptions(null), { options: [], total: 0 });
  assert.deepEqual(catalogOwnerOptions({ items: [] }), { options: [], total: 0 });

  const page1 = mergeCatalogOwnerOptions([], {
    items: [{ ownerCode: 'S9001', ownerName: '仅目录货主' }],
    total: 2,
  });
  assert.equal(page1.options.length, 1);
  assert.equal(page1.total, 2);
  const page2 = mergeCatalogOwnerOptions(page1.options, {
    items: [
      { ownerCode: 'S9001', ownerName: '仅目录货主' },
      { ownerCode: 'S9002', ownerName: '无库存货主' },
    ],
    total: 2,
  });
  assert.deepEqual(page2.options, [
    { code: 'S9001', name: '仅目录货主' },
    { code: 'S9002', name: '无库存货主' },
  ]);
  assert.equal(page2.total, 2);
});

test('相机扫码封装保留条码原文，取消/拒绝/失败/空结果给出可读原因', async () => {
  const raw = '0012aB';
  installWx({ onScan: (opts) => opts.success({ result: raw, scanType: 'CODE_128' }) });
  assert.equal(await scanBarcode(), raw);

  const failCase = async (errMsg) => {
    installWx({
      onScan: (opts) => {
        opts.fail({ errMsg });
      },
    });
    try {
      await scanBarcode();
      assert.fail('应当拒绝');
    } catch (error) {
      return error;
    }
  };
  assert.equal((await failCase('scanCode:fail cancel')).code, 'SCAN_CANCELLED');
  assert.equal((await failCase('scanCode:fail auth deny')).code, 'CAMERA_DENIED');
  assert.match((await failCase('scanCode:fail auth deny')).message, /相机权限/);
  assert.equal((await failCase('scanCode:fail unknown')).code, 'SCAN_FAILED');

  installWx({ onScan: (opts) => opts.success({ result: '' }) });
  await assert.rejects(scanBarcode(), (error) => error.code === 'SCAN_EMPTY');
  installWx();
  delete global.wx.scanCode;
  await assert.rejects(scanBarcode(), (error) => error.code === 'SCAN_UNAVAILABLE');
});

test('完整条码校验不 trim/不截断/不改写：空白、超长拒绝，前导零与大小写原样保留', () => {
  assert.equal(validateBarcodeInput('0012aB'), '');
  assert.match(validateBarcodeInput(''), /完整条码/);
  assert.match(validateBarcodeInput('   '), /不能为空白/);
  assert.match(validateBarcodeInput('x'.repeat(81)), /最多 80/);
  assert.equal(validateBarcodeInput('0012aB'.padEnd(80, '0')), '');
  assert.equal(validateBarcodeInput('x'.repeat(81)).includes('81'), false);
});
