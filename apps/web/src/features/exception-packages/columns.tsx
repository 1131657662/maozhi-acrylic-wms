import type { ProColumns } from '@ant-design/pro-components';
import { exceptionPackageReasonLabels, listTime, type ExceptionPackageRow } from '@wms/contracts';
import { Button, Tag } from 'antd';
import { exceptionPageCopy as copy } from './copy';

export function exceptionColumns(
  onVoid: (row: ExceptionPackageRow) => void,
  canVoid: boolean,
): ProColumns<ExceptionPackageRow>[] {
  return [
    {
      title: '单号',
      dataIndex: 'number',
      width: 210,
      fixed: 'left',
      copyable: false,
      render: (_, row) => <span data-testid="exception-number">{row.number}</span>,
    },
    {
      title: '日期',
      dataIndex: 'businessDate',
      width: 110,
      sorter: true,
      sortOrder: undefined,
      render: (_, row) => row.businessDate,
    },
    { title: copy.ownerLabel, dataIndex: 'ownerName', width: 130, ellipsis: { showTitle: false } },
    {
      title: copy.warehouseLabel,
      dataIndex: 'warehouseName',
      width: 140,
      render: (_, row) => row.warehouseName,
    },
    {
      title: '商品',
      dataIndex: 'productNameSnapshot',
      width: 240,
      ellipsis: { showTitle: false },
      render: (_, row) => (
        <span data-testid="exception-product">
          {row.productNameSnapshot}
          {row.productModelSnapshot ? ` · ${row.productModelSnapshot}` : ''}
        </span>
      ),
    },
    {
      title: copy.batchLabel,
      dataIndex: 'batchNo',
      width: 120,
      render: (_, row) => row.batchNo ?? '—',
    },
    {
      title: copy.gradeLabel,
      dataIndex: 'grade',
      width: 90,
      render: (_, row) => row.grade ?? '—',
    },
    {
      title: copy.packagesLabel,
      dataIndex: 'packages',
      width: 110,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="exception-packages">{row.packages}</span>,
    },
    {
      title: copy.reasonLabel,
      dataIndex: 'reason',
      width: 100,
      render: (_, row) => <Tag>{exceptionPackageReasonLabels[row.reason]}</Tag>,
    },
    {
      title: copy.remarkLabel,
      dataIndex: 'remark',
      width: 200,
      ellipsis: { showTitle: false },
      render: (_, row) => row.remark ?? '—',
    },
    {
      title: copy.filterStatus,
      dataIndex: 'status',
      width: 100,
      render: (_, row) => (
        <Tag color={row.status === 'voided' ? 'default' : 'success'}>
          {row.status === 'voided' ? copy.statusVoided : copy.statusActive}
        </Tag>
      ),
    },
    {
      title: copy.createdBy,
      dataIndex: 'createdBy',
      width: 110,
      render: (_, row) => row.createdBy,
    },
    {
      title: copy.registeredAt,
      dataIndex: 'createdAt',
      width: 160,
      render: (_, row) => listTime(row.createdAt),
    },
    {
      title: '操作',
      key: 'action',
      width: 90,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) =>
        canVoid && row.status === 'active' ? (
          <Button type="link" danger onClick={() => onVoid(row)}>
            {copy.void}
          </Button>
        ) : (
          '—'
        ),
    },
  ];
}
