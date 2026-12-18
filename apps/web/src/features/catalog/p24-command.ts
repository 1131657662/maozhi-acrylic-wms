import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { catalogKeys } from './keys';
import { catalogP24Keys } from './p24-api';

/**
 * 目录写操作后的统一失效：旧 `catalog` 键（概览/版本/差异/交接证据/历史）与 P24 键
 * （候选详情/来源组/规则/任务/纠错）必须一起失效，避免放弃/重建/发布后新章节仍读旧数据。
 */
export function invalidateCatalogQueries(client: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    client.invalidateQueries({ queryKey: catalogKeys._def }),
    client.invalidateQueries({ queryKey: catalogP24Keys._def }),
  ]);
}

/**
 * P24 写命令统一封装：带 `Idempotency-Key`（同一输入重试沿用同键，内容变化换新键），
 * 成功后失效目录与 P24 查询，保证候选修订/映射计数/发布态重新读取。
 */
export function useCatalogP24Command<TInput, TResult>(
  fn: (input: TInput, idempotencyKey: string) => Promise<TResult>,
  options?: { invalidate?: boolean },
) {
  const client = useQueryClient();
  const pending = useRef<{ signature: string; key: string } | null>(null);
  return useMutation({
    mutationFn: (input: TInput) => {
      const signature = JSON.stringify(input);
      if (!pending.current || pending.current.signature !== signature)
        pending.current = { signature, key: crypto.randomUUID() };
      return fn(input, pending.current.key);
    },
    onSuccess: () => {
      pending.current = null;
    },
    onSettled: () => {
      if (options?.invalidate === false) return;
      return invalidateCatalogQueries(client);
    },
  });
}
