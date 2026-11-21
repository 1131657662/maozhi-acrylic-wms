import { Alert, Tag } from 'antd';
import { CheckOutlined, ClockCircleOutlined, DeleteOutlined, RollbackOutlined } from '@ant-design/icons';

import { knownStatus as knownState, statusText } from '@wms/contracts';

const inboundIcons = new Map([
  ['pending', <ClockCircleOutlined aria-hidden />],
  ['confirmed', <CheckOutlined aria-hidden />],
  ['voided', <DeleteOutlined aria-hidden />],
  ['cancelled', <RollbackOutlined aria-hidden />],
]);

export function StatusTag({
  status,
  kind = 'outbound',
  showIcon = false,
  label,
}: {
  status: string | null;
  kind?: 'inbound' | 'outbound';
  showIcon?: boolean;
  label?: string;
}) {
  const known = knownState(status, kind);
  return (
    <Tag
      color={known?.color ?? 'default'}
      icon={kind === 'inbound' && showIcon ? inboundIcons.get(status ?? '') : undefined}
      data-testid="status-tag"
    >
      {label ?? statusText(status, kind)}
    </Tag>
  );
}

export function StatusNotice({ status, kind }: { status: string | null; kind: 'inbound' | 'outbound' }) {
  if (knownState(status, kind)) return null;
  return (
    <Alert
      type="info"
      showIcon
      data-testid="unknown-status-notice"
      title="此单据的状态含义尚未确认"
      description={
        <>
          目前可以查看明细，不能据此判断是否已{kind === 'inbound' ? '入库' : '出库'}。
          请按单号核对原始单据；规则确认前不要重复建单或手工改库存。
          {kind === 'outbound' && '本页出库确认已禁用。'}
        </>
      }
    />
  );
}
