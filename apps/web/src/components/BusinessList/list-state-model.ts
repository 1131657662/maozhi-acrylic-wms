import { WEB_LIST_DEFAULT_PAGE_SIZE, WEB_LIST_PAGE_SIZES } from '@wms/contracts';
import type { ListParams } from '../../features/web-lists/keys';

/** 列表访问/清空状态的纯函数口径（R2 F15）；与 React/Umi 解耦，供 hook 与定向单测共用。 */

export type ListRequestParams = ListParams & {
  page: string;
  pageSize: string;
  sortBy: string;
  direction: string;
};

/** R2 F15：当前有效页大小只接受页面提供的档位；非法/缺省回落到页面默认值。 */
export function validPageSize(
  value: string | undefined,
  fallback: string | number = WEB_LIST_DEFAULT_PAGE_SIZE,
): string {
  const allowed = WEB_LIST_PAGE_SIZES as readonly number[];
  if (value !== undefined && allowed.map(String).includes(value)) return value;
  return allowed.includes(Number(fallback)) ? String(Number(fallback)) : String(WEB_LIST_DEFAULT_PAGE_SIZE);
}

export interface ListRequestInput {
  defaultSort: string;
  defaults?: ListParams;
  fixed?: ListParams;
  omitted?: string[];
  viewParams?: ListParams;
  correction?: ListParams;
  search?: URLSearchParams;
  defaultActive?: boolean;
  paged?: boolean;
}

/**
 * 首屏/当前生效参数（纯函数）。
 * 优先口径不变：URL 显式业务筛选（非默认态）或显式默认视图（默认态，不改写 URL）→ 页面默认。
 */
export function listRequestParams(input: ListRequestInput): ListRequestParams {
  const {
    defaultSort,
    defaults = {},
    fixed = {},
    omitted = [],
    viewParams = {},
    correction = {},
    defaultActive = false,
    paged = false,
  } = input;
  const search = input.search ?? new URLSearchParams();
  const params = {
    page: '1',
    pageSize: String(WEB_LIST_DEFAULT_PAGE_SIZE),
    sortBy: defaultSort,
    direction: defaultSort === 'warehouseCode' ? 'asc' : 'desc',
    ...defaults,
    ...(defaultActive ? viewParams : {}),
    ...(defaultActive ? {} : Object.fromEntries(search)),
    ...(defaultActive ? correction : {}),
    ...fixed,
  } as ListRequestParams;
  if (defaultActive && paged) {
    params.page = search.get('page') ?? '1';
    if (search.get('pageSize')) params.pageSize = search.get('pageSize')!;
  }
  // 失效条件修正后为空值：整键去掉，避免把空条件透传给接口。
  for (const key of Object.keys(correction)) if (!(key in fixed) && params[key] === '') delete params[key];
  for (const key of omitted) delete params[key];
  // R2 F15：URL/视图里的非法页大小不进入请求，回落到页面默认档位。
  params.pageSize = validPageSize(params.pageSize, validPageSize(defaults.pageSize));
  return params;
}

/**
 * R2 F15：查看全部/关闭/菜单全部/重置统一语义的参数——清业务筛选、退出默认态、回第 1 页，
 * 保留当前有效 pageSize 与非筛选偏好（unit）；页大小等于页面默认值时不再写入 URL，保持地址干净。
 */
export function clearedListParams(input: {
  params: ListParams;
  defaults?: ListParams;
  fixed?: ListParams;
}): ListParams {
  const { params, defaults = {}, fixed = {} } = input;
  const fallback = validPageSize(defaults.pageSize);
  const pageSize = validPageSize(params.pageSize, fallback);
  const next: ListParams = { ...defaults, ...fixed };
  delete next.page;
  if (pageSize === fallback) delete next.pageSize;
  else next.pageSize = pageSize;
  if (params.unit) next.unit = params.unit;
  return next;
}
