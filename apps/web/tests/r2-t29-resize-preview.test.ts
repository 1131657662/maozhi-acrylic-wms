import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createResizePreview, resizePreviewGeometry } from '../src/components/BusinessList/resize-preview';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const header = { left: 100, top: 50, right: 320, bottom: 94, width: 220, height: 44 };
const container = { left: 0, top: 20, right: 1168, bottom: 800, width: 1168, height: 780 };

test('R2-T8-F03 方案A 几何：目标列右边界参考线与表头目标宽度框随 delta 变化并夹在容器内', () => {
  const grow = resizePreviewGeometry(header, container, 220, 320);
  assert.deepEqual(grow.guide, { left: 419, top: 20, height: 780 });
  assert.deepEqual(grow.band, { left: 100, top: 50, width: 320, height: 44 });
  const shrink = resizePreviewGeometry(header, container, 220, 120);
  assert.deepEqual(shrink.guide, { left: 219, top: 20, height: 780 });
  assert.deepEqual(shrink.band, { left: 100, top: 50, width: 120, height: 44 });
  // 超出右侧容器时只把预览夹在容器内，不回写任何表格宽度。
  const clamp = resizePreviewGeometry(header, container, 220, 3000);
  assert.equal(clamp.guide.left, 1166);
  assert.equal(clamp.band.left, 100);
  assert.equal(clamp.band.width, 1067);
});

