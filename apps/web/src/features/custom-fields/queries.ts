import { useQuery } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import { customFieldPageSchema, type CustomFieldObjectType } from '@wms/contracts';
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
});

export function useCustomFieldDefinitions(objectType: CustomFieldObjectType, activeOnly: boolean) {
  return useQuery(customFieldDefinitionKeys.definitions(objectType, activeOnly ? 'active' : 'all'));
}
