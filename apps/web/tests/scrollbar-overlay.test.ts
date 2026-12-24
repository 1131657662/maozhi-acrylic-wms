import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  SCROLLBAR,
  chooseSystemMode,
  clearanceFor,
  dragScrollTarget,
  easedThumbLength,
  hasOverflow,
  isRevealed,
  pageEasedPosition,
  pageTarget,
  stickyHorizontalAnchor,
  thumbInkAlpha,
  thumbOffset,
  thumbTargetLength,
  trackClickDirection,
  trackMetrics,
} from '../src/components/scrollbar-overlay/geometry';
import { createSystemScrollbarProbe, measureClassicScrollbarWidth, readSystemScrollbarMode } from '../src/components/scrollbar-overlay/probe';
import { OVERLAY_SCROLLBAR_SELECTORS } from '../src/components/scrollbar-overlay/selectors';

test('scrollbar geometry: overflow and 40% cap with 32px floor', () => {
  assert.equal(hasOverflow(101, 100), true);
  assert.equal(hasOverflow(100.5, 100), false);
  assert.equal(hasOverflow(100, 100), false);
  // 500px hit zone -> usable 494px, cap 197.6px, floor 32px.
  const cap = trackMetrics(500).usable * SCROLLBAR.thumbCap;
  assert.ok(Math.abs(cap - 197.6) < 1e-9);
  // Barely taller content would fill the track; cap keeps it at 40%.
  assert.equal(thumbTargetLength(500, 950, 1000), cap);
  // A quarter in view is proportional; half in view would exceed the 40% cap.
  assert.ok(Math.abs(thumbTargetLength(500, 250, 1000) - 0.25 * 494) < 1e-9);
  assert.ok(Math.abs(thumbTargetLength(500, 250, 1000) - 123.5) < 1e-9);
  assert.equal(thumbTargetLength(500, 500, 1000), cap);
  // Very long content keeps the 32px minimum.
  assert.equal(thumbTargetLength(500, 50, 1000), 32);
  // A tiny track obeys the 40% cap.
  assert.ok(thumbTargetLength(40, 50, 1000) <= trackMetrics(40).usable * SCROLLBAR.thumbCap + 1e-9);
  assert.equal(thumbTargetLength(0, 50, 1000), 0);
});

test('V-02 clearance is a floor: only original right padding below 16px (menu 10px) is raised', () => {
  assert.equal(clearanceFor(0, 'content'), 'content');
  assert.equal(clearanceFor(8, 'content'), 'content');
  assert.equal(clearanceFor(15.5, 'content'), 'content');
  assert.equal(clearanceFor(16, 'content'), null, '16px stays 16px');
  assert.equal(clearanceFor(24, 'content'), null, 'drawer 24px/24px symmetry and 672px content width are preserved');
  assert.equal(clearanceFor(4, 'menu'), 'menu');
  assert.equal(clearanceFor(9, 'menu'), 'menu');
  assert.equal(clearanceFor(10, 'menu'), null);
  assert.equal(clearanceFor(12, 'menu'), null);
});

test('scrollbar geometry: thumb position follows proportion and clamps at both ends', () => {
  const track = 500;
  const length = 100;
  assert.equal(thumbOffset(0, 1000, 100, track, length), 3);
  assert.equal(thumbOffset(900, 1000, 100, track, length), 3 + 494 - length);
  assert.equal(thumbOffset(450, 1000, 100, track, length), 3 + (494 - length) / 2);
  assert.equal(thumbOffset(9999, 1000, 100, track, length), 3 + 494 - length);
  assert.equal(thumbOffset(-5, 1000, 100, track, length), 3);
});

test('scrollbar length easing uses the 14/s exponential; scrolling only moves', () => {
  const target = 200;
  const oneFrame = easedThumbLength(100, target, 1 / 60);
  assert.ok(Math.abs(oneFrame - (100 + (target - 100) * (1 - Math.exp(-14 / 60)))) < 1e-9);
  let length = 100;
  for (let i = 0; i < 300; i += 1) length = easedThumbLength(length, target, 1 / 60);
  assert.equal(length, target);
  // A pure scroll changes only the offset, never the eased length input.
  const before = thumbOffset(100, 1000, 500, 500, 100);
  const after = thumbOffset(400, 1000, 500, 500, 100);
  assert.notEqual(before, after);
  assert.equal(easedThumbLength(100, 100, 1 / 60), 100);
});

test('scrollbar paging: 90% of the view over ~260ms and drag is proportional', () => {
  assert.equal(pageTarget(0, 500, 2000, 1), 450);
  assert.equal(pageTarget(1800, 500, 2000, 1), 2000);
  assert.equal(pageTarget(450, 500, 2000, -1), 0);
  assert.equal(pageEasedPosition(0, 450, 0), 0);
  assert.equal(pageEasedPosition(0, 450, 1), 450);
  assert.ok(Math.abs(pageEasedPosition(0, 450, 0.5) - 225) < 1e-9);
  assert.ok(pageEasedPosition(0, 450, 0.25) < 30);
  assert.equal(SCROLLBAR.pageDuration, 260);
  assert.equal(SCROLLBAR.pageRatio, 0.9);
  // Travel = usable 494 - thumb 100 = 394; dragging half the travel reaches half max scroll.
  assert.equal(dragScrollTarget(0, 197, 500, 100, 1800), 900);
  assert.equal(dragScrollTarget(0, 9999, 500, 100, 1800), 1800);
  assert.equal(dragScrollTarget(100, -9999, 500, 100, 1800), 0);
  assert.equal(dragScrollTarget(100, 50, 0, 100, 1800), 100);
});

