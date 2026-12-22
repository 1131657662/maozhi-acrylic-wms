import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from '@umijs/max';
import {
  useListState,
  validPageSize,
  type ListState,
  type ListStateOptions,
} from '../../components/BusinessList/use-list-state';
import type { ListParams } from '../web-lists/keys';
import {
  mergeNotices,
  normalizedReportWriteTarget,
  normalizeReportState,
  type ReportNotice,
  type ReportPageKind,
} from './report-params';

/**
 * P20 报表状态 hook：在 useListState 之上做一次目标 schema 参数归一化。
 * - 首屏请求/筛选/更多筛选/相关提示均使用归一化后的 params，避免旧条件先发 422 再修正；
 * - 非默认视图态的归一化写回用 replace 替换当前历史项（不新增历史项，下钻后浏览器返回可直接回到来源页）；
 *   默认视图态写 correction，不改用户视图、不退出默认态；
 * - 正常用户筛选/翻页/重置仍走 state.change/searchFor/reset 的既有历史行为；
 * - 提示按会话保留，避免 URL 规范化后旧条件提示一闪而过；
 * - asOf 固定快照下「查看全部/重置」保持 asOf，只能通过显式清除入口退出。
 */
export function useReportState(
  kind: ReportPageKind,
  defaultSort: string,
  fixed: ListParams,
  defaults: ListParams,
  omitted: string[],
  entry?: ListStateOptions,
): { state: ListState; params: ListParams; notices: ReportNotice[] } {
  const raw = useListState(defaultSort, fixed, defaults, omitted, entry);
  const [search, setSearch] = useSearchParams();
  const paramsKey = JSON.stringify(raw.params);
  const normalized = useMemo(() => normalizeReportState(kind, raw.params), [kind, paramsKey]);
  const [notices, setNotices] = useState<ReportNotice[]>(normalized.notices);
  const noticeKey = normalized.notices.map((item) => `${item.code}\u0000${item.message}`).join('|');
  useEffect(() => {
    if (!normalized.notices.length) return;
    setNotices((previous) => mergeNotices(previous, normalized.notices));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅提示变化时合并
  }, [noticeKey]);

  const patchKey = JSON.stringify(normalized.patch);
  const defaultActive = raw.defaultActive;
  useEffect(() => {
    if (!Object.keys(normalized.patch).length) return;
    if (defaultActive) {
      raw.ignoreConditions(normalized.patch);
      return;
    }
    // 归一化写回只替换当前历史项（replace），不 push：否则下钻进入后浏览器「返回」会落到归一化地址。
    const target = normalizedReportWriteTarget(raw.params, search, normalized.patch, defaultActive);
    if (target) setSearch(target, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅归一化结果变化时应用一次
  }, [patchKey, defaultActive]);

  const asOf = raw.params.asOf;
  const state = useMemo<ListState>(() => {
    const base: ListState = { ...raw, params: normalized.params as ListState['params'] };
    if (asOf) {
      // R2 F15：固定数据时点（asOf）与当前有效 pageSize 在查看全部/重置后都保留，只清业务筛选并回第 1 页。
      const pageSize = validPageSize(raw.params.pageSize, defaults.pageSize);
      base.viewAll = () => raw.searchFor({ ...defaults, asOf, pageSize });
      base.reset = () => raw.searchFor({ ...defaults, asOf, pageSize });
    }
    return base;
  }, [raw, paramsKey, asOf, JSON.stringify(defaults)]);

  return { state, params: normalized.params, notices };
}
