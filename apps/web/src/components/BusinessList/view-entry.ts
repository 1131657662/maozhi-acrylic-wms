import { viewCopy } from './view-copy';
import { readDefaultViewName, readViews, type ListView } from './view-store';
import { acceptedParamKeys, kindNonFilter, NON_FILTER_KEYS, viewParamsAccepted } from './list-params';

/**
 * P10 入口优先级（唯一口径）：
 *   URL 显式业务筛选 > 用户默认视图 > 页面内置默认（全部）
 * 判定只看进入页面时的原始 URL；默认视图应用**不改写 URL**。
 *
 * R2 F14：参数定义集中在 list-params.ts，保存（use-list-views）与恢复入口共用。
 */
export { acceptedParamKeys, NON_FILTER_KEYS };

export interface ListEntryOptions {
  kind: string;
  identity: string;
  /** 该页额外的非筛选 URL 键（默认只有 page/pageSize/sortBy/direction）。 */
  nonFilterKeys?: readonly string[];
}

export interface ListEntry {
  mode: 'url' | 'default' | 'all';
  view: ListView | null;
  defaultName: string | null;
  /** 需要常显在该区域的中文提示；null 表示无提示。 */
  notice: string | null;
  /** 悬空/非法默认需要自愈清理（在挂载后的 effect 里删 key，避免渲染期重复清理）。 */
  stale: boolean;
}

function isNonFilter(key: string, extra: readonly string[]): boolean {
  return NON_FILTER_KEYS.includes(key) || extra.includes(key);
}

/** 进入页面时 URL 是否带任一显式业务筛选（值非空）。 */
export function hasExplicitFilters(search: URLSearchParams, extra: readonly string[] = []): boolean {
  for (const [key, value] of search) {
    if (!value) continue;
    if (!isNonFilter(key, extra)) return true;
  }
  return false;
}

function viewAccepted(kind: string, view: ListView): boolean {
  return viewParamsAccepted(kind, view.params);
}

const NONE = (notice: string | null, stale = false): ListEntry => ({
  mode: 'all',
  view: null,
  defaultName: null,
  notice,
  stale,
});

/**
 * 只判定一次（进入页面时同步读取 localStorage）。
 * 失效处理：悬空视图名/非法 key 本次回全部并标记自愈；无法识别的参数保留视图与默认标记，仅本次回全部。
 */
export function resolveEntry(options: ListEntryOptions, search: URLSearchParams): ListEntry {
  const { kind, identity } = options;
  if (!kind || identity === 'anonymous') return NONE(null);
  if (hasExplicitFilters(search, [...(options.nonFilterKeys ?? []), ...kindNonFilter(kind)]))
    return { mode: 'url', view: null, defaultName: null, notice: null, stale: false };
  const stored = readDefaultViewName(kind, identity);
  if (stored.corrupt) return NONE(viewCopy.defaultUnavailable, true);
  if (!stored.name) return NONE(null);
  const view = readViews(kind, identity).find((item) => item.name === stored.name);
  if (!view) return { ...NONE(viewCopy.defaultUnavailable, true), defaultName: stored.name };
  if (!viewAccepted(kind, view))
    return { mode: 'all', view: null, defaultName: view.name, notice: viewCopy.defaultUnavailable, stale: false };
  return { mode: 'default', view, defaultName: view.name, notice: null, stale: false };
}