test('scrollbar track click picks the page direction outside the thumb only', () => {
  assert.equal(trackClickDirection(10, 100, 20, 50), -1);
  assert.equal(trackClickDirection(130, 100, 20, 50), 0);
  assert.equal(trackClickDirection(180, 100, 20, 50), 1);
});

test('system probe decision and Always/When scrolling visibility timing', () => {
  assert.equal(chooseSystemMode(15), 'always');
  assert.equal(chooseSystemMode(0), 'scroll');
  assert.equal(isRevealed({ mode: 'always', policy: 'system', hovered: false, dragging: false, activeUntil: 0, now: 100 }), true);
  const scrollRest = { mode: 'scroll' as const, policy: 'system' as const, hovered: false, dragging: false, activeUntil: 0 };
  assert.equal(isRevealed({ ...scrollRest, now: 100 }), false);
  assert.equal(isRevealed({ ...scrollRest, activeUntil: 900, now: 899 }), true);
  assert.equal(isRevealed({ ...scrollRest, activeUntil: 900, now: 900 }), false);
  assert.equal(isRevealed({ ...scrollRest, hovered: true, now: 100 }), true);
  assert.equal(isRevealed({ ...scrollRest, dragging: true, now: 100 }), true);
  const chipsRest = { mode: 'always' as const, policy: 'interaction' as const, hovered: false, dragging: false, activeUntil: 0 };
  assert.equal(isRevealed({ ...chipsRest, now: 100 }), false, 'chips stay hidden at rest even on Always');
  assert.equal(isRevealed({ ...chipsRest, hovered: true, now: 100 }), true);
  assert.equal(isRevealed({ ...chipsRest, dragging: true, now: 100 }), true);
  assert.equal(isRevealed({ ...chipsRest, activeUntil: 500, now: 499 }), true);
  assert.equal(SCROLLBAR.hideDelay, 800);
  assert.equal(thumbInkAlpha({ mode: 'always', policy: 'system', hovered: false, dragging: false }), 0.4);
  assert.equal(thumbInkAlpha({ mode: 'scroll', policy: 'system', hovered: false, dragging: false }), 0.3);
  assert.equal(thumbInkAlpha({ mode: 'always', policy: 'interaction', hovered: false, dragging: false }), 0.3);
  assert.equal(thumbInkAlpha({ mode: 'always', policy: 'system', hovered: true, dragging: false }), 0.5);
  assert.equal(thumbInkAlpha({ mode: 'always', policy: 'system', hovered: true, dragging: true }), 0.6);
});

test('sticky horizontal bar pins at viewport bottom while its tall block is still in view', () => {
  const tall = stickyHorizontalAnchor(100, 2000, 960);
  assert.deepEqual(tall, { anchorBottom: 961, stuck: true, visible: true });
  const inView = stickyHorizontalAnchor(200, 880, 960);
  assert.deepEqual(inView, { anchorBottom: 880, stuck: false, visible: true });
  assert.equal(stickyHorizontalAnchor(-500, -20, 960).visible, false);
  assert.equal(stickyHorizontalAnchor(1000, 1200, 960).visible, false);
  // Pinned anchor 961 -> track bottom = 961 - 3 = 958 = viewport 960 - 2.
  assert.equal(tall.anchorBottom - SCROLLBAR.edgeInset, 958);
});

test('system probe measures hidden classic scrollbar and rechecks on resize/focus', () => {
  const appended: unknown[] = [];
  let removed = false;
  const probeEl = {
    style: { cssText: '' },
    attrs: new Map<string, string>(),
    setAttribute(name: string, value: string) {
      this.attrs.set(name, value);
    },
    offsetWidth: 115,
    clientWidth: 100,
    remove() {
      removed = true;
    },
  };
  const fakeDoc = {
    createElement: () => probeEl,
    body: {
      appendChild(node: unknown) {
        appended.push(node);
      },
    },
  } as unknown as Document;
  assert.equal(measureClassicScrollbarWidth(fakeDoc), 15);
  assert.match(probeEl.style.cssText, /overflow:scroll/);
  assert.match(probeEl.style.cssText, /visibility:hidden/);
  assert.equal(appended[0], probeEl);
  assert.equal(removed, true);
  probeEl.offsetWidth = 100;
  assert.equal(measureClassicScrollbarWidth(fakeDoc), 0);
});

