import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import { printKeys } from '../print/keys';
import {
  getBillingSettings,
  getChangeLog,
  getInvoice,
  getInvoicePreview,
  getOpeningBaselines,
  listBillingPrintTemplates,
  listContainerCharges,
  listFeeEvents,
  listInvoices,
  type ChangeLogQuery,
  type ContainerChargeQuery,
  type FeeEventQuery,
  type InvoiceQuery,
} from './api';

export const billingKeys = createQueryKeys('billing', {
  settings: (ownerCode: string) => ({
    queryKey: [ownerCode],
    queryFn: ({ signal }: { signal: AbortSignal }) => getBillingSettings(ownerCode, signal),
  }),
  baselines: (ownerCode: string, warehouseCode: string) => ({
    queryKey: [ownerCode, warehouseCode],
    queryFn: ({ signal }: { signal: AbortSignal }) => getOpeningBaselines(ownerCode, warehouseCode, signal),
  }),
  changeLog: (query: ChangeLogQuery) => ({
    queryKey: [query],
    queryFn: ({ signal }: { signal: AbortSignal }) => getChangeLog(query, signal),
  }),
  feeEvents: (query: FeeEventQuery) => ({
    queryKey: [query],
    queryFn: ({ signal }: { signal: AbortSignal }) => listFeeEvents(query, signal),
  }),
  containerCharges: (query: ContainerChargeQuery) => ({
    queryKey: [query],
    queryFn: ({ signal }: { signal: AbortSignal }) => listContainerCharges(query, signal),
  }),
  invoices: (query: InvoiceQuery) => ({
    queryKey: [query],
    queryFn: ({ signal }: { signal: AbortSignal }) => listInvoices(query, signal),
  }),
  invoice: (id: string) => ({
    queryKey: [id],
    queryFn: ({ signal }: { signal: AbortSignal }) => getInvoice(id, signal),
  }),
  invoicePreview: (id: string) => ({
    queryKey: [id],
    queryFn: ({ signal }: { signal: AbortSignal }) => getInvoicePreview(id, signal),
  }),
  printTemplates: (ownerCode: string) => ({
    queryKey: [ownerCode],
    queryFn: () => listBillingPrintTemplates(ownerCode),
  }),
});

export function useBillingSettings(ownerCode: string | undefined, enabled = true) {
  return useQuery({
    ...billingKeys.settings(ownerCode ?? ''),
    enabled: Boolean(ownerCode) && enabled,
    staleTime: 10_000,
    retry: false,
  });
}

export function useOpeningBaselines(ownerCode: string | undefined, warehouseCode: string | undefined) {
  return useQuery({
    ...billingKeys.baselines(ownerCode ?? '', warehouseCode ?? ''),
    enabled: Boolean(ownerCode && warehouseCode),
    staleTime: 5_000,
    retry: false,
  });
}

export function useBillingChangeLog(query: ChangeLogQuery, enabled = true) {
  return useQuery({
    ...billingKeys.changeLog(query),
    enabled: Boolean(query.ownerCode) && enabled,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

export function useFeeEvents(query: FeeEventQuery, enabled = true) {
  return useQuery({
    ...billingKeys.feeEvents(query),
    enabled,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

export function useContainerCharges(query: ContainerChargeQuery, enabled = true) {
  return useQuery({
    ...billingKeys.containerCharges(query),
    enabled: Boolean(query.ownerCode) && enabled,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

export function useInvoices(query: InvoiceQuery, enabled = true) {
  return useQuery({
    ...billingKeys.invoices(query),
    enabled,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

export function useInvoice(id: string | null | undefined) {
  return useQuery({
    ...billingKeys.invoice(id ?? ''),
    enabled: Boolean(id),
    retry: false,
  });
}

export function useInvoicePreview(id: string | null | undefined, enabled = true) {
  return useQuery({
    ...billingKeys.invoicePreview(id ?? ''),
    enabled: Boolean(id) && enabled,
    retry: false,
  });
}

export function useBillingPrintTemplates(ownerCode: string | undefined, enabled = true) {
  return useQuery({
    ...billingKeys.printTemplates(ownerCode ?? ''),
    enabled: Boolean(ownerCode) && enabled,
    staleTime: 15_000,
    retry: false,
  });
}

/** 计费写操作后的统一刷新：设置、费用事件、柜费、费用单与打印模板。 */
export function useInvalidateBilling() {
  const client = useQueryClient();
  return async (includePrint = false) => {
    await client.invalidateQueries({ queryKey: billingKeys._def });
    if (includePrint) await client.invalidateQueries({ queryKey: printKeys._def });
  };
}
