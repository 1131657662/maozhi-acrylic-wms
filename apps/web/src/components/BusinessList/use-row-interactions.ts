import { useRef, type Key, type MouseEvent, type KeyboardEvent } from 'react';
import type { ListTableProps } from './table-types';
import type { ListSelectionRow } from './use-list-selection';
import { isInteractiveTarget } from './table-helpers';

interface Options<Row extends { id: Key }> {
  selection: ListTableProps<Row>['selection'];
  rows: ListSelectionRow[];
  open: (row: Row) => void;
  preview?: (row: Row) => void;
}

export function useRowInteractions<Row extends { id: Key }>({ selection, rows, open, preview }: Options<Row>) {
  // 双击用两次点击的间隔判定：勾选状态更新会重渲染行节点，浏览器不一定再派发 dblclick。
  const lastClick = useRef<{ id: Key; at: number } | null>(null);
  const toggle = (id: Key) =>
    selection.change((keys) => (keys.includes(id) ? keys.filter((key) => key !== id) : [...keys, id]), rows);
  const select = (id: Key) => selection.change((keys) => (keys.includes(id) ? keys : [...keys, id]), rows);
  const click = (event: MouseEvent<HTMLTableRowElement>, row: Row) => {
    if (
      event.button !== 0 ||
      isInteractiveTarget(event.target) ||
      (event.detail <= 1 && window.getSelection()?.toString())
    )
      return;
    event.currentTarget.focus({ preventScroll: true });
    const now = Date.now();
    const double = lastClick.current?.id === row.id && now - lastClick.current.at < 500;
    lastClick.current = { id: row.id, at: now };
    if (double) {
      select(row.id);
      if (preview) preview(row);
      else open(row);
    } else toggle(row.id);
  };
  const keydown = (event: KeyboardEvent<HTMLTableRowElement>, row: Row) => {
    if (isInteractiveTarget(event.target) || ![' ', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    // P8-L：Space = 只读快速预览，Enter = 完整详情；勾选仍由单击/复选框完成。
    if (event.key === ' ') {
      if (preview) preview(row);
      else toggle(row.id);
    } else open(row);
  };
  return (row: Row) => ({
    tabIndex: 0,
    'aria-selected': selection.keys.includes(row.id),
    onClick: (event: MouseEvent<HTMLTableRowElement>) => click(event, row),
    onDoubleClick: (event: MouseEvent<HTMLTableRowElement>) => {
      if (isInteractiveTarget(event.target)) return;
      select(row.id);
      if (preview) preview(row);
      else open(row);
    },
    onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => keydown(event, row),
  });
}