test('system probe listens to resize/focus and supports deterministic QA override', () => {
  const listeners = new Map<string, () => void>();
  const overrideWindow = { __WMS_SCROLLBAR_PROBE_MODE__: undefined as 'always' | 'scroll' | undefined };
  let measured = 15;
  const probeEl = {
    style: { cssText: '' },
    setAttribute() {},
    get offsetWidth() {
      return 100 + measured;
    },
    clientWidth: 100,
    remove() {},
  };
  const fakeDoc = {
    defaultView: overrideWindow,
    createElement: () => probeEl,
    body: { appendChild() {} },
  } as unknown as Document;
  const fakeWin = {
    document: fakeDoc,
    addEventListener(type: string, listener: () => void) {
      listeners.set(type, listener);
    },
    removeEventListener(type: string) {
      listeners.delete(type);
    },
  } as unknown as Window;
  assert.equal(readSystemScrollbarMode(fakeDoc), 'always');
  const changes: string[] = [];
  const probe = createSystemScrollbarProbe((mode) => changes.push(mode), fakeWin);
  assert.equal(probe.getMode(), 'always');
  measured = 0;
  listeners.get('resize')?.();
  assert.deepEqual(changes, ['scroll']);
  assert.equal(probe.getMode(), 'scroll');
  measured = 15;
  listeners.get('focus')?.();
  assert.deepEqual(changes, ['scroll', 'always']);
  overrideWindow.__WMS_SCROLLBAR_PROBE_MODE__ = 'scroll';
  assert.equal(probe.refresh(), 'scroll');
  assert.deepEqual(changes, ['scroll', 'always', 'scroll']);
  probe.dispose();
  assert.equal(listeners.size, 0);
});

test('coverage selector list has no wildcard and includes every approved region', () => {
  assert.equal(OVERLAY_SCROLLBAR_SELECTORS.some((selector) => selector.trim() === '*'), false);
  for (const selector of [
    '.ant-menu-submenu-popup .ant-menu',
    '.ant-table-body',
    '.ant-table-content',
    '.receipt-table-scroll',
    '.p51-table-scroll',
    '.statement-table-scroll',
    '.period-list-body',
    '.piece-weight-groups',
    '.outbound-trip-list',
    '.ant-modal-body',
    '.ant-drawer-body',
    '.ant-modal-wrap',
    '.ant-select-dropdown .rc-virtual-list-holder',
    '.custom-field-options',
    '.ant-dropdown-menu',
    '.ant-picker-dropdown .ant-picker-time-panel-column',
    '.ant-pro-table-column-setting-list .ant-tree-list-holder',
    '.wms-print-template-list',
    '.an-calendar-wrap',
    '.stock-warehouse-facets',
    "[data-testid='stock-selection-bar-wrap']",
    '.wms-empty-state',
    "[data-testid='stock-customer-image-canvas']",
    'textarea',
    '.wb-vehicle-chips',
  ]) {
    assert.equal(OVERLAY_SCROLLBAR_SELECTORS.includes(selector as (typeof OVERLAY_SCROLLBAR_SELECTORS)[number]), true, selector);
  }
});

test('static CSS keeps native scroll semantics and approved token-only contract', () => {
  const css = readFileSync(new URL('../src/styles/scrollbar.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/\boverflow(?:-[xy])?\s*:/.test(css), false);
  assert.equal(/scrollbar-gutter/.test(css), false);
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(css), false);
  assert.equal(/\b(?:transparent|white|black|red|blue)\b/.test(css), false);
  const withoutTokenLanes = css.replace(/padding-right:\s*var\([^)]+\)\s*!important;/g, '');
  assert.equal(/padding(?:-[a-z-]+)?\s*:/.test(withoutTokenLanes), false);
  // V-01: forced-colors must restore table native bars from first paint, before the controller
  // can add data-wms-scrollbar; antd measures that in its first layout effect.
  assert.match(
    css,
    /@media \(forced-colors: active\)[\s\S]*?\.ant-table-body,\s*\.ant-table-content\s*\{\s*scrollbar-width:\s*auto !important;/,
  );
  assert.match(
    css,
    /@media \(forced-colors: active\)[\s\S]*?\.ant-table-body::-webkit-scrollbar,\s*\.ant-table-content::-webkit-scrollbar\s*\{\s*display:\s*revert !important;/,
  );
  // t13: hidden hit zones/thumbs never intercept clicks; proximity reveal skips overlays/controls.
  assert.match(css, /\.wms-scrollbar\[data-visible='false'\]\s*\{\s*pointer-events:\s*none;/);
  assert.match(css, /\.wms-scrollbar\[data-visible='false'\]\s+\.wms-scrollbar__thumb\s*\{\s*pointer-events:\s*none;/);
  const engine = readFileSync(
    new URL('../src/components/scrollbar-overlay/engine.ts', import.meta.url),
    'utf8',
  );
  assert.match(engine, /blocksProximity/);
  assert.match(engine, /overlapsFloatingLayer/);
  assert.match(engine, /pointermove/);
  assert.match(engine, /bar\.el\.dataset\.visible = 'true';/);
});
