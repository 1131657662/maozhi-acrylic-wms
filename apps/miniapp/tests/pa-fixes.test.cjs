/**
 * P13-WX PA 修复批定向测试（PA-01 / PA-02）。
 *
 * PA-01（小屏 Vant 双按钮行内部越界重叠）：
 * 1) 解析器自检：支持多行标签、属性顺序、单双引号、表达式内 `>`、裸属性/动态属性；
 * 2) 全量扫描 apps/miniapp/pages/**.wxml：凡 <van-button> 的 class 含 btn-grow，必须同时具备：
 *    a) 真值 block（裸 block / block="true" / block="{{true}}"）；缺失、false、{{false}} 或其他非真值失败；
 *    b) 内部宽度覆盖 custom-style="width: 100% !important; min-width: 0 !important;"（容忍大小写/空白/分号），
 *       因为微信原生 button 默认 184px 宽会压过单类 `.van-button--block{width:100%}`，只有 Vant rootStyle
 *       输出到内部 <button> inline style 的 !important 声明才能压过默认宽度；缺 width/缺 !important/夹带
 *       font-size/overflow 等规避声明均失败并给 file:line；
 * 3) 静态不变量：官方 block 样式（.van-button--block{display:flex;width:100%}）与 host 收缩（.btn-grow flex:1;min-width:0）
 *    保留，未用裁切隐藏/缩小字号/改 Vant 库规避；按钮文案完整保留。
 *
 * PA-02（库存搜索草稿关键词与结果快照不同步）：
 * 状态机覆盖：输入前初始态；编辑中（草稿变、已应用派生/列表/快照/请求数均不变、未应用提示出现）；
 * ownerChange/warehousePicked/onShow/retry/refresh 只用已应用关键词、不静默采用草稿；
 * searchNow 提交后 pending 不保留旧列表、成功/空结果/失败/校验阻断/重试均摘要-空态-列表-快照同源；
 * clearSearch / resetFilters / clearAllFilters 清空草稿与已应用并重载一次；applyFilters 提交草稿；
 * 空白/首尾空格沿用既有 plainText/trim 口径；scopeKey/snapshotParams/labelKey/明细/标签查询不泄漏草稿；
 * WXML 绑定未应用提示 state 且有既有 token 样式（320/390 不溢出：单行短文案 + 既有 token）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { STORAGE_KEYS } = require('../utils/constants');

const MINIAPP_DIR = path.join(__dirname, '..');
const PAGES_DIR = path.join(MINIAPP_DIR, 'pages');

function readMiniapp(rel) {
  return fs.readFileSync(path.join(MINIAPP_DIR, rel), 'utf8');
}

function cssRule(source, selector) {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) return '';
  const end = source.indexOf('}', start);
  return end < 0 ? '' : source.slice(start, end + 1);
}

// ---------------------------------------------------------------------------
// PA-01：WXML <van-button> 开始标签扫描与 block 真值判定
// ---------------------------------------------------------------------------

function listWxmlFiles(dir) {
  const out = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listWxmlFiles(full));
    else if (entry.name.endsWith('.wxml')) out.push(full);
  });
  return out.sort();
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

function parseAttributes(raw) {
  const attrs = [];
  let i = 0;
  const n = raw.length;
  while (i < n) {
    while (i < n && /\s/.test(raw[i])) i += 1;
    if (i >= n) break;
    if (raw[i] === '/') {
      i += 1;
      continue;
    }
    let name = '';
    while (i < n && !/[\s=/>]/.test(raw[i])) {
      name += raw[i];
      i += 1;
    }
    if (!name) {
      i += 1;
      continue;
    }
    while (i < n && /\s/.test(raw[i])) i += 1;
    let value = null; // null 表示裸属性（如 block / plain / disabled）
    if (raw[i] === '=') {
      i += 1;
      while (i < n && /\s/.test(raw[i])) i += 1;
      const quote = raw[i];
      if (quote === '"' || quote === "'") {
        i += 1;
        let v = '';
        while (i < n && raw[i] !== quote) {
          v += raw[i];
          i += 1;
        }
        i += 1;
        value = v;
      } else {
        let v = '';
        while (i < n && !/\s/.test(raw[i])) {
          v += raw[i];
          i += 1;
        }
        value = v;
      }
    }
    attrs.push({ name, value });
  }
  return attrs;
}

/** 扫描源码中全部 <van-button ...> 开始标签（跳过带引号属性内的 `>`，支持多行）。 */
function scanVanButtons(source) {
  const tags = [];
  const openRe = /<van-button(?=[\s/>])/g;
  let match;
  while ((match = openRe.exec(source))) {
    const start = match.index;
    let i = openRe.lastIndex;
    let quote = '';
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      i += 1;
    }
    if (i >= source.length) {
      throw new Error(`未闭合的 van-button 标签：line ${lineOf(source, start)}`);
    }
    const rawAttrs = source.slice(openRe.lastIndex, i);
    const text = source.slice(start, i + 1).replace(/\s+/g, ' ');
    tags.push({
      start,
      line: lineOf(source, start),
      selfClosing: /\/\s*$/.test(rawAttrs),
      attrs: parseAttributes(rawAttrs),
      tagText: text.length > 240 ? `${text.slice(0, 237)}...` : text,
    });
    openRe.lastIndex = i + 1;
  }
  return tags;
}

function attrOf(attrs, name) {
  return attrs.find((attr) => attr.name === name) || null;
}

function attrValue(attrs, name) {
  const attr = attrOf(attrs, name);
  return attr && attr.value !== null ? attr.value : '';
}

/** 真值 block：裸 block、block="true"、block="{{true}}"（允许花括号内空白）。其余一律非真值。 */
function isTruthyBlock(attr) {
  if (!attr) return false;
  if (attr.value === null) return true;
  const value = String(attr.value).replace(/\s+/g, '').trim();
  return value === 'true' || value === '{{true}}';
}

/**
 * PA-01 repair：只有 block 不够。Vant button 模板把 customStyle 交给 rootStyle 输出到内部原生
 * <button> 的 inline style（无 color 时 rootStyle 原样返回 customStyle）；微信原生 button 默认
 * width:184px 会压过单 class `.van-button--block{width:100%}`，所以每个 btn-grow van-button 必须
 * 同时声明 `width: 100% !important` 与 `min-width: 0 !important`（inline !important 压过默认样式）。
 * 允许大小写/空白/分号差异；禁止夹带 font-size/overflow/display/visibility 等规避声明。
 */
function innerWidthOverrideProblems(styleValue) {
  if (styleValue === null || styleValue === undefined || String(styleValue).trim() === '') {
    return ['custom-style 缺失（内部原生 button 无 inline width:100% !important，无法压过微信默认 184px）'];
  }
  const problems = [];
  const source = String(styleValue);
  if (/overflow\s*:\s*hidden|font-size\s*:|display\s*:\s*none|visibility\s*:\s*hidden/i.test(source)) {
    problems.push('custom-style 含裁切/隐藏/缩字号等规避声明');
  }
  const parsed = [];
  source
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean)
    .forEach((declaration) => {
      const idx = declaration.indexOf(':');
      if (idx < 0) return;
      parsed.push({
        prop: declaration.slice(0, idx).trim().toLowerCase(),
        value: declaration.slice(idx + 1).trim(),
      });
    });
  const widthDecls = parsed.filter((item) => item.prop === 'width');
  const lastWidth = widthDecls[widthDecls.length - 1];
  if (!lastWidth) {
    problems.push('custom-style 缺少 width:100% !important（仅 block 不足）');
  } else if (!/^100%\s*!\s*important$/i.test(lastWidth.value)) {
    problems.push(`custom-style width 不是 100% !important（实际 "${lastWidth.value}"）`);
  }
  const minWidthDecls = parsed.filter((item) => item.prop === 'min-width');
  const lastMinWidth = minWidthDecls[minWidthDecls.length - 1];
  if (!lastMinWidth) {
    problems.push('custom-style 缺少 min-width:0 !important');
  } else if (!/^0(?:px)?\s*!\s*important$/i.test(lastMinWidth.value)) {
    problems.push(`custom-style min-width 不是 0 !important（实际 "${lastMinWidth.value}"）`);
  }
  return problems;
}

function maskXmlComments(source) {
  return source.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
}

/** class 属性按空白分隔的静态/模板 token 判定是否含 btn-grow（不把 not-btn-grow 等误当命中）。 */
function classHasBtnGrow(value) {
  return String(value || '')
    .split(/\s+/)
    .some((token) => token === 'btn-grow' || /(^|[^\w-])btn-grow([^\w-]|$)/.test(token));
}

