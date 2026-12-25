'use strict';

/**
 * NAV-01 四主 Tab 图标专项结构/资源测试。
 *
 * 保护对象（P13_WX_SPEC §16）：
 * - 原生 tabBar 不变：四入口中文标签/顺序/pagePath、主题色、窗口与页面清单、非 custom、无 custom-tab-bar；
 * - tabBar.list 四项均配置非空、互不相同的 iconPath/selectedIconPath，为小程序包内合法 POSIX 相对 PNG 路径；
 * - 8 个本地 PNG 真实存在、普通文件、非空且 ≤40960 字节、有效 PNG/CRC/IHDR 81×81 RGBA；
 * - 像素级读回：透明底、有非空不透明像素、普通态精确 #697880、选中态精确 #315a78、同一字形仅换色、四组互异；
 * - 能进入发布包：位于 miniprogramRoot 内，未被 project.config.json / project.private.config.json 的
 *   packOptions.ignore 排除（file/folder/suffix/prefix/regexp/glob，未知规则 fail-closed）。
 * 本测试只读文件，不写入、不修改用户本地 project.config.json / project.private.config.json。
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const TABBAR_DIR = path.join(ROOT, 'assets', 'tabbar');
const ICON_SIZE = 81;
const MAX_ICON_BYTES = 40 * 1024;
const PNG_SIGNATURE_HEX = '89504e470d0a1a0a';
const FORBIDDEN_SEGMENTS = new Set(['node_modules', 'miniprogram_npm', 'tests', '.git', '.local']);

// 正确完整原型 WECHAT_FULL_PREVIEW.html 的 tabs 顺序与 symbol：
// dispatch/发货/CarOutlined、inventory/库存/InboxOutlined、documents/单据/FileTextOutlined、profile/我的/UserOutlined。
const EXPECTED_TABS = [
  {
    text: '发货',
    pagePath: 'pages/outbound/index',
    symbol: 'CarOutlined',
    iconPath: 'assets/tabbar/tab-outbound.png',
    selectedIconPath: 'assets/tabbar/tab-outbound-active.png',
  },
  {
    text: '库存',
    pagePath: 'pages/stock/index',
    symbol: 'InboxOutlined',
    iconPath: 'assets/tabbar/tab-stock.png',
    selectedIconPath: 'assets/tabbar/tab-stock-active.png',
  },
  {
    text: '单据',
    pagePath: 'pages/docs/index',
    symbol: 'FileTextOutlined',
    iconPath: 'assets/tabbar/tab-docs.png',
    selectedIconPath: 'assets/tabbar/tab-docs-active.png',
  },
  {
    text: '我的',
    pagePath: 'pages/mine/index',
    symbol: 'UserOutlined',
    iconPath: 'assets/tabbar/tab-mine.png',
    selectedIconPath: 'assets/tabbar/tab-mine-active.png',
  },
];

const EXPECTED_PAGES = [
  'pages/login/index',
  'pages/outbound/index',
  'pages/stock/index',
  'pages/docs/index',
  'pages/mine/index',
  'pages/detail/index',
  'pages/scan/index',
  'pages/manual/index',
  'pages/bucket/index',
  'pages/review/index',
  'pages/inbound-detail/index',
  'pages/history/index',
  'pages/catalog/index',
  'pages/line-record/index',
  'pages/outbound-detail/index',
  'pages/stock-detail/index',
  'pages/account-security/index',
];

const EXPECTED_WINDOW = {
  navigationBarTitleText: '茂智云仓 · 腈纶仓储管理系统',
  navigationBarBackgroundColor: '#ffffff',
  navigationBarTextStyle: 'black',
  backgroundColor: '#f3f6f8',
  backgroundTextStyle: 'dark',
};

const EXPECTED_TABBAR_COLORS = {
  color: '#697880',
  selectedColor: '#315a78',
  backgroundColor: '#ffffff',
  borderStyle: 'black',
};

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const toPosix = (value) => value.split(path.sep).join('/');

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function readJson(rel) {
  return JSON.parse(readText(rel));
}

function readOptionalJson(rel) {
  const full = path.join(ROOT, rel);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : null;
}

/**
 * 汇总 project.config.json / project.private.config.json 中声明的小程序根（miniprogramRoot，兼查 miniRoot）。
 * 任一图标必须同时落在所有声明根内；根不得越出小程序项目目录。
 */
