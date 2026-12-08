import { Descriptions } from 'antd';
import { listTime, type ExceptionPackageRow } from '@wms/contracts';
import { exceptionPageCopy as copy } from './copy';

export function ExceptionExpandedRow({ row }: { row: ExceptionPackageRow }) {
  const items = [
    { key: 'remark', label: copy.expandedRemark, children: row.remark ?? '—', span: 3 },
    { key: 'createdBy', label: copy.createdBy, children: row.createdBy },
    { key: 'createdAt', label: copy.registeredAt, children: listTime(row.createdAt) },
    ...(row.status === 'voided'
      ? [
          { key: 'voidReason', label: copy.expandedVoidReason, children: row.voidReason ?? '—', span: 3 },
          { key: 'voidedBy', label: copy.expandedVoidedBy, children: row.voidedBy ?? '—' },
          { key: 'voidedAt', label: copy.expandedVoidedAt, children: row.voidedAt ? listTime(row.voidedAt) : '—' },
        ]
      : []),
  ];
  return (
    <div data-testid="exception-expanded">
      <Descriptions size="small" column={3} items={items} />
    </div>
  );
}