function scanGrowButtonsInSource(source) {
  const tags = scanVanButtons(maskXmlComments(source));
  return tags
    .filter((tag) => classHasBtnGrow(attrValue(tag.attrs, 'class')))
    .map((tag) => ({
      line: tag.line,
      tagText: tag.tagText,
      classValue: attrValue(tag.attrs, 'class'),
      blockAttr: attrOf(tag.attrs, 'block'),
      blockTruthy: isTruthyBlock(attrOf(tag.attrs, 'block')),
      customStyleAttr: attrOf(tag.attrs, 'custom-style'),
      customStyleValue: attrValue(tag.attrs, 'custom-style'),
      widthProblems: innerWidthOverrideProblems(attrValue(tag.attrs, 'custom-style')),
    }));
}

test('PA-01 解析器自检：多行/属性顺序/单双引号/表达式内 > /非真值 block 均按预期识别', () => {
  const sample = [
    '<van-button class="btn-grow" block>x</van-button>',
    "<van-button\n  size='small'\n  block='{{true}}'\n  class='btn-grow'\n>y</van-button>",
    '<van-button block="true" wx:if="{{a > b}}" class="plain btn-grow">z</van-button>',
    '<van-button class="btn-grow" block="{{false}}">f</van-button>',
    '<van-button class="btn-grow">m</van-button>',
    '<van-button class="btn-grow" block="false">f2</van-button>',
    '<van-button class="not-btn-grow" block>n</van-button>',
    '<!-- <van-button class="btn-grow">comment</van-button> -->',
    '<van-button block="{{ value }}" class="btn-grow" />',
  ].join('\n');
  const all = scanVanButtons(maskXmlComments(sample));
  assert.equal(all.length, 8, '注释内的标签不应计入');
  const grow = scanGrowButtonsInSource(sample);
  assert.equal(grow.length, 7, 'not-btn-grow 不是 btn-grow 类，不应计入');
  assert.deepEqual(
    grow.map((item) => item.line),
    [1, 2, 7, 8, 9, 10, 13],
    '行号保持真实（多行标签取开始行）',
  );
  assert.deepEqual(
    grow.map((item) => item.blockTruthy),
    [true, true, true, false, false, false, false],
    '裸 block/true/{{true}} 为真值；缺失/false/{{false}}/动态变量均非真值',
  );
  assert.equal(grow[2].classValue, 'plain btn-grow', '属性顺序不影响 class 解析');
  assert.ok(grow.filter((item) => item.blockTruthy).every((item) => item.tagText.includes('btn-grow')));

  // PA-01 repair：内部宽度覆盖解析器自检（大小写/空白/分号容忍；缺 !important/缺 width/缺 min-width/夹带规避均失败）。
  assert.deepEqual(innerWidthOverrideProblems('width: 100% !important; min-width: 0 !important;'), []);
  assert.deepEqual(innerWidthOverrideProblems('WIDTH:100%!important;MIN-WIDTH:0PX !important'), []);
  assert.deepEqual(innerWidthOverrideProblems('min-width: 0 !important; width: 100% ! important'), []);
  assert.ok(innerWidthOverrideProblems('width: 100%; min-width: 0 !important;').some((p) => p.includes('width 不是 100% !important')));
  assert.ok(innerWidthOverrideProblems('width: 100% !important;').some((p) => p.includes('min-width')));
  assert.ok(innerWidthOverrideProblems('min-width: 0 !important;').some((p) => p.includes('缺少 width')));
  assert.ok(
    innerWidthOverrideProblems('width: 100% !important; min-width: 0 !important; font-size: 10px;').some((p) =>
      p.includes('规避'),
    ),
  );
  assert.ok(innerWidthOverrideProblems('width: 100% !important; min-width: 0 !important; overflow: hidden;').length > 0);
  assert.ok(innerWidthOverrideProblems('').length > 0);
  assert.ok(innerWidthOverrideProblems(null).length > 0);
});

test('PA-01 结构回归：全量 pages/**/*.wxml 中 class 含 btn-grow 的 van-button 必须声明真值 block 与内部宽度覆盖', () => {
  const files = listWxmlFiles(PAGES_DIR);
  assert.ok(files.length >= 10, `应扫描到全部页面 WXML，实际 ${files.length}`);

  const found = [];
  const violations = [];
  const widthViolations = [];
  files.forEach((file) => {
    const raw = fs.readFileSync(file, 'utf8');
    const rel = path.relative(MINIAPP_DIR, file).split(path.sep).join('/');
    scanGrowButtonsInSource(raw).forEach((tag) => {
      found.push({ file: rel, ...tag });
      if (!tag.blockTruthy) {
        const blockDesc = tag.blockAttr ? JSON.stringify(tag.blockAttr.value) : '缺失';
        violations.push(`${rel}:${tag.line} block=${blockDesc} class="${tag.classValue}" → ${tag.tagText}`);
      }
      if (tag.widthProblems.length) {
        const styleDesc = tag.customStyleAttr ? JSON.stringify(tag.customStyleValue) : '缺失';
        widthViolations.push(
          `${rel}:${tag.line} custom-style=${styleDesc} [${tag.widthProblems.join('；')}] class="${tag.classValue}" → ${tag.tagText}`,
        );
      }
    });
  });

  assert.equal(
    violations.length,
    0,
    `以下随视口伸缩的 van-button 行未声明真值 block（Vant 内部 .van-button 不会跟随 host 收缩）：\n${violations.join('\n')}`,
  );
  assert.equal(
    widthViolations.length,
    0,
    `以下伸缩行 van-button 缺少能压过微信原生 button 默认 184px 的内部宽度覆盖（需 custom-style="width: 100% !important; min-width: 0 !important;"）：\n${widthViolations.join('\n')}`,
  );

  // 防“永真/空扫描”：必须命中审查点名的全部伸缩行（含原本已带 block 的 line-record 组行）。
  const byFile = {};
  found.forEach((item) => {
    byFile[item.file] = (byFile[item.file] || 0) + 1;
  });
  assert.deepEqual(byFile, {
    'pages/account-security/index.wxml': 2,
    'pages/bucket/index.wxml': 4,
    'pages/line-record/index.wxml': 7,
    'pages/manual/index.wxml': 2,
    'pages/mine/index.wxml': 4,
    'pages/review/index.wxml': 6,
    'pages/scan/index.wxml': 2,
    'pages/stock/index.wxml': 2,
  });
  assert.equal(found.length, 29);

  // 审查点名/同类伸缩行的控件必须都被扫描到且同时通过真值 block 与内部宽度覆盖断言。
  const mustHaveHandlers = [
    'verifyPending',
    'retryPending',
    'cancelTotal',
    'confirmTotal',
    'openReplace',
    'revokeItem',
    'closeReplace',
    'submitReplace',
    'goReviewFromPending',
    'clearPendingNotice',
    'reopenPending',
    'closeLabelDialog',
    'submitLabelFind',
  ];
  mustHaveHandlers.forEach((handler) => {
    assert.ok(
      found.some(
        (item) =>
          item.tagText.includes(`bind:click="${handler}"`) &&
          item.blockTruthy &&
          item.widthProblems.length === 0,
      ),
      `缺少已声明真值 block 与内部宽度覆盖的伸缩行控件：${handler}`,
    );
  });
  const growFiles = Array.from(new Set(found.map((item) => item.file))).sort();
  assert.deepEqual(growFiles, [
    'pages/account-security/index.wxml',
    'pages/bucket/index.wxml',
    'pages/line-record/index.wxml',
    'pages/manual/index.wxml',
    'pages/mine/index.wxml',
    'pages/review/index.wxml',
    'pages/scan/index.wxml',
    'pages/stock/index.wxml',
  ]);
});

