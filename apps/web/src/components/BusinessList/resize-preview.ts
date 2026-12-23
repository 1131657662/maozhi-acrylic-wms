import { clampWidth, COLUMN_WIDTH } from './column-settings';
import { beginResizeSession } from './resize-session';

export interface ResizePreviewRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ResizePreviewTheme {
  primary: string;
  radius: number;
  zIndex: number;
}

export interface ResizePreviewGeometry {
  guide: { left: number; top: number; height: number };
  band: { left: number; top: number; width: number; height: number };
}

/**
 * 轻量列宽预览的几何（纯函数）：拖动期间不改整表宽度/colgroup/固定列偏移，
 * 仅以目标列右边界的参考线 + 表头目标宽度框反馈；几何夹在表格根容器内。
 */
export function resizePreviewGeometry(
  header: ResizePreviewRect,
  container: ResizePreviewRect,
  baseWidth: number,
  nextWidth: number,
): ResizePreviewGeometry {
  const targetRight = header.right + (nextWidth - baseWidth);
  const right = Math.max(container.left + 1, Math.min(container.right - 1, targetRight));
  const bandLeft = Math.min(header.left, right);
  return {
    guide: { left: right - 1, top: container.top, height: Math.max(0, container.height) },
    band: {
      left: bandLeft,
      top: header.top,
      width: Math.max(1, right - bandLeft),
      height: Math.max(0, header.height),
    },
  };
}

function createLayer(testId: string, theme: ResizePreviewTheme): HTMLDivElement {
  const layer = document.createElement('div');
  layer.setAttribute('data-testid', testId);
  layer.setAttribute('aria-hidden', 'true');
  layer.style.position = 'fixed';
  layer.style.pointerEvents = 'none';
  layer.style.boxSizing = 'border-box';
  layer.style.zIndex = String(theme.zIndex);
  layer.style.borderRadius = `${theme.radius}px`;
  document.body.appendChild(layer);
  return layer;
}

/** 提交（仅 pointerup/键盘一次）：沿用原列宽提交所需的表格样式写入，供 store.resize 保存后由 React 接管。 */
type StyleChange = { node: HTMLElement; property: string; original: string; base: number };
const tablesSelector =
  '.ant-table-header > table,.ant-table-body > table,.ant-table-content > table,.ant-table-summary > table';

function change(node: HTMLElement, property: string, base: number): StyleChange {
  return { node, property, original: node.style.getPropertyValue(property), base };
}

function tableChanges(table: HTMLTableElement, index: number): StyleChange[] {
  const columns = table.querySelectorAll<HTMLTableColElement>(':scope > colgroup > col');
  const column = columns[index];
  const changes = [change(table, 'width', table.getBoundingClientRect().width)];
  if (column) changes.push(change(column, 'width', parseFloat(column.style.width)));
  for (const cell of table.querySelectorAll<HTMLTableCellElement>('th,td')) {
    if (cell.closest('table') !== table) continue;
    if (cell.tagName === 'TH' && cell.cellIndex === index)
      changes.push(change(cell, 'width', cell.getBoundingClientRect().width));
    if (cell.style.insetInlineStart && cell.cellIndex > index)
      changes.push(change(cell, 'inset-inline-start', parseFloat(cell.style.insetInlineStart)));
    if (cell.style.insetInlineEnd && cell.cellIndex < index)
      changes.push(change(cell, 'inset-inline-end', parseFloat(cell.style.insetInlineEnd)));
  }
  return changes;
}

function lockScroll(root: Element) {
  const releases = Array.from(
    root.querySelectorAll<HTMLElement>('.ant-table-body,.ant-table-content,.ant-table-header,div.ant-table-summary'),
  ).map((node) => {
    const left = node.scrollLeft;
    const hold = () => {
      if (node.scrollLeft !== left) node.scrollLeft = left;
    };
    node.addEventListener('scroll', hold);
    return () => node.removeEventListener('scroll', hold);
  });
  const previous = document.body.style.userSelect;
  document.body.style.userSelect = 'none';
  return () => {
    releases.forEach((release) => release());
    document.body.style.userSelect = previous;
  };
}

function commitTableWidth(root: Element, header: HTMLTableCellElement, width: number, next: number): void {
  const changes = Array.from(root.querySelectorAll<HTMLTableElement>(tablesSelector)).flatMap((table) =>
    tableChanges(table, header.cellIndex),
  );
  const session = beginResizeSession(root);
  const unlock = lockScroll(root);
  const delta = next - width;
  changes.forEach(({ node, property, base }) => node.style.setProperty(property, `${base + delta}px`));
  const rollback = () => {
    changes.forEach(({ node, property, original }) => node.style.setProperty(property, original));
    header.querySelector('[role="separator"]')?.setAttribute('aria-valuenow', String(width));
  };
  session.commit(rollback);
  unlock();
}

/**
 * 拖拽/键盘共用：拖动中仅维护轻量参考线 + 表头目标宽度框，不写任何 table/colgroup/cell 的宽度或 fixed 偏移。
 * pointerup / 键盘：一次提交列宽重排并返回目标宽度给偏好保存；finish（pointercancel/lost capture/卸载）只清理预览，不改宽度。
 */
export function createResizePreview(
  header: HTMLTableCellElement,
  width: number,
  minimum: number = COLUMN_WIDTH.min,
  previewTheme?: ResizePreviewTheme,
) {
  const root = header.closest('[data-table-resize-root]');
  const theme = previewTheme ?? { primary: 'currentColor', radius: 0, zIndex: 1 };
  const headerRect = header.getBoundingClientRect();
  const containerRect = root?.getBoundingClientRect() ?? headerRect;
  let frame = 0;
  let next = width;
  let guide: HTMLDivElement | null = null;
  let band: HTMLDivElement | null = null;

  const removeLayers = () => {
    guide?.remove();
    band?.remove();
    guide = null;
    band = null;
  };

  const paint = () => {
    frame = 0;
    if (!guide) {
      guide = createLayer('resize-preview-guide', theme);
      guide.style.width = '2px';
      guide.style.background = theme.primary;
    }
    if (!band) {
      band = createLayer('resize-preview-band', theme);
      band.style.border = `1px solid ${theme.primary}`;
    }
    const geometry = resizePreviewGeometry(headerRect, containerRect, width, next);
    guide.style.left = `${geometry.guide.left}px`;
    guide.style.top = `${geometry.guide.top}px`;
    guide.style.height = `${geometry.guide.height}px`;
    band.style.left = `${geometry.band.left}px`;
    band.style.top = `${geometry.band.top}px`;
    band.style.width = `${geometry.band.width}px`;
    band.style.height = `${geometry.band.height}px`;
  };

  return {
    move(value: number) {
      next = clampWidth(value, minimum);
      if (!frame) frame = requestAnimationFrame(paint);
    },
    finish() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      removeLayers();
      return next;
    },
    commit() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      removeLayers();
      if (next !== width && root) commitTableWidth(root, header, width, next);
      return next;
    },
  };
}
