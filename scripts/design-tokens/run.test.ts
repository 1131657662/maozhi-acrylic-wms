import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runCheck } from './run.ts';

async function fixture(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'wms-design-tokens-'));
  for (const [file, contents] of Object.entries({ 'scripts/design-tokens/allowlist.json': '[]', ...files })) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), contents);
  }
  return root;
}

async function removeFixture(root: string): Promise<void> {
  const target = resolve(root);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith('wms-design-tokens-')) {
    throw new Error('拒绝清理非本测试临时目录');
  }
  await rm(target, { recursive: true, force: true });
}

test('scan is limited to Web src and includes new files while excluding generated Umi files', async (t) => {
  const root = await fixture({
    'apps/web/src/page.css': '.page { padding: var(--wms-space-8); }',
    'apps/web/src/.umi/runtime.ts': 'const style = { padding: 8 };',
    'apps/web/config/config.ts': 'const color = "#123";',
    'apps/miniapp/app.wxss': '.page { padding: 8px; }',
    'apps/pda/colors.xml': '<color>#123</color>',
  });
  t.after(() => removeFixture(root));
  const output: string[] = [];
  assert.equal(await runCheck(root, (line) => output.push(line)), 0);
  assert.match(output.at(-1) ?? '', /Web 文件 1；现有 0；新增 0/);
  await writeFile(join(root, 'apps/web/src/new.tsx'), 'const x = <div style={{ padding: 8 }} />;');
  assert.equal(await runCheck(root, (line) => output.push(line)), 1);
  assert.ok(output.some((line) => line.includes('new.tsx')));
});

test('CLI reports existing entries successfully then exits nonzero for a duplicate', async (t) => {
  const entry = { file: 'apps/web/src/page.css', kind: 'padding', value: '8px', reason: '保留', batch: 'B6j-2' };
  const root = await fixture({
    'apps/web/src/page.css': '.page { padding: 8px; }',
    'scripts/design-tokens/allowlist.json': JSON.stringify([entry]),
  });
  t.after(() => removeFixture(root));
  const moduleUrl = new URL('./run.ts', import.meta.url).href;
  const script = `import { runCheck } from ${JSON.stringify(moduleUrl)}; process.exitCode = await runCheck(${JSON.stringify(root)});`;
  const options = { cwd: fileURLToPath(new URL('../../', import.meta.url)), encoding: 'utf8' as const };
  const accepted = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], options);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stdout, /现有 1；新增 0/);
  await writeFile(join(root, 'apps/web/src/page.css'), '.page { padding: 8px; } .copy { padding: 8px; }');
  const rejected = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], options);
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stdout, /现有 1；新增 1/);
});

test('invalid allowlist and parse errors return failure', async (t) => {
  const root = await fixture({ 'apps/web/src/page.css': '.page { padding: 8px;' });
  t.after(() => removeFixture(root));
  const output: string[] = [];
  assert.equal(await runCheck(root, (line) => output.push(line)), 1);
  assert.match(output.at(-1) ?? '', /检查失败/);
  await writeFile(join(root, 'scripts/design-tokens/allowlist.json'), '{');
  assert.equal(await runCheck(root, () => {}), 1);
});

const tokenModule = 'apps/web/src/theme/design-tokens.ts';
const themeColorFields = [
  'colorPrimary',
  'colorBgLayout',
  'colorBgContainer',
  'colorBorder',
  'colorBorderSecondary',
  'colorText',
  'colorTextSecondary',
  'colorTextTertiary',
  'colorSuccess',
  'colorSuccessBg',
  'colorWarning',
  'colorWarningBg',
  'colorError',
  'colorErrorBg',
  'colorInfo',
  'colorInfoBg',
];
const sampleTheme = `export const T1_THEME_TOKENS = { ${themeColorFields
  .map((field) => `${field}: '#315A78'`)
  .join(', ')} } as const;`;
const sampleSwatches = ["'#2D526D'", "'#92541C'", "'#514277'", "'#337568'", "'#86536C'", "'#505B64'"];
const themeSource = (properties: string) => `export const T1_THEME_TOKENS = { ${properties} } as const;`;
const themeProperties = (overrides: Record<string, string> = {}, extra = '') =>
  [...themeColorFields.map((field) => `${field}: ${overrides[field] ?? "'#315A78'"}`), ...(extra ? [extra] : [])].join(
    ', ',
  );
const paletteSource = (swatches: string[]) => `export const chartPalette = [${swatches.join(', ')}] as const;`;
const canonicalSource = (extra = '') => `${sampleTheme}\n${paletteSource(sampleSwatches)}\n${extra}`;