test('PA-01 静态不变量：官方 block 与 host 收缩保留，无裁切/缩字规避，按钮文案完整', () => {
  const appWxss = readMiniapp('app.wxss');
  const growRule = cssRule(appWxss, '.btn-grow');
  assert.ok(growRule.includes('flex: 1;'), 'host 仍由 .btn-grow flex:1 伸缩');
  assert.ok(growRule.includes('min-width: 0;'), 'host 仍由 .btn-grow min-width:0 允许收缩');
  assert.equal(/overflow\s*:\s*hidden/.test(growRule), false, '禁止以 overflow:hidden 裁切规避');
  assert.equal(/font-size/.test(growRule), false, '禁止缩小字号规避');
  assert.equal(/display\s*:\s*none|visibility\s*:\s*hidden/.test(growRule), false);

  // Vant 1.11.7 官方 block prop → 内部 .van-button--block{display:flex;width:100%}；库源码未改动。
  const vantButtonJs = readMiniapp('miniprogram_npm/@vant/weapp/button/index.js');
  const vantButtonWxss = readMiniapp('miniprogram_npm/@vant/weapp/button/index.wxss');
  assert.match(vantButtonJs, /block:\s*Boolean/, 'Vant button 官方 prop 包含 block');
  assert.ok(
    vantButtonWxss.includes('.van-button--block{display:flex;width:100%}'),
    'Vant 官方 block 样式让内部按钮填满 host（width:100%）',
  );
  const vantButtonWxml = readMiniapp('miniprogram_npm/@vant/weapp/button/index.wxml');
  assert.ok(vantButtonWxml.includes('{ block, round, plain'), 'block 进入内部按钮 class 计算');
  // PA-01 repair：block 单 class 的 width:100% 被微信原生 button 默认 184px 压过；Vant 将 customStyle
  // 经 rootStyle 输出到内部 <button> 的 inline style（无 color prop 时 rootStyle 原样返回 customStyle）。
  assert.match(vantButtonJs, /customStyle:\s*String/, 'Vant button 官方 prop 包含 customStyle');
  assert.ok(
    vantButtonWxml.includes('style="{{ computed.rootStyle({ plain, color, customStyle }) }}"'),
    'Vant 模板把 customStyle 经 rootStyle 输出到内部 <button> 的 style',
  );
  const vantButtonWxs = readMiniapp('miniprogram_npm/@vant/weapp/button/index.wxs');
  assert.ok(vantButtonWxs.includes('function rootStyle(data)'), 'Vant rootStyle 存在');
  assert.ok(
    /if\s*\(\s*!data\.color\s*\)\s*{\s*return\s+data\.customStyle;\s*}/.test(vantButtonWxs),
    '无 color prop 时 rootStyle 原样返回 customStyle（inline style 进入内部原生 button）',
  );

  // 按钮文案不变（不删除/不缩短/不隐藏取消与主操作）。
  const expectedLabels = {
    'pages/account-security/index.wxml': ['>到复核页核对</van-button>'],
    'pages/bucket/index.wxml': [
      '>核对结果</van-button>',
      '>重试上一笔</van-button>',
      '>取消</van-button>',
      '>确定</van-button>',
    ],
    'pages/line-record/index.wxml': [
      '>核对结果</van-button>',
      '>重试上一笔</van-button>',
      '>换包</van-button>',
      '>取消</van-button>',
      '>确认换包</van-button>',
    ],
    'pages/manual/index.wxml': ['>核对结果</van-button>', '>重试上一笔</van-button>'],
    'pages/scan/index.wxml': ['>核对结果</van-button>', '>重试上一笔</van-button>'],
    'pages/review/index.wxml': [
      '>核对本趟记录</van-button>',
      '>重试上一笔</van-button>',
      '>撤回</van-button>',
      '>取消</van-button>',
      '>确认换包</van-button>',
    ],
    'pages/mine/index.wxml': [
      '>到复核页核对</van-button>',
      '>仅隐藏提示</van-button>',
      '>重新打开未确认提示</van-button>',
    ],
    'pages/stock/index.wxml': ['>取消</van-button>', '>查找库存</van-button>'],
  };
  Object.keys(expectedLabels).forEach((file) => {
    const source = readMiniapp(file);
    expectedLabels[file].forEach((label) => {
      assert.ok(source.includes(label), `${file} 缺少原有按钮文案：${label}`);
    });
  });
});

// ---------------------------------------------------------------------------
// PA-02：库存页状态机夹具（一致快照模拟服务）
// ---------------------------------------------------------------------------

const AS_OF = '2026-12-20T06:00:00.000Z';
const JC = '加成新材料有限公司';
const JL = '甲纶化纤有限公司';
const H22_NAME = '腈纶短纤（半消光）';
const H22_MODEL = 'H815D 2.2D×51mm';
const B28_NAME = '腈纶短纤（有光）';
const B28_MODEL = 'H815B 2.8D×64mm';
const D17_MODEL = 'H815D 1.7D×38mm';
const DRAFT_ZERO = '绝不存在的型号TEST';
const DRAFT_OTHER = '草稿未提交关键词XYZ';

function aggregateRow(key, warehouseCode, warehouseName, ownerCode, ownerName, productCode, productName, productModel, packages, weightGrams) {
  return {
    layer: 'aggregate',
    key,
    warehouseCode,
    warehouseName,
    ownerCode,
    ownerName,
    productCode,
    productName,
    productModel,
    packages,
    weightGrams,
  };
}

function bucketRow(key, warehouseCode, warehouseName, ownerCode, ownerName, productCode, productName, productModel, batchNo, grade, pieceWeightGrams, pieces) {
  return {
    layer: 'bucket',
    key,
    warehouseCode,
    warehouseName,
    ownerCode,
    ownerName,
    productCode,
    productName,
    productModel,
    batchNo,
    grade,
    pieceWeightGrams,
    pieces,
    weightGrams: pieceWeightGrams * pieces,
  };
}

