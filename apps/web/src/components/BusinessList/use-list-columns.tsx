import { useMemo, useState } from 'react';
import { OverflowText } from '../OverflowText';
import type { ColumnsState, ProColumns } from '@ant-design/pro-components';
import { listFields, type ExportKind } from '@wms/contracts';
import { clampWidth, type ColumnStates } from './column-settings';
import { usePreferences } from '../../features/list-preferences/use-preferences';
import { columnKey, completeColumns, displayColumn, mergeColumns } from './column-config';

export interface ListColumnPreferences<Row> {
  configured: ProColumns<Row>[];
  visible: string[];
  value: ColumnStates;
  /** True once the saved column layout has settled; skeletons must not render columns before it. */
  ready: boolean;
  read: () => ColumnStates;
  subscribe: (notify: () => void) => () => void;
  state: { value: Record<string, ColumnsState>; onChange: (next: Record<string, ColumnsState>) => void };
  apply: (next: ColumnStates) => void;
  resize: (key: string, width: number) => void;
  resetWidth: (key: string) => void;
  resetWidths: () => void;
  resetAll: () => void;
}
export function useListColumns<Row extends { id: React.Key }>(
  kind: ExportKind,
  columns: ProColumns<Row>[],
  identity: string,
  entryColumns?: ColumnStates | null,
): ListColumnPreferences<Row> {
  const { saved, read, subscribe, resize: saveWidth, change, reset, ready } = usePreferences(identity, kind);
  const all = useMemo(() => completeColumns(kind, columns), [kind, columns]);
  // 默认视图进入时的列是「显示覆盖」：默认态/查看全部/刷新前的当前会话都按它渲染，不改服务端列偏好。
  const [overlay, setOverlay] = useState<ColumnStates | null>(entryColumns ?? null);
  const value = useMemo(() => mergeColumns(kind, all, overlay ?? saved), [kind, all, saved, overlay]);
  const current = () => mergeColumns(kind, all, overlay ?? read());
  const tableState = useMemo(() => Object.fromEntries(all.map((column) => {
    const key = columnKey(column);
    const settings = value[key]!;
    return [key, { ...settings, fixed: settings.fixed ?? undefined, disable: column.disable }];
  })), [all, value]);
  const configured = useMemo(
    () =>
      all.map((column) => ({
        ...displayColumn(kind, column, (text) => <OverflowText text={text} />),
        fixed: value[columnKey(column)]!.fixed ?? undefined,
        width: value[columnKey(column)]!.width,
        // Query feedback and header sorting do not change the retained row objects.
        // The expansion summary is stateful and must still render when it opens.
        shouldCellUpdate:
          column.shouldCellUpdate ??
          (columnKey(column) === 'matchedSummary' ? undefined : (row: Row, previous: Row) => row !== previous),
      })),
    [kind, all, value],
  );
  const visible = configured
    .filter(
      (c) =>
        c.dataIndex &&
        listFields[kind].some((field) => field.key === c.dataIndex) &&
        value[columnKey(c)]?.show !== false,
    )
    .sort((a, b) => {
      const x = value[columnKey(a)]!,
        y = value[columnKey(b)]!;
      const group = (fixed: unknown) => (fixed === 'left' ? 0 : fixed === 'right' ? 2 : 1);
      return group(x.fixed) - group(y.fixed) || (x.order ?? 0) - (y.order ?? 0);
    })
    .map((c) => String(c.dataIndex));
  const defaultWidth = (key: string) => Number(all.find((column) => columnKey(column) === key)!.width);
  const resize = (key: string, width: number) => {
    setOverlay(null);
    const latest = current();
    const column = all.find((item) => columnKey(item) === key)!;
    saveWidth({ ...latest, [key]: { ...latest[key], width: clampWidth(width, column.minWidth) } });
  };
  const onChange = (next: Record<string, ColumnsState>) => {
    const latest = current();
    const merged = mergeColumns(
      kind,
      all,
      Object.fromEntries(
        Object.entries(next).map(([key, { show, order, fixed }]) => [key, {
          show,
          order,
          // ProTable emits undefined for unpin. Keep null across later edits and JSON round trips.
          fixed: fixed ?? (latest[key]?.fixed === undefined ? undefined : null),
          width: latest[key]?.width,
        }]),
      ),
    );
    // ProTable 初始化/受控 columnsState 同步也会触发 onChange：与当前生效列（含默认视图 overlay）完全一致时
    // 不是用户改列，必须保留 overlay，否则默认视图的隐藏列会被回显成可见（P10-L2-01 13→14 翻转）。
    if (JSON.stringify(merged) === JSON.stringify(latest)) return;
    // 用户主动改列：先落地当前生效列（含 overlay），再清 overlay 交给持久化规则。
    setOverlay(null);
    change(merged);
  };
  return {
    configured,
    visible,
    value,
    ready,
    read: current,
    subscribe,
    state: { value: tableState, onChange },
    apply: (next) => {
      setOverlay(null);
      change(mergeColumns(kind, all, next));
    },
    resize,
    resetWidth: (key) => {
      setOverlay(null);
      const latest = current();
      change({ ...latest, [key]: { ...latest[key], width: defaultWidth(key) } });
    },
    resetWidths: () => {
      setOverlay(null);
      change(
        Object.fromEntries(
          Object.entries(current()).map(([key, settings]) => [key, { ...settings, width: defaultWidth(key) }]),
        ),
      );
    },
    resetAll: () => {
      setOverlay(null);
      reset();
    },
  };
}