function resolvePackageRoots(project, privateConfig) {
  const roots = [];
  const addConfig = (config, source) => {
    if (!config || typeof config !== 'object') return;
    for (const key of ['miniprogramRoot', 'miniRoot']) {
      if (config[key] === undefined) continue;
      assert.equal(typeof config[key], 'string', `${source}.${key} 必须为字符串`);
      const normalized = config[key].trim().replace(/\\/g, '/');
      assert.ok(normalized.length > 0, `${source}.${key} 不得为空`);
      assert.equal(path.posix.isAbsolute(normalized) || /^[A-Za-z]:/.test(normalized), false, `${source}.${key} 不得为绝对路径`);
      const abs = path.resolve(ROOT, normalized);
      const rel = path.relative(ROOT, abs);
      assert.ok(rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)), `${source}.${key} 越出小程序项目目录`);
      roots.push(abs);
    }
  };
  addConfig(project, 'project.config.json');
  addConfig(privateConfig, 'project.private.config.json');
  assert.ok(roots.length > 0, 'project.config.json 缺少 miniprogramRoot');
  return [...new Set(roots)];
}

function hexToRgb(hex) {
  const match = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex);
  if (!match) throw new Error(`无效颜色: ${hex}`);
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
}

// ---------------------------------------------------------------------------
// packOptions.ignore 匹配器（按微信项目配置实际结构：{ type, value } 数组）
// ---------------------------------------------------------------------------

function normalizeRuleText(value) {
  let text = String(value).trim().replace(/\\/g, '/');
  while (text.startsWith('./')) text = text.slice(2);
  text = text.replace(/^\/+/, '').replace(/\/+$/, '');
  return text.toLowerCase();
}

function globToRegExp(glob) {
  let out = '^';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        i += 1;
        if (glob[i + 1] === '/') {
          i += 1;
          out += '(?:.*/)?';
        } else {
          out += '.*';
        }
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else {
      out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`${out}$`, 'i');
}

/**
 * 判断相对小程序根/项目目录的 POSIX 路径是否命中一条 packOptions.ignore 规则。
 * 大小写不敏感（Windows 文件系统与 DevTools 打包在大小写不敏感盘上会一并排除，宁严勿松）。
 * 不支持的规则类型/无效正则/空规则直接抛错（fail-closed），不得静默当作未命中。
 */
function ruleMatches(relPath, rule) {
  const rel = normalizeRuleText(relPath);
  if (typeof rule === 'string') {
    const value = normalizeRuleText(rule);
    if (!value) throw new Error('packOptions.ignore 字符串规则不得为空');
    return rel === value || rel.startsWith(`${value}/`);
  }
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
    throw new Error('packOptions.ignore 规则必须为 { type, value } 对象或路径字符串');
  }
  const type = String(rule.type ?? '').trim().toLowerCase();
  if (typeof rule.value !== 'string' || rule.value.trim().length === 0) {
    throw new Error(`packOptions.ignore 规则 ${type || '(无类型)'} 缺少非空字符串 value`);
  }
  if (type === 'regexp') {
    let re;
    try {
      re = new RegExp(rule.value, 'i');
    } catch (error) {
      throw new Error(`无效的 packOptions.ignore regexp: ${rule.value} (${error.message})`);
    }
    return re.test(toPosix(relPath));
  }
  const value = normalizeRuleText(rule.value);
  if (!value) throw new Error(`packOptions.ignore 规则 ${type} 归一化后为空`);
  switch (type) {
    case 'file':
      return rel === value;
    case 'folder':
      return rel === value || rel.startsWith(`${value}/`);
    case 'suffix':
      return rel.endsWith(value);
    case 'prefix':
      return rel.startsWith(value) || (!value.includes('/') && rel.split('/').some((segment) => segment.startsWith(value)));
    case 'glob':
      return globToRegExp(value).test(rel);
    default:
      throw new Error(`不支持的 packOptions.ignore 规则类型: ${rule.type}`);
  }
}

