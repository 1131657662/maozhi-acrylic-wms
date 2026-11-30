import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  customFieldBackfillJobSchema,
  customFieldPageSchema,
  customFieldSearchFieldSchema,
  type CustomFieldObjectType,
} from '@wms/contracts';
import { request } from '../../api/client';

/**
 * 表单只要启用字段，详情要连停用字段一起读（历史值只读展示）。
 * 按对象类型分键，多个表单/明细行共用同一次请求。
 */
export const customFieldDefinitionKeys = createQueryKeys('customFieldValues', {
  definitions: (objectType: CustomFieldObjectType, status: 'active' | 'all') => ({
    queryKey: [objectType, status],
    queryFn: ({ signal }) =>
      request(
        `/master/custom-fields?objectType=${objectType}&status=${status}&page=1&pageSize=200`,
        customFieldPageSchema,
        { signal },
      ),
  }),
  /** 可搜索字段 + 索引回填状态（P2-5）：筛选抽屉据此置灰、显示进度与失败重试。 */
  indexStatus: (objectType: CustomFieldObjectType) => ({
    queryKey: [objectType],
    queryFn: ({ signal }) =>
      request(`/master/custom-fields/index-status?objectType=${objectType}`, customFieldSearchFieldSchema.array(), {
        signal,
      }),
  }),
});

export function useCustomFieldDefinitions(objectType: CustomFieldObjectType, activeOnly: boolean, enabled = true) {
  return useQuery({ ...customFieldDefinitionKeys.definitions(objectType, activeOnly ? 'active' : 'all'), enabled });
}

/**
 * 回填状态轮询：有字段在排队/回填中时每 1.5s 刷新一次；读取接口同时会推进排队任务。
 * 只暴露给筛选抽屉，避免其他页面无意义轮询。
 */
export function useCustomFieldIndexStatus(objectType: CustomFieldObjectType, enabled = true) {
  return useQuery({
    ...customFieldDefinitionKeys.indexStatus(objectType),
    enabled,
    refetchInterval: (query) => {
      const fields = query.state.data;
      return fields?.some((field) => field.indexState === 'queued' || field.indexState === 'running') ? 1500 : false;
    },
  });
}

export function useRetryCustomFieldBackfill() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request(`/master/custom-fields/${id}/backfill`, customFieldBackfillJobSchema, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: customFieldDefinitionKeys._def }),
  });
}
