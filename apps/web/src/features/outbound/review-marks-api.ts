import { useQueryClient } from '@tanstack/react-query';
import { useMutation } from '@tanstack/react-query';
import {
  reviewMarkDecisionResultSchema,
  reviewMarkListSchema,
  type ReviewMarkDecisionInput,
  type ReviewMarkDecisionResult,
  type ReviewMarkList,
  type ReviewSubjectKind,
} from '@wms/contracts';
import { request } from '../../api/client';

export type ReviewMarkFilter = 'pending' | 'resolved' | 'dismissed' | 'all';

export interface ReviewMarkQuery {
  status: ReviewMarkFilter;
  subjectKind?: ReviewSubjectKind;
}

export const reviewMarksKey = (orderId: string) => ['outbound-review-marks', orderId] as const;

export function fetchReviewMarks(orderId: string, query: ReviewMarkQuery): Promise<ReviewMarkList> {
  const params = new URLSearchParams({ status: query.status });
  if (query.subjectKind) params.set('subjectKind', query.subjectKind);
  return request(`/outbound/${orderId}/review-marks?${params}`, reviewMarkListSchema);
}

export function closeReviewMark(
  orderId: string,
  markId: string,
  input: ReviewMarkDecisionInput,
): Promise<ReviewMarkDecisionResult> {
  return request(`/outbound/${orderId}/review-marks/${markId}/close`, reviewMarkDecisionResultSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/** 手动关闭待核对（resolved/dismissed）；成功后刷新该单据待核对列表。 */
export function useCloseReviewMark(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { markId: string; decision: ReviewMarkDecisionInput }) =>
      closeReviewMark(orderId, input.markId, input.decision),
    onSettled: () => client.invalidateQueries({ queryKey: reviewMarksKey(orderId) }),
  });
}
