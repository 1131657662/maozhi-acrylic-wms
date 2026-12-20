import { App } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createInboundSchema, inboundReceiptSchema, type CreateInbound } from '@wms/contracts';
import { formCopy } from '../../components/form-protection/copy';
import { clearPending, prepareCreateSubmission } from '../../components/form-protection/pending-submission';
import { request } from '../../api/client';
import { useSession } from '../auth/use-session';
import { stockKeys } from '../stock/keys';
import { inboundKeys } from './keys';
import { webListKeys } from '../web-lists/keys';

export function useCreateReceipt() {
  const client = useQueryClient();
  const { message } = App.useApp();
  const username = useSession().data?.username;
  return useMutation({
    mutationFn: (input: CreateInbound) => {
      const body = JSON.stringify(createInboundSchema.parse(input));
      // R01：刷新/重挂载后沿用未决提交的原幂等键与正文，避免响应丢失后重提生成第二张待确认单。
      // R1/F16：正文已超端点上限时不生成/不消耗未决身份；由 request() 抛出统一 413 预检错误。
      if (!username)
        return request('/inbound', inboundReceiptSchema, {
          method: 'POST',
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body,
        });
      const prepared = prepareCreateSubmission('inbound', '/inbound', username, body);
      if (prepared.exceeded) return request('/inbound', inboundReceiptSchema, { method: 'POST', body });
      const pending = prepared.pending;
      if (!pending.persisted && !pending.reused) void message.warning(formCopy.pendingUnavailable);
      return request('/inbound', inboundReceiptSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': pending.key },
        body: pending.body,
      });
    },
    onSuccess: () => {
      if (username) clearPending('inbound', username);
      void client.invalidateQueries({ queryKey: inboundKeys._def });
      void client.invalidateQueries({ queryKey: stockKeys._def });
      void client.invalidateQueries({ queryKey: webListKeys._def });
    },
  });
}
