import { useQuery } from '@tanstack/react-query';
import { MASTER_OPTIONS_NOT_READY_MESSAGE, masterOptionListSchema } from '@wms/contracts';
import { request } from '../../../api/client';
import { ApiError } from '../../../api/errors';
import { masterOptionKeys } from './queries';

/**
 * 旧库（未应用 058）降级探测：字典接口统一 409 SCHEMA_NOT_MIGRATED。
 * 只用于把 5 类新导入入口禁用并给中文原因；商品/批次导入不受影响。
 */
export function useMasterConfigReadiness() {
  const query = useQuery({
    queryKey: [...masterOptionKeys.list({ type: 'unit', status: 'active' }).queryKey, 'readiness'],
    queryFn: () => request('/master/options?type=unit', masterOptionListSchema),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const notReady = query.error instanceof ApiError && query.error.code === 'SCHEMA_NOT_MIGRATED';
  return {
    ready: !notReady,
    loading: query.isLoading,
    reason: notReady ? MASTER_OPTIONS_NOT_READY_MESSAGE : undefined,
  };
}
