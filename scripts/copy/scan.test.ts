import assert from 'node:assert/strict';
import test from 'node:test';
import { FORBIDDEN_WORDS, type AllowlistPhrase } from './types.ts';
import { scanSource } from './scan.ts';

const PAGE = 'apps/web/src/pages/fixture.tsx';
const P23_PHRASES: readonly AllowlistPhrase[] = [
  { text: '字段配置', reason: 'P2-3 已批准页签名' },
  { text: '自定义字段', reason: 'P2-3 功能名' },
];

function scan(source: string, file = PAGE, phrases: readonly AllowlistPhrase[] = []) {
  return scanSource(file, source, phrases);
}

test('P2-3 已批准的「字段配置」「自定义字段」不报错', () => {
  assert.deepEqual(scan("const copy = { tab: '字段配置', name: '自定义字段' };", PAGE, P23_PHRASES), []);
});

test('普通「字段」仍命中并给出行号', () => {
  const hits = scan("const a = 1;\nconst label = '字段';");
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.word, '字段');
  assert.equal(hits[0]?.line, 2);
  assert.equal(hits[0]?.kind, 'string');
});

test('未列入业务白名单的「字段配置」仍命中', () => {
  assert.deepEqual(
    scan("const a = '字段配置';").map((hit) => hit.word),
    ['字段'],
  );
});

test('业务白名单不掩盖同一字符串里的其他禁用词', () => {
  const hits = scan("const text = '字段配置与字段';", PAGE, P23_PHRASES);
  assert.deepEqual(
    hits.map((hit) => [hit.word, hit.text]),
    [['字段', '字段配置与字段']],
  );
});

test('注释不是界面文案，不参与扫描', () => {
  assert.deepEqual(scan('// 主数据字段\n/* 快照、事务 */\nconst a = 1;'), []);
});

test('模板字面量命中并落在表达式所在行', () => {
  const hits = scan('function fail(x: number) {\n  throw new Error(`校验失败：${x}`);\n}');
  assert.deepEqual(
    hits.map((hit) => [hit.word, hit.line, hit.kind]),
    [['校验', 2, 'template']],
  );
});

test('JSX 文本节点同样扫描', () => {
  const hits = scan('export const title = () => <span>事务</span>;');
  assert.deepEqual(
    hits.map((hit) => [hit.word, hit.kind]),
    [['事务', 'jsx-text']],
  );
});

test('UX_STANDARDS §11.6 的禁用词全部覆盖', () => {
  const hits = scan(`const all = '${FORBIDDEN_WORDS.join(',')}';`);
  assert.deepEqual(new Set(hits.map((hit) => hit.word)), new Set(FORBIDDEN_WORDS));
});
