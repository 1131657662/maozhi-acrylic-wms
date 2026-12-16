import { useEffect, useMemo, useState } from 'react';
import { useListState, type ListState, type ListStateOptions } from '../../components/BusinessList/use-list-state';
import type { ListParams } from '../web-lists/keys';
import {
  mergeNotices,
  normalizeReportState,
  type ReportNotice,
  type ReportPageKind,
} from './report-params';

/**
 * P20 报表状态 hook：在 useListState 之上做一次目标 schema 参数归一化。
 * - 首屏请求/筛选/更多筛选/相关提示均使用归一化后的 params，避免旧条件先发 422 再修正；
 * - 归一化写回 URL（默认视图态写 correction，不改用户视图、不退出默认态）；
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
    if (defaultActive) raw.ignoreConditions(normalized.patch);
    else raw.change(normalized.patch);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅归一化结果变化时应用一次
  }, [patchKey, defaultActive]);

  const asOf = raw.params.asOf;
  const state = useMemo<ListState>(() => {
    const base: ListState = { ...raw, params: normalized.params as ListState['params'] };
    if (asOf) {
      base.viewAll = () => raw.searchFor({ ...defaults, asOf });
      base.reset = () => raw.searchFor({ ...defaults, asOf });
    }
    return base;
  }, [raw, paramsKey, asOf, JSON.stringify(defaults)]);

  return { state, params: normalized.params, notices };
}
