import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from '@umijs/max';
import { WEB_LIST_DEFAULT_PAGE_SIZE } from '@wms/contracts';
import type { ListParams } from '../../features/web-lists/keys';
import { useSession } from '../../features/auth/use-session';
import { resolveEntry, type ListEntry } from './view-entry';
import { clearDefaultViewName, type ListView } from './view-store';

export interface ListStateOptions {
  /** 页面 kind，与保存视图的 config.name 一致；传入后启用 P10 默认视图。 */
  kind: string;
  /** 该页额外的非筛选 URL 键（默认只有 page/pageSize/sortBy/direction）。 */
  nonFilterKeys?: readonly string[];
}

/**
 * P10：列表状态。
 * - 进入页面时同步解析一次默认视图（URL 显式业务筛选优先）；
 * - 默认视图参数直接进入首屏 `params`，首个查询就带默认条件，禁止先全部再默认；
 * - 应用默认视图不改写 URL；翻页/改页大小保留默认态，改筛选/排序/切视图写 URL 并退出默认态；
 * - 默认视图里已失效的引用条件由页面用 `ignoreConditions` 去掉（保持默认态，不改写用户视图）。
 */
export function useListState(
  defaultSort = 'createdAt',
  fixed: ListParams = {},
  defaults: ListParams = {},
  omitted: string[] = [],
  entry?: ListStateOptions,
) {
  const [search, setSearch] = useSearchParams();
  const identity = useSession().data?.username ?? 'anonymous';
  const kind = entry?.kind ?? '';
  const nonFilterKeys = entry?.nonFilterKeys;
  const entryKey = `${kind}:${identity}:${(nonFilterKeys ?? []).join(',')}`;

  // 判定一次：只在进入页面/切账号/换 kind 时按当时原始 URL 解析，之后由用户动作驱动。
  const resolved = useMemo<ListEntry>(
    () =>
      kind
        ? resolveEntry({ kind, identity, nonFilterKeys }, new URLSearchParams(search.toString()))
        : { mode: 'all', view: null, defaultName: null, notice: null, stale: false },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只按入口键判定一次，URL 变化不再重算
    [entryKey],
  );
  // 悬空/非法默认在挂载后自愈清理（不做渲染期副作用，也不每次进入重复提示）。
  useEffect(() => {
    if (resolved.stale && kind) clearDefaultViewName(kind, identity);
  }, [kind, identity, resolved.stale]);
  const [interaction, setInteraction] = useState<{ key: string; exited: boolean; paged: boolean }>({
    key: entryKey,
    exited: false,
    paged: false,
  });
  const exited = interaction.key === entryKey ? interaction.exited : false;
  const paged = interaction.key === entryKey ? interaction.paged : false;
  const [corrections, setCorrections] = useState<{ key: string; patch: ListParams }>({ key: entryKey, patch: {} });
  const correction = corrections.key === entryKey ? corrections.patch : {};

  const defaultActive = resolved.mode === 'default' && !exited && Boolean(resolved.view);
  const viewParams = defaultActive ? resolved.view!.params : {};
  const params: ListParams & { page: string; pageSize: string; sortBy: string; direction: string } = {
    page: '1',
    pageSize: String(WEB_LIST_DEFAULT_PAGE_SIZE),
    sortBy: defaultSort,
    direction: defaultSort === 'warehouseCode' ? 'asc' : 'desc',
    ...defaults,
    ...viewParams,
    ...(defaultActive ? {} : Object.fromEntries(search)),
    ...(defaultActive ? correction : {}),
    ...fixed,
  };
  if (defaultActive && paged) {
    params.page = search.get('page') ?? '1';
    if (search.get('pageSize')) params.pageSize = search.get('pageSize')!;
  }
  // 失效条件修正后为空值：整键去掉，避免把空条件透传给接口。
  for (const key of Object.keys(correction)) if (!(key in fixed) && params[key] === '') delete params[key];
  for (const key of omitted) delete params[key];

  function write(next: ListParams) {
    setSearch(new URLSearchParams(Object.entries(next).filter(([key, value]) => key === 'status' || value !== '')));
  }
  function change(patch: ListParams) {
    // 翻页/改页大小只动页码，保留默认态与顶部条（页码不进视图）。
    if (defaultActive && Object.keys(patch).every((key) => key === 'page' || key === 'pageSize')) {
      setInteraction({ key: entryKey, exited: false, paged: true });
      write({ ...Object.fromEntries(search), ...patch });
      return;
    }
    const next: ListParams = { ...params, ...patch };
    if (!defaultActive && !search.has('sortBy') && !('sortBy' in patch)) {
      delete next.sortBy;
      if (!search.has('direction') && !('direction' in patch)) delete next.direction;
    }
    // 改任一业务筛选/排序/切状态标签：写 URL 显式条件并退出默认态（刷新按 URL，等价保留本次操作）。
    setInteraction({ key: entryKey, exited: exited || defaultActive, paged: paged || 'page' in patch || 'pageSize' in patch });
    write(next);
  }
  function searchFor(filters: ListParams) {
    setInteraction({ key: entryKey, exited: exited || defaultActive, paged: false });
    setSearch(
      new URLSearchParams({
        ...filters,
        ...fixed,
        page: '1',
        pageSize: filters.pageSize ?? params.pageSize,
        ...(filters.sortBy || filters.direction || search.has('sortBy') || search.has('direction')
          ? { sortBy: filters.sortBy ?? params.sortBy, direction: filters.direction ?? params.direction }
          : {}),
      }),
    );
  }
  function reset() {
    setInteraction({ key: entryKey, exited: exited || defaultActive, paged: false });
    setSearch(new URLSearchParams({ ...defaults, ...fixed }));
  }
  return {
    params,
    kind,
    // 默认视图带来排序时同样显示列头排序指示（应用默认不改写 URL，不能只看 URL）。
    hasExplicitSort:
      search.has('sortBy') || search.has('direction') || Boolean(defaultActive && resolved.view?.params.sortBy),
    defaultActive,
    defaultView: defaultActive ? resolved.view : null,
    entryNotice: resolved.notice,
    change,
    searchFor,
    reset,
    /** 顶部条「查看全部」/菜单「全部」：清业务筛选、保留列设置、回第 1 页、退出默认态。 */
    viewAll: reset,
    /** 去掉默认视图里已失效的引用条件（保持默认态，不改写用户视图）。 */
    ignoreConditions: (patch: ListParams) => {
      if (!defaultActive || !Object.keys(patch).length) return;
      setCorrections((current) =>
        current.key === entryKey && JSON.stringify(current.patch) === JSON.stringify({ ...current.patch, ...patch })
          ? current
          : { key: entryKey, patch: { ...(current.key === entryKey ? current.patch : {}), ...patch } },
      );
    },
  };
}
export type ListState = ReturnType<typeof useListState>;
export type { ListView };
