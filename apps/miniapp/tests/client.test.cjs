const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { request } = require('../utils/request');
const { present } = require('../utils/present');
afterEach(() => {
  delete global.wx;
});
test('小程序透传分页、只读会话及响应信封', async () => {
  global.wx = {
    getStorageSync: () => 'fixture-token',
    request: (options) => {
      assert.equal(options.header.Authorization, 'Bearer fixture-token');
      assert.match(options.url, /outbound\?page=1/);
      options.success({ statusCode: 200, data: { code: 'OK', data: { items: [], total: 0 } } });
    },
  };
  assert.deepEqual(await request('/outbound?page=1'), { items: [], total: 0 });
});
test('401 清除会话并重新登录', async () => {
  let removed = false;
  let redirected = false;
  global.wx = {
    getStorageSync: () => '',
    removeStorageSync: () => {
      removed = true;
    },
    reLaunch: () => {
      redirected = true;
    },
    request: (options) => options.success({ statusCode: 401, data: { message: '登录过期', traceId: 'trace-1' } }),
  };
  await assert.rejects(request('/outbound'), /登录过期/);
  assert.equal(removed, true);
  assert.equal(redirected, true);
});
test('吨数展示来自独立克重并保留四位小数', () => {
  const result = present({ plannedWeightGrams: 600000, actualWeightGrams: 302500, status: 'frozen' });
  assert.equal(result.actualTonnes, '0.3025');
  assert.equal(result.plannedTonnes, '0.6000');
  assert.equal(result.statusLabel, '待出库确认');
});

test('P2-1 商品明细显示品名与历史编码，内部 UUID 编码不展示', () => {
  const uuid = '7ddad035-eb83-11f1-9f86-00155d547359';
  const result = present({
    plannedWeightGrams: 600000,
    actualWeightGrams: 0,
    status: 'open',
    lines: [
      { id: 'a', productCode: uuid, productName: '腈纶短纤', plannedPackages: 2, actualPackages: 0 },
      { id: 'b', productCode: 'ACR-032', productName: '腈纶历史', plannedPackages: 1, actualPackages: 0 },
    ],
  });
  assert.deepEqual(
    result.lines.map((line) => line.productLabel),
    ['腈纶短纤', '腈纶历史 · ACR-032'],
  );
  assert.ok(!JSON.stringify(result.lines).includes(uuid));
});

test('旧超长密码登录提示先确认再继续，正常密码不弹窗且不输出凭据', async () => {
  const { showPasswordNotice } = require('../utils/auth-notice');
  let modal;
  global.wx = {
    showModal: (options) => {
      modal = options;
    },
  };
  await showPasswordNotice({ passwordChangeRecommended: false });
  assert.equal(modal, undefined);
  const pending = showPasswordNotice({ passwordChangeRecommended: true, token: 'private-test-token' });
  assert.equal(modal.showCancel, false);
  assert.match(modal.content, /网页个人中心修改密码/);
  assert.ok(!JSON.stringify(modal).includes('private-test-token'));
  modal.complete();
  await pending;
});
