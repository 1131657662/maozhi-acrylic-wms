import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { ApiError } from '../../api/errors';
import { masterDataKeys } from './keys';

export interface CategoryNameResolution {
  /** code → 分类名称（仅已成功取得，含停用分类；软删/不存在 404 不进入）。 */
  nameByCode: Map<string, string>;
  /** 尚未解析或无法解析的编码（展示为「分类待核实」）。 */
  unresolvedCodes: string[];
  /** 非 404 的读取失败编码（服务失败，展示可重试提示）。 */
  failedCodes: string[];
  fetching: boolean;
  retryFailed: () => void;
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

/**
 * P23-05：商品列表分类名称不依赖「前 200 条分类」缓存。
 * 按本页已见编码调用 `GET /master/categories/:code` 补查并缓存（停用分类 200 有名称；
 * 软删/不存在 404 → 分类待核实）；服务失败单独暴露 failedCodes 供重试提示。
 */
export function useCategoryNames(codes: readonly (string | null | undefined)[]): CategoryNameResolution {
  const key = codes
    .map((code) => code ?? '')
    .filter(Boolean)
    .join('|');
  const unique = useMemo(() => [...new Set(key.split('|').filter(Boolean))], [key]);
  const queries = useQueries({
    queries: unique.map((code) => ({
      ...masterDataKeys.detail('categories', code),
      retry: false,
      staleTime: 5 * 60_000,
    })),
  });
  const nameByCode = new Map<string, string>();
  const unresolvedCodes: string[] = [];
  const failedCodes: string[] = [];
  let fetching = false;
  queries.forEach((query, index) => {
    const code = unique[index]!;
    if (query.isFetching) fetching = true;
    if (query.isSuccess && query.data) nameByCode.set(code, query.data.name);
    else {
      unresolvedCodes.push(code);
      if (query.isError && !isNotFound(query.error)) failedCodes.push(code);
    }
  });
  return {
    nameByCode,
    unresolvedCodes,
    failedCodes,
    fetching,
    retryFailed: () => {
      queries.forEach((query, index) => {
        if (failedCodes.includes(unique[index]!)) void query.refetch();
      });
    },
  };
}
