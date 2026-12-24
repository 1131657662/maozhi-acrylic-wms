/** Approved kubai-scrollbars plan A coverage: every audited scroll region, no wildcard. */
export const OVERLAY_SCROLLBAR_SELECTORS = [
  // Expanded sidebar menu viewport (ProLayout's real scroll parent of .ant-pro-sider-menu).
  '.ant-pro-sider .ant-layout-sider-children > div:has(> .ant-pro-sider-menu)',
  // Collapsed sidebar group popup.
  '.ant-menu-submenu-popup .ant-menu',
  // Ant Design / ProTable tables: business lists, stock, audit, reports, modal tables.
  '.ant-table-body',
  '.ant-table-content',
  // Domain-specific wide tables / lists.
  '.receipt-table-scroll',
  '.p51-table-scroll',
  '.statement-table-scroll',
  '.period-list-body',
  '.piece-weight-groups',
  '.outbound-trip-list',
  // Dialog, drawer and full dialog viewport.
  '.ant-modal-body',
  '.ant-drawer-body',
  '.ant-modal-wrap',
  // Selects, virtual lists, custom field options and menus.
  '.ant-select-dropdown .rc-virtual-list-holder',
  '.custom-field-options',
  '.ant-dropdown-menu',
  '.ant-picker-dropdown .ant-picker-time-panel-column',
  '.ant-pro-table-column-setting-list .ant-tree-list-holder',
  '.wms-print-template-list',
  // Reports calendar and stock/workbench inline regions.
  '.an-calendar-wrap',
  '.stock-warehouse-facets',
  "[data-testid='stock-selection-bar-wrap']",
  '.wms-empty-state',
  "[data-testid='stock-customer-image-canvas']",
  // Multiline text inputs are handled with pointer-events: none so selection is never blocked.
  'textarea',
  // Workbench vehicle chips: thin bar visible only while scrolling, hovering or dragging.
  '.wb-vehicle-chips',
] as const;

export const OVERLAY_SCROLLBAR_SELECTOR = OVERLAY_SCROLLBAR_SELECTORS.join(',');

const MENU_HOSTS =
  '.ant-select-dropdown, .ant-dropdown, .ant-picker-dropdown, .ant-popover, .ant-menu-submenu-popup';

export type LaneKind = 'native-edge' | 'content' | 'menu' | 'none';

export function classifyLane(element: HTMLElement): LaneKind {
  if (element === element.ownerDocument.documentElement) return 'native-edge';
  if (element.classList.contains('wb-vehicle-chips')) return 'none';
  if (element.classList.contains('ant-modal-wrap')) return 'none';
  // Table bodies keep their exact scrollWidth/column geometry (fixed header/right-column alignment).
  // Their existing cell padding already keeps actions clear; adding container padding would break b6b/F19.
  if (element.matches('.ant-table-body, .ant-table-content')) return 'none';
  if (element.closest(MENU_HOSTS)) return 'menu';
  return 'content';
}

export function findOverlayTargets(doc: Document = document): HTMLElement[] {
  const root = doc.documentElement;
  const found = new Set<HTMLElement>([root]);
  doc.querySelectorAll<HTMLElement>(OVERLAY_SCROLLBAR_SELECTOR).forEach((element) => found.add(element));
  return [...found];
}

export function isTextAreaElement(element: HTMLElement): element is HTMLTextAreaElement {
  return element instanceof HTMLTextAreaElement;
}

export function isChipElement(element: HTMLElement): boolean {
  return element.classList.contains('wb-vehicle-chips');
}
