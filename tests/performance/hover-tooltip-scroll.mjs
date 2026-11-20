import { chromium } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
const web = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const alias = Object.fromEntries(
  ['react', 'react-dom'].map((name) => [name, dirname(web.resolve(`${name}/package.json`))]),
);
const { build } = require(require.resolve('esbuild', { paths: [require.resolve('tsx')] }));
const entry = `import React from 'react';
import { createRoot } from 'react-dom/client';
import { Table } from 'antd';
import { OverflowText } from './apps/web/src/components/OverflowText';
const data = Array.from({ length: 1000 }, (_, index) => ({ key: index, name: index % 2 ? '腈纶' : '合成商品规格'.repeat(12) }));
const columns = ['商品', '客户', '仓库', '备注'].map(title => ({ title, key: title, width: 200,
  ellipsis: { showTitle: false }, render: (_, row) => window.rich ? <OverflowText text={row.name} /> : row.name }));
createRoot(document.querySelector('main')).render(<Table columns={columns} dataSource={data} pagination={false} scroll={{ y: 600 }} />);`;

async function sample(page, bundle, rich) {
  await page.setContent('<main style="width:800px"></main>');
  await page.evaluate((value) => {
    window.rich = value;
  }, rich);
  const start = performance.now();
  const mounted = page.waitForFunction(() => document.querySelectorAll('tbody tr[data-row-key]').length === 1000);
  await Promise.race([
    page.waitForEvent('pageerror', { timeout: 0 }).then((error) => {
      throw error;
    }),
    Promise.all([mounted, page.addScriptTag({ content: bundle })]),
  ]);
  await page.evaluate(() => document.fonts.ready);
  const mountMs = Math.round(performance.now() - start);
  const scroll = await page.locator('.ant-table-body').evaluate(async (element) => {
    const frames = [],
      tasks = [];
    const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries().map((entry) => entry.duration)));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    observer.observe({ type: 'longtask' });
    const bottom = element.scrollHeight - element.clientHeight;
    let previous = await new Promise((resolve) => requestAnimationFrame(resolve));
    for (let step = 1; step <= 180; step++) {
      element.scrollTop = (bottom * step) / 180;
      const now = await new Promise((resolve) => requestAnimationFrame(resolve));
      frames.push(now - previous);
      previous = now;
    }
    tasks.push(...observer.takeRecords().map((entry) => entry.duration));
    observer.disconnect();
    if (Math.abs(element.scrollTop - bottom) > 1 || bottom <= 0) throw Error('未滚动到底');
    frames.sort((left, right) => left - right);
    return {
      frames: frames.length,
      p50: frames[89],
      p95: frames[170],
      max: frames.at(-1),
      over50: frames.filter((ms) => ms > 50).length,
      longTasks: tasks.length,
      longestTask: Math.max(0, ...tasks),
      scrollDistance: element.scrollTop,
    };
  });
  return { mode: rich ? 'OverflowText' : 'plain', rows: 1000, columns: 4, mountMs, ...scroll };
}

const result = await build({
  stdin: { contents: entry, resolveDir: root, loader: 'tsx' },
  jsx: 'automatic',
  alias,
  bundle: true,
  write: false,
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});
const browser = await chromium.launch();
try {
  console.log(JSON.stringify({ browser: browser.version(), viewport: '1440×960', deviceScaleFactor: 1 }));
  for (const rich of [false, true, true, false]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
    console.log(JSON.stringify(await sample(page, result.outputFiles[0].text, rich)));
    await page.close();
  }
} finally {
  await browser.close();
}