test('the scanner accepts literal definitions in the canonical token module with an empty allowlist', async (t) => {
  const root = await fixture({ [tokenModule]: `${sampleTheme}\n${paletteSource(sampleSwatches)}` });
  t.after(() => removeFixture(root));
  const output: string[] = [];
  assert.equal(await runCheck(root, (line) => output.push(line)), 0);
  assert.match(output.at(-1) ?? '', /Web 文件 1；现有 0；新增 0/);
});

test('the canonical fixture contains exactly the 16 required static theme fields and six palette swatches', async (t) => {
  const root = await fixture({ [tokenModule]: `${sampleTheme}\n${paletteSource(sampleSwatches)}` });
  t.after(() => removeFixture(root));
  const output: string[] = [];
  assert.equal(await runCheck(root, (line) => output.push(line)), 0);
  assert.equal(themeColorFields.length, 16);
  assert.equal(sampleSwatches.length, 6);
});

for (const [description, file, source, evidence] of [
  ['#FF0000 outside the token object', tokenModule, canonicalSource("const extra = '#FF0000';"), '#FF0000'],
  ['an unrelated literal in the token module', tokenModule, canonicalSource("const copy = '#315A78';"), '#315A78'],
  ['the same definition in a business page', 'apps/web/src/pages/stock.tsx', sampleTheme, '#315A78'],
  [
    'a seventh swatch',
    tokenModule,
    `${sampleTheme}\n${paletteSource([...sampleSwatches, "'#223344'"])}`,
    'chartPalette',
  ],
  [
    'an unknown token field',
    tokenModule,
    `${themeSource(themeProperties({}, 'extra: resolveColor()'))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS 存在未知字段 extra',
  ],
  [
    'a nested field',
    tokenModule,
    `${themeSource(themeProperties({ colorPrimary: "{ shade: '#315A78' }" }))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS',
  ],
  [
    'a computed value',
    tokenModule,
    `${themeSource(themeProperties({ colorPrimary: "get('#315A78')" }))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS',
  ],
  [
    'a dynamic value without a color literal',
    tokenModule,
    `${themeSource(themeProperties({ colorPrimary: 'resolveColor()' }))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS.colorPrimary',
  ],
  [
    'an identifier value without a color literal',
    tokenModule,
    `${themeSource(themeProperties({ colorPrimary: 'colorPrimary' }))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS.colorPrimary',
  ],
  [
    'a computed token key',
    tokenModule,
    `${themeSource(themeProperties({ colorPrimary: "'#315A78'" }).replace('colorPrimary:', "['colorPrimary']:"))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS',
  ],
  [
    'a spread token property',
    tokenModule,
    `${themeSource(themeProperties({}, '...otherTokens'))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS',
  ],
  [
    'a non-hex token color',
    tokenModule,
    `${themeSource(themeProperties({ colorPrimary: "'rgb(49, 90, 120)'" }))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS.colorPrimary',
  ],
  ['a dimension in the token module', tokenModule, canonicalSource('const style = { padding: 8 };'), 'padding'],
  ...["'#315'", "'#315A78FF'"].map(
    (value) =>
      [
        `a theme field with ${value}`,
        tokenModule,
        canonicalSource().replace("colorPrimary: '#315A78'", `colorPrimary: ${value}`),
        'T1_THEME_TOKENS.colorPrimary',
      ] as const,
  ),
  [
    'an extra static field',
    tokenModule,
    `${themeSource(themeProperties({}, "extra: '#315A78'"))}\n${paletteSource(sampleSwatches)}`,
    'T1_THEME_TOKENS 存在未知字段 extra',
  ],
] as const) {
  test(`the scanner rejects ${description}`, async (t) => {
    const root = await fixture({ [file]: source });
    t.after(() => removeFixture(root));
    const output: string[] = [];
    assert.equal(await runCheck(root, (line) => output.push(line)), 1);
    assert.ok(
      output.some((line) => line.includes(file) && line.includes(evidence)),
      output.join('\n'),
    );
  });
}

test('each required theme field fails when missing', async (t) => {
  const root = await fixture({ [tokenModule]: canonicalSource() });
  t.after(() => removeFixture(root));
  for (const missingField of themeColorFields) {
    const properties = themeColorFields
      .filter((field) => field !== missingField)
      .map((field) => `${field}: '#315A78'`)
      .join(', ');
    await writeFile(join(root, tokenModule), `${themeSource(properties)}\n${paletteSource(sampleSwatches)}`);
    const output: string[] = [];
    assert.equal(await runCheck(root, (line) => output.push(line)), 1, `missing ${missingField}`);
    assert.ok(
      output.some((line) => line.includes(tokenModule) && line.includes(`T1_THEME_TOKENS 缺少字段 ${missingField}`)),
      output.join('\n'),
    );
  }
});
