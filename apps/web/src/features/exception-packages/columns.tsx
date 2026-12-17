import type { ProColumns } from '@ant-design/pro-components';
import { DownOutlined } from '@ant-design/icons';
import { useRef, useState } from 'react';
import { Button, Dropdown, Tag, Typography } from 'antd';
import { exceptionPackageReasonLabels, type ExceptionPackageRow } from '@wms/contracts';
import { useFocusReturn } from '../stock/use-focus-return';
import { exceptionPageCopy as copy } from './copy';
import type { LedgerState } from './ledger-params';

export function exceptionColumns(
  state: LedgerState,
  onVoid: (row: ExceptionPackageRow, trigger?: HTMLElement | null) => void,
  canVoid: boolean,
): ProColumns<ExceptionPackageRow>[] {
  const order = state.direction === 'asc' ? 'ascend' : 'descend';
  const columns: ProColumns<ExceptionPackageRow>[] = [
    {
      title: copy.dateLabel,
      dataIndex: 'businessDate',
      width: 100,
      sorter: true,
      sortOrder: state.sortBy === 'date' ? order : null,
      render: (_, row) => row.businessDate,
    },
    {
      title: copy.numberLabel,
      dataIndex: 'number',
      width: 190,
      className: 'exception-number-cell',
      render: (_, row) => (
        <Typography.Text data-testid="exception-number" copyable={{ text: row.number, tooltips: ['复制单号', '已复制'] }}>
          {row.number}
        </Typography.Text>
      ),
    },
    {
      title: copy.productSourceLabel,
      dataIndex: 'productNameSnapshot',
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <div data-testid="exception-product">
          <div>
            {row.productNameSnapshot}
            {row.productModelSnapshot ? ` · ${row.productModelSnapshot}` : ''}
          </div>
          <div data-testid="exception-source" className="exception-source-line">
            {sourceLine(row)}
          </div>
        </div>
      ),
    },
    {
      title: copy.packagesColumn,
      dataIndex: 'packages',
      width: 70,
      align: 'right',
      sorter: true,
      sortOrder: state.sortBy === 'packages' ? order : null,
      render: (_, row) => <span data-testid="exception-packages">{row.packages}</span>,
    },
    {
      title: copy.reasonColumn,
      dataIndex: 'reason',
      width: 90,
      render: (_, row) => (
        <span data-testid="exception-reason">{exceptionPackageReasonLabels[row.reason]}</span>
      ),
    },
    {
      title: copy.statusLabel,
      dataIndex: 'status',
      width: 90,
      render: (_, row) => (
        <Tag data-testid="exception-status" color={row.status === 'voided' ? 'default' : 'success'}>
          {row.status === 'voided' ? copy.statusVoided : copy.statusActive}
        </Tag>
      ),
    },
    {
      title: copy.actionLabel,
      key: 'action',
      width: 64,
      hideInSetting: true,
      render: (_, row) =>
        canVoid && row.status === 'active' ? (
          <ExceptionRowMore row={row} onVoid={onVoid} />
        ) : (
          '—'
        ),
    },
  ];
  return columns;
}

function ExceptionRowMore({
  row,
  onVoid,
}: {
  row: ExceptionPackageRow;
  onVoid: (row: ExceptionPackageRow, trigger?: HTMLElement | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const openingOverlay = useRef(false);
  const focus = useFocusReturn<HTMLButtonElement>();
  return (
    <Dropdown
      trigger={['click']}
      open={open}
      onOpenChange={(next) => {
        if (next) focus.remember(trigger.current);
        setOpen(next);
        if (!next) {
          if (!openingOverlay.current) focus.returnFocus();
          openingOverlay.current = false;
        }
      }}
      menu={{
        items: [{ key: 'void', label: copy.void, danger: true }],
        onClick: () => {
          openingOverlay.current = true;
          setOpen(false);
          onVoid(row, trigger.current);
        },
        onKeyDown: (event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          setOpen(false);
          focus.returnFocus();
        },
      }}
    >
      <Button
        ref={trigger}
        type="link"
        size="small"
        style={{ paddingInline: 0 }}
        aria-label={copy.more}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {copy.more} <DownOutlined aria-hidden />
      </Button>
    </Dropdown>
  );
}

/** 次行：仓库 · 货主 · 批次（批号） · 等级；空批号/等级不显示。 */
function sourceLine(row: ExceptionPackageRow): string {
  return [row.warehouseName, row.ownerName, row.batchNo ? `批次 ${row.batchNo}` : null, row.grade ? `等级 ${row.grade}` : null]
    .filter(Boolean)
    .join(' · ');
}
