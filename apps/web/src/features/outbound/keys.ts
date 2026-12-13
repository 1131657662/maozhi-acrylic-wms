import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  webOutboundDetailSchema,
  listSchema,
  auditSchema,
  shipmentListSchema,
  outboundBucketOptionsSchema,
} from '@wms/contracts';
import { request } from '../../api/client';
export interface Filters {
  page: number;
  pageSize: number;
  keyword: string;
  status: string;
}
export const outboundKeys = createQueryKeys('outbound', {
  list: (filters: Filters) => ({
    queryKey: [filters],
    queryFn: () => {
      const query = new URLSearchParams({
        page: String(filters.page),
        pageSize: String(filters.pageSize),
        keyword: filters.keyword,
      });
      if (filters.status) query.set('status', filters.status);
      return request(`/outbound?${query}`, listSchema);
    },
  }),
  // P15-A：detail / shipments / bucketOptions 各自带键后缀。三者原先共用 `[id]`，
  // 同一张单先读详情时，`useShipments` 会直接命中详情缓存（字段不同），清点工作台与
  // 作业清单因此拿到未套用更正的原始实发。键必须按资源区分，缓存才不会被异构数据污染。
  detail: (id: string) => ({
    queryKey: [id, 'detail'],
    queryFn: () => request(`/outbound/${id}`, webOutboundDetailSchema),
  }),
  shipments: (id: string) => ({
    queryKey: [id, 'shipments'],
    queryFn: () => request(`/outbound/${id}/shipments`, shipmentListSchema),
  }),
  // P3-3b2a：确认前的只读件重桶候选；不轮询，进入确认区时读取，确认时服务端加锁复核。
  bucketOptions: (id: string) => ({
    queryKey: [id, 'bucket-options'],
    queryFn: () => request(`/outbound/${id}/bucket-options`, outboundBucketOptionsSchema),
  }),
  audit: { queryKey: null, queryFn: () => request('/audit', auditSchema) },
});
