import { useState } from 'react';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import type { ColumnStates } from './column-settings';
import type { ListParams } from '../../features/web-lists/keys';
import type { ListState } from './use-list-state';
import { viewCopy } from './view-copy';
import {
  clearDefaultViewName,
  LIST_VIEW_LIMIT,
  readDefaultViewName,
  readViews,
  writeDefaultViewName,
  writeViews,
  type ListView,
} from './view-store';

export type { ListView };

interface Options {
  kind: string;
  identity: string;
  state: ListState;
  columns: () => ColumnStates;
  applyColumns: (next: ColumnStates) => void;
}

function viewParams(params: ListParams): ListParams {
  return Object.fromEntries(Object.entries(params).filter(([key]) => key !== 'page' && key !== 'traceId'));
}

/**
 * P10：保存视图 + 显式默认视图。
 * - 默认视图用独立 key 只存视图名（不把 isDefault 写进每个 view）；
 * - 设/取消/删除/重命名在同一处维护默认指向，避免悬空默认；
 * - 视图改名后默认指向新名；删除默认视图同批清 key（由调用方 toast「已回到全部」）。
 */
export function useListViews({ kind, identity, state, columns, applyColumns }: Options) {
  const key = `${identity}:${kind}`;
  const [stored, setStored] = useState<{ key: string; views: ListView[] }>(() => ({
    key,
    views: readViews(kind, identity),
  }));
  const views = stored.key === key ? stored.views : readViews(kind, identity);
  const [storedDefault, setStoredDefault] = useState<{ key: string; name: string | null }>(() => ({
    key,
    name: readDefaultViewName(kind, identity).name,
  }));
  const defaultName = storedDefault.key === key ? storedDefault.name : readDefaultViewName(kind, identity).name;

  function persist(next: ListView[]): void {
    setStored({ key, views: next });
    writeViews(kind, identity, next);
  }
  function save(name: string): ListView {
    const view: ListView = {
      schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION,
      name: name.trim(),
      params: viewParams(state.params),
      columns: columns(),
      ...(state.params.unit ? { unit: state.params.unit } : {}),
    };
    // 同名覆盖：默认标记/名称不变，下次进入使用新条件（不弹确认、不取消默认）。
    persist([...views.filter((item) => item.name !== view.name), view].slice(-LIST_VIEW_LIMIT));
    return view;
  }
  function apply(view: ListView): void {
    // 重新选中当前默认视图本身（名称与参数都一致）：保持默认态，不写 URL、不退出、不重复写列偏好。
    if (
      state.defaultActive &&
      state.defaultView &&
      view.name === state.defaultView.name &&
      JSON.stringify(view.params) === JSON.stringify(state.defaultView.params)
    )
      return;
    state.searchFor(view.params);
    applyColumns(view.columns);
  }
  function setDefault(name: string): boolean {
    if (!views.some((view) => view.name === name)) return false;
    // 写失败也不半写：默认只落会话内存并保持内存态一致，返回值只表示「是否持久化成功」。
    const persisted = writeDefaultViewName(kind, identity, name);
    setStoredDefault({ key, name });
    return persisted;
  }
  function clearDefault(): boolean {
    clearDefaultViewName(kind, identity);
    setStoredDefault({ key, name: null });
    return true;
  }
  function remove(name: string): void {
    persist(views.filter((item) => item.name !== name));
    if (defaultName === name) clearDefault();
  }
  function rename(oldName: string, newName: string): boolean {
    const trimmed = newName.trim();
    const current = views.find((view) => view.name === oldName);
    if (!current || !trimmed || trimmed === oldName) return false;
    if (trimmed === viewCopy.all || views.some((view) => view.name === trimmed)) return false;
    const next = views.map((view) => (view.name === oldName ? { ...view, name: trimmed } : view));
    persist(next);
    // 同一动作内更新默认指向，避免「视图已改名但默认仍指向旧名」的半状态。
    if (defaultName === oldName) {
      const persisted = writeDefaultViewName(kind, identity, trimmed);
      setStoredDefault({ key, name: trimmed });
      if (!persisted) return false;
    }
    return true;
  }
  return {
    views,
    defaultName,
    save,
    apply,
    rename,
    setDefault,
    clearDefault,
    remove,
    readColumns: columns,
    applyColumns,
  };
}

export type ListViewModel = ReturnType<typeof useListViews>;