// ---------------------------------------------------------------------------
// PNG 解码（node:zlib；校验签名、chunk CRC、IHDR、IDAT、IEND、反滤波）
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function decodePng(label, buf) {
  const fail = (message) => {
    throw new Error(`${label}: ${message}`);
  };
  if (buf.length < 8 || buf.subarray(0, 8).toString('hex') !== PNG_SIGNATURE_HEX) fail('PNG 签名无效');
  let offset = 8;
  let ihdr = null;
  let sawIend = false;
  let chunkIndex = 0;
  const idat = [];
  while (offset < buf.length) {
    if (offset + 12 > buf.length) fail('PNG chunk 头越界');
    const length = buf.readUInt32BE(offset);
    if (offset + 12 + length > buf.length) fail('PNG chunk 数据越界');
    const typeBytes = buf.subarray(offset + 4, offset + 8);
    const type = typeBytes.toString('latin1');
    if (!/^[A-Za-z]{4}$/.test(type)) fail(`PNG chunk 类型非法: ${JSON.stringify(type)}`);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    const storedCrc = buf.readUInt32BE(offset + 8 + length);
    if (crc32(Buffer.concat([typeBytes, data])) !== storedCrc) fail(`PNG ${type} chunk CRC 校验失败`);
    if (chunkIndex === 0 && type !== 'IHDR') fail('PNG 首个 chunk 必须为 IHDR');
    if (type === 'IHDR') {
      if (ihdr) fail('PNG 重复 IHDR');
      if (length !== 13) fail('PNG IHDR 长度必须为 13');
      ihdr = data;
    } else if (type === 'IDAT') {
      if (!ihdr) fail('PNG IDAT 出现在 IHDR 之前');
      idat.push(data);
    } else if (type === 'IEND') {
      if (length !== 0) fail('PNG IEND 长度必须为 0');
      sawIend = true;
      offset += 12 + length;
      break;
    } else if (typeBytes[0] >= 0x41 && typeBytes[0] <= 0x5a) {
      // 首字母大写的 chunk 为关键 chunk；解码器不能跳过未知关键 chunk。
      fail(`PNG 含未支持的未知关键 chunk: ${type}`);
    }
    offset += 12 + length;
    chunkIndex += 1;
  }
  if (!sawIend) fail('PNG 缺少 IEND');
  if (offset !== buf.length) fail('PNG IEND 后存在尾随字节');
  if (!ihdr) fail('PNG 缺少 IHDR');
  if (idat.length === 0) fail('PNG 缺少 IDAT');
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const bitDepth = ihdr[8];
  const colorType = ihdr[9];
  const compression = ihdr[10];
  const filterMethod = ihdr[11];
  const interlace = ihdr[12];
  if (width !== ICON_SIZE || height !== ICON_SIZE) fail(`PNG IHDR 尺寸为 ${width}×${height}，要求 ${ICON_SIZE}×${ICON_SIZE}`);
  if (bitDepth !== 8 || colorType !== 6) fail(`PNG 须为 8-bit RGBA（colorType 6），实际 bitDepth=${bitDepth} colorType=${colorType}`);
  if (compression !== 0 || filterMethod !== 0 || interlace !== 0) fail(`PNG IHDR 压缩/滤波/交错方式非法：${compression}/${filterMethod}/${interlace}`);
  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(idat));
  } catch (error) {
    fail(`PNG IDAT zlib 解压失败: ${error.message}`);
  }
  const bpp = 4;
  const stride = width * bpp;
  const expectedLength = height * (stride + 1);
  if (raw.length !== expectedLength) fail(`PNG 解压后字节数 ${raw.length} 不等于期望 ${expectedLength}`);
  const rgba = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? rgba[y * stride + x - bpp] : 0;
      const b = y > 0 ? rgba[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? rgba[(y - 1) * stride + x - bpp] : 0;
      let value = raw[rowStart + x];
      if (filter === 1) value = (value + a) & 0xff;
      else if (filter === 2) value = (value + b) & 0xff;
      else if (filter === 3) value = (value + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value = (value + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      } else if (filter !== 0) {
        fail(`PNG 第 ${y} 行滤波类型非法: ${filter}`);
      }
      rgba[y * stride + x] = value;
    }
  }
  return { width, height, bitDepth, colorType, compression, filterMethod, interlace, rgba };
}

// ---------------------------------------------------------------------------
// 断言
// ---------------------------------------------------------------------------

