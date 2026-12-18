import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ownerCapabilitySaveResultSchema,
  type OwnerCapabilitySaveInput,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { ownerCapabilityBase, ownerCapabilityKeys } from './keys';
import { masterMutationInvalidation } from '../invalidation';

export function useOwnerCapabilityOverview(ownerCode: string, enabled = true) {
  return useQuery({ ...ownerCapabilityKeys.overview(ownerCode), enabled });
}

export function useOwnerCapabilityVersions(ownerCode: string, page: number, enabled = true) {
  return useQuery({ ...ownerCapabilityKeys.versions(ownerCode, page), enabled });
}

/**
 * 有效作业设置：`productId` 用于商品级计量覆盖；省略时按货主级。
 * 这是新单/新表单的当前口径，历史单据仍读建单时绑定版本。
 */
export function useOwnerCapabilityEffective(ownerCode: string | undefined | null, productId?: string | null) {
  return useQuery({
    ...ownerCapabilityKeys.effective(ownerCode ?? '', productId),
    enabled: Boolean(ownerCode),
    staleTime: 30_000,
  });
}

/** 保存并生效：同一份输入复用同一 Idempotency-Key，网络重试不会产生空版本。 */
export function useSaveOwnerCapability(ownerCode: string) {
  const client = useQueryClient();
  const pending = useRef<{ body: string; key: string } | null>(null);
  return useMutation({
    mutationFn: (input: OwnerCapabilitySaveInput) => {
      const body = JSON.stringify(input);
      if (!pending.current || pending.current.body !== body)
        pending.current = { body, key: crypto.randomUUID() };
      return request(`${ownerCapabilityBase(ownerCode)}/versions`, ownerCapabilitySaveResultSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': pending.current.key },
        body,
      });
    },
    onSuccess: () => {
      pending.current = null;
      return Promise.all(
        masterMutationInvalidation('capability').map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })),
      );
    },
  });
}
