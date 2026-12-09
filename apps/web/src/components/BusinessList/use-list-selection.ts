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
 * 只在内存里按筛选 scope 记录，整页刷新/新会话不恢复，筛选变化自然清空。
 */
const remembered = new Map<string, StoredSelection>();
function initial(scope: string): StoredSelection {
  return remembered.get(scope) ?? { scope, keys: [], tokens: {}, rows: {} };
}

export function useListSelection(scope: string, rowTokens: Record<string, string> = {}) {
  const [selection, setSelection] = useState<StoredSelection>(() => initial(scope));
  useEffect(() => {
    setSelection(initial(scope));
  }, [scope]);
  return {
    keys: selection.scope === scope ? selection.keys : [],
    tokens: selection.scope === scope ? selection.tokens : {},
    rows: selection.scope === scope ? selection.rows : {},
    change: (next: SelectionKeys, rows: ListSelectionRow[] = []) =>
      setSelection((current) => {
        const previous = current.scope === scope ? current : initial(scope);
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
