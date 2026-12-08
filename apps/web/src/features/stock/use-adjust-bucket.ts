import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  bucketAdjustmentResultSchema,
  bucketAdjustmentSchema,
  type BucketAdjustment,
} from '@wms/contracts';
import { request } from '../../api/client';
import { stockBucketKeys } from './use-stock-buckets';
import { stockKeys } from './keys';
import { webListKeys } from '../web-lists/keys';
import { movementKeys } from './movement-keys';
import { stockDetailKeys } from './detail-keys';

/** 桶级手工调整：只调已有实桶件数；货主为桶键定位项，不跨货主、不新建桶键、不写聚合层。 */
export function useAdjustBucket() {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: (input: BucketAdjustment) => {
      const body = JSON.stringify(bucketAdjustmentSchema.parse(input));
      return request('/stock/bucket-adjustments', bucketAdjustmentResultSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': intent.value() },
        body,
      });
    },
    onSuccess: async () => {
      intent.clear();
      await client.invalidateQueries({ queryKey: stockBucketKeys._def });
      await client.invalidateQueries({ queryKey: stockKeys._def });
      await client.invalidateQueries({ queryKey: webListKeys._def });
      await client.invalidateQueries({ queryKey: movementKeys._def });
      await client.invalidateQueries({ queryKey: stockDetailKeys._def });
    },
  });
}
