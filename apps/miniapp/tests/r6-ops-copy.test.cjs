const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// G-04 硬禁用词 + R6 扩展（异常/恢复/待确认/guard 内部词）。
const FORBIDDEN = [
  '作业次',
  '作业项',
  '作业清单',
  '服务端',
  '原待确认请求',
  '作业身份',
  '请求编号',
  '原文',
  '幂等',
  '写入',
  '记录标识',
  '新造记录标识',
  '正文',
  'UUID',
  '作业趟次',
  '待确认请求',
  '作业请求',
  '作业版本',
  '同作业',
];

// R6 现场四页 + 共享工具 + 经 captain 同意纳入的跨文件纯文案（会显示在六页/四页）。
const COPY_FILES = [
  'pages/line-record/index.js',
  'pages/line-record/index.wxml',
  'pages/line-record/index.json',
  'pages/bucket/index.js',
  'pages/bucket/index.wxml',
  'pages/bucket/index.json',
  'pages/scan/index.js',
  'pages/scan/index.wxml',
  'pages/scan/index.json',
  'pages/manual/index.js',
  'pages/manual/index.wxml',
  'pages/manual/index.json',
  'utils/ops-present.js',
  'utils/bucket-view.js',
  'utils/work-client.js',
  'utils/format.js',
  'utils/labels.js',
  'utils/pending-messages.js',
  'utils/pending-release.js',
  'utils/work-recovery.js',
  'utils/context-sync.js',
  'utils/work-context.js',
  'utils/errors.js',
  'utils/request.js',
  'utils/barcode-entry.js',
];

/** 只收集 JS 字符串字面量/模板字面量内容（跳过注释、正则字面量、标识符）。 */
function extractJsStrings(source) {
  const strings = [];
  let i = 0;
  let line = 1;
  let prevSignificant = '';
  const regexAllowedAfter = new Set([
    '',
    '(',
    ',',
    '=',
    ':',
    '[',
    '!',
    '&',
    '|',
    '?',
    '{',
    '}',
    ';',
    '+',
    '-',
    '*',
    '%',
    '<',
    '>',
    '~',
    '^',
  ]);
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line += 1;
        i += 1;
      }
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      const startLine = line;
      let value = '';
      i += 1;
      while (i < source.length) {
        const c = source[i];
        if (c === '\\') {
          const e = source[i + 1];
          value += e === undefined ? '' : e;
          if (e === '\n') line += 1;
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          break;
        }
        if (c === '\n') line += 1;
        value += c;
        i += 1;
      }
      strings.push({ value, line: startLine });
      prevSignificant = 'x';
      continue;
    }
    if (ch === '/' && regexAllowedAfter.has(prevSignificant)) {
      i += 1;
      let inClass = false;
      while (i < source.length) {
        const c = source[i];
        if (c === '\\') {
          i += 2;
          continue;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) {
          i += 1;
          break;
        } else if (c === '\n') line += 1;
        i += 1;
      }
      while (i < source.length && /[a-z]/i.test(source[i])) i += 1;
      prevSignificant = 'x';
      continue;
    }
    if (!/\s/.test(ch)) prevSignificant = /[A-Za-z0-9_$)\]]/.test(ch) ? 'x' : ch;
    i += 1;
  }
  return strings;
}

function forbiddenIn(text) {
  return FORBIDDEN.filter((word) => text.includes(word));
}

test('R6 G-04 扩展词表：四页 JS/WXML/JSON 与共享工具的用户可见字符串零命中（注释/正则/标识符不参与）', () => {
  const hits = [];
  COPY_FILES.forEach((rel) => {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `${rel} 应存在`);
    const raw = fs.readFileSync(full, 'utf8');
    if (rel.endsWith('.js')) {
      extractJsStrings(raw).forEach((item) => {
        const found = forbiddenIn(item.value);
        if (found.length) hits.push(`${rel}:${item.line} [${found.join(',')}] ${item.value.slice(0, 120)}`);
      });
      return;
    }
    const text = rel.endsWith('.wxml') ? raw.replace(/<!--[\s\S]*?-->/g, '') : raw;
    text.split(/\r?\n/).forEach((row, index) => {
      const found = forbiddenIn(row);
      if (found.length) hits.push(`${rel}:${index + 1} [${found.join(',')}] ${row.trim()}`);
    });
  });
  assert.deepEqual(hits, [], `用户可见文案不得出现内部词：\n${hits.join('\n')}`);
});

