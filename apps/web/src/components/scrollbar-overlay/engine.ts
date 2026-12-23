import {
  SCROLLBAR,
  clearanceFor,
  dragScrollTarget,
  easedThumbLength,
  hasOverflow,
  isRevealed,
  pageEasedPosition,
  pageTarget,
  stickyHorizontalAnchor,
  thumbOffset,
  thumbTargetLength,
  trackClickDirection,
  type ScrollAxis,
  type SystemScrollbarMode,
} from './geometry';
import { createSystemScrollbarProbe, type SystemScrollbarProbe } from './probe';
import {
  classifyLane,
  findOverlayTargets,
  isChipElement,
  isTextAreaElement,
  type LaneKind,
} from './selectors';

interface PageAnimation {
  from: number;
  to: number;
  start: number;
}

interface BarState {
  axis: ScrollAxis;
  el: HTMLDivElement;
  trackEl: HTMLDivElement;
  thumbEl: HTMLDivElement;
  hovered: boolean;
  dragging: boolean;
  pointerId: number;
  dragPointer: number;
  dragScroll: number;
  dragTrackLength: number;
  dragThumbLength: number;
  activeUntil: number;
  hideTimer?: number;
  targetLength?: number;
  length: number;
  page?: PageAnimation;
  lastTrackLength: number;
  lastOffset: number;
  lastTrackViewportStart: number;
  lastThumbLength: number;
  lastTop: number;
  lastLeft: number;
  lastWidth: number;
  lastHeight: number;
  lastRadius: number;
}

interface Entry {
  element: HTMLElement;
  docRoot: boolean;
  id: string;
  textarea: boolean;
  chips: boolean;
  policy: 'system' | 'interaction';
  lane: LaneKind;
  bars: Record<ScrollAxis, BarState>;
  cleanups: (() => void)[];
  targetHovered: boolean;
  appliedClearance: boolean;
}

interface SizeSnapshot {
  scrollTop: number;
  scrollLeft: number;
  scrollWidth: number;
  scrollHeight: number;
  clientWidth: number;
  clientHeight: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  viewportWidth: number;
  viewportHeight: number;
}

function createBar(entry: Entry, axis: ScrollAxis, root: HTMLDivElement, doc: Document): BarState {
  const el = doc.createElement('div');
  el.className = `wms-scrollbar wms-scrollbar--${axis}`;
  el.dataset.wmsScrollbarAxis = axis;
  el.dataset.wmsScrollbarFor = entry.id;
  el.setAttribute('aria-hidden', 'true');
  el.tabIndex = -1;
  const trackEl = doc.createElement('div');
  trackEl.className = 'wms-scrollbar__track';
  trackEl.setAttribute('aria-hidden', 'true');
  const thumbEl = doc.createElement('div');
  thumbEl.className = 'wms-scrollbar__thumb';
  thumbEl.setAttribute('aria-hidden', 'true');
  thumbEl.tabIndex = -1;
  if (entry.textarea) {
    el.style.pointerEvents = 'none';
    thumbEl.style.pointerEvents = 'none';
  }
  if (entry.chips) {
    el.style.pointerEvents = 'none';
  }
  trackEl.appendChild(thumbEl);
  el.appendChild(trackEl);
  root.appendChild(el);
  return {
    axis,
    el,
    trackEl,
    thumbEl,
    hovered: false,
    dragging: false,
    pointerId: -1,
    dragPointer: 0,
    dragScroll: 0,
    dragTrackLength: 0,
    dragThumbLength: 0,
    activeUntil: 0,
    length: 0,
    lastTrackLength: 0,
    lastOffset: 0,
    lastTrackViewportStart: 0,
    lastThumbLength: 0,
    lastTop: Number.NaN,
    lastLeft: Number.NaN,
    lastWidth: Number.NaN,
    lastHeight: Number.NaN,
    lastRadius: Number.NaN,
  };
}

/**
 * One document-wide controller owns the overlay bars for every approved scroll target.
 * Native wheel/keyboard/touch/scroll anchoring stay untouched; the controller only observes
 * scroll/size and draws decorative bars in a fixed, pointer-events:none layer.
 */
