import { createQueryKeys } from '@lukemorales/query-key-factory';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import {
  PRINT_JOB_POLL_MS,
  printAliasListQuerySchema,
  printButtonsSchema,
  printCatalogSchema,
  printJobSchema,
  type PrintJobListQuery,
  type PrintTemplateListQuery,
} from '@wms/contracts';

type PrintAliasListQuery = z.infer<typeof printAliasListQuerySchema>;
import { request } from '../../api/client';
import {
  getPrintAliases,
  getPrintJobs,
  getPrintSettings,
  getPrintTemplates,
  testPrintSettings,
} from './api';
import { isJobActive } from './options';

export const printKeys = createQueryKeys('print', {
  buttons: {
    queryKey: null,
    queryFn: () => request('/print/buttons', printButtonsSchema),
  },
  catalog: {
    queryKey: null,
    queryFn: () => request('/print/catalog', printCatalogSchema),
  },
  settings: {
    queryKey: null,
    queryFn: getPrintSettings,
  },
  templates: (query: PrintTemplateListQuery) => ({
    queryKey: [query],
    queryFn: () => getPrintTemplates(query),
  }),
  jobs: (query: PrintJobListQuery) => ({
    queryKey: [query],
    queryFn: () => getPrintJobs(query),
  }),
  job: (id: string) => ({
    queryKey: [id],
    queryFn: () => request(`/print/jobs/${id}`, printJobSchema),
  }),
  aliases: (query: PrintAliasListQuery) => ({
    queryKey: [query],
    queryFn: () => getPrintAliases(query),
  }),
});

export function usePrintButtons(enabled = true) {
  return useQuery({ ...printKeys.buttons, enabled, staleTime: 60_000, retry: false });
}

export function usePrintCatalog(enabled: boolean) {
  return useQuery({ ...printKeys.catalog, enabled, staleTime: 60_000, retry: false });
}

export function usePrintSettings(enabled: boolean) {
  return useQuery({ ...printKeys.settings, enabled, retry: false });
}

export function usePrintTemplates(query: PrintTemplateListQuery, enabled = true) {
  return useQuery({
    ...printKeys.templates(query),
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function usePrintAliases(query: PrintAliasListQuery, enabled = true) {
  return useQuery({ ...printKeys.aliases(query), enabled, retry: false, staleTime: 10_000 });
}

export function usePrintJobs(query: PrintJobListQuery, enabled = true) {
  return useQuery({
    ...printKeys.jobs(query),
    enabled,
    placeholderData: (previous) => previous,
    refetchInterval: (state) =>
      state.state.data?.items.some((job) => isJobActive(job.status)) ? 1_500 : false,
  });
}

export function usePrintJob(id: string | null, poll = true) {
  return useQuery({
    ...printKeys.job(id ?? ''),
    enabled: Boolean(id),
    refetchInterval: (state) =>
      poll && state.state.data && isJobActive(state.state.data.status) ? PRINT_JOB_POLL_MS : false,
    retry: false,
  });
}

/** 连接检查：只读当前结果，不创建任务。 */
export function usePrintSettingsTest() {
  return testPrintSettings;
}