const AGGREGATE_FIXTURE = [
  aggregateRow('agg-1', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 10, 3200000),
  aggregateRow('agg-2', 'WH2', '二号库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 5, 1600000),
  aggregateRow('agg-3', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815B-28', B28_NAME, B28_MODEL, 60, 19200000),
  aggregateRow('agg-4', 'WH1', '龙山库', 'S0002', JL, 'ACR-H815D-22', H22_NAME, H22_MODEL, 10, 3200000),
];

const BUCKET_FIXTURE = [
  bucketRow('b-01', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '一等品', 320000, 6),
  bucketRow('b-02', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '一等品', 320500, 4),
  bucketRow('b-03', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '一等品', 344300, 3),
  bucketRow('b-04', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '优等品', 320000, 2),
  bucketRow('b-05', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260318B', '二等品', 320000, 5),
  bucketRow('b-06', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260318B', '优等品', 320000, 3),
  bucketRow('b-07', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260318B', '一等品', 344300, 2),
  bucketRow('b-08', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, null, null, 320000, 1),
  bucketRow('b-09', 'WH2', '二号库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '一等品', 320000, 4),
  bucketRow('b-10', 'WH2', '二号库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '优等品', 320000, 2),
  bucketRow('b-11', 'WH2', '二号库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260318B', '二等品', 320000, 3),
  bucketRow('b-12', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-17', H22_NAME, D17_MODEL, 'JD260208A', '一等品', 300000, 2),
  bucketRow('b-13', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-17', H22_NAME, D17_MODEL, 'JD260208B', '合格品', 300500, 1),
  bucketRow('b-hb-01', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815B-28', B28_NAME, B28_MODEL, 'HB260101A', '一等品', 344300, 4),
];

const WAREHOUSES_RESPONSE = {
  asOf: AS_OF,
  aggregate: { packages: 85, weightGrams: 27200000, productCount: 3 },
  buckets: { pieces: 42, weightGrams: 13601200, productCount: 3 },
  warehouses: [
    {
      warehouseCode: 'WH1',
      warehouseName: '龙山库',
      aggregate: { packages: 80, weightGrams: 25600000, productCount: 3 },
      buckets: { pieces: 29, weightGrams: 9344000, productCount: 2 },
    },
    {
      warehouseCode: 'WH2',
      warehouseName: '二号库',
      aggregate: { packages: 5, weightGrams: 1600000, productCount: 1 },
      buckets: { pieces: 9, weightGrams: 2880000, productCount: 1 },
    },
  ],
};

function includesText(value, needle) {
  return String(value === null || value === undefined ? '' : value)
    .toLowerCase()
    .indexOf(String(needle).toLowerCase()) >= 0;
}

function parseQuery(url) {
  const index = url.indexOf('?');
  const query = {};
  if (index < 0) return query;
  url
    .slice(index + 1)
    .split('&')
    .forEach((pair) => {
      if (!pair) return;
      const eq = pair.indexOf('=');
      const key = decodeURIComponent(eq >= 0 ? pair.slice(0, eq) : pair);
      const value = decodeURIComponent(eq >= 0 ? pair.slice(eq + 1) : '');
      query[key] = value;
    });
  return query;
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function versionOf(payload) {
  return `sha256:${crypto.createHash('sha256').update(stableStringify(payload), 'utf8').digest('hex')}`;
}

function sumBy(rows, field) {
  return rows.reduce((total, row) => total + Number(row[field] || 0), 0);
}

function aggregateSummary(rows) {
  return {
    packages: sumBy(rows, 'packages'),
    weightGrams: sumBy(rows, 'weightGrams'),
    productCount: new Set(rows.map((row) => row.productCode)).size,
  };
}

function bucketSummary(rows) {
  return {
    pieces: sumBy(rows, 'pieces'),
    weightGrams: sumBy(rows, 'weightGrams'),
    productCount: new Set(rows.map((row) => row.productCode)).size,
  };
}

function rowInScope(row, query, isBucket) {
  if (query.owner && String(query.owner).split(',').filter(Boolean).indexOf(row.ownerCode) < 0) return false;
  if (query.ownerCode && row.ownerCode !== query.ownerCode) return false;
  if (query.warehouseCode && row.warehouseCode !== query.warehouseCode) return false;
  if (query.productCode && row.productCode !== query.productCode) return false;
  if (query.warehouse && !includesText(row.warehouseCode, query.warehouse) && !includesText(row.warehouseName, query.warehouse)) {
    return false;
  }
  if (query.product && !includesText(row.productCode, query.product) && !includesText(row.productName, query.product)) {
    return false;
  }
  if (query.keyword) {
    const fields = [row.ownerName, row.warehouseName, row.productCode, row.productName, row.productModel];
    if (isBucket) fields.push(row.batchNo);
    if (!fields.some((value) => includesText(value, query.keyword))) return false;
  }
  return true;
}

function createEnv() {
  const calls = [];
  const store = new Map([[STORAGE_KEYS.token, 'fixture-token']]);
  const state = {
    asOf: AS_OF,
    aggregate: JSON.parse(JSON.stringify(AGGREGATE_FIXTURE)),
    buckets: JSON.parse(JSON.stringify(BUCKET_FIXTURE)),
  };
  const limits = { aggregateRows: 200, bucketRows: 200, labelRows: 200 };
  const faults = { snapshot: null };
  const env = {
    calls,
    faults,
    state,
    unexpected: [],
    snapshotCalls: [],
    lastSnapshotVersion: '',
    lastSnapshotResponse: null,
    tamper: null,
  };

  const replyOk = (opts, data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });
  const replyError = (opts, fault) => {
    opts.success({
      statusCode: fault.status || 500,
      data: { code: fault.code || 'INTERNAL_ERROR', message: fault.message || '读取失败' },
    });
  };

  env.snapshot = (query) => {
    const aggregateRows = state.aggregate.filter((row) => rowInScope(row, query, false));
    const bucketRows = state.buckets.filter((row) => rowInScope(row, query, true));
    const labelText = query.label ? String(query.label) : '';
    const hasWeight = query.pieceWeightGrams !== undefined && query.pieceWeightGrams !== '';
    const labelRequested = Boolean(labelText) || hasWeight;
    let matched = [];
    if (labelRequested) {
      matched = bucketRows.filter((row) => {
        if (labelText && !(includesText(row.batchNo, labelText) || includesText(row.grade, labelText))) return false;
        if (hasWeight && Number(row.pieceWeightGrams) !== Number(query.pieceWeightGrams)) return false;
        return true;
      });
    }
    const aggregateComplete = aggregateRows.length <= limits.aggregateRows;
    const bucketComplete = bucketRows.length <= limits.bucketRows;
    const labelComplete = !labelRequested || matched.length <= limits.labelRows;
    const complete = aggregateComplete && bucketComplete && labelComplete;
    const payload = {
      complete,
      limits: Object.assign({}, limits),
      aggregate: {
        items: complete ? aggregateRows : [],
        total: aggregateRows.length,
        complete: aggregateComplete,
        summary: aggregateSummary(aggregateRows),
      },
      buckets: {
        items: complete ? bucketRows : [],
        total: bucketRows.length,
        complete: bucketComplete,
        summary: bucketSummary(bucketRows),
      },
      labelMatch: labelRequested
        ? {
            label: labelText || null,
            pieceWeightGrams: hasWeight ? Number(query.pieceWeightGrams) : null,
            items: complete ? matched : [],
            total: matched.length,
            complete: labelComplete,
            summary: bucketSummary(matched),
          }
        : null,
    };
    if (typeof env.tamper === 'function') env.tamper(payload);
    const result = Object.assign({ asOf: state.asOf, snapshotVersion: versionOf(payload) }, payload);
    env.lastSnapshotVersion = result.snapshotVersion;
    env.lastSnapshotResponse = result;
    return result;
  };

  env.request = (opts) => {
    calls.push({ kind: 'request', method: opts.method || 'GET', url: opts.url, data: opts.data });
    const url = opts.url;
    const query = parseQuery(url);
    if (/\/miniapp\/stock\/snapshot(\?|$)/.test(url)) {
      env.snapshotCalls.push(url);
      if (faults.snapshot) return replyError(opts, faults.snapshot);
      return replyOk(opts, env.snapshot(query));
    }
    if (/\/miniapp\/stock\/warehouses(\?|$)/.test(url)) {
      return replyOk(opts, WAREHOUSES_RESPONSE);
    }
    if (/\/stock\/buckets(\?|$)/.test(url) && !query.hasStock && !query.label) {
      const allRows = state.buckets.map((row) => Object.assign({}, row, { id: row.key }));
      return replyOk(opts, {
        items: allRows,
        total: allRows.length,
        page: 1,
        pageSize: 200,
        summary: bucketSummary(state.buckets),
        asOf: state.asOf,
      });
    }
    env.unexpected.push(url);
    return replyError(opts, { status: 599, message: `未模拟的请求：${url}` });
  };

  env.wx = {
    getStorageSync(key) {
      return store.has(key) ? store.get(key) : '';
    },
    setStorageSync(key, value) {
      store.set(key, value);
    },
    removeStorageSync(key) {
      store.delete(key);
    },
    reLaunch(opts) {
      calls.push({ kind: 'reLaunch', opts });
    },
    navigateTo(opts) {
      calls.push({ kind: 'navigateTo', opts });
    },
    switchTab(opts) {
      calls.push({ kind: 'switchTab', opts });
    },
    showToast(opts) {
      calls.push({ kind: 'toast', opts });
    },
    showModal(opts) {
      calls.push({ kind: 'modal', opts });
    },
    stopPullDownRefresh() {
      calls.push({ kind: 'stopPullDownRefresh' });
    },
    getAccountInfoSync() {
      return { miniProgram: { envVersion: 'develop' } };
    },
    request(opts) {
      env.request(opts);
      return { abort() {} };
    },
  };
  global.wx = env.wx;
  return env;
}

function snapshotUrls(env) {
  return env.calls
    .filter((call) => call.kind === 'request' && /\/miniapp\/stock\/snapshot(\?|$)/.test(call.url))
    .map((call) => call.url);
}

function requestCount(env) {
  return env.calls.filter((call) => call.kind === 'request').length;
}

function instantiate(pagePath) {
  let captured = null;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(MINIAPP_DIR, `${pagePath}.js`);
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, `${pagePath} 未调用 Page()`);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function setData(patch, callback) {
    Object.assign(this.data, patch);
    if (typeof callback === 'function') callback();
  };
  return page;
}

async function flush(rounds = 60) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    for (let j = 0; j < 20; j += 1) await Promise.resolve();
  }
}

async function openStockPage() {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  return { env, page };
}

/** 点击商品卡：库存列表只 navigateTo；从 URL 参数实例化独立明细原生页。 */
function openDetailFrom(listPage, env, index) {
  const before = env.calls.filter((call) => call.kind === 'navigateTo').length;
  listPage.openGroup({ currentTarget: { dataset: { index } } });
  const navs = env.calls.filter((call) => call.kind === 'navigateTo');
  assert.equal(navs.length, before + 1, 'openGroup 应仅 navigateTo 一次独立明细页');
  const url = navs[navs.length - 1].opts.url;
  assert.match(url, /^\/pages\/stock-detail\/index(\?|$)/);
  const options = {};
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
  query
    .split('&')
    .filter(Boolean)
    .forEach((pair) => {
      const at = pair.indexOf('=');
      const key = at >= 0 ? pair.slice(0, at) : pair;
      const value = at >= 0 ? pair.slice(at + 1) : '';
      options[decodeURIComponent(key)] = value;
    });
  const detailPage = instantiate('pages/stock-detail/index');
  detailPage.onLoad(options);
  return { detailPage, options, url };
}

/** 系统导航返回：明细页卸载，库存列表 onShow 重载。 */
function backToStockList(detailPage, listPage) {
  detailPage.onUnload();
  listPage.onShow();
}

/** 已应用派生快照（用于断言草稿编辑前后完全不变）。 */
function appliedView(page) {
  return {
    appliedKeyword: page.data.appliedKeyword,
    appliedFilterText: page.data.appliedFilterText,
    activeFilterCount: page.data.activeFilterCount,
    filterButtonText: page.data.filterButtonText,
    filterLabel: page.data.filterLabel,
    clearableEmpty: page.data.clearableEmpty,
    groups: JSON.stringify(page.data.groups),
    snapshotVersion: page.data.snapshotVersion,
    snapshotReady: page.data.snapshotReady,
    groupCountText: page.data.groupCountText,
    overviewAggregatePackagesText: page.data.overviewAggregatePackagesText,
    overviewBucketPiecesText: page.data.overviewBucketPiecesText,
    hasActiveConditions: page.hasActiveConditions(),
  };
}

function assertNeutralPending(page) {
  assert.equal(page.data.loading, true, '提交/重载后先进入加载态');
  assert.equal(page.data.groups.length, 0, '加载中不得保留旧列表');
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.snapshotVersion, '');
  assert.equal(page.data.groupCountText, '—');
  assert.equal(page.data.overviewAggregatePackagesText, '—');
  assert.equal(page.data.overviewBucketPiecesText, '—');
  assert.equal(page.data.aggregateItems.length, 0);
  assert.equal(page.data.bucketItems.length, 0);
}

// ---------------------------------------------------------------------------
// PA-02 测试
// ---------------------------------------------------------------------------

test('PA-02 静态：WXML 绑定未应用提示 state（位于库存工具区、非仅筛选面板内），样式走既有 token', () => {
  const stockWxml = readMiniapp('pages/stock/index.wxml');
  const stockWxss = readMiniapp('pages/stock/index.wxss');
  const stockJs = readMiniapp('pages/stock/index.js');

  // 提示 state 在页面 data 与 keywordChanged/WXML 中一致。
  assert.match(stockJs, /keywordDraftDirty:\s*false/);
  assert.ok(stockJs.includes('keywordDraftDirty: stockView.plainText(value) !== stockView.plainText(this.data.appliedKeyword)'));
  assert.ok(stockWxml.includes('wx:if="{{keywordDraftDirty}}"'), 'WXML 必须绑定未应用提示 state');
  assert.ok(stockWxml.includes('class="draft-hint"'));
  assert.ok(stockWxml.includes('关键词尚未应用，按搜索键查询'), '草稿≠已应用时给出明确可见的未应用/按搜索键查询提示');
  assert.ok(stockJs.includes("appliedKeyword: ''"));
  // 提示位于 .stock-tools 内、汇总之前，且不受 filtersOpen 限制（筛选面板展开时同样可见）。
  const toolsStart = stockWxml.indexOf('<view class="stock-tools">');
  const toolsEnd = stockWxml.indexOf('<!-- 两类库存的服务端汇总');
  const hintIndex = stockWxml.indexOf('wx:if="{{keywordDraftDirty}}"');
  assert.ok(toolsStart >= 0 && toolsEnd > toolsStart && hintIndex > toolsStart && hintIndex < toolsEnd);
  const filterPanelEnd = stockWxml.indexOf('class="applied-line"');
  assert.ok(filterPanelEnd > 0 && hintIndex > filterPanelEnd, '提示挂在已应用条件行之后、筛选面板之外');

  // 只读文案 + 既有 token；无新字体/裸色值；短文案单行可容纳 320/390。
  const hintRule = cssRule(stockWxss, '.draft-hint');
  assert.ok(hintRule.length > 0, '缺少 .draft-hint 样式');
  assert.match(hintRule, /color:\s*var\(--color-warning\);/);
  assert.match(hintRule, /background:\s*var\(--color-warning-soft\);/);
  assert.match(hintRule, /font-size:\s*var\(--font-small\);/);
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(hintRule), false, '提示样式不得出现裸色值');
  assert.equal(/font-family\s*:/.test(hintRule), false, '提示样式不得引入新字体');
  const hintText = '关键词尚未应用，按搜索键查询';
  assert.ok(hintText.length * 12 + 20 + 28 <= 320, '320 逻辑宽度内单行可容纳（12px 字号 + 内边距 + 页边距）');
  const hintTextRule = cssRule(stockWxss, '.draft-hint-text');
  assert.ok(hintTextRule.length > 0, '缺少 .draft-hint-text 样式');
  assert.ok(hintTextRule.includes('word-break: break-word'));
  assert.ok(stockWxml.includes('<text class="draft-hint-text">'));
  // 只读提示：不含 bindtap/bind:tap 触发自动查询。
  const hintBlock = stockWxml.slice(stockWxml.indexOf('class="draft-hint"') - 40, stockWxml.indexOf('</view>', hintIndex) + 7);
  assert.equal(/bindtap|bind:tap|catchtap/.test(hintBlock), false, '未应用提示为只读文案，不触发查询');

  // 已应用摘要行本身保持原结构（回归）。
  assert.ok(stockWxml.includes('<text class="applied-text ellipsis grow">{{appliedFilterText}}</text>'));
  assert.ok(stockWxml.includes('<van-search'));
  assert.ok(stockWxml.includes('bind:search="searchNow"'));
  assert.ok(stockWxml.includes('bind:change="keywordChanged"'));
  assert.ok(stockWxml.includes('bind:clear="clearSearch"'));
});

test('PA-02 静态：keywordChanged 只写草稿/提示，不写已应用派生；已应用派生与请求键只读 appliedKeyword', () => {
  const stockJs = readMiniapp('pages/stock/index.js');
  const methodBody = (startMarker, endMarker) => {
    const start = stockJs.indexOf(startMarker);
    assert.ok(start >= 0, `缺少方法：${startMarker}`);
    const end = stockJs.indexOf(endMarker, start);
    assert.ok(end > start, `缺少方法结束标记：${endMarker}`);
    return stockJs.slice(start, end);
  };
  const keywordChangedBody = methodBody('keywordChanged(event) {', 'commitKeywordDraft() {');
  assert.equal(keywordChangedBody.includes('updateFilterMeta'), false, '编辑草稿不得更新已应用摘要/计数/空态');
  assert.equal(/\.load\(|searchNow|requestSnapshot/.test(keywordChangedBody), false, '编辑草稿不得触发查询');
  assert.ok(keywordChangedBody.includes('keywordDraftDirty'));

  const updateMetaBody = methodBody('updateFilterMeta(patch) {', 'hasActiveConditions() {');
  assert.ok(updateMetaBody.includes('next.keyword = stockView.plainText(this.data.appliedKeyword);'));
  assert.equal(updateMetaBody.includes('this.data.keyword'), false, '已应用摘要/计数/清空态不得读取草稿 keyword');

  const activeBody = methodBody('hasActiveConditions() {', 'toggleFilters() {');
  assert.ok(activeBody.includes('stockView.plainText(this.data.appliedKeyword)'));
  assert.equal(activeBody.includes('this.data.keyword'), false);

  const scopeBody = methodBody('scopeKey() {', 'labelKey() {');
  assert.ok(scopeBody.includes('stockView.plainText(this.data.appliedKeyword)'));
  assert.equal(scopeBody.includes('this.data.keyword'), false);

  const paramsBody = methodBody('snapshotParams(selection) {', 'async requestSnapshot(');
  assert.ok(paramsBody.includes('keyword: stockView.plainText(this.data.appliedKeyword)'));
  assert.equal(paramsBody.includes('this.data.keyword'), false, '请求参数不得读取草稿 keyword');

  const commitBody = methodBody('commitKeywordDraft() {', 'ownerChange(event) {');
  assert.ok(commitBody.includes('appliedKeyword: String(this.data.keyword || \'\')'));
  assert.ok(commitBody.includes('keywordDraftDirty: false'));
  assert.equal(commitBody.includes('.load('), false, 'commit 只提交状态并同步摘要，不自行发请求');
});

test('PA-02 (a) 初始态：输入前无草稿、无提示、已应用为空，首屏一致快照', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  assertNeutralPending(page);
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.filterButtonText, '筛选');
  assert.equal(page.data.filterLabel, '更多筛选');
  assert.equal(page.data.clearableEmpty, false);
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.equal(page.data.groupCountText, '4 项商品 · 2 个仓库');
  assert.equal(snapshotUrls(env).length, 1);
  assert.match(snapshotUrls(env)[0], /\/api\/v1\/miniapp\/stock\/snapshot$/);
  assert.equal(env.unexpected.length, 0);
  assert.equal(page.snapshotParams().keyword, undefined);
  assert.deepEqual(page.snapshotParams(), {});
});

test('PA-02 (b) 编辑中：keywordChanged 只改草稿与提示，不改已应用摘要/计数/列表/快照，不发请求', async () => {
  const { env, page } = await openStockPage();
  const before = appliedView(page);
  const requestsBefore = requestCount(env);
  const snapshotsBefore = snapshotUrls(env).length;

  page.keywordChanged({ detail: DRAFT_ZERO });
  assert.equal(page.data.keyword, DRAFT_ZERO, '输入框草稿更新');
  assert.equal(page.data.keywordDraftDirty, true, '草稿≠已应用 → 未应用提示出现');
  assert.deepEqual(appliedView(page), before, '已应用派生/列表/快照版本全部保持不变');
  assert.equal(page.data.groups.length, 4, '旧列表仍是旧已应用条件的快照（不带草稿）');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.equal(requestCount(env), requestsBefore, '编辑草稿不发任何请求');
  assert.equal(snapshotUrls(env).length, snapshotsBefore);
  assert.equal(JSON.stringify(page.data).includes(`"appliedFilterText":"${DRAFT_ZERO}"`), false);

  // 继续编辑：仍不发请求、不改派生；改回与已应用一致（空）时提示消失。
  page.keywordChanged({ detail: `${DRAFT_ZERO}2` });
  assert.equal(page.data.keyword, `${DRAFT_ZERO}2`);
  assert.equal(page.data.keywordDraftDirty, true);
  assert.deepEqual(appliedView(page), before);
  assert.equal(requestCount(env), requestsBefore);
  page.keywordChanged({ detail: '' });
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.keywordDraftDirty, false, '草稿与已应用相同 → 提示消失');
  assert.deepEqual(appliedView(page), before);
  assert.equal(requestCount(env), requestsBefore);
  assert.equal(env.unexpected.length, 0);
});

test('PA-02 (c) 草稿态触发 ownerChange / warehousePicked / onShow：只用已应用关键词，草稿保留并继续提示', async () => {
  const { env, page } = await openStockPage();
  page.keywordChanged({ detail: DRAFT_ZERO });
  assert.equal(page.data.keywordDraftDirty, true);
  const requestsBeforeOwner = requestCount(env);

  // 货主即时筛选：pending 先中性清空；请求只用已应用关键词（空），不采用草稿。
  page.ownerChange({ detail: { value: 1 } });
  assertNeutralPending(page);
  await flush();
  assert.equal(requestCount(env), requestsBeforeOwner + 1);
  let lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /\/miniapp\/stock\/snapshot\?owner=S0001$/);
  assert.equal(lastUrl.includes('keyword='), false, 'ownerChange 不得把草稿带入请求');
  assert.equal(page.data.ownerCode, 'S0001');
  assert.equal(page.data.keyword, DRAFT_ZERO, '草稿保留在输入框');
  assert.equal(page.data.keywordDraftDirty, true, '未应用提示仍在');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.appliedFilterText, JC, '已应用摘要只含已应用条件（货主）');
  assert.equal(page.data.appliedFilterText.includes(DRAFT_ZERO), false);
  assert.equal(page.data.activeFilterCount, 1);
  assert.equal(page.data.filterButtonText, '筛选 1');
  assert.equal(page.data.filterLabel, '更多筛选（1）');
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(page.data.groups.length, 3, '只按已应用货主过滤后的快照');
  assert.equal(JSON.stringify(page.data.groups).includes(DRAFT_ZERO), false);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);

  // 编辑为另一草稿 → warehousePicked 同样不采用草稿。
  page.keywordChanged({ detail: DRAFT_OTHER });
  assert.equal(page.data.keywordDraftDirty, true);
  const requestsBeforeWh = requestCount(env);
  page.warehousePicked({ detail: { value: 2 } });
  assertNeutralPending(page);
  await flush();
  assert.equal(requestCount(env), requestsBeforeWh + 1);
  lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /owner=S0001&warehouseCode=WH2$/);
  assert.equal(lastUrl.includes('keyword='), false, 'warehousePicked 不得把草稿带入请求');
  assert.equal(page.data.warehouseCode, 'WH2');
  assert.equal(page.data.keyword, DRAFT_OTHER);
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.appliedFilterText, `${JC} · 二号库`);
  assert.equal(page.data.appliedFilterText.includes(DRAFT_OTHER), false);
  assert.equal(page.data.activeFilterCount, 2);
  assert.equal(page.data.filterButtonText, '筛选 2');
  assert.equal(page.data.filterLabel, '更多筛选（2）');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815D-22');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.equal(page.scopeKey().includes(DRAFT_OTHER), false, 'scopeKey 不含草稿');
  assert.ok(page.scopeKey().includes('"WH2"'));
  assert.equal(page.labelKey().includes(DRAFT_OTHER), false, 'labelKey 不含草稿');
  assert.equal(page.snapshotParams().keyword, undefined, 'snapshotParams 不含草稿');

  // onShow 重载：同样只用已应用关键词，草稿与提示保留。
  const requestsBeforeShow = requestCount(env);
  page.onShow();
  assertNeutralPending(page);
  await flush();
  assert.equal(requestCount(env), requestsBeforeShow + 1);
  lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /owner=S0001&warehouseCode=WH2$/);
  assert.equal(lastUrl.includes('keyword='), false, 'onShow 不得把草稿带入请求');
  assert.equal(page.data.keyword, DRAFT_OTHER);
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, `${JC} · 二号库`);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815D-22');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);

  // refreshListView 从当前快照重建且不改已应用摘要。
  page.refreshListView();
  assert.equal(page.data.keyword, DRAFT_OTHER);
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, `${JC} · 二号库`);
  assert.equal(requestCount(env), requestsBeforeShow + 1, 'refreshListView 不额外发请求');
  assert.equal(env.unexpected.length, 0);
});

