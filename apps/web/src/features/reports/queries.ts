import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  reportDetailsSchema,
  reportStockSummarySchema,
  reportTurnoverSchema,
  reportAgingSchema,
  reportCountVarianceSchema,
  stockJournalReportSchema,
} from '@wms/contracts';
import { request } from '../../api/client';
import type { ListParams } from '../web-lists/keys';

export const reportKeys = createQueryKeys('reports', {
  details: (params: ListParams) => ({
    queryKey: [params],
    queryFn: () => request(`/web/reports/details?${new URLSearchParams(params)}`, reportDetailsSchema),
  }),
  stockSummary: (params: ListParams) => ({
    queryKey: [params],
    queryFn: () => request(`/web/reports/stock-summary?${new URLSearchParams(params)}`, reportStockSummarySchema),
  }),
  stockJournal: (params: ListParams) => ({
    queryKey: [params],
    queryFn: () => request(`/web/stock/journal?${new URLSearchParams(params)}`, stockJournalReportSchema),
  }),
  turnover: (params: ListParams) => ({
    queryKey: [params],
    queryFn: () => request(`/web/reports/turnover?${new URLSearchParams(params)}`, reportTurnoverSchema),
  }),
  aging: (params: ListParams) => ({
    queryKey: [params],
    queryFn: () => request(`/web/reports/aging?${new URLSearchParams(params)}`, reportAgingSchema),
  }),
  countVariance: (params: ListParams) => ({
    queryKey: [params],
    queryFn: () =>
      request(`/web/reports/count-variance?${new URLSearchParams(params)}`, reportCountVarianceSchema),
  }),
});
