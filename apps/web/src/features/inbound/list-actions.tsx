import { Link } from '@umijs/max';
import { Button, Dropdown, Space } from 'antd';
import type { WebInboundRow } from '@wms/contracts';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { useIsAdmin } from '../auth/role-gate';
import { CorrectionDrawer } from '../corrections/drawer';
import { useOpenCorrection } from '../corrections/use-open-correction';
import { receiptEditorCopy } from './editor-copy';
import { confirmationAnchor, inboundListCopy as text } from './list-copy';
import { templatePath } from './receipt-template';

export function InboundRowActions({ row }: { row: WebInboundRow }) {
  const target = { kind: 'inbound' as const, id: row.id };
  // P15-B：数量更正只给管理员；仓管员不渲染入口（后端权限不变）。
  const admin = useIsAdmin();
  const correction = useOpenCorrection(target);
  // B9：打印入口统一在列表页头（按已选单据）与详情页头，不再在行内菜单放占位按钮。
  const items = [
    { key: 'copy', label: <Link to={templatePath(row.id)}>{receiptEditorCopy.copyList}</Link> },
    ...(admin && row.postingState === 'confirmed'
      ? [{ key: 'correct', label: text.correct, onClick: correction.open }]
      : []),
  ];
  return (
    <span
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <Space size="small">
        {row.status === 'pending' && row.postingState === 'pending' && (
          <ListDetailLink to={`/inbound/${row.id}#${confirmationAnchor}`}>{text.confirm}</ListDetailLink>
        )}
        <Dropdown trigger={['click']} menu={{ items }}>
          <Button type="link" size="small" loading={correction.loading}>
            {text.more}
          </Button>
        </Dropdown>
      </Space>
      {correction.snapshot && (
        <CorrectionDrawer
          target={target}
          number={row.receiptNo}
          initial={correction.snapshot}
          onClose={correction.close}
        />
      )}
    </span>
  );
}
