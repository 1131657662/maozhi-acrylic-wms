/** Pure geometry and timing rules shared by the overlay scrollbar engine and its unit tests. */
export type ScrollAxis = 'vertical' | 'horizontal';
export type SystemScrollbarMode = 'always' | 'scroll';
export type RevealPolicy = 'system' | 'interaction';

export const SCROLLBAR = {
  hitZone: 16,
  thumbRest: 4,
  thumbHover: 8,
  edgeInset: 3,
  trackHoverWidth: 8,
  trackHoverAlpha: 0.06,
  thumbMin: 32,
  thumbCap: 0.4,
  inkRest: 0.4,
  inkHover: 0.5,
  inkDrag: 0.6,
  inkAuto: 0.3,
  hideDelay: 800,
  fadeDuration: 200,
  pageRatio: 0.9,
  pageDuration: 260,
  lengthEaseRate: 14,
  menuLane: 10,
} as const;

export function hasOverflow(scrollSize: number, clientSize: number): boolean {
  return Number.isFinite(scrollSize) && Number.isFinite(clientSize) && scrollSize - clientSize > 0.5;
}

/** Track length is the edge hit-zone length; the thumb sits inside its two 3px end insets. */
export function trackMetrics(trackLength: number): { start: number; usable: number } {
  const usable = Math.max(0, trackLength - SCROLLBAR.edgeInset * 2);
  return { start: SCROLLBAR.edgeInset, usable };
}

/**
 * Share-in-view thumb length, capped at 40% of the usable track. The 32px floor applies
 * whenever the cap leaves room for it; very short tracks keep the cap authoritative.
 */
export function thumbTargetLength(trackLength: number, clientSize: number, scrollSize: number): number {
  const { usable } = trackMetrics(trackLength);
  if (usable <= 0 || clientSize <= 0 || scrollSize <= 0) return 0;
  const raw = Math.min(1, clientSize / scrollSize) * usable;
  const maxLength = usable * SCROLLBAR.thumbCap;
  const minLength = Math.min(SCROLLBAR.thumbMin, maxLength);
  return Math.min(maxLength, Math.max(minLength, raw));
}

export function thumbOffset(
  scrollPosition: number,
  scrollSize: number,
  clientSize: number,
  trackLength: number,
  thumbLength: number,
): number {
  const { start, usable } = trackMetrics(trackLength);
  const maxScroll = Math.max(0, scrollSize - clientSize);
  const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollPosition / maxScroll)) : 0;
  return start + ratio * Math.max(0, usable - thumbLength);
}

/** Length changes ease with len += (target - len) * (1 - e^(-14 dt)). */
export function easedThumbLength(current: number, target: number, dtSeconds: number): number {
  const dt = Math.min(0.1, Math.max(0, dtSeconds));
  const next = current + (target - current) * (1 - Math.exp(-SCROLLBAR.lengthEaseRate * dt));
  return Math.abs(next - target) < 0.05 ? target : next;
}

export function pageTarget(current: number, clientSize: number, maxScroll: number, direction: -1 | 1): number {
  return Math.min(maxScroll, Math.max(0, current + direction * SCROLLBAR.pageRatio * clientSize));
}

/** Ease used for the ~260ms track-click page; reduced motion callers jump directly. */
export function pageEasedPosition(from: number, to: number, progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  return from + (to - from) * eased;
}

export function dragScrollTarget(
  startScroll: number,
  pointerDelta: number,
  trackLength: number,
  thumbLength: number,
  maxScroll: number,
): number {
  const travel = trackMetrics(trackLength).usable - thumbLength;
  if (travel <= 0 || maxScroll <= 0) return Math.min(maxScroll, Math.max(0, startScroll));
  return Math.min(maxScroll, Math.max(0, startScroll + (pointerDelta / travel) * maxScroll));
}

export function trackClickDirection(
  pointer: number,
  trackStart: number,
  thumbStart: number,
  thumbLength: number,
): -1 | 1 | 0 {
  if (pointer < trackStart + thumbStart) return -1;
  if (pointer > trackStart + thumbStart + thumbLength) return 1;
  return 0;
}

export function chooseSystemMode(classicScrollbarWidth: number): SystemScrollbarMode {
  return classicScrollbarWidth > 0 ? 'always' : 'scroll';
}

export function isRevealed(options: {
  mode: SystemScrollbarMode;
  policy: RevealPolicy;
  hovered: boolean;
  dragging: boolean;
  activeUntil: number;
  now: number;
}): boolean {
  if (options.policy === 'system' && options.mode === 'always') return true;
  return options.hovered || options.dragging || options.now < options.activeUntil;
}

export function thumbInkAlpha(options: {
  mode: SystemScrollbarMode;
  policy: RevealPolicy;
  hovered: boolean;
  dragging: boolean;
}): number {
  if (options.dragging) return SCROLLBAR.inkDrag;
  if (options.hovered) return SCROLLBAR.inkHover;
  if (options.policy === 'interaction' || options.mode === 'scroll') return SCROLLBAR.inkAuto;
  return SCROLLBAR.inkRest;
}

/**
 * Horizontal bars stay at 2px above the viewport bottom while their wide block is
 * taller than the viewport and still intersects it; otherwise they sit at the block bottom.
 * The hit-zone bottom is the visual track bottom + 3px, so pinning adds 3px to viewport + 1.
 */
export function stickyHorizontalAnchor(
  top: number,
  bottom: number,
  viewportHeight: number,
  hitZone: number = SCROLLBAR.hitZone,
): { anchorBottom: number; stuck: boolean; visible: boolean } {
  const intersects = bottom > 0 && top < viewportHeight;
  if (!intersects) return { anchorBottom: bottom, stuck: false, visible: false };
  const overflowsBelow = bottom > viewportHeight + 1 && top < viewportHeight - hitZone;
  if (overflowsBelow) return { anchorBottom: viewportHeight + 1, stuck: true, visible: true };
  return { anchorBottom: bottom, stuck: false, visible: true };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * V-02: clearance is a floor, never a shrink. Only containers whose original right padding is
 * below the lane minimum (16px content / 10px menu) receive the overlay lane; 24px drawers keep
 * their symmetric padding and original content width.
 */
export function clearanceFor(originalPaddingRight: number, lane: 'content' | 'menu'): 'content' | 'menu' | null {
  const minimum = lane === 'menu' ? SCROLLBAR.menuLane : SCROLLBAR.hitZone;
  return originalPaddingRight >= minimum ? null : lane;
}
