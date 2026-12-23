import { OverflowText } from '../../components/OverflowText';
import type { ProColumns } from '@ant-design/pro-components';
import { type WebAuditRow, listTime } from '@wms/contracts';
import { Button } from 'antd';
import { Link } from '@umijs/max';
import { auditCopy as t } from '../audit/text';
import { AuditActionLabel, AuditResultLabel } from '../audit/labels';

export function auditColumns(onOpen: (id: string) => void): ProColumns<WebAuditRow>[] {
  return [
    {
      title: t.time,
      dataIndex: 'createdAt',
      width: 180,
      fixed: 'left',
      hideInSetting: true,
      sorter: true,
      render: (_, row) => listTime(row.createdAt),
    },
    { title: t.action, dataIndex: 'action', width: 180, render: (_, row) => <AuditActionLabel row={row} /> },
    {
      title: t.object,
      dataIndex: 'objectLabel',
      width: 220,
      ellipsis: { showTitle: false },
      sorter: true,
      render: (_, row) =>
        row.href ? (
          <OverflowText text={row.objectLabel} link={<Link to={row.href} />} />
        ) : (
          <OverflowText text={row.objectLabel} />
        ),
    },
    { title: t.summary, dataIndex: 'summary', width: 260, ellipsis: { showTitle: false } },
    { title: t.channel, dataIndex: 'channel', width: 120 },
    // R2 F23：操作结果属于关键信息，固定在查看操作左侧；表内横滚时不再被右侧固定操作列遮挡或整列隐藏。
    {
      title: t.result,
      dataIndex: 'result',
      width: 140,
      fixed: 'right',
      render: (_, row) => <AuditResultLabel result={row.result} />,
    },
    { title: t.actor, dataIndex: 'actor', width: 120, sorter: true, hideInTable: true },
    {
      title: t.operations,
      key: 'actionDetail',
      valueType: 'option',
      width: 100,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) => (
        <Button type="link" onClick={() => onOpen(row.id)}>
          {t.view}
        </Button>
      ),
    },
  ];
}
