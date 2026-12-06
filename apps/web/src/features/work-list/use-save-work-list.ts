import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { workListWriteResultSchema, type WorkListOperation } from '@wms/contracts';
import { request } from '../../api/client';
import { workListKeys } from './keys';

interface SaveWorkListInput {
  orderId: string;
  sessionId: string | null;
  version: number;
  operations: WorkListOperation[];
  /** P5-1：上一趟已结束作业次时，保存时开新作业次并绑定当前趟。 */
  newAttempt?: boolean;
}

/**
 * 整单保存：一次请求提交全部暂存变更。清单尚未建立作业次时先建当前作业次（可重复调用不丢清单）。
 * 同一份提交内容复用同一个幂等键；内容变化（或成功保存）后换新键，避免把旧结果重放给新内容。
 */
export function useSaveWorkList() {
  const client = useQueryClient();
  const keys = useRef(new Map<string, string>());
  function keyOf(signature: string): string {
    const existing = keys.current.get(signature) ?? crypto.randomUUID();
    keys.current.set(signature, existing);
    return existing;
  }
  const mutation = useMutation({
    mutationFn: async ({ orderId, sessionId, version, operations, newAttempt }: SaveWorkListInput) => {
      let target = sessionId;
      let base = version;
      if (!target) {
        const sessionSignature = JSON.stringify({ scope: 'session', orderId });
        const created = await request(`/outbound/${orderId}/work-sessions`, workListWriteResultSchema, {
          method: 'POST',
          headers: { 'Idempotency-Key': keyOf(sessionSignature) },
          body: JSON.stringify({ newAttempt: newAttempt ?? false }),
        });
        keys.current.delete(sessionSignature);
        target = created.list.session!.id;
        base = created.list.session!.version;
      }
      return request(`/outbound/${orderId}/work-sessions/${target}/save`, workListWriteResultSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': keyOf(signatureOf(target, base, operations)) },
        body: JSON.stringify({ version: base, operations }),
      });
    },
    onSuccess: (result, { orderId, sessionId, version, operations }) => {
      keys.current.delete(signatureOf(sessionId ?? result.list.session?.id ?? '', version, operations));
      client.setQueryData(workListKeys.detail(orderId).queryKey, result.list);
    },
  });
  return mutation;
}

function signatureOf(sessionId: string, version: number, operations: WorkListOperation[]): string {
  return JSON.stringify({ sessionId, version, operations });
}