test('原生外壳不变量：四入口中文标签/顺序/pagePath、原生 tabBar、主题色、窗口标题与页面清单未变', () => {
  const app = readJson('app.json');
  assert.deepEqual(app.pages, EXPECTED_PAGES, 'app.json 页面清单仅允许批准后末尾追加非 tabBar 子页（出库单详情、库存明细、账号与安全）；其余顺序不变');
  assert.deepEqual(app.window, EXPECTED_WINDOW, 'app.json window 原生标题区配置必须保持原值');
  assert.equal(app.tabBar.custom !== true, true, 'tabBar 必须保持原生（custom 不得为 true）');
  assert.equal(app.tabBar.custom, undefined, 'tabBar 不应新增 custom 字段');
  assert.deepEqual(Object.keys(app.tabBar).sort(), ['backgroundColor', 'borderStyle', 'color', 'list', 'selectedColor']);
  for (const [key, value] of Object.entries(EXPECTED_TABBAR_COLORS)) {
    assert.equal(app.tabBar[key], value, `tabBar.${key} 必须保持既有值 ${value}`);
  }
  assert.equal(fs.existsSync(path.join(ROOT, 'custom-tab-bar')), false, '不得新建 custom-tab-bar 目录');
  assert.equal(app.tabBar.list.length, 4, 'tabBar.list 必须仍为四项');
  assert.deepEqual(
    app.tabBar.list.map((item) => ({ text: item.text, pagePath: item.pagePath })),
    EXPECTED_TABS.map((item) => ({ text: item.text, pagePath: item.pagePath })),
    '四主 Tab 的中文标签、顺序与 pagePath 必须保持原型/基线不变',
  );
  for (const tab of EXPECTED_TABS) {
    assert.ok(app.pages.includes(tab.pagePath), `${tab.text} 的 pagePath ${tab.pagePath} 必须在 app.pages 中`);
  }
});

