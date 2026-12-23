import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  customFieldItemSchema,
  customFieldPageSchema,
  type CreateCustomFieldInput,
  type CustomFieldListQuery,
  type UpdateCustomFieldInput,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { masterMutationInvalidation } from '../invalidation';

function queryString(query: Partial<CustomFieldListQuery>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  return params.toString();
}

export const customFieldKeys = createQueryKeys('customFieldDefs', {
  list: (query: Partial<CustomFieldListQuery>) => ({
    queryKey: [query],
    queryFn: ({ signal }) =>
      request(`/master/custom-fields?${queryString(query)}`, customFieldPageSchema, { signal }),
  }),
});

export function useCustomFields(query: Partial<CustomFieldListQuery> = {}) {
  return useQuery(customFieldKeys.list(query));
}

/**
 * W1-A：字段定义创建/改名/更新/启停后的统一失效。
 * 覆盖管理列表、跨对象 definitions、index-status、owner effective 与商品/搜索相关查询，
 * 使在开的表单/owner capability drawer 同步重新取数。
 */
export async function invalidateCustomFieldDefinitionQueries(client: QueryClient): Promise<void> {
  await Promise.all(
    masterMutationInvalidation('customField').map((queryKey) =>
      client.invalidateQueries({ queryKey: [...queryKey] }),
    ),
  );
}

export function useCreateCustomField() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCustomFieldInput) =>
      request('/master/custom-fields', customFieldItemSchema, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => invalidateCustomFieldDefinitionQueries(client),
  });
}

export function useUpdateCustomField() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateCustomFieldInput & { id: string }) =>
      request(`/master/custom-fields/${id}`, customFieldItemSchema, { method: 'PATCH', body: JSON.stringify(body) }),
    // 行级启停只等写入本身；列表刷新异步进行，避免按钮 long loading。
    onSuccess: () => {
      void invalidateCustomFieldDefinitionQueries(client);
    },
  });
}
