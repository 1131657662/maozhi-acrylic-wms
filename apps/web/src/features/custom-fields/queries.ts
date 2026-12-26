import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  customFieldBackfillJobSchema,
  customFieldPageSchema,
  customFieldSearchFieldSchema,
  type CustomFieldObjectType,
  type CustomFieldPage,
} from '@wms/contracts';
import { request } from '../../api/client';
import { masterInvalidationKeys } from '../master-data/invalidation';

/**
 * W1-A：共享 definitions 完整读取参数。
 * 所有表单/详情/owner 配置/导出面板通过同一 hook 读取，不在各页面重复硬编码。
 */
export const CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE = 200;
export const CUSTOM_FIELD_DEFINITIONS_MAX = 2000;

function incompleteDefinitionsError(): Error {
  return new Error('自定义字段定义读取不完整，请刷新页面后重试');
}

function assertDefinitionsPage(page: CustomFieldPage, pageNo: number, total: number, pageCount: number): void {
  if (!page || typeof page !== 'object' || page.total !== total) throw incompleteDefinitionsError();
  if (page.page !== pageNo || page.pageSize !== CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE)
    throw incompleteDefinitionsError();
  const expected =
    pageNo < pageCount ? CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE : total - (pageCount - 1) * CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE;
  if (!Array.isArray(page.items) || page.items.length !== expected) throw incompleteDefinitionsError();
}

/**
 * W1-A：按 total 读取完整 definitions。缺 total、短页/重复导致不足、超限、任一页失败
 * 都整类失败，不交付部分 definitions（调用方只能拿到完整结果或 error）。
 */
export async function readAllCustomFieldDefinitions(
  loadPage: (page: number) => Promise<CustomFieldPage>,
): Promise<CustomFieldPage> {
  const first = await loadPage(1);
  if (!first || typeof first !== 'object' || typeof first.total !== 'number' || !Number.isInteger(first.total) || first.total < 0)
    throw incompleteDefinitionsError();
  if (first.total > CUSTOM_FIELD_DEFINITIONS_MAX) throw incompleteDefinitionsError();
  if (first.total === 0) {
    if (
      first.page !== 1 ||
      first.pageSize !== CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE ||
      !Array.isArray(first.items) ||
      first.items.length !== 0
    )
      throw incompleteDefinitionsError();
    return { items: [], total: 0, page: 1, pageSize: CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE };
  }
  const pageCount = Math.ceil(first.total / CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE);
  assertDefinitionsPage(first, 1, first.total, pageCount);
  const items = [...first.items];
  for (let pageNo = 2; pageNo <= pageCount; pageNo += 1) {
    const page = await loadPage(pageNo);
    assertDefinitionsPage(page, pageNo, first.total, pageCount);
    items.push(...page.items);
  }
  if (items.length !== first.total) throw incompleteDefinitionsError();
  if (new Set(items.map((item) => item.id)).size !== items.length) throw incompleteDefinitionsError();
  return { items, total: first.total, page: 1, pageSize: CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE };
}

/**
 * 表单只要启用字段，详情要连停用字段一起读（历史值只读展示）。
 * 按对象类型分键，多个表单/明细行共用同一次请求。
 */
export const customFieldDefinitionKeys = createQueryKeys('customFieldValues', {
  definitions: (objectType: CustomFieldObjectType, status: 'active' | 'all') => ({
    queryKey: [objectType, status],
    queryFn: ({ signal }) =>
      readAllCustomFieldDefinitions((page) =>
        request(
          `/master/custom-fields?objectType=${objectType}&status=${status}&page=${page}&pageSize=${CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE}`,
          customFieldPageSchema,
          { signal },
        ),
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

/** 回填重试/状态转移只失效 index-status；definitions 由定义写操作统一失效。 */
export function invalidateCustomFieldIndexStatus(client: QueryClient) {
  return client.invalidateQueries({ queryKey: [...masterInvalidationKeys.customFieldIndexStatus] });
}

export function useRetryCustomFieldBackfill() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request(`/master/custom-fields/${id}/backfill`, customFieldBackfillJobSchema, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: () => invalidateCustomFieldIndexStatus(client),
  });
}