test('R6 G-04：事件/待确认动作标签改业务语，恢复/冲突/原趟变化消息无内部词；后端常见文案经仅展示映射后也无内部词', () => {
  const labels = require('../utils/labels');
  const recovery = require('../utils/work-recovery');
  const { humanizeCopy } = require('../utils/errors');
  const actions = ['session.created', 'session.closed', 'item.added', 'item.revoked', 'item.replaced', 'list.saved', 'unknown.action'];
  actions.forEach((action) => {
    const text = labels.eventActionLabel(action);
    assert.deepEqual(forbiddenIn(text), [], `eventActionLabel(${action}) = ${text}`);
    assert.ok(text.length > 0);
  });
  ['createSession', 'addItem', 'revoke', 'replace', 'saveWorkList', 'other'].forEach((type) => {
    const text = recovery.actionTypeLabel({ type });
    assert.deepEqual(forbiddenIn(text), [], `actionTypeLabel(${type}) = ${text}`);
  });
  assert.equal(recovery.actionTypeLabel({ type: 'addItem' }), '新增一条记录');
  assert.equal(recovery.actionTypeLabel({ type: 'createSession' }), '开始本趟作业');
  assert.equal(
    recovery.describePendingAction({ type: 'addItem', body: { barcode: '019B0004346' } }),
    '新增一条记录（条码 019B0004346）',
  );
  assert.equal(
    recovery.describePendingAction({ type: 'saveWorkList', operations: [{ type: 'replace' }] }),
    '选件重数量调整（1 项调整）',
  );
  // 后端 workListCopy 常见原句（接口不得改，此处只验端侧展示映射）。
  const serverMessages = [
    '该条码已在本次作业清单中（第 1 行）',
    '该条码已在本次出库单的其他作业次登记',
    '该作业项已撤回或已被替换，请刷新清单',
    '作业清单已被其他端修改，请刷新核对后再保存',
    '该出库单已发货或已关闭，作业清单只读',
    '本次作业清单已满，请先保存清点结果',
    '本次作业已结束，请开新作业次',
    '该记录标识已用于不同的作业内容，请刷新核对后再提交',
    '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认',
    '该包已登记在本单作业清单',
    '服务端幂等键已用于不同请求；正文原文 UUID 与作业身份、作业项、作业次、写入、请求编号、原待确认请求',
  ];
  serverMessages.forEach((source) => {
    const shown = humanizeCopy(source);
    assert.deepEqual(forbiddenIn(shown), [], `humanizeCopy(${source}) 仍含内部词：${shown}`);
    assert.ok(shown.length > 0);
  });
  assert.equal(humanizeCopy('该条码已在本次作业清单中（第 1 行）'), '该条码已在本趟记录中（第 1 行）');
  assert.equal(humanizeCopy('作业清单已被其他端修改，请刷新核对后再保存'), '本趟记录已发生变化，请刷新核对后再操作');
  assert.equal(humanizeCopy('普通业务提示保持不变'), '普通业务提示保持不变');
});

test('R6 G-06：formatKg 统一一位小数“千克”（计算仍用整数克）；选件重组/行用“件”，条码项单位随原行', () => {
  const { formatKg, formatTonnesText } = require('../utils/format');
  assert.equal(formatKg(25000), '25.0 千克');
  assert.equal(formatKg(25300), '25.3 千克');
  assert.equal(formatKg(100), '0.1 千克');
  assert.equal(formatKg(320000), '320.0 千克');
  assert.equal(formatKg(320500), '320.5 千克');
  assert.equal(formatKg(301000), '301.0 千克');
  assert.equal(formatKg(344300), '344.3 千克');
  assert.equal(formatKg(0), '0.0 千克');
  assert.equal(formatKg(null), '待确认');
  assert.equal(formatKg(undefined), '待确认');
  assert.equal(formatKg('abc'), '待确认');
  // 计算仍用整数克：吨四位、件重只影响展示。
  assert.equal(formatTonnesText(320000), '0.3200 吨');
  assert.equal(formatTonnesText(301000), '0.3010 吨');
  const bucketView = require('../utils/bucket-view');
  const groups = bucketView.groupBuckets({
    buckets: [
      { key: 'k1', id: 'b1', batchId: 'x', grade: 'A', batchNoText: 'B1', gradeText: 'A', pieceWeightGrams: 320000, pieceWeightText: '320.0 千克', pieces: 10, alreadySelectedPieces: 2, availablePieces: 8, selectable: true },
    ],
  });
  assert.equal(groups[0].rows[0].stockText, '库存 10 件');
  assert.equal(groups[0].selectedText, '已选 2 件');
  assert.equal(groups[0].subtitle, '等级 A · 库存 10 件');
  const tooMany = bucketView.planTotalChange({
    items: [],
    lineId: 'line-1',
    sessionId: 'sess-1',
    bucket: { batchId: 'x', grade: 'A', pieceWeightGrams: 320000, pieces: 10 },
    targetTotal: 11,
    actor: 'operator1',
  });
  assert.equal(tooMany.ok, false);
  assert.equal(tooMany.error, '本组库存只有 10 件，最多可选 10 件');
  assert.deepEqual(forbiddenIn(tooMany.error), []);
});

