import { App } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createOutboundPlanSchema, detailSchema, type OutboundPlanFields } from '@wms/contracts';
import { formCopy } from '../../components/form-protection/copy';
import { beginPending, clearPending } from '../../components/form-protection/pending-submission';
import { request } from '../../api/client';
import { useSession } from '../auth/use-session';
import { outboundKeys } from './keys';
import { webListKeys } from '../web-lists/keys';

export function useCreatePlan() {
  const client = useQueryClient();
  const { message } = App.useApp();
  const username = useSession().data?.username;
  return useMutation({
    mutationFn: (plan: OutboundPlanFields) => {
      const body = JSON.stringify(createOutboundPlanSchema.parse(plan));
      // R01：刷新/重挂载后沿用未决提交的原幂等键与正文，避免响应丢失后重提生成第二张待确认单。
      const pending = username
        ? beginPending('outbound-create', username, body)
        : { key: crypto.randomUUID(), body, persisted: true, reused: false, changed: false };
      if (!pending.persisted && !pending.reused) void message.warning(formCopy.pendingUnavailable);
      return request('/outbound', detailSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': pending.key },
        body: pending.body,
      });
    },
    onSuccess: () => {
      if (username) clearPending('outbound-create', username);
      void client.invalidateQueries({ queryKey: webListKeys._def });
      return client.invalidateQueries({ queryKey: outboundKeys._def });
    },
  });
}
