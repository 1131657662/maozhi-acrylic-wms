/**
 * R2-W1A-narrow / F23：≤1280 默认折叠侧栏（208→64，回收 144px 给业务列表关键列）。
 *
 * 自动折叠与用户显式偏好分开：
 * - legacy `web-sidebar-collapsed:<identity>:v1` 只由用户显式操作写入（保持既有测试/旧版本兼容）；
 *   旧版本首登自动写入的 `false` 不能证明用户想展开，因此窄屏仍自动折叠。
 * - 新 `web-sidebar-collapsed-explicit:<identity>:v1` 只记录用户点「收起/展开侧栏」的显式选择；
 *   一旦写入即代表用户自主决定，窄屏/宽屏都按它来，回 1440/1920 仍按用户原偏好。
 * - 自动折叠/断点切换不写任何存储，不污染 1440/1920。
 */
export const SIDEBAR_NARROW_QUERY = '(max-width: 1280px)';

const LEGACY_KEY_PREFIX = 'web-sidebar-collapsed:';
const EXPLICIT_KEY_PREFIX = 'web-sidebar-collapsed-explicit:';

export function sidebarLegacyCollapsedKey(identity: string): string {
  return `${LEGACY_KEY_PREFIX}${encodeURIComponent(identity)}:v1`;
}

export function sidebarExplicitCollapsedKey(identity: string): string {
  return `${EXPLICIT_KEY_PREFIX}${encodeURIComponent(identity)}:v1`;
}

function readBoolean(key: string): boolean | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw === 'true' ? true : raw === 'false' ? false : undefined;
  } catch {
    return undefined;
  }
}

/** 用户显式偏好；旧版本只写过 legacy：'true' 只可能来自用户收起（默认展开），视为显式；'false' 视为未设置。 */
export function loadExplicitCollapse(identity: string | undefined): boolean | undefined {
  if (!identity) return undefined;
  const explicit = readBoolean(sidebarExplicitCollapsedKey(identity));
  if (explicit !== undefined) return explicit;
  return readBoolean(sidebarLegacyCollapsedKey(identity)) === true ? true : undefined;
}

/** 仅在用户点击收起/展开时调用；同时维护 legacy 键供既有偏好读取/回滚兼容。 */
export function rememberExplicitCollapse(identity: string | undefined, collapsed: boolean): void {
  if (!identity) return;
  try {
    localStorage.setItem(sidebarExplicitCollapsedKey(identity), String(collapsed));
    localStorage.setItem(sidebarLegacyCollapsedKey(identity), String(collapsed));
  } catch {
    /* 存储不可用时本次会话仍按 ProLayout 状态生效。 */
  }
}

/** 当前视口应处的侧栏状态：显式偏好优先；否则 ≤1280 自动折叠，>1280 展开。 */
export function desiredCollapsed(identity: string | undefined, narrow: boolean): boolean {
  const explicit = loadExplicitCollapse(identity);
  return explicit !== undefined ? explicit : narrow;
}

export function isNarrowSidebarViewport(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(SIDEBAR_NARROW_QUERY).matches
    : false;
}