test('PA-02 (d) searchNow 提交草稿：pending 中性清空，成功后新摘要/列表/空态/快照同源，提示消失', async () => {
  const { env, page } = await openStockPage();
  const oldVersion = page.data.snapshotVersion;
  const requestsBefore = requestCount(env);

  page.keywordChanged({ detail: 'H815B' });
  assert.equal(requestCount(env), requestsBefore, '输入不触发查询');
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, '');

  page.searchNow();
  // await 之前：立即进入加载态、旧列表不可见、摘要已切到新已应用词（同一已应用状态）。
  assertNeutralPending(page);
  assert.equal(page.data.keyword, 'H815B');
  assert.equal(page.data.appliedKeyword, 'H815B');
  assert.equal(page.data.keywordDraftDirty, false, '提交后提示消失');
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.activeFilterCount, 1);
  assert.equal(page.data.filterButtonText, '筛选 1');
  assert.equal(page.data.filterLabel, '更多筛选（1）');
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(page.data.error, '');
  assert.equal(requestCount(env), requestsBefore + 1, 'searchNow 恰好发起一次请求');
  let urls = snapshotUrls(env);
  assert.match(urls[urls.length - 1], /\/miniapp\/stock\/snapshot\?keyword=H815B$/);

  await flush();
  assert.equal(requestCount(env), requestsBefore + 1, '成功后仍只一次请求');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.groups.length, 1, '列表为新关键词的一致快照');
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');
  assert.equal(page.data.groupCountText, '1 项商品 · 1 个仓库');
  assert.equal(page.data.overviewAggregatePackagesText, '60 包');
  assert.equal(page.data.overviewBucketPiecesText, '4 件');
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.appliedKeyword, 'H815B');
  assert.equal(page.data.keyword, 'H815B');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.notEqual(page.data.snapshotVersion, oldVersion);
  assert.equal(env.lastSnapshotResponse.aggregate.items.every((row) => includesText(row.productModel, 'H815B') || includesText(row.productCode, 'H815B')), true);

  // 零结果空态：与已应用词、快照版本同源；旧列表不残留。
  const requestsBeforeEmpty = requestCount(env);
  const versionBeforeEmpty = page.data.snapshotVersion;
  page.keywordChanged({ detail: DRAFT_ZERO });
  assert.equal(page.data.groups.length, 1, '草稿未提交时仍显示上一次已应用快照');
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(requestCount(env), requestsBeforeEmpty);
  page.searchNow();
  assertNeutralPending(page);
  assert.equal(page.data.appliedFilterText, DRAFT_ZERO);
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(requestCount(env), requestsBeforeEmpty + 1);
  await flush();
  assert.equal(requestCount(env), requestsBeforeEmpty + 1);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.clearableEmpty, true, '零结果空态保留既有清除筛选入口');
  assert.equal(page.data.appliedFilterText, DRAFT_ZERO);
  assert.equal(page.data.appliedKeyword, DRAFT_ZERO);
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.groupCountText, '0 项商品 · 0 个仓库');
  assert.equal(page.data.overviewAggregatePackagesText, '0 包');
  assert.equal(page.data.overviewBucketPiecesText, '0 件');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.notEqual(page.data.snapshotVersion, versionBeforeEmpty);
  urls = snapshotUrls(env);
  assert.equal(decodeURIComponent(urls[urls.length - 1]).endsWith(`keyword=${DRAFT_ZERO}`), true);
  assert.equal(env.unexpected.length, 0);
});