test('R6 页面结构断言：本行记录聚合成员/精确撤回文案/换包确认上下文；选件重同车入口/业务语弹层；扫码标题与货主仓库', () => {
  const recordWxml = fs.readFileSync(path.join(ROOT, 'pages/line-record/index.wxml'), 'utf8');
  assert.ok(recordWxml.includes('{{item.actionLabel}}'), '撤回按钮必须使用按实际变化生成的文案');
  assert.ok(recordWxml.includes('bind:click="revokeItem" data-id="{{item.id}}"'));
  assert.ok(recordWxml.includes('bindtap="toggleMembers" data-id="{{item.id}}"'), '选件重聚合组可展开成员');
  assert.ok(recordWxml.includes('{{member.memberLabel}} · {{member.operatorText}}'));
  assert.ok(recordWxml.includes('{{member.quantityText}} · {{member.weightText}}'));
  assert.ok(recordWxml.includes('{{member.recordedAtText}}'));
  assert.ok(recordWxml.includes('{{member.relationText}}'));
  assert.equal(recordWxml.includes('撤回此包'), false, '选件重不得再写“撤回此包”却整项撤多件');
  assert.ok(recordWxml.includes('{{replaceDialog.customerName}} · {{replaceDialog.orderNo}} · {{replaceDialog.lineLabel}}'));
  assert.ok(recordWxml.includes('{{replaceDialog.methodLabel}} · {{replaceDialog.oldBarcode}} · {{replaceDialog.oldDetailText}} · {{replaceDialog.oldQuantityText}} · {{replaceDialog.oldWeightText}}'));

  const bucketWxml = fs.readFileSync(path.join(ROOT, 'pages/bucket/index.wxml'), 'utf8');
  const bucketJs = fs.readFileSync(path.join(ROOT, 'pages/bucket/index.js'), 'utf8');
  assert.ok(bucketWxml.includes('wx:if="{{!replaceMode && hasOtherSameVehicle}}" class="head-link" bindtap="openSwitchSheet">切换同车单据'));
  assert.ok(bucketWxml.includes('切换同车单据'));
  assert.ok(bucketWxml.includes('bindtap="chooseSwitchOrder"'));
  assert.equal(bucketWxml.includes('按差额一次保存'), false);
  assert.ok(bucketWxml.includes('确认后会一次更新本组总件数'));
  assert.ok(bucketWxml.includes('填写本组已选总件数'));
  assert.ok(bucketWxml.includes('待换包的原记录'));
  assert.ok(bucketWxml.includes('{{replaceSource.methodLabel}} · {{replaceSource.headline}} · {{replaceSource.quantityText}} · {{replaceSource.weightText}}'));
  assert.ok(bucketWxml.includes('{{context.customerName}} · {{context.orderNo}} · {{context.lineLabel}}'));
  assert.ok(bucketWxml.includes('{{replaceSource.detailText}} · {{replaceSource.operatorText}} · {{replaceSource.recordedAtText}}'));
  assert.ok(bucketWxml.includes('换包后的新记录'));
  assert.ok(bucketJs.includes("url: `/pages/detail/index?id=${encodeURIComponent(target.id)}`"));
  assert.equal(bucketJs.includes('openSwitchSheet'), true);

  const scanWxml = fs.readFileSync(path.join(ROOT, 'pages/scan/index.wxml'), 'utf8');
  const manualWxml = fs.readFileSync(path.join(ROOT, 'pages/manual/index.wxml'), 'utf8');
  const scanJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'pages/scan/index.json'), 'utf8'));
  assert.equal(scanJson.navigationBarTitleText, '扫码记录');
  assert.ok(scanWxml.includes('{{context.ownerName}} · {{context.warehouseName}}'));
  assert.ok(manualWxml.includes('{{context.ownerName}} · {{context.warehouseName}}'));
  assert.ok(scanWxml.includes('扫码成功即记 1 {{context.unit}}'));
  assert.ok(manualWxml.includes('包装上的完整条码'));
  assert.ok(manualWxml.includes("'记录 1 ' + context.unit"));
  assert.equal(scanWxml.includes('单包 {{item.pieceWeightText}}'), false);
  assert.equal(manualWxml.includes('单包 {{item.pieceWeightText}}'), false);
});