test('R2-T8-F03 方案A 生命周期：拖动只创建/更新/移除参考线与表头框；commit 返回目标宽，cancel 恢复不改表', () => {
  const layers: any[] = [];
  const frames = new Map<number, () => void>();
  let frameId = 0;
  const makeLayer = () => ({
    style: {} as Record<string, string>,
    attrs: {} as Record<string, string>,
    setAttribute(name: string, value: string) {
      this.attrs[name] = value;
    },
    remove() {
      const index = layers.indexOf(this);
      if (index >= 0) layers.splice(index, 1);
    },
  });
  const realDocument = (globalThis as any).document;
  const realRaf = (globalThis as any).requestAnimationFrame;
  const realCancelRaf = (globalThis as any).cancelAnimationFrame;
  try {
    (globalThis as any).document = {
      createElement: () => makeLayer(),
      body: { style: {}, appendChild: (el: unknown) => (layers.push(el), el) },
    };
    (globalThis as any).requestAnimationFrame = (cb: () => void) => {
      const id = ++frameId;
      frames.set(id, cb);
      return id;
    };
    (globalThis as any).cancelAnimationFrame = (id: number) => {
      frames.delete(id);
    };
    const fakeHeader: any = {
      style: {},
      closest: () => fakeRoot,
      getBoundingClientRect: () => header,
      querySelector: () => null,
    };
    const fakeRoot: any = { getBoundingClientRect: () => container, querySelectorAll: () => [] };
    const runFrames = () => {
      for (const [id, cb] of [...frames]) {
        frames.delete(id);
        cb();
      }
    };
    const preview = createResizePreview(fakeHeader, 220, 60, { primary: '#1677ff', radius: 4, zIndex: 1000 });
    preview.move(320);
    assert.equal(layers.length, 0, '首个 rAF 前不向 DOM 追加预览层');
    assert.equal(frames.size, 1);
    runFrames();
    assert.equal(layers.length, 2, '只追加参考线与表头目标宽度框两个轻量层');
    const [guide, band] = layers;
    assert.equal(guide.attrs['data-testid'], 'resize-preview-guide');
    assert.equal(band.attrs['data-testid'], 'resize-preview-band');
    assert.equal(guide.attrs['aria-hidden'], 'true');
    assert.equal(band.attrs['aria-hidden'], 'true');
    assert.equal(guide.style.pointerEvents, 'none');
    assert.equal(band.style.pointerEvents, 'none');
    assert.equal(guide.style.left, '419px');
    assert.equal(guide.style.width, '2px');
    assert.equal(band.style.left, '100px');
    assert.equal(band.style.width, '320px');
    assert.equal(band.style.top, '50px');
    assert.equal(band.style.height, '44px');
    assert.deepEqual(fakeHeader.style, {}, '不写表头/表格自身样式');
    // finish（pointercancel/lost capture/unmount）：取消待绘制帧、移除预览、宽度不提交。
    preview.move(330);
    assert.equal(frames.size, 1);
    assert.equal(preview.finish(), 330);
    assert.equal(layers.length, 0);
    assert.equal(frames.size, 0);
    // 已绘制后再次移动发生待定帧，commit：取消末帧、移除预览并一次性返回提交宽度。
    preview.move(300);
    runFrames();
    assert.equal(layers.length, 2);
    preview.move(280);
    assert.equal(frames.size, 1);
    assert.equal(preview.commit(), 280);
    assert.equal(layers.length, 0);
    assert.equal(frames.size, 0);
    assert.deepEqual(fakeHeader.style, {}, '预览层不直接改表头宽度（提交由 commitTableWidth 一次完成）');
  } finally {
    if (realDocument === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = realDocument;
    if (realRaf === undefined) delete (globalThis as any).requestAnimationFrame;
    else (globalThis as any).requestAnimationFrame = realRaf;
    if (realCancelRaf === undefined) delete (globalThis as any).cancelAnimationFrame;
    else (globalThis as any).cancelAnimationFrame = realCancelRaf;
  }
});

test('R2-T8-F03 方案A 实现约束：拖动预览阶段不写整表宽度/colgroup/fixed offset；仅 pointerup/键盘一次提交；取消/键盘路径保留', () => {
  const preview = source('../src/components/BusinessList/resize-preview.ts');
  const hook = source('../src/components/BusinessList/use-column-resize.ts');
  const spec = source('../../../tests/e2e/list-ux-a-resize.spec.ts');
  const paintBlock = preview.slice(preview.indexOf('const paint = () => {'), preview.indexOf('return {\n    move(value: number)'));
  assert.ok(paintBlock.includes("createLayer('resize-preview-guide'") && paintBlock.includes("createLayer('resize-preview-band'"));
  for (const forbidden of ['.style.setProperty', 'beginResizeSession', 'lockScroll', 'querySelectorAll', 'tablesSelector'])
    assert.equal(paintBlock.includes(forbidden), false, `拖动预览 paint 阶段不得整表重排：${forbidden}`);
  assert.ok(preview.includes('function commitTableWidth'), 'pointerup/键盘一次提交沿用原列宽写入（commit 后由 React/store 接管）');
  assert.equal((preview.match(/commitTableWidth\(root, header, width, next\)/g) ?? []).length, 1, '仅 commit 路径调用一次整表提交');
  assert.ok(preview.includes('beginResizeSession(root)') && preview.includes('lockScroll(root)'), '一次提交仍带 rollback/lockScroll 保障');
  for (const marker of ["'resize-preview-guide'", "'resize-preview-band'", "'aria-hidden'", "pointerEvents = 'none'", 'document.body.appendChild', 'remove()'])
    assert.ok(preview.includes(marker), marker);
  for (const marker of ['onPointerCancel: () => cancel(drag)', 'onLostPointerCapture: () => cancel(drag)', 'current.preview.commit()', 'actions.resize?.(width)', 'actions.resize?.(next)', 'COLUMN_WIDTH.keyboardStep'])
    assert.ok(hook.includes(marker), marker);
  assert.ok(hook.includes('token.colorPrimary') && hook.includes('token.zIndexPopupBase'), '预览使用既有 antd theme token');
  assert.equal(spec.includes('sidebar-collapse-control'), false, 'F03 门禁必须在 1280 默认折叠态执行，不再显式展开回 1024');
  assert.ok(spec.includes("width', '64px'") && spec.includes('toBeGreaterThan(1024)'));
  assert.ok(spec.includes('resize-preview-band') && spec.includes('resize-preview-guide'));
  assert.ok(spec.includes('task.duration > 50'));
  assert.ok(spec.includes('toEqual([])') && spec.includes('expect(saves).toBe(0)') && spec.includes('await expect.poll(() => saves).toBe(1)'));
});