export class ScrollbarOverlayController {
  private readonly doc: Document;
  private readonly win: Window;
  private readonly root: HTMLDivElement;
  private readonly entries = new Map<HTMLElement, Entry>();
  private readonly probe: SystemScrollbarProbe;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly mutationObserver: MutationObserver | null;
  private rafId = 0;
  private needsScan = false;
  private frameTime = 0;
  private motionUntil = 0;
  private sequence = 0;
  private started = false;
  private readonly onScroll = (event: Event) => {
    const target = event.target;
    const element = target === this.doc || target === this.doc.documentElement ? this.doc.documentElement : target;
    if (element instanceof HTMLElement) {
      const entry = this.entries.get(element);
      if (entry) this.markActivity(entry);
    }
  };
  private readonly onResize = () => {
    this.probe.refresh();
    this.schedule();
  };
  private readonly onFocus = () => {
    this.probe.refresh();
    this.schedule();
  };
  private readonly onInput = () => this.schedule();
  private readonly onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const { clientX: x, clientY: y } = event;
    const mode = this.probe.getMode();
    let changed = false;
    for (const entry of this.entries.values()) {
      if (entry.textarea || entry.chips || entry.policy !== 'system' || mode !== 'scroll') continue;
      for (const bar of [entry.bars.vertical, entry.bars.horizontal]) {
        if (bar.el.dataset.active !== 'true' || bar.dragging) continue;
        const inside =
          x >= bar.lastLeft &&
          x <= bar.lastLeft + bar.lastWidth &&
          y >= bar.lastTop &&
          y <= bar.lastTop + bar.lastHeight;
        if (inside) {
          if (bar.el.dataset.visible === 'true' && bar.hovered) continue;
          // Hidden When-scrolling hit zones are pointer-events:none. Reveal only when the
          // pointer is on plain content near the edge, never over an overlay or interactive control.
          const under = this.doc.elementsFromPoint(x, y).find((element) => !this.root.contains(element));
          if (under && this.blocksProximity(under)) continue;
          bar.hovered = true;
          bar.activeUntil = this.win.performance.now() + SCROLLBAR.hideDelay;
          if (bar.hideTimer) {
            this.win.clearTimeout(bar.hideTimer);
            bar.hideTimer = undefined;
          }
          bar.el.dataset.visible = 'true';
          bar.el.dataset.hovered = 'true';
          changed = true;
        } else if (bar.hovered) {
          bar.hovered = false;
          bar.el.dataset.hovered = 'false';
          this.scheduleHide(entry, bar);
          changed = true;
        }
      }
    }
    if (changed) this.schedule();
  };
  private readonly onMotion = (event: Event) => {
    if (event.target instanceof Node && this.root.contains(event.target)) return;
    this.motionUntil = this.win.performance.now() + 700;
    this.schedule();
  };
  private readonly cancelPages = () => {
    let changed = false;
    for (const entry of this.entries.values()) {
      for (const bar of [entry.bars.vertical, entry.bars.horizontal]) {
        if (bar.page) {
          bar.page = undefined;
          changed = true;
        }
      }
    }
    if (changed) this.schedule();
  };

  constructor(win: Window = window) {
    this.win = win;
    this.doc = win.document;
    this.root = this.doc.createElement('div');
    this.root.className = 'wms-scrollbar-root';
    this.root.dataset.wmsScrollbarLayer = '';
    this.root.setAttribute('aria-hidden', 'true');
    this.doc.body.appendChild(this.root);
    this.probe = createSystemScrollbarProbe(() => this.schedule(), win);
    this.resizeObserver =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            this.needsScan = true;
            this.schedule();
          })
        : null;
    this.mutationObserver =
      typeof MutationObserver === 'function'
        ? new MutationObserver((records) => {
            for (const record of records) {
              if (!(record.target instanceof Node) || !this.root.contains(record.target)) {
                this.needsScan = true;
                this.schedule();
                return;
              }
            }
          })
        : null;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.doc.documentElement.dataset.wmsScrollbar = '';
    this.doc.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    this.win.addEventListener('resize', this.onResize);
    this.win.addEventListener('focus', this.onFocus);
    this.doc.addEventListener('input', this.onInput, { capture: true, passive: true });
    this.doc.addEventListener('animationstart', this.onMotion, true);
    this.doc.addEventListener('transitionrun', this.onMotion, true);
    this.doc.addEventListener('pointerdown', this.cancelPages, { capture: true, passive: true });
    this.doc.addEventListener('pointermove', this.onPointerMove, { capture: true, passive: true });
    this.doc.addEventListener('wheel', this.cancelPages, { capture: true, passive: true });
    this.doc.addEventListener('touchstart', this.cancelPages, { capture: true, passive: true });
    this.mutationObserver?.observe(this.doc.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden', 'aria-hidden'],
    });
    this.scan();
    void this.doc.fonts?.ready.then(() => this.schedule()).catch(() => undefined);
    this.schedule();
  }

  destroy(): void {
    if (!this.started) return;
    this.started = false;
    this.doc.removeEventListener('scroll', this.onScroll, { capture: true });
    this.win.removeEventListener('resize', this.onResize);
    this.win.removeEventListener('focus', this.onFocus);
    this.doc.removeEventListener('input', this.onInput, { capture: true });
    this.doc.removeEventListener('animationstart', this.onMotion, true);
    this.doc.removeEventListener('transitionrun', this.onMotion, true);
    this.doc.removeEventListener('pointerdown', this.cancelPages, { capture: true });
    this.doc.removeEventListener('pointermove', this.onPointerMove, { capture: true });
    this.doc.removeEventListener('wheel', this.cancelPages, { capture: true });
    this.doc.removeEventListener('touchstart', this.cancelPages, { capture: true });
    this.mutationObserver?.disconnect();
    this.resizeObserver?.disconnect();
    if (this.rafId) this.win.cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    for (const entry of [...this.entries.values()]) this.detach(entry);
    this.entries.clear();
    delete this.doc.documentElement.dataset.wmsScrollbar;
    delete this.doc.documentElement.dataset.wmsScrollbarId;
    delete this.doc.documentElement.dataset.wmsScrollbarLane;
    this.probe.dispose();
    this.root.remove();
  }

  private prefersReducedMotion(): boolean {
    return this.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  private schedule(): void {
    if (!this.started || this.rafId) return;
    this.rafId = this.win.requestAnimationFrame((now) => this.frame(now));
  }

  private frame(now: number): void {
    this.rafId = 0;
    if (!this.started) return;
    const dt = this.frameTime > 0 && now - this.frameTime < 100 ? (now - this.frameTime) / 1000 : 1 / 60;
    this.frameTime = now;
    if (this.needsScan) {
      this.needsScan = false;
      this.scan();
    }
    const mode = this.probe.getMode();
    const reduced = this.prefersReducedMotion();
    let animating = now < this.motionUntil;
    for (const entry of this.entries.values()) {
      const size = this.snapshot(entry);
      if (this.renderBar(entry, entry.bars.vertical, size, mode, reduced, dt, now)) animating = true;
      if (this.renderBar(entry, entry.bars.horizontal, size, mode, reduced, dt, now)) animating = true;
      this.updateClearance(entry);
    }
    if (animating) this.schedule();
    else this.frameTime = 0;
  }

  private scan(): void {
    const targets = findOverlayTargets(this.doc);
    const alive = new Set(targets);
    for (const entry of [...this.entries.values()]) {
      if (!alive.has(entry.element) || !entry.element.isConnected) this.detach(entry);
    }
    for (const element of targets) {
      if (!this.entries.has(element)) this.attach(element);
    }
  }

  private attach(element: HTMLElement): void {
    const id = `wms-scrollbar-${++this.sequence}`;
    const docRoot = element === this.doc.documentElement;
    const textarea = isTextAreaElement(element);
    const chips = isChipElement(element);
    const lane = classifyLane(element);
    element.dataset.wmsScrollbar = '';
    element.dataset.wmsScrollbarId = id;
    element.dataset.wmsScrollbarLane = lane;
    const entry: Entry = {
      element,
      docRoot,
      id,
      textarea,
      chips,
      policy: chips ? 'interaction' : 'system',
      lane,
      bars: undefined as unknown as Record<ScrollAxis, BarState>,
      cleanups: [],
      targetHovered: false,
      appliedClearance: false,
    };
    entry.bars = {
      vertical: createBar(entry, 'vertical', this.root, this.doc),
      horizontal: createBar(entry, 'horizontal', this.root, this.doc),
    };
    this.entries.set(element, entry);
    this.resizeObserver?.observe(element);
    for (const axis of ['vertical', 'horizontal'] as const) this.bindBar(entry, entry.bars[axis]);
    if (chips || textarea) {
      const enter = (event: PointerEvent) => {
        if (event.pointerType === 'touch') return;
        entry.targetHovered = true;
        this.schedule();
      };
      const leave = () => {
        entry.targetHovered = false;
        for (const bar of [entry.bars.vertical, entry.bars.horizontal]) this.scheduleHide(entry, bar);
        this.schedule();
      };
      element.addEventListener('pointerenter', enter);
      element.addEventListener('pointerleave', leave);
      entry.cleanups.push(() => {
        element.removeEventListener('pointerenter', enter);
        element.removeEventListener('pointerleave', leave);
      });
    }
    this.schedule();
  }

  private detach(entry: Entry): void {
    for (const bar of [entry.bars.vertical, entry.bars.horizontal]) {
      if (bar.hideTimer) this.win.clearTimeout(bar.hideTimer);
      bar.el.remove();
    }
    for (const cleanup of entry.cleanups) cleanup();
    this.resizeObserver?.unobserve(entry.element);
    if (entry.element.dataset.wmsScrollbarId === entry.id) {
      delete entry.element.dataset.wmsScrollbar;
      delete entry.element.dataset.wmsScrollbarId;
      delete entry.element.dataset.wmsScrollbarLane;
      delete entry.element.dataset.wmsScrollbarClear;
    }
    this.entries.delete(entry.element);
  }

  private bindBar(entry: Entry, bar: BarState): void {
    bar.el.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch') return;
      bar.hovered = true;
      if (bar.hideTimer) {
        this.win.clearTimeout(bar.hideTimer);
        bar.hideTimer = undefined;
      }
      this.schedule();
    });
    bar.el.addEventListener('pointerleave', () => {
      if (bar.dragging) return;
      bar.hovered = false;
      this.scheduleHide(entry, bar);
      this.schedule();
    });
    bar.el.addEventListener('pointerdown', (event) => {
      if (event.target === bar.thumbEl || entry.textarea || event.button !== 0) return;
      this.startPage(entry, bar, event);
    });
    bar.thumbEl.addEventListener('pointerdown', (event) => {
      if (entry.textarea || event.button !== 0) return;
      event.stopPropagation();
      this.startDrag(entry, bar, event);
    });
    bar.thumbEl.addEventListener('pointermove', (event) => {
      if (!bar.dragging || event.pointerId !== bar.pointerId) return;
      this.moveDrag(entry, bar, event);
    });
    const endDrag = (event: PointerEvent) => {
      if (!bar.dragging || event.pointerId !== bar.pointerId) return;
      bar.dragging = false;
      bar.pointerId = -1;
      try {
        bar.thumbEl.releasePointerCapture(event.pointerId);
      } catch {
        /* Pointer capture may already be released when the window loses focus. */
      }
      this.scheduleHide(entry, bar);
      this.schedule();
    };
    bar.thumbEl.addEventListener('pointerup', endDrag);
    bar.thumbEl.addEventListener('pointercancel', endDrag);
    bar.thumbEl.addEventListener('lostpointercapture', (event) => {
      if (bar.dragging && event.pointerId === bar.pointerId) endDrag(event);
    });
  }

  private autoHide(entry: Entry): boolean {
    return entry.policy === 'interaction' || this.probe.getMode() === 'scroll';
  }

  /** Sticky horizontal bars pin inside the nearest vertical scrollport (page or modal/drawer body). */
  private scrollportBottom(entry: Entry, fallback: number): number {
    if (entry.docRoot) return fallback;
    let bottom = fallback;
    for (let node = entry.element.parentElement; node && node !== this.doc.body && node !== this.doc.documentElement; node = node.parentElement) {
      const overflowY = this.win.getComputedStyle(node).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') {
        const rect = node.getBoundingClientRect();
        const candidate = rect.top + node.clientTop + node.clientHeight;
        bottom = Math.min(bottom, Math.max(0, candidate));
      }
    }
    return bottom;
  }

  private blocksProximity(element: Element): boolean {
    return Boolean(
      element.closest(
        'a, button, input, textarea, select, summary, label, [role="button"], [role="menuitem"], [role="option"], [role="checkbox"], [role="radio"], [role="tab"], .ant-table-selection-column, .ant-checkbox-wrapper, .ant-radio-wrapper, .ant-dropdown, .ant-dropdown-menu, .ant-popover, .ant-select-dropdown, .ant-picker-dropdown, .ant-menu-submenu-popup, .ant-modal, .ant-drawer',
      ),
    );
  }

  /** Any open antd floating layer overlapping the bar owns the pointer; the bar yields entirely. */
  private overlapsFloatingLayer(entry: Entry, left: number, top: number, width: number, height: number): boolean {
    const layer = entry.element.closest(
      '.ant-modal, .ant-drawer-content, .ant-popover, .ant-dropdown, .ant-select-dropdown, .ant-picker-dropdown, .ant-menu-submenu-popup',
    );
    const candidates = this.doc.querySelectorAll<HTMLElement>(
      '.ant-dropdown:not(.ant-dropdown-hidden), .ant-dropdown-menu, .ant-menu-submenu-popup, .ant-popover:not(.ant-popover-hidden), .ant-select-dropdown:not(.ant-select-dropdown-hidden), .ant-picker-dropdown:not(.ant-picker-dropdown-hidden), .ant-modal-wrap, .ant-drawer-content-wrapper, .ant-image-preview-root',
    );
    for (const element of candidates) {
      if (element.contains(entry.element) || (layer && layer.contains(element))) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (
        rect.right > left &&
        rect.left < left + width &&
        rect.bottom > top &&
        rect.top < top + height
      ) {
        return true;
      }
    }
    return false;
  }

  /** Bars behind an open modal/drawer/dropdown, or misplaced during zoom motion, must not intercept content. */
  private isOccluded(entry: Entry, left: number, top: number, width: number, height: number): boolean {
    if (this.overlapsFloatingLayer(entry, left, top, width, height)) return true;
    const viewportWidth = this.doc.documentElement.clientWidth || this.win.innerWidth;
    const viewportHeight = this.doc.documentElement.clientHeight || this.win.innerHeight;
    const x = Math.min(viewportWidth - 1, Math.max(0, left + width / 2));
    const y = Math.min(viewportHeight - 1, Math.max(0, top + height / 2));
    const first = this.doc.elementsFromPoint(x, y).find((element) => !this.root.contains(element));
    if (!first) return false;
    const topOverlays =
      '.ant-modal-wrap, .ant-modal-root, .ant-drawer-content-wrapper, .ant-drawer-mask, .ant-image-preview-root';
    if (entry.docRoot) {
      return Boolean(first.closest(topOverlays));
    }
    if (first === entry.element || entry.element.contains(first)) return false;
    const layer = entry.element.closest(
      '.ant-modal, .ant-drawer-content, .ant-popover, .ant-dropdown, .ant-select-dropdown, .ant-picker-dropdown, .ant-menu-submenu-popup',
    );
    if (layer) return !layer.contains(first);
    return Boolean(first.closest(topOverlays));
  }

  private updateClearance(entry: Entry): void {
    const active =
      entry.bars.vertical.el.dataset.active === 'true' || entry.bars.horizontal.el.dataset.active === 'true';
    const lane = entry.lane === 'content' || entry.lane === 'menu' ? entry.lane : null;
    const clear = active && lane !== null;
    if (clear === entry.appliedClearance) return;
    entry.appliedClearance = clear;
    if (clear && lane) {
      // Clearance is a floor, never a shrink: a drawer with 24px symmetry keeps 24/24 and its
      // original content width; only containers below the 16px/10px minimum receive the lane.
      const original = Number.parseFloat(this.win.getComputedStyle(entry.element).paddingRight) || 0;
      const clearance = clearanceFor(original, lane);
      if (clearance) entry.element.dataset.wmsScrollbarClear = clearance;
    } else if (entry.element.dataset.wmsScrollbarClear) {
      delete entry.element.dataset.wmsScrollbarClear;
    }
  }

  private markActivity(entry: Entry): void {
    const until = this.win.performance.now() + SCROLLBAR.hideDelay;
    for (const bar of [entry.bars.vertical, entry.bars.horizontal]) {
      bar.activeUntil = until;
      this.scheduleHide(entry, bar);
    }
    this.schedule();
  }

  private scheduleHide(entry: Entry, bar: BarState): void {
    if (!this.autoHide(entry)) return;
    if (bar.hideTimer) this.win.clearTimeout(bar.hideTimer);
    bar.hideTimer = undefined;
    if (bar.dragging || bar.hovered) return;
    if (entry.targetHovered && (entry.chips || entry.textarea)) return;
    bar.hideTimer = this.win.setTimeout(() => {
      bar.hideTimer = undefined;
      if (bar.dragging || bar.hovered) return;
      if (entry.targetHovered && (entry.chips || entry.textarea)) return;
      bar.activeUntil = 0;
      this.schedule();
    }, SCROLLBAR.hideDelay);
  }

  private snapshot(entry: Entry): SizeSnapshot {
    const viewportWidth = this.doc.documentElement.clientWidth || this.win.innerWidth;
    const viewportHeight = this.doc.documentElement.clientHeight || this.win.innerHeight;
    if (entry.docRoot) {
      const scroller = this.doc.scrollingElement ?? this.doc.documentElement;
      return {
        scrollTop: this.win.scrollY ?? scroller.scrollTop,
        scrollLeft: this.win.scrollX ?? scroller.scrollLeft,
        scrollWidth: scroller.scrollWidth,
        scrollHeight: scroller.scrollHeight,
        clientWidth: viewportWidth,
        clientHeight: viewportHeight,
        left: 0,
        top: 0,
        right: viewportWidth,
        bottom: viewportHeight,
        viewportWidth,
        viewportHeight,
      };
    }
    const rect = entry.element.getBoundingClientRect();
    const left = rect.left + entry.element.clientLeft;
    const top = rect.top + entry.element.clientTop;
    return {
      scrollTop: entry.element.scrollTop,
      scrollLeft: entry.element.scrollLeft,
      scrollWidth: entry.element.scrollWidth,
      scrollHeight: entry.element.scrollHeight,
      clientWidth: entry.element.clientWidth,
      clientHeight: entry.element.clientHeight,
      left,
      top,
      right: left + entry.element.clientWidth,
      bottom: top + entry.element.clientHeight,
      viewportWidth,
      viewportHeight,
    };
  }

  private setScroll(entry: Entry, axis: ScrollAxis, value: number): void {
    if (entry.docRoot) {
      const scroller = this.doc.scrollingElement ?? this.doc.documentElement;
      if (axis === 'vertical') scroller.scrollTop = value;
      else scroller.scrollLeft = value;
      return;
    }
    if (axis === 'vertical') entry.element.scrollTop = value;
    else entry.element.scrollLeft = value;
  }

  private deactivate(bar: BarState): void {
    bar.el.dataset.active = 'false';
    bar.el.dataset.visible = 'false';
    bar.el.dataset.hovered = 'false';
    bar.el.dataset.dragging = 'false';
    bar.el.dataset.stuck = 'false';
    bar.targetLength = undefined;
    bar.length = 0;
    bar.page = undefined;
  }

  private writeBox(bar: BarState, left: number, top: number, width: number, height: number): void {
    if (bar.lastLeft !== left) {
      bar.lastLeft = left;
      bar.el.style.left = `${left}px`;
    }
    if (bar.lastTop !== top) {
      bar.lastTop = top;
      bar.el.style.top = `${top}px`;
    }
    if (bar.lastWidth !== width) {
      bar.lastWidth = width;
      bar.el.style.width = `${width}px`;
    }
    if (bar.lastHeight !== height) {
      bar.lastHeight = height;
      bar.el.style.height = `${height}px`;
    }
  }

  private renderBar(
    entry: Entry,
    bar: BarState,
    size: SizeSnapshot,
    mode: SystemScrollbarMode,
    reduced: boolean,
    dt: number,
    now: number,
  ): boolean {
    const vertical = bar.axis === 'vertical';
    const overflowing = vertical
      ? hasOverflow(size.scrollHeight, size.clientHeight)
      : hasOverflow(size.scrollWidth, size.clientWidth);
    if (!overflowing) {
      this.deactivate(bar);
      return false;
    }
    const visibleX = Math.min(size.right, size.viewportWidth) - Math.max(size.left, 0);
    if (visibleX < 1) {
      this.deactivate(bar);
      return false;
    }
    let left = Math.max(size.left, 0);
    let width = visibleX;
    let top = 0;
    let height = 0;
    let stuck = false;
    if (vertical) {
      top = Math.max(size.top, 0);
      const bottom = Math.min(size.bottom, size.viewportHeight);
      height = bottom - top;
      if (height < 8) {
        this.deactivate(bar);
        return false;
      }
      left = Math.min(size.right, size.viewportWidth) - SCROLLBAR.hitZone;
      width = SCROLLBAR.hitZone;
    } else {
      const scrollportBottom = this.scrollportBottom(entry, size.viewportHeight);
      const anchor = stickyHorizontalAnchor(size.top, size.bottom, scrollportBottom);
      if (!anchor.visible) {
        this.deactivate(bar);
        return false;
      }
      stuck = anchor.stuck;
      const bottom = Math.min(anchor.anchorBottom, size.viewportHeight + SCROLLBAR.edgeInset);
      top = bottom - SCROLLBAR.hitZone;
      height = SCROLLBAR.hitZone;
      if (width < 8 || bottom < 8) {
        this.deactivate(bar);
        return false;
      }
    }
    let animating = false;
    let effectiveScroll = vertical ? size.scrollTop : size.scrollLeft;
    if (bar.page) {
      const progress = reduced ? 1 : Math.min(1, Math.max(0, (now - bar.page.start) / SCROLLBAR.pageDuration));
      effectiveScroll = pageEasedPosition(bar.page.from, bar.page.to, progress);
      this.setScroll(entry, bar.axis, effectiveScroll);
      if (progress >= 1) bar.page = undefined;
      else animating = true;
    }
    this.writeBox(bar, left, top, width, height);
    if (this.isOccluded(entry, left, top, width, height)) {
      bar.el.dataset.active = 'false';
      bar.el.dataset.visible = 'false';
      bar.el.dataset.hovered = 'false';
      bar.el.dataset.dragging = 'false';
      bar.el.dataset.stuck = 'false';
      if (!bar.dragging) bar.hovered = false;
      return false;
    }
    const trackLength = vertical ? height : width;
    const clientSize = vertical ? size.clientHeight : size.clientWidth;
    const scrollSize = vertical ? size.scrollHeight : size.scrollWidth;
    const targetLength = thumbTargetLength(trackLength, clientSize, scrollSize);
    if (bar.targetLength === undefined) {
      bar.targetLength = targetLength;
      bar.length = targetLength;
    } else if (Math.abs(targetLength - bar.targetLength) > 0.01) {
      bar.targetLength = targetLength;
    }
    if (Math.abs(bar.length - bar.targetLength) > 0.01) {
      if (reduced) bar.length = bar.targetLength;
      else {
        bar.length = easedThumbLength(bar.length, bar.targetLength, dt);
        animating = true;
      }
    } else {
      bar.length = bar.targetLength;
    }
    const offset = thumbOffset(effectiveScroll, scrollSize, clientSize, trackLength, bar.length);
    const trackOffset = Math.max(0, offset - SCROLLBAR.edgeInset);
    bar.lastTrackLength = trackLength;
    bar.lastOffset = offset;
    bar.lastTrackViewportStart = (vertical ? top : left) + SCROLLBAR.edgeInset;
    bar.lastThumbLength = bar.length;
    if (vertical) {
      if (bar.lastRadius !== bar.length) {
        bar.lastRadius = bar.length;
        bar.thumbEl.style.height = `${bar.length}px`;
      }
    } else if (bar.lastRadius !== bar.length) {
      bar.lastRadius = bar.length;
      bar.thumbEl.style.width = `${bar.length}px`;
    }
    bar.thumbEl.style.setProperty('--wms-scrollbar-thumb-offset', `${trackOffset}px`);
    bar.el.dataset.active = 'true';
    const revealed = isRevealed({
      mode,
      policy: entry.policy,
      hovered: bar.hovered || ((entry.chips || entry.textarea) && entry.targetHovered),
      dragging: bar.dragging,
      activeUntil: bar.activeUntil,
      now,
    });
    bar.el.dataset.visible = revealed ? 'true' : 'false';
    bar.el.dataset.hovered = bar.hovered ? 'true' : 'false';
    bar.el.dataset.dragging = bar.dragging ? 'true' : 'false';
    bar.el.dataset.mode = mode;
    bar.el.dataset.policy = entry.policy;
    bar.el.dataset.stuck = stuck ? 'true' : 'false';
    return animating;
  }

  private startDrag(entry: Entry, bar: BarState, event: PointerEvent): void {
    if (bar.lastTrackLength <= 0 || bar.length <= 0) return;
    event.preventDefault();
    bar.page = undefined;
    const size = this.snapshot(entry);
    const vertical = bar.axis === 'vertical';
    bar.dragging = true;
    bar.pointerId = event.pointerId;
    bar.dragPointer = vertical ? event.clientY : event.clientX;
    bar.dragScroll = vertical ? size.scrollTop : size.scrollLeft;
    bar.dragTrackLength = bar.lastTrackLength;
    bar.dragThumbLength = bar.length;
    bar.activeUntil = this.win.performance.now() + SCROLLBAR.hideDelay;
    try {
      bar.thumbEl.setPointerCapture(event.pointerId);
    } catch {
      /* Capture is optional; pointermove still works while the pointer stays on the thumb. */
    }
    this.schedule();
  }

  private moveDrag(entry: Entry, bar: BarState, event: PointerEvent): void {
    event.preventDefault();
    const vertical = bar.axis === 'vertical';
    const pointer = vertical ? event.clientY : event.clientX;
    const size = this.snapshot(entry);
    const clientSize = vertical ? size.clientHeight : size.clientWidth;
    const scrollSize = vertical ? size.scrollHeight : size.scrollWidth;
    const maxScroll = Math.max(0, scrollSize - clientSize);
    const target = dragScrollTarget(
      bar.dragScroll,
      pointer - bar.dragPointer,
      bar.dragTrackLength,
      bar.dragThumbLength,
      maxScroll,
    );
    this.setScroll(entry, bar.axis, target);
    this.schedule();
  }

  private startPage(entry: Entry, bar: BarState, event: PointerEvent): void {
    if (bar.lastTrackLength <= 0 || bar.length <= 0) return;
    const vertical = bar.axis === 'vertical';
    const pointer = vertical ? event.clientY : event.clientX;
    const trackStart = bar.lastTrackViewportStart;
    const thumbStartInTrack = Math.max(0, bar.lastOffset - SCROLLBAR.edgeInset);
    const direction = trackClickDirection(pointer, trackStart, thumbStartInTrack, bar.length);
    if (direction === 0) return;
    event.preventDefault();
    const size = this.snapshot(entry);
    const clientSize = vertical ? size.clientHeight : size.clientWidth;
    const scrollSize = vertical ? size.scrollHeight : size.scrollWidth;
    const maxScroll = Math.max(0, scrollSize - clientSize);
    const current = vertical ? size.scrollTop : size.scrollLeft;
    const target = pageTarget(current, clientSize, maxScroll, direction);
    if (Math.abs(target - current) < 0.5) return;
    bar.activeUntil = this.win.performance.now() + SCROLLBAR.hideDelay;
    if (this.prefersReducedMotion()) {
      this.setScroll(entry, bar.axis, target);
      this.schedule();
      return;
    }
    bar.page = { from: current, to: target, start: this.win.performance.now() };
    this.schedule();
  }
}
