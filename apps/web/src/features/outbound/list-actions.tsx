import { Button, Dropdown, Space } from 'antd';
import type { WebOutboundRow } from '@wms/contracts';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { useIsAdmin } from '../auth/role-gate';
import { CorrectionDrawer } from '../corrections/drawer';
import { useOpenCorrection } from '../corrections/use-open-correction';

import { outboundListCopy as text, dispatchAnchor, receiptAnchor } from './list-copy';

export function OutboundRowActions({ row }: { row: WebOutboundRow }) {
  const target = { kind: 'outbound' as const, id: row.id };
  // P15-B：数量更正只给管理员；仓管员不渲染入口（后端权限不变）。
  const admin = useIsAdmin();
  const correction = useOpenCorrection(target);
  const dispatch = !row.historyReadOnly && ['open', 'partially_shipped'].includes(row.status);
  const eligible = admin && !row.historyReadOnly && row.status === 'confirmed';
  if (!dispatch && !eligible)
    return row.historyReadOnly || ['short_closed', 'cancelled', 'voided'].includes(row.status) ? (
      <ListDetailLink to={`/outbound/${row.id}#${receiptAnchor}`}>{text.receipt}</ListDetailLink>
    ) : null;
  return (
    <>
      <Space>
        {dispatch && <ListDetailLink to={`/outbound/${row.id}#${dispatchAnchor}`}>{text.dispatch}</ListDetailLink>}
        {eligible && (
          <Dropdown
            trigger={['click']}
            menu={{ items: [{ key: 'correct', label: text.correct }], onClick: () => void correction.open() }}
          >
            <Button size="small" type="link" loading={correction.loading}>
              {text.more}
            </Button>
          </Dropdown>
        )}
      </Space>
      {correction.snapshot && (
        <CorrectionDrawer
          target={target}
          number={row.orderNo}
          initial={correction.snapshot}
          onClose={correction.close}
        />
      )}
    </>
  );
}
