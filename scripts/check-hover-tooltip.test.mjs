import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeTitles } from './check-hover-tooltip.mjs';

test('only native JSX titles fail, including explicit object literals spread on a native element', () => {
  const source = `<><span title="提示" /><button title={label} /><div {...{title: label}} />
    <iframe title="预览" /><Card title="标题" /><Alert title={message} /><Tooltip title={hint}/>
    <ui.Card title="标题" /><Button title={value} />{'title="不是属性"'}</>`;
  assert.deepEqual(nativeTitles('fixture.tsx', source), [
    'fixture.tsx:1 <span>',
    'fixture.tsx:1 <button>',
    'fixture.tsx:1 <div>',
  ]);
});