test('PA-02 (e) 失败/校验阻断与重试：错误态不显示旧列表，摘要与已应用词一致；重试只用已应用词，期间改草稿不影响', async () => {
  const { env, page } = await openStockPage();
  const oldVersion = page.data.snapshotVersion;

  // 新关键词请求失败（网络/业务错误）。
  env.faults.snapshot = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  const requestsBefore = requestCount(env);
  page.keywordChanged({ detail: 'H815B' });
  page.searchNow();
  assertNeutralPending(page);
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(requestCount(env), requestsBefore + 1);
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '库存读取失败');
  assert.equal(page.data.groups.length, 0, '失败后不得展示旧列表为新结果');
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.snapshotVersion, '');
  assert.equal(page.data.groupCountText, '—');
  assert.equal(page.data.appliedFilterText, 'H815B', '失败态已应用摘要与新应用词一致');
  assert.equal(page.data.appliedKeyword, 'H815B');
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(page.data.keywordDraftDirty, false);
  assert.ok(env.calls.some((call) => call.kind === 'toast' && call.opts.title === '库存读取失败'));
  assert.match(snapshotUrls(env).pop(), /\/miniapp\/stock\/snapshot\?keyword=H815B$/);

  // 失败期间编辑草稿：摘要/请求不变；重试仍使用已应用词（H815B），不采用草稿。
  page.keywordChanged({ detail: DRAFT_ZERO });
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.keyword, DRAFT_ZERO);
  assert.equal(page.data.error, '库存读取失败');
  assert.equal(requestCount(env), requestsBefore + 1, '失败期间编辑草稿不发请求');
  env.faults.snapshot = null;
  page.retry();
  assertNeutralPending(page);
  assert.equal(page.data.error, '');
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(requestCount(env), requestsBefore + 2);
  await flush();
  assert.equal(requestCount(env), requestsBefore + 2);
  let lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /\/miniapp\/stock\/snapshot\?keyword=H815B$/);
  assert.equal(lastUrl.includes(encodeURIComponent(DRAFT_ZERO)), false, '重试不得泄漏草稿');
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.notEqual(page.data.snapshotVersion, oldVersion);
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.keyword, DRAFT_ZERO, '草稿仍保留在输入框');
  assert.equal(page.data.keywordDraftDirty, true, '草稿与已应用仍不同 → 提示保留');

  // 校验阻断（行/汇总不一致）：拒绝展示、无旧列表，摘要仍与新应用词同源；去掉篡改后重试恢复。
  env.tamper = (payload) => {
    payload.aggregate.summary.packages += 1;
  };
  page.searchNow();
  assertNeutralPending(page);
  assert.equal(page.data.appliedKeyword, DRAFT_ZERO);
  assert.equal(page.data.appliedFilterText, DRAFT_ZERO);
  assert.equal(page.data.keywordDraftDirty, false);
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.snapshotBlocked, true);
  assert.equal(page.data.snapshotBlockedKind, 'invalid');
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.snapshotVersion, '');
  assert.equal(page.data.appliedFilterText, DRAFT_ZERO);
  assert.equal(page.data.clearableEmpty, true);
  env.tamper = null;
  page.retry();
  await flush(120);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.groups.length, 0, '已应用词为零结果，重试后仍是一致零结果');
  assert.equal(page.data.groupCountText, '0 项商品 · 0 个仓库');
  assert.equal(page.data.appliedFilterText, DRAFT_ZERO);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.equal(env.unexpected.length, 0);
});

