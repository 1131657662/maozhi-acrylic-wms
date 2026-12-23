import { useRef, useState } from 'react';
import { Button, Flex, Popconfirm } from 'antd';
import type { Detail } from '@wms/contracts';
import { useScanExport } from '../outbound/use-scan-export';
import { RequestError } from '../../components/RequestError';
import type { CountingCommand } from './use-counting-command';
import { text } from './copy';

export function CountingFooter({
  order,
  command,
  prefill,
  close,
}: {
  order: Detail;
  command: CountingCommand;
  prefill: () => Promise<boolean>;
  close: () => void;
}) {
  const download = useScanExport(order.id, order.orderNo);
  const undoButton = useRef<HTMLButtonElement | null>(null);
  const [prefilling, setPrefilling] = useState(false);
  const editable = order.status === 'open';
  const latest = order.facts
    .filter((fact) => fact.reviewStatus !== 'pending')
    .sort(
    (a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id),
    )[0];
  async function fill() {
    setPrefilling(true);
    try {
      if (await prefill()) close();
    } finally {
      setPrefilling(false);
    }
  }
  async function undoLatest() {
    if (!latest) return;
    try {
      await command.run({ kind: 'revoke', recordId: latest.id });
    } catch {
      /* 撤销失败原因由工作台 CountingError 保留呈现；重新发起沿用同一幂等键。 */
    }
  }
  return (
    <>
      {download.error && <RequestError error={download.error} />}
      <Flex gap="small" wrap>
        <Button
          type="primary"
          disabled={!editable || command.busy || prefilling}
          loading={prefilling}
          onClick={() => void fill()}
        >
          {text.prefill}
        </Button>
        <Button loading={download.isPending} disabled={download.isPending} onClick={() => download.mutate()}>
          {text.export}
        </Button>
        <Popconfirm
          title={text.undoTitle}
          description={
            latest ? (
              <>
                <p>{latest.barcode}</p>
                <p>{text.undoNotice}</p>
              </>
            ) : undefined
          }
          okText={text.confirm}
          cancelText={text.cancel}
          onOpenChange={(next) => {
            // 轻确认关闭后焦点回到「撤销上一条」；撤销后按钮若仍有下一条/已禁用则仅在可用时回焦。
            if (!next)
              requestAnimationFrame(() => {
                const trigger = undoButton.current;
                if (trigger && !trigger.disabled) trigger.focus({ preventScroll: true });
              });
          }}
          onConfirm={() => undoLatest()}
          disabled={!editable || !latest || command.busy}
        >
          <Button ref={undoButton} danger disabled={!editable || !latest || command.busy}>
            {text.undo}
          </Button>
        </Popconfirm>
        <Button onClick={close}>{text.close}</Button>
      </Flex>
    </>
  );
}
