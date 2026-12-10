import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { MasterItem, MasterCatalog } from '@wms/contracts';
import { masterDataKeys } from '../../features/master-data/keys';
import type { ListParams } from '../../features/web-lists/keys';
import type { ListState } from './use-list-state';
import { viewCopy } from './view-copy';

/** 默认视图引用的仓库/货主是否仍可用：与 owner-filter/主数据下拉共用同一查询键，不新增接口。 */
function useCatalog(catalog: MasterCatalog, enabled: boolean) {
  return useQuery({
    ...masterDataKeys.list(catalog, { page: 1, pageSize: 200, status: 'all' }),
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

const split = (value?: string): string[] =>
  (value ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);

interface InvalidCondition {
  label: string;
  missing: boolean;
  keep: string[];
}

function inspect(codes: string[], items: MasterItem[] | undefined, name: string, showName: boolean): InvalidCondition | null {
  if (!codes.length || !items?.length) return null;
  const byCode = new Map(items.map((item) => [item.code, item]));
  const labels: string[] = [];
  const keep: string[] = [];
  let missing = false;
  for (const code of codes) {
    const item = byCode.get(code);
    if (!item) {
      missing = true;
      labels.push(`${name}${showName ? `「${code}」` : ''}`);
    } else if (!item.active) {
      labels.push(`${name}「${item.name}」`);
    } else keep.push(code);
  }
  if (!labels.length) return null;
  return { label: [...new Set(labels)].join('、'), missing, keep };
}

/**
 * P10 失效兜底：默认视图引用的仓库/货主停用或不存在时，去掉该条件、保留其余条件，并常显中文提示。
 * 不改写用户视图与默认标记；目录加载失败时不做判定（保留条件，交给列表接口的既有错误提示）。
 */
export function useDefaultViewValidity(state: ListState): string | null {
  const view = state.defaultView;
  const ownerCodes = split(view?.params.owner);
  const warehouseCodes = split(view?.params.warehouseCodes);
  const owners = useCatalog('owners', Boolean(view && ownerCodes.length));
  const warehouses = useCatalog('warehouses', Boolean(view && warehouseCodes.length));
  const found = useMemo(() => {
    if (!view) return null;
    const owner = inspect(ownerCodes, owners.data?.items, '货主', false);
    const warehouse = inspect(warehouseCodes, warehouses.data?.items, '仓库', true);
    if (!owner && !warehouse) return null;
    const patch: ListParams = {};
    if (owner) patch.owner = owner.keep.join(',');
    if (warehouse) patch.warehouseCodes = warehouse.keep.join(',');
    // 仓库「W02」在前、货主在后，逐项列出且只占一行。
    const labels = [warehouse?.label, owner?.label].filter((value): value is string => Boolean(value)).join('、');
    const multiple = Boolean(owner && warehouse);
    const missing = Boolean(owner?.missing || warehouse?.missing);
    return { patch, notice: viewCopy.ignoredConditions(labels, missing, multiple) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 代码串变化才重算
  }, [view, owners.data, warehouses.data]);
  const { ignoreConditions } = state;
  useEffect(() => {
    if (found) ignoreConditions(found.patch);
  }, [found, ignoreConditions]);
  return found?.notice ?? null;
}