test('PA-02 (f) clearSearch：清空草稿+已应用并只重载一次，摘要/提示清空、列表恢复', async () => {
  const { env, page } = await openStockPage();
  page.keywordChanged({ detail: 'H815B' });
  page.searchNow();
  await flush();
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.appliedKeyword, 'H815B');

  // 先编辑为未提交草稿，再点清除：草稿与已应用一起清空。
  page.keywordChanged({ detail: DRAFT_OTHER });
  assert.equal(page.data.keywordDraftDirty, true);
  const requestsBefore = requestCount(env);
  const versionBefore = page.data.snapshotVersion;
  page.clearSearch();
  assertNeutralPending(page);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.filterButtonText, '筛选');
  assert.equal(page.data.filterLabel, '更多筛选');
  assert.equal(page.data.clearableEmpty, false);
  assert.equal(requestCount(env), requestsBefore + 1, 'clearSearch 恰好重载一次');
  const lastUrl = snapshotUrls(env).pop();
  assert.equal(lastUrl.includes('keyword='), false, '清除后请求不带 keyword');
  await flush();
  assert.equal(requestCount(env), requestsBefore + 1);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.groups.length, 4, '列表恢复全部库存');
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.notEqual(page.data.snapshotVersion, versionBefore);
  assert.equal(env.unexpected.length, 0);
});

test('PA-02 (g) applyFilters 提交草稿并单次重载；resetFilters / clearAllFilters 同时清空草稿与已应用', async () => {
  const { env, page } = await openStockPage();
  // 先应用货主筛选（已应用条件），再输入关键词草稿，applyFilters 一并提交且只发一次请求。
  page.ownerChange({ detail: { value: 1 } });
  await flush();
  assert.equal(page.data.appliedFilterText, JC);
  let before = requestCount(env);
  page.toggleFilters();
  assert.equal(page.data.filtersOpen, true);
  page.keywordChanged({ detail: 'H815B' });
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, JC, '草稿未提交不改已应用摘要');
  assert.equal(requestCount(env), before, '编辑草稿不发请求');
  page.applyFilters();
  assert.equal(page.data.filtersOpen, false);
  assertNeutralPending(page);
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedKeyword, 'H815B');
  assert.equal(page.data.appliedFilterText, `${JC} · H815B`);
  assert.equal(page.data.activeFilterCount, 2);
  assert.equal(page.data.filterButtonText, '筛选 2');
  assert.equal(page.data.filterLabel, '更多筛选（2）');
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(requestCount(env), before + 1, 'applyFilters 只发一次请求');
  let lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /owner=S0001&keyword=H815B$/);
  await flush();
  assert.equal(requestCount(env), before + 1);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');
  assert.equal(page.data.appliedFilterText, `${JC} · H815B`);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);

  // resetFilters：草稿与已应用关键词（连同其他筛选）一起清空并重载一次。
  page.keywordChanged({ detail: DRAFT_OTHER });
  assert.equal(page.data.keywordDraftDirty, true);
  before = requestCount(env);
  let versionBefore = page.data.snapshotVersion;
  page.resetFilters();
  assertNeutralPending(page);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.filterButtonText, '筛选');
  assert.equal(page.data.filterLabel, '更多筛选');
  assert.equal(page.data.clearableEmpty, false);
  assert.equal(page.data.ownerCode, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(requestCount(env), before + 1, 'resetFilters 只重载一次');
  lastUrl = snapshotUrls(env).pop();
  assert.equal(/[?&]keyword=/.test(lastUrl), false);
  assert.equal(lastUrl.includes('owner='), false);
  await flush();
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.notEqual(page.data.snapshotVersion, versionBefore);

  // clearAllFilters：同样同时清空草稿与已应用并重载一次。
  page.keywordChanged({ detail: 'H815B' });
  page.searchNow();
  await flush();
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.appliedKeyword, 'H815B');
  page.keywordChanged({ detail: DRAFT_ZERO });
  assert.equal(page.data.keywordDraftDirty, true);
  before = requestCount(env);
  versionBefore = page.data.snapshotVersion;
  page.clearAllFilters();
  assertNeutralPending(page);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.filterButtonText, '筛选');
  assert.equal(page.data.clearableEmpty, false);
  assert.equal(requestCount(env), before + 1);
  assert.equal(/[?&]keyword=/.test(snapshotUrls(env).pop()), false);
  await flush();
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.notEqual(page.data.snapshotVersion, versionBefore);
  assert.equal(env.unexpected.length, 0);
});

