import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  scanCandidatesSchema,
  scanCandidateCheckResultSchema,
  scanSummarySchema,
  type ScanCandidateCheckInput,
  type ScanCandidateCheckResult,
  type ScanCandidateQuery,
} from '@wms/contracts';
import { request } from '../../api/client';

export function fetchCandidates(id: string, query: ScanCandidateQuery) {
  const params: Record<string, string> = {
    query: query.query,
    productCode: query.productCode,
    page: String(query.page),
  };
  if (query.lineId) params.lineId = query.lineId;
  return request(
    `/outbound/${id}/scan-candidates?${new URLSearchParams(params)}`,
    scanCandidatesSchema,
  );
}

export function fetchCandidateCheck(id: string, input: ScanCandidateCheckInput): Promise<ScanCandidateCheckResult> {
  return request(`/outbound/${id}/scan-candidates/check`, scanCandidateCheckResultSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
export const countingKeys = createQueryKeys('scan-counting', {
  summary: (id: string) => ({
    queryKey: [id],
    queryFn: () => request(`/outbound/${id}/scan-summary`, scanSummarySchema),
  }),
  candidates: (id: string, query: ScanCandidateQuery) => ({
    queryKey: [id, query],
    queryFn: () => fetchCandidates(id, query),
  }),
});
