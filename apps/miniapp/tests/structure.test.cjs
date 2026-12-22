const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(ROOT, file));

const REQUIRED_PAGES = [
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
  'pages/outbound-detail/index',
];

test('原生外壳：app.json 四入口原生 tabBar、原生导航、无 custom tabBar、仅 Vant 1.11.7 组件', () => {
  const app = JSON.parse(read('app.json'));
  assert.deepEqual(app.tabBar.list.map((item) => item.text), ['发货', '库存', '单据', '我的']);
  assert.deepEqual(
    app.tabBar.list.map((item) => item.pagePath),
    ['pages/outbound/index', 'pages/stock/index', 'pages/docs/index', 'pages/mine/index'],
  );
  assert.notEqual(app.tabBar.custom, true);
  assert.equal(exists('custom-tab-bar'), false);
  assert.equal(app.window.navigationBarTitleText, '茂智云仓 · 腈纶仓储管理系统');
  assert.equal(app.window.navigationBarBackgroundColor, '#ffffff');
  assert.equal(typeof app.window.navigationStyle === 'undefined' || app.window.navigationStyle === 'default', true);
  for (const required of REQUIRED_PAGES) assert.ok(app.pages.includes(required), `app.json 缺少 ${required}`);
  for (const page of app.pages) {
    assert.ok(exists(`${page}.js`), `${page}.js 不存在`);
    assert.ok(exists(`${page}.json`), `${page}.json 不存在`);
    assert.ok(exists(`${page}.wxml`), `${page}.wxml 不存在`);
    assert.ok(exists(`${page}.wxss`), `${page}.wxss 不存在`);
  }
  for (const component of Object.values(app.usingComponents)) {
    assert.match(component, /^\/miniprogram_npm\/@vant\/weapp\//);
    const componentJson = path.join(ROOT, `${component.replace(/^\//, '')}.json`);
    assert.ok(fs.existsSync(componentJson), `Vant 组件不存在: ${component}`);
  }
  const pkg = JSON.parse(read('package.json'));
  assert.deepEqual(pkg.dependencies, { '@vant/weapp': '1.11.7' });
  assert.equal(JSON.stringify(pkg).includes('touristappid'), false);
  const project = JSON.parse(read('project.config.json'));
  assert.equal(project.description.includes('茂智云仓 · 腈纶仓储管理系统'), true);
  assert.equal('projectname' in project, true);
});

test('页面 JS 可加载并注册，WXML 事件处理函数全部存在，WXML 标签闭合且仅用原生/Vant', () => {
  const app = JSON.parse(read('app.json'));
  const captured = [];
  const previousPage = global.Page;
  const previousApp = global.App;
  global.Page = (config) => captured.push(config);
  global.App = () => {};
  try {
    for (const page of app.pages) {
      const full = path.join(ROOT, `${page}.js`);
      delete require.cache[require.resolve(full)];
      require(full);
    }
  } finally {
    global.Page = previousPage;
    global.App = previousApp;
  }
  assert.equal(captured.length, app.pages.length);
  app.pages.forEach((page, index) => {
    const config = captured[index];
    assert.equal(typeof config.data, 'object', `${page} 缺少 data`);
    const wxml = read(`${page}.wxml`);
    const handlers = new Set();
    const re = /(?:bind|catch)(?::)?[a-zA-Z-]+="([a-zA-Z0-9_]+)"/g;
    let match;
    while ((match = re.exec(wxml))) handlers.add(match[1]);
    for (const handler of handlers) {
      assert.equal(typeof config[handler], 'function', `${page}.wxml 引用了不存在的处理函数 ${handler}`);
    }
    // 标签栈校验：忽略注释；表达式内不出现原始 > / < 运算符。
    const cleaned = wxml.replace(/<!--[\s\S]*?-->/g, '');
    const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
    const stack = [];
    while ((match = tagRe.exec(cleaned))) {
      const closing = match[1] === '/';
      const name = match[2];
      const attrs = match[3];
      const allowed =
        ['view', 'text', 'block', 'scroll-view', 'picker'].includes(name) ||
        name.startsWith('van-');
      assert.ok(allowed, `${page}.wxml 使用了非原生/Vant 标签 <${name}>`);
      if (closing) {
        const top = stack.pop();
        assert.equal(top, name, `${page}.wxml 标签闭合不匹配：期望 </${top}>，实际 </${name}>`);
      } else if (!attrs.trim().endsWith('/')) {
        stack.push(name);
      }
    }
    assert.deepEqual(stack, [], `${page}.wxml 存在未闭合标签: ${stack.join(', ')}`);
  });
});

test('界面不出现内部编码/供应商/模拟登录文案，文件能力明确阻塞且无假按钮/本地生成调用', () => {
  const productFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      if (['node_modules', 'miniprogram_npm', 'tests'].includes(entry.name)) continue;
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(js|wxml)$/.test(entry.name)) productFiles.push(rel);
    }
  }
  walk('utils');
  walk('pages');
  for (const file of productFiles) {
    const source = read(file);
    for (const forbidden of ['供应商', 'touristappid']) {
      assert.equal(source.includes(forbidden), false, `${file} 不应包含 ${forbidden}`);
    }
    for (const forbidden of [
      ['/scan', 'plans'].join('/'),
      ['/scan', 'catalog'].join('/'),
      ['/sub', 'mit'].join(''),
      ['scan', 'facts'].join('_'),
      ['new', 'Attempt'].join(''),
      ['/plan', 'changes'].join('-'),
      ['/end', 'pending'].join('-'),
      ['/pending', 'items'].join('-'),
      ['/web/', 'exports'].join(''),
    ]) {
      assert.equal(source.includes(forbidden), false, `${file} 不应引用禁止端点/字段 ${forbidden}`);
    }
  }
  const docsJs = read('pages/docs/index.js');
  const docsWxml = read('pages/docs/index.wxml');
  // P13-WX S2：B9 文件接口仍阻塞。单据页不再展示文件/排期占位卡片或假按钮；交付清单单列 B9。
  assert.equal(docsWxml.includes('文件预览 / 转发（暂不可用）'), false);
  assert.equal(/file-card|B9|明细 Excel|单据 PDF|文件预览|排期|暂不可用/.test(docsWxml), false);
  assert.equal(/openDocument|shareFileMessage|downloadFile|saveFile/.test(docsJs), false);
  assert.equal(/jsPDF|xlsx|exceljs|writeFile|FileSystemManager/i.test(productFiles.map(read).join('\n')), false);
});

test('源码不直接渲染内部 ID/货主编码字段，状态使用中文标签映射', () => {
  const wxmlFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      if (['node_modules', 'miniprogram_npm', 'tests'].includes(entry.name)) continue;
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (entry.name.endsWith('.wxml')) wxmlFiles.push(rel);
    }
  }
  walk('pages');
  for (const file of wxmlFiles) {
    const source = read(file);
    // 禁止把内部编码直接绑定到文本节点。
    for (const binding of ['ownerCode', 'warehouseCode', 'productCode', 'owner_code', 'warehouse_code']) {
      assert.equal(source.includes(binding), false, `${file} 不应绑定内部字段 ${binding}`);
    }
    // 常见内部 UUID 值（v4）不应硬编码在界面；客户端只通过数据绑定传递技术引用。
    assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(source), false);
    // 标签已统一用 chip + 中文 label/tone，不直接渲染 status 库值。
    assert.equal(/\{\{[^}]*\.status\}\}/.test(source), false, `${file} 不应直接显示 status 库值`);
  }
});