test('PA-02 (h) 空白/首尾空格：沿用既有 plainText/trim 口径，空白草稿不误报、不生成空关键词参数', async () => {
  const { env, page } = await openStockPage();
  const baseline = appliedView(page);
  const requestsBefore = requestCount(env);

  // 仅空格草稿 vs 已应用空：trim 后相同 → 不算脏、无提示、不发请求、不改派生。
  page.keywordChanged({ detail: '   ' });
  assert.equal(page.data.keyword, '   ');
  assert.equal(page.data.keywordDraftDirty, false, '仅空格与空已应用按 trim 比较相同');
  assert.deepEqual(appliedView(page), baseline);
  assert.equal(requestCount(env), requestsBefore);

  // 提交仅空格：已应用存入草稿原文，但摘要/计数/请求均按 trim 口径视为空。
  page.searchNow();
  assertNeutralPending(page);
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.keyword, '   ');
  assert.equal(page.data.appliedKeyword, '   ');
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.filterButtonText, '筛选');
  assert.equal(page.data.filterLabel, '更多筛选');
  assert.equal(page.data.clearableEmpty, false);
  await flush();
  let lastUrl = snapshotUrls(env).pop();
  assert.equal(lastUrl.includes('keyword='), false, '纯空白已应用关键词不得生成空参数');
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.clearableEmpty, false);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);

  // 首尾空格：草稿 ' H815B ' 相对已应用空白 → 脏；提交后请求/摘要按 trim 为 H815B。
  page.keywordChanged({ detail: ' H815B ' });
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, '');
  const beforeTrimSearch = requestCount(env);
  page.searchNow();
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedKeyword, ' H815B ');
  assert.equal(page.data.keyword, ' H815B ', '输入框保留用户原文');
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.activeFilterCount, 1);
  await flush();
  assert.equal(requestCount(env), beforeTrimSearch + 1);
  lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /\/miniapp\/stock\/snapshot\?keyword=H815B$/);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');
  assert.equal(page.data.clearableEmpty, true);
  const trimmedAppliedView = appliedView(page);

  // 仅首尾空格差异（'H815B' / 'H815B ' / ' H815B'）→ 与已应用 trim 相同，不脏、无提示、无新请求。
  ['H815B', 'H815B ', ' H815B'].forEach((variant) => {
    page.keywordChanged({ detail: variant });
    assert.equal(page.data.keyword, variant);
    assert.equal(page.data.keywordDraftDirty, false, `trim 后相同不应提示未应用：${JSON.stringify(variant)}`);
    assert.deepEqual(appliedView(page), trimmedAppliedView);
    assert.equal(requestCount(env), beforeTrimSearch + 1);
  });
  // 真正不同 → 脏，但已应用摘要/列表/版本仍未变。
  page.keywordChanged({ detail: 'H815B 其他' });
  assert.equal(page.data.keywordDraftDirty, true);
  assert.deepEqual(appliedView(page), trimmedAppliedView);
  assert.equal(requestCount(env), beforeTrimSearch + 1);

  // 清空草稿使 trim 后不同（已应用 H815B），提示出现但摘要仍 H815B；提交空后请求不带 keyword，摘要清空。
  page.keywordChanged({ detail: '' });
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.groups.length, 1);
  const beforeEmptySearch = requestCount(env);
  page.searchNow();
  assertNeutralPending(page);
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.clearableEmpty, false);
  await flush();
  assert.equal(requestCount(env), beforeEmptySearch + 1);
  assert.equal(snapshotUrls(env).pop().includes('keyword='), false);
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(env.unexpected.length, 0);
});

test('PA-02 (i) 明细/返回/按标签找货/键函数：全部只用已应用关键词，草稿不泄漏', async () => {
  const { env, page } = await openStockPage();
  page.keywordChanged({ detail: 'H815B' });
  page.searchNow();
  await flush();
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');
  assert.equal(page.data.appliedKeyword, 'H815B');
  const appliedVersion = page.data.snapshotVersion;

  // 输入未提交草稿：键函数/请求参数只反映已应用 H815B。
  page.keywordChanged({ detail: DRAFT_ZERO });
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.keyword, DRAFT_ZERO);
  assert.equal(page.data.groups.length, 1, '未提交草稿时仍显示已应用 H815B 的快照');
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.snapshotVersion, appliedVersion);
  assert.equal(page.scopeKey(), JSON.stringify(['', '', '', '', 'H815B']));
  assert.equal(page.scopeKey().includes(DRAFT_ZERO), false);
  assert.deepEqual(page.snapshotParams(), { keyword: 'H815B' });
  assert.equal(page.snapshotParams().keyword, 'H815B');
  assert.equal(JSON.stringify(page.snapshotParams()).includes(DRAFT_ZERO), false);
  const expectedLabelKey = JSON.stringify([page.scopeKey(), '', '']);
  assert.equal(page.labelKey(), expectedLabelKey);
  assert.equal(page.labelKey().includes(DRAFT_ZERO), false);

  // 打开明细窄查询：请求带已应用 keyword=H815B（不含草稿），明细只来自同一已应用范围。
  let before = requestCount(env);
  const beforeSnapshots = snapshotUrls(env).length;
  const openedDetail = openDetailFrom(page, env, 0);
  const detailPage = openedDetail.detailPage;
  assert.equal(snapshotUrls(env).length, beforeSnapshots + 1, '明细页 onLoad 发起 1 次快照窄查询');
  assert.equal(requestCount(env), before + 2, '明细页仅快照 + 仓库候选 2 个只读 GET');
  assert.equal(openedDetail.options.keyword, 'H815B', '导航只携带已应用关键词，不携带草稿');
  let lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /\/miniapp\/stock\/snapshot\?/);
  assert.match(lastUrl, /keyword=H815B/);
  assert.match(lastUrl, /ownerCode=S0001/);
  assert.match(lastUrl, /productCode=ACR-H815B-28/);
  assert.equal(decodeURIComponent(lastUrl).includes(DRAFT_ZERO), false, '明细请求不得泄漏草稿');
  await flush(120);
  assert.equal('view' in page.data, false);
  assert.equal(detailPage.data.detailError, '');
  assert.ok(detailPage.data.detail, '明细来自已应用范围的一致快照');
  assert.equal(detailPage.data.keyword, 'H815B');
  assert.equal(page.data.keyword, DRAFT_ZERO, '库存列表草稿保留');
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(env.lastSnapshotResponse.aggregate.items.every((row) => row.productCode === 'ACR-H815B-28'), true);

  // 系统返回列表重载：仍带已应用 keyword=H815B，不带草稿；草稿/提示保留。
  before = requestCount(env);
  backToStockList(detailPage, page);
  await flush(120);
  assert.equal('view' in page.data, false);
  assert.equal('detail' in page.data, false);
  assert.equal(requestCount(env), before + 1);
  lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /keyword=H815B/);
  assert.equal(decodeURIComponent(lastUrl).includes(DRAFT_ZERO), false, '返回列表重载不得泄漏草稿');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.keyword, DRAFT_ZERO);
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);

  // 按标签找货：请求带已应用 keyword=H815B + label=HB260101A，不含草稿；命中同一快照范围。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'HB260101A' });
  before = requestCount(env);
  await page.submitLabelFind();
  await flush(160);
  assert.equal(requestCount(env), before + 1, '按标签找货单请求');
  lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /keyword=H815B/);
  assert.match(lastUrl, /label=HB260101A/);
  assert.equal(decodeURIComponent(lastUrl).includes(DRAFT_ZERO), false, '标签查询不得泄漏草稿');
  assert.equal(page.data.labelError, '');
  assert.ok(page.data.labelResult, '标签结果来自同一已应用条件快照');
  assert.equal(page.data.labelResult.knownPieces, 4);
  assert.equal(page.data.labelResult.hits.length, 1);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '龙山库 4 件');
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.equal(page.data.keyword, DRAFT_ZERO, '标签查询后草稿仍在输入框');
  assert.equal(page.data.keywordDraftDirty, true, '草稿与已应用不同 → 提示仍在');
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.labelBatch, 'HB260101A');
  assert.equal(page._labelResultKey, page.labelKey());
  assert.equal(page._labelResultKey.includes(DRAFT_ZERO), false);

  // 标签失败重试也只用已应用 keyword（且重试请求仍带 label）。
  env.faults.snapshot = { status: 500, code: 'INTERNAL_ERROR', message: '标签读取失败' };
  page.clearLabelFilter();
  await flush(120);
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'HB260101A' });
  await page.submitLabelFind();
  await flush(160);
  assert.equal(page.data.labelError, '标签读取失败');
  env.faults.snapshot = null;
  page.keywordChanged({ detail: ` ${DRAFT_OTHER} ` });
  before = requestCount(env);
  await page.retryLabelSearch();
  await flush(160);
  assert.equal(requestCount(env), before + 1);
  lastUrl = snapshotUrls(env).pop();
  assert.match(lastUrl, /keyword=H815B/);
  assert.match(lastUrl, /label=HB260101A/);
  assert.equal(decodeURIComponent(lastUrl).includes(encodeURIComponent(DRAFT_OTHER)) || decodeURIComponent(lastUrl).includes(DRAFT_OTHER), false);
  assert.equal(page.data.labelError, '');
  assert.equal(page.data.labelResult.knownPieces, 4);
  assert.equal(page.data.keyword, ` ${DRAFT_OTHER} `);
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(env.unexpected.length, 0);
});
