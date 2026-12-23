import { RequestError } from '../../components/RequestError';
import { useRef, useState } from 'react';
import { Alert, Button, Popconfirm, Select, Space } from 'antd';
import type { z } from 'zod';
import { handoffOverviewSchema } from '@wms/contracts';
import { useHandoffCommand } from './use-handoff-command';
import { catalogHandoffTimeLabel } from './query-display';

export function HandoffClients({ data }: { data: z.infer<typeof handoffOverviewSchema> }) {
  const [id, setId] = useState<string>();
  const command = useHandoffCommand();
  const trigger = useRef<HTMLElement | null>(null);
  const restoreFocus = () => {
    requestAnimationFrame(() => {
      const node = trigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };
  if (!data.clients.length) return <Alert type="success" title="没有待处理的旧设备记录" />;
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <Alert
        type="warning"
        title={`还有 ${data.clients.length} 个旧设备记录未处理`}
        description="已自动关联设备号与保留的登录会话。无法自动关联的会话，须完成实物盘点后明确归属；关联会记审计，旧计数不清零。若设备已确认，请先在 PDA 点“重新清点交接”，上报当前完整队列。"
      />
      <label htmlFor="handoff-device">已实物盘点的交接设备</label>
      <Select
        id="handoff-device"
        value={id}
        onChange={setId}
        placeholder="选择已核实归属的设备"
        style={{ width: '100%' }}
        options={data.devices
          .filter((d) => !d.confirmedAt)
          .map((d) => ({ value: d.id, label: `${d.deviceId} · ${d.expectedCount} 条` }))}
      />
      {data.clients.map((c) => (
        <Space key={c.clientKey} wrap>
          <span style={{ overflowWrap: 'anywhere' }}>
            {c.clientKey} · {c.requests} 次 · {catalogHandoffTimeLabel(c.lastSeen)}
          </span>
          <Popconfirm
            title="确认此旧客户端属于所选已盘点设备？"
            description="必须核对设备及扫码记录；此操作仅登记设备归属，未收到的记录仍会阻止发布。"
            okText="确认归属并记录审计"
            cancelText="取消"
            onConfirm={async () => {
              if (!id) return;
              try {
                await command.mutateAsync({ id, action: 'clients', body: { clientKey: c.clientKey } });
              } catch {
                /* 失败原因在下方 RequestError 展示；可重试。 */
              }
            }}
            onOpenChange={(next) => {
              if (!next) restoreFocus();
            }}
          >
            <Button
              disabled={!id}
              loading={command.isPending}
              onClick={(event) => {
                trigger.current = event.currentTarget;
              }}
            >
              关联已盘点设备
            </Button>
          </Popconfirm>
        </Space>
      ))}
      {command.error && <RequestError type="error" error={command.error} />}
    </Space>
  );
}
