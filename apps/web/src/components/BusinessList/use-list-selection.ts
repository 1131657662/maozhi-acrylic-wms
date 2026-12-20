import { useEffect, useState, type Key } from 'react';

export interface ListSelectionRow {
  id: Key;
  number?: string;
  eligible?: boolean;
  exclusionReason?: string;
}
export type SelectionKeys = Key[] | ((current: Key[]) => Key[]);

interface StoredSelection {
  scope: string;
  keys: Key[];
  tokens: Record<string, string>;
  rows: Record<string, ListSelectionRow>;
}
/**
 * P8-L：同一筛选/页码下从详情或预览返回时恢复选中行。
 * 只在内存里按选中作用域（用户 + 列表种类 + 生效业务筛选，见 selection-scope.ts）记录，
 * 整页刷新/新会话不恢复；每次挂载或作用域变化只保留当前作用域，其它列表/用户/业务范围的旧选择即被清除，
 * 切回原列表或回到旧筛选不会复活。翻页/改页大小/排序（盘点差异的差异方向除外）不改变作用域。
 */
const remembered = new Map<string, StoredSelection>();

/** 取出当前作用域的记忆并丢弃其它作用域条目（只记住最近一个列表视图范围）。 */
function takeRemembered(scope: string): StoredSelection {
  const saved = remembered.get(scope);
  remembered.clear();
  if (saved) remembered.set(scope, saved);
  return saved ?? { scope, keys: [], tokens: {}, rows: {} };
}

export function useListSelection(scope: string, rowTokens: Record<string, string> = {}) {
  const [selection, setSelection] = useState<StoredSelection>(() => takeRemembered(scope));
  useEffect(() => {
    setSelection(takeRemembered(scope));
  }, [scope]);
  return {
    keys: selection.scope === scope ? selection.keys : [],
    tokens: selection.scope === scope ? selection.tokens : {},
    rows: selection.scope === scope ? selection.rows : {},
    change: (next: SelectionKeys, rows: ListSelectionRow[] = []) =>
      setSelection((current) => {
        const previous = current.scope === scope ? current : takeRemembered(scope);
        const keys = typeof next === 'function' ? next(previous.keys) : next;
        const selectedIds = new Set(keys.map(String));
        const knownRows = { ...previous.rows, ...Object.fromEntries(rows.map((row) => [String(row.id), row])) };
        const value = {
          scope,
          keys,
          tokens: Object.fromEntries(
            keys.map((key) => [String(key), previous.tokens[String(key)] ?? rowTokens[String(key)] ?? '']),
          ),
          rows: Object.fromEntries(Object.entries(knownRows).filter(([id]) => selectedIds.has(id))),
        };
        remembered.set(scope, value);
        return value;
      }),
  };
}
