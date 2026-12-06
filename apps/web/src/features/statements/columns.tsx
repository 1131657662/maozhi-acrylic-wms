import { Tag } from 'antd';
import type { TableProps } from 'antd';
import {
  statementDirectionLabels,
  statementLineKindLabels,
  tonnes,
  type StatementChange,
  type StatementLine,
} from '@wms/contracts';
import { statementCopy as t } from './copy';

export const lineColumns: TableProps<StatementLine>['columns'] = [
  { title: t.lineColumns.businessDate, dataIndex: 'businessDate', width: 110 },
  {
    title: t.lineColumns.direction,
    dataIndex: 'direction',
    width: 80,
    render: (_, row) => (
      <Tag color={row.direction === 'inbound' ? 'processing' : 'success'}>
        {statementDirectionLabels[row.direction]}
      </Tag>
    ),
  },
  { title: t.lineColumns.documentNo, dataIndex: 'documentNo', width: 160 },
  {
    title: t.lineColumns.tripNo,
    dataIndex: 'tripNo',
    width: 80,
    align: 'right',
    render: (value) => (value ? t.tripNoText(value) : t.dash),
  },
  { title: t.lineColumns.vehicleNo, dataIndex: 'vehicleNo', width: 110, render: (value) => value ?? t.dash },
  {
    title: t.lineColumns.customer,
    dataIndex: 'customerName',
    width: 140,
    render: (value) => value ?? t.missingCustomer,
  },
  { title: t.lineColumns.warehouse, dataIndex: 'warehouseName', width: 120 },
  {
    title: t.lineColumns.product,
    dataIndex: 'productName',
    width: 200,
    render: (_, row) => (row.productModel ? `${row.productName} · ${row.productModel}` : row.productName),
  },
  { title: t.lineColumns.batchNo, dataIndex: 'batchNo', width: 100, render: (value) => value ?? t.dash },
  { title: t.lineColumns.grade, dataIndex: 'grade', width: 80, render: (value) => value ?? t.dash },
  {
    title: t.lineColumns.packages,
    dataIndex: 'packages',
    width: 90,
    align: 'right',
    render: (value) => value,
  },
  {
    title: t.lineColumns.weight,
    dataIndex: 'weightGrams',
    width: 100,
    align: 'right',
    render: (_, row) => tonnes(row.weightGrams),
  },
  {
    title: t.lineColumns.lineKind,
    dataIndex: 'lineKind',
    width: 80,
    render: (_, row) => (
      <Tag color={row.lineKind === 'fact' ? 'default' : 'warning'}>{statementLineKindLabels[row.lineKind]}</Tag>
    ),
  },
  { title: t.lineColumns.reason, dataIndex: 'reason', width: 160, render: (value) => value ?? t.dash },
];

export const changeColumns: TableProps<StatementChange>['columns'] = [
  {
    title: t.changeColumns.kind,
    dataIndex: 'changeKind',
    width: 90,
    render: (value: StatementChange['changeKind']) => t.changeKind[value],
  },
  {
    title: t.changeColumns.direction,
    dataIndex: 'direction',
    width: 80,
    render: (_, row) => statementDirectionLabels[row.direction],
  },
  { title: t.changeColumns.documentNo, dataIndex: 'documentNo', width: 160 },
  { title: t.changeColumns.tripNo, dataIndex: 'tripNo', width: 70, align: 'right', render: (value) => value ?? t.dash },
  { title: t.changeColumns.sourceNo, dataIndex: 'sourceNo', width: 150 },
  { title: t.changeColumns.businessDate, dataIndex: 'businessDate', width: 110 },
  {
    title: t.changeColumns.before,
    width: 150,
    render: (_, row) => t.quantity(row.packagesBefore, row.weightGramsBefore),
  },
  {
    title: t.changeColumns.after,
    width: 150,
    render: (_, row) => t.quantity(row.packagesAfter, row.weightGramsAfter),
  },
  {
    title: t.changeColumns.delta,
    width: 150,
    render: (_, row) => t.signedQuantity(row.packagesDelta, row.weightGramsDelta),
  },
  { title: t.changeColumns.reason, dataIndex: 'reason', width: 200 },
];