test('四项均配置非空且互不相同的 iconPath/selectedIconPath，指向 miniprogramRoot 内合法 POSIX 相对 PNG 路径', () => {
  const app = readJson('app.json');
  const project = readJson('project.config.json');
  const roots = resolvePackageRoots(project, readOptionalJson('project.private.config.json'));
  const allConfiguredPaths = [];
  assert.equal(app.tabBar.list.length, 4);
  app.tabBar.list.forEach((item, index) => {
    const expected = EXPECTED_TABS[index];
    assert.equal(item.text, expected.text);
    assert.equal(item.pagePath, expected.pagePath);
    assert.deepEqual(
      Object.keys(item).sort(),
      ['iconPath', 'pagePath', 'selectedIconPath', 'text'],
      `${expected.text} 仅应新增 iconPath 与 selectedIconPath，不得改动/新增其他字段`,
    );
    for (const field of ['iconPath', 'selectedIconPath']) {
      const iconPath = item[field];
      const label = `${expected.text}.${field}`;
      assert.equal(typeof iconPath, 'string', `${label} 必须为非空字符串（当前 ${JSON.stringify(iconPath)}）`);
      assert.ok(iconPath.length > 0, `${label} 不得为空字符串`);
      assert.equal(iconPath.trim(), iconPath, `${label} 不得含首尾空白`);
      assert.equal(iconPath, expected[field], `${label} 必须使用约定的本地资源 ${expected[field]}`);
      assert.equal(/^[A-Za-z][A-Za-z0-9+.-]*:/.test(iconPath), false, `${label} 不得含网络 scheme/data/盘符: ${iconPath}`);
      assert.equal(/^https?:|^data:|^\/\//i.test(iconPath), false, `${label} 不得为网络图、data URI 或协议相对地址: ${iconPath}`);
      assert.equal(iconPath.startsWith('/'), false, `${label} 不得为绝对路径: ${iconPath}`);
      assert.equal(iconPath.includes('\\'), false, `${label} 必须使用 POSIX 正斜杠: ${iconPath}`);
      assert.equal(/[\u0000-\u0020?#]/.test(iconPath), false, `${label} 不得含空白/控制字符/query/hash: ${iconPath}`);
      assert.match(iconPath, /^[A-Za-z0-9._/-]+$/, `${label} 含非法字符: ${iconPath}`);
      assert.equal(iconPath.endsWith('.png'), true, `${label} 必须指向小写 .png 资源: ${iconPath}`);
      const segments = iconPath.split('/');
      assert.ok(segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..'), `${label} 不得含空段/./.. 路径穿越: ${iconPath}`);
      assert.equal(segments.some((segment) => segment.startsWith('.')), false, `${label} 不得引用隐藏目录/文件: ${iconPath}`);
      assert.equal(segments.some((segment) => FORBIDDEN_SEGMENTS.has(segment)), false, `${label} 不得指向 node_modules/miniprogram_npm/tests 等不应打包目录: ${iconPath}`);
      for (const rootAbs of roots) {
        const target = path.resolve(rootAbs, ...segments);
        const rel = path.relative(rootAbs, target);
        assert.ok(rel.length > 0 && !rel.startsWith('..') && !path.isAbsolute(rel), `${label} 越出小程序根 ${rootAbs}: ${iconPath}`);
        assert.ok(target.startsWith(rootAbs + path.sep), `${label} 归一化后不在小程序根内: ${iconPath}`);
      }
      const target = path.resolve(roots[0], ...segments);
      assert.equal(path.dirname(target), TABBAR_DIR, `${label} 必须位于 assets/tabbar/ 包内资源目录: ${iconPath}`);
      allConfiguredPaths.push(iconPath);
    }
    assert.notEqual(item.iconPath, item.selectedIconPath, `${expected.text} 的普通/选中图标路径必须不同`);
  });
  assert.equal(allConfiguredPaths.length, 8, '四项应共配置 8 条图标路径');
  assert.equal(new Set(allConfiguredPaths).size, 8, '8 条图标路径必须互不相同');
  assert.equal(new Set(allConfiguredPaths.map((p) => path.posix.basename(p))).size, 8, '8 个图标文件名必须互不相同');
});

test('发布包纳入：八条引用路径均落在小程序根内，未被 project.config.json/project.private.config.json 的 packOptions.ignore 排除', () => {
  const app = readJson('app.json');
  const project = readJson('project.config.json');
  const privateConfig = readOptionalJson('project.private.config.json');
  const roots = resolvePackageRoots(project, privateConfig);
  const rules = [];
  for (const [source, config] of [['project.config.json', project], ['project.private.config.json', privateConfig]]) {
    if (!config || config.packOptions === undefined) continue;
    assert.ok(config.packOptions && typeof config.packOptions === 'object' && !Array.isArray(config.packOptions), `${source} packOptions 必须为对象`);
    if (config.packOptions.ignore === undefined) continue;
    assert.ok(Array.isArray(config.packOptions.ignore), `${source} packOptions.ignore 必须为数组`);
    config.packOptions.ignore.forEach((rule, index) => rules.push({ source, index, rule }));
  }
  const iconPaths = app.tabBar.list.flatMap((item) => [item.iconPath, item.selectedIconPath]);
  assert.equal(iconPaths.length, 8);
  for (const iconPath of iconPaths) {
    assert.equal(typeof iconPath, 'string', `tabBar 引用的图标路径必须为字符串（当前 ${JSON.stringify(iconPath)}）`);
    const segments = iconPath.split('/');
    for (const rootAbs of roots) {
      const target = path.resolve(rootAbs, ...segments);
      const relToRoot = toPosix(path.relative(rootAbs, target));
      assert.ok(relToRoot.length > 0 && !relToRoot.startsWith('..') && !path.isAbsolute(relToRoot), `${iconPath} 越出小程序根 ${rootAbs}`);
      const relToProject = toPosix(path.relative(ROOT, target));
      assert.ok(relToProject.length > 0 && !relToProject.startsWith('..') && !path.isAbsolute(relToProject), `${iconPath} 越出小程序项目目录`);
      for (const { source, index, rule } of rules) {
        const excluded = ruleMatches(relToRoot, rule) || ruleMatches(relToProject, rule);
        assert.equal(excluded, false, `${iconPath} 被 ${source} packOptions.ignore[${index}] ${JSON.stringify(rule)} 排除，无法进入发布包`);
      }
    }
  }
});

test('packOptions.ignore 匹配器自检：file/folder/suffix/prefix/regexp/glob 命中排除，非命中不误报，未知/非法规则 fail-closed', () => {
  const rel = 'assets/tabbar/tab-outbound.png';
  const matchingRules = [
    { type: 'file', value: 'assets/tabbar/tab-outbound.png' },
    { type: 'file', value: './assets\\tabbar\\tab-outbound.png' },
    { type: 'file', value: 'ASSETS/TABBAR/TAB-OUTBOUND.PNG' },
    { type: 'folder', value: 'assets/tabbar' },
    { type: 'folder', value: './assets/tabbar/' },
    { type: 'folder', value: 'assets' },
    { type: 'suffix', value: '.png' },
    { type: 'suffix', value: '.PNG' },
    { type: 'prefix', value: 'assets/tabbar/tab-out' },
    { type: 'prefix', value: 'tab-out' },
    { type: 'regexp', value: '^assets/tabbar/.*\\.png$' },
    { type: 'glob', value: 'assets/**/*.png' },
    { type: 'glob', value: 'assets/tabbar/*' },
    { type: 'glob', value: '**/*.png' },
    'assets/tabbar/tab-outbound.png',
    './assets/tabbar',
  ];
  for (const rule of matchingRules) {
    assert.equal(ruleMatches(rel, rule), true, `应命中排除: ${JSON.stringify(rule)}`);
  }
  const nonMatchingRules = [
    { type: 'file', value: 'assets/tabbar/tab-stock.png' },
    { type: 'folder', value: 'assets/tabbar-old' },
    { type: 'suffix', value: '.jpg' },
    { type: 'prefix', value: 'assets/tabbar/tab-in' },
    { type: 'regexp', value: '^pages/' },
    { type: 'glob', value: 'assets/tabbar/*.jpg' },
    { type: 'glob', value: 'assets/*.png' },
    'pages/outbound/index.png',
  ];
  for (const rule of nonMatchingRules) {
    assert.equal(ruleMatches(rel, rule), false, `不应误报排除: ${JSON.stringify(rule)}`);
  }
  assert.throws(() => ruleMatches(rel, { type: 'mystery', value: 'assets' }), /不支持的 packOptions\.ignore 规则类型/);
  assert.throws(() => ruleMatches(rel, { type: 'regexp', value: '(' }), /无效的 packOptions\.ignore regexp/);
  assert.throws(() => ruleMatches(rel, { type: 'file', value: '' }), /packOptions\.ignore/);
  assert.throws(() => ruleMatches(rel, ''), /packOptions\.ignore/);
  assert.throws(() => ruleMatches(rel, 42), /packOptions\.ignore/);
});

test('assets/tabbar 恰为被引用的 8 个 PNG：普通文件非符号链接、非空且≤40960 字节、有效 PNG 签名/CRC/IHDR 81×81 RGBA', () => {
  const app = readJson('app.json');
  const configuredPaths = app.tabBar.list.flatMap((item) => [item.iconPath, item.selectedIconPath]);
  assert.equal(configuredPaths.length, 8);
  assert.ok(configuredPaths.every((p) => typeof p === 'string' && p.length > 0), 'tabBar.list 四项必须全部配置 iconPath/selectedIconPath');
  assert.equal(fs.existsSync(TABBAR_DIR), true, 'apps/miniapp/assets/tabbar/ 目录必须存在');
  const assetsStat = fs.lstatSync(path.join(ROOT, 'assets'));
  assert.ok(assetsStat.isDirectory() && !assetsStat.isSymbolicLink(), 'apps/miniapp/assets 必须是真实目录而非符号链接');
  const dirStat = fs.lstatSync(TABBAR_DIR);
  assert.ok(dirStat.isDirectory() && !dirStat.isSymbolicLink(), 'apps/miniapp/assets/tabbar 必须是真实目录而非符号链接');
  const expectedNames = configuredPaths.map((p) => path.posix.basename(p)).sort();
  assert.equal(new Set(expectedNames).size, 8, '8 个引用资源文件名必须唯一');
  assert.deepEqual(fs.readdirSync(TABBAR_DIR).sort(), expectedNames, 'assets/tabbar 内容必须恰为被原生 tabBar 实际引用的 8 个 PNG，不得缺失、多余或含临时/SVG 文件');
  for (const iconPath of configuredPaths) {
    const target = path.resolve(ROOT, ...iconPath.split('/'));
    assert.equal(path.dirname(target), TABBAR_DIR, `${iconPath} 必须直接位于 assets/tabbar/`);
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    assert.ok(stat, `${iconPath} 对应的资源文件不存在`);
    assert.equal(stat.isFile(), true, `${iconPath} 必须是普通文件`);
    assert.equal(stat.isSymbolicLink(), false, `${iconPath} 不得为符号链接`);
    assert.ok(stat.size > 0, `${iconPath} 不得为空文件`);
    assert.ok(stat.size <= MAX_ICON_BYTES, `${iconPath} 大小 ${stat.size} 字节超过 ${MAX_ICON_BYTES} 字节（40KB）上限`);
    const buf = fs.readFileSync(target);
    assert.equal(buf.length, stat.size);
    const png = decodePng(iconPath, buf);
    assert.equal(png.width, ICON_SIZE, `${iconPath} 宽度必须为 81px`);
    assert.equal(png.height, ICON_SIZE, `${iconPath} 高度必须为 81px`);
    assert.equal(png.bitDepth, 8, `${iconPath} 必须为 8-bit`);
    assert.equal(png.colorType, 6, `${iconPath} 必须为 RGBA（透明通道）`);
    assert.equal(png.interlace, 0, `${iconPath} 必须为非交错 PNG`);
    assert.equal(png.rgba.length, ICON_SIZE * ICON_SIZE * 4);
  }
});

test('PNG 像素读回：透明底且有不透明像素、普通态精确 #697880、选中态精确 #315a78，同一字形仅换色且四组互不相同', () => {
  const app = readJson('app.json');
  const normalHex = String(app.tabBar.color).toLowerCase();
  const activeHex = String(app.tabBar.selectedColor).toLowerCase();
  assert.equal(normalHex, '#697880', '普通态图标色必须等于既有 tabBar.color');
  assert.equal(activeHex, '#315a78', '选中态图标色必须等于既有 tabBar.selectedColor');
  const targetRgb = { normal: hexToRgb(normalHex), selected: hexToRgb(activeHex) };
  const records = new Map();
  const total = ICON_SIZE * ICON_SIZE;

  for (const [index, tab] of EXPECTED_TABS.entries()) {
    const item = app.tabBar.list[index] ?? {};
    for (const [state, field] of [['normal', 'iconPath'], ['selected', 'selectedIconPath']]) {
      const rel = item[field];
      assert.equal(typeof rel, 'string', `${tab.text}.${field} 缺失时无法读回像素`);
      const target = path.resolve(ROOT, ...rel.split('/'));
      assert.ok(fs.existsSync(target), `${rel} 不存在`);
      const buf = fs.readFileSync(target);
      const png = decodePng(`${tab.text}/${field}`, buf);
      const [tr, tg, tb] = targetRgb[state];
      const alpha = Buffer.alloc(total);
      let opaque = 0;
      let semi = 0;
      let clear = 0;
      let mismatch = 0;
      let firstMismatch = '';
      let minX = ICON_SIZE;
      let minY = ICON_SIZE;
      let maxX = -1;
      let maxY = -1;
      let mainColor = '';
      for (let y = 0; y < ICON_SIZE; y += 1) {
        for (let x = 0; x < ICON_SIZE; x += 1) {
          const offset = (y * ICON_SIZE + x) * 4;
          const r = png.rgba[offset];
          const g = png.rgba[offset + 1];
          const b = png.rgba[offset + 2];
          const a = png.rgba[offset + 3];
          alpha[y * ICON_SIZE + x] = a;
          if (a === 0) {
            clear += 1;
            continue;
          }
          if (a === 255) {
            opaque += 1;
            if (!mainColor) {
              mainColor = `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
            }
          } else {
            semi += 1;
          }
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (r !== tr || g !== tg || b !== tb) {
            mismatch += 1;
            if (!firstMismatch) firstMismatch = `(${x},${y}) rgba(${r},${g},${b},${a})`;
          }
        }
      }
      const expectedHex = state === 'normal' ? normalHex : activeHex;
      assert.equal(mainColor, expectedHex, `${rel}: 读回的首个不透明主色 ${mainColor || '(无不透明像素)'} 必须精确等于配置色 ${expectedHex}`);
      assert.equal(
        mismatch,
        0,
        `${rel}: 有 ${mismatch} 个非透明像素颜色不等于配置色 ${expectedHex}（首个 ${firstMismatch}）；抗锯齿边亦须保持该色相，只允许 alpha 变化`,
      );
      assert.ok(opaque > 0, `${rel}: 不含不透明像素（空白或纯透明图不合格）`);
      assert.ok(clear > 0, `${rel}: 不含透明像素，背景不是透明的`);
      assert.ok(clear >= total * 0.5, `${rel}: 透明像素仅 ${clear}/${total}，不足以证明透明底线性轮廓`);
      assert.ok(semi > 0, `${rel}: 不含半透明抗锯齿像素，线条平滑度不足`);
      const opaqueCoverage = opaque / total;
      assert.ok(opaqueCoverage >= 0.05 && opaqueCoverage <= 0.6, `${rel}: 不透明像素占比 ${(opaqueCoverage * 100).toFixed(2)}% 不在 5%–60% 的线性轮廓合理范围`);
      let borderInk = 0;
      for (let k = 0; k < ICON_SIZE; k += 1) {
        for (const [x, y] of [[k, 0], [k, ICON_SIZE - 1], [0, k], [ICON_SIZE - 1, k]]) {
          if (alpha[y * ICON_SIZE + x] !== 0) borderInk += 1;
        }
      }
      assert.equal(borderInk, 0, `${rel}: 画布四边应保持透明留白，却有 ${borderInk} 个非透明像素贴边`);
      const inkWidth = maxX - minX + 1;
      const inkHeight = maxY - minY + 1;
      assert.ok(minX >= 2 && minY >= 2 && maxX <= ICON_SIZE - 3 && maxY <= ICON_SIZE - 3, `${rel}: 墨迹包围盒 [${minX},${minY}]–[${maxX},${maxY}] 未保留统一安全留白`);
      assert.ok(inkWidth >= 40 && inkHeight >= 40, `${rel}: 墨迹包围盒 ${inkWidth}×${inkHeight} 过小（要求两轴≥40px），图形不清晰或资源错误`);
      assert.ok(inkWidth <= 75 && inkHeight <= 75, `${rel}: 墨迹包围盒 ${inkWidth}×${inkHeight} 过大（要求两轴≤75px），留白不统一`);
      records.set(`${tab.text}:${state}`, {
        rel,
        buf,
        sha256: sha256(buf),
        alphaSha256: sha256(alpha),
        opaque,
        semi,
        clear,
        inkWidth,
        inkHeight,
        mainColor,
        coveragePercent: Number(((opaqueCoverage * 100)).toFixed(2)),
        bounds: [minX, minY, maxX, maxY],
      });
    }
  }

  const all = [...records.values()];
  assert.equal(all.length, 8, '应读回 8 张图标');
  assert.equal(new Set(all.map((r) => r.rel)).size, 8, '8 张图标路径必须互不相同');
  assert.equal(new Set(all.map((r) => r.sha256)).size, 8, '8 个 PNG 文件内容 SHA-256 必须两两不同（四组普通/选中互异）');

  for (const tab of EXPECTED_TABS) {
    const normal = records.get(`${tab.text}:normal`);
    const active = records.get(`${tab.text}:selected`);
    assert.ok(normal && active, `${tab.text}: 缺少普通或选中记录`);
    assert.notEqual(normal.rel, active.rel, `${tab.text}: 普通与选中必须是不同文件`);
    assert.equal(normal.alphaSha256, active.alphaSha256, `${tab.text}: 普通态与选中态必须是同一字形（alpha 蒙版逐像素一致），仅颜色不同`);
    assert.notEqual(normal.sha256, active.sha256, `${tab.text}: 普通与选中 PNG 内容必须不同`);
    assert.equal(normal.buf.equals(active.buf), false, `${tab.text}: 普通与选中 PNG 字节不得相同`);
    // 像素精确读回已分别证明 normal 为 #697880、selected 为 #315a78；再从文件读回主色确认两者颜色不同。
    assert.equal(normal.mainColor, normalHex, `${tab.text}: 普通态读回主色应为 ${normalHex}`);
    assert.equal(active.mainColor, activeHex, `${tab.text}: 选中态读回主色应为 ${activeHex}`);
    assert.notEqual(normal.mainColor, active.mainColor, `${tab.text}: 普通/选中主色必须不同`);
  }

  const normalGlyphs = EXPECTED_TABS.map((tab) => records.get(`${tab.text}:normal`).alphaSha256);
  assert.equal(new Set(normalGlyphs).size, 4, '四个入口（CarOutlined/InboxOutlined/FileTextOutlined/UserOutlined）的字形 alpha 蒙版必须两两不同，不得复用同一张图');
});
