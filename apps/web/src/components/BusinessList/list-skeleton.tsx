import { Skeleton } from 'antd';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import type { Key } from 'react';
import { COLUMN_WIDTH } from './column-settings';
import { columnKey } from './column-config';
import type { ListColumnPreferences } from './use-list-columns';
import { listFeedback } from './list-feedback';
import '../loading/style.css';

const SKELETON_ROWS = 6;

function cellBar(width: string) {
  return <Skeleton.Input active block size="small" style={{ width, minWidth: 0, height: 12 }} />;
}

function rows<Row>(count: number): Row[] {
  return Array.from({ length: count }, (_, index) => ({ id: `__skeleton-${index}` }) as unknown as Row);
}

/**
 * First-load list placeholder: real header labels, real column widths, six rows.
 * It reuses ProTable so the card, header and row heights match the loaded table (no layout jump).
 */
export function ListSkeleton<Row extends { id: Key }>({ columns }: { columns: ListColumnPreferences<Row> }) {
  const shown = columns.configured
    .filter((column) => !column.hideInTable && columns.value[columnKey(column)]?.show !== false)
    .sort(
      (left, right) => (columns.value[columnKey(left)]?.order ?? 0) - (columns.value[columnKey(right)]?.order ?? 0),
    );
  const tableColumns: ProColumns<Row>[] = [
    {
      key: '__selection',
      width: COLUMN_WIDTH.selection,
      title: cellBar('16px'),
      render: () => cellBar('16px'),
    },
    ...shown.map((column) => ({
      key: columnKey(column),
      title: column.title,
      width: column.width,
      align: column.align,
      render: () => cellBar('70%'),
    })),
  ];
  const width =
    shown.reduce((total, column) => total + Number(column.width ?? COLUMN_WIDTH.fallback), 0) + COLUMN_WIDTH.selection;
  return (
    <div
      className="business-list-results"
      data-testid="list-skeleton"
      role="status"
      aria-busy="true"
      aria-label={listFeedback.loading}
    >
      <span className="wms-loading-visually-hidden">{listFeedback.loading}</span>
      <ProTable<Row>
        rowKey="id"
        search={false}
        options={false}
        tableLayout="fixed"
        size="middle"
        loading={false}
        dataSource={rows<Row>(SKELETON_ROWS)}
        columns={tableColumns}
        headerTitle={<Skeleton.Input active size="small" style={{ width: 180, minWidth: 0, height: 16 }} />}
        toolBarRender={() => [
          <Skeleton.Input active key="refresh" size="small" style={{ width: 24, minWidth: 0, height: 24 }} />,
          <Skeleton.Input active key="export" size="small" style={{ width: 88, minWidth: 0, height: 24 }} />,
          <Skeleton.Input active key="settings" size="small" style={{ width: 24, minWidth: 0, height: 24 }} />,
        ]}
        pagination={false}
        scroll={{ x: width }}
        locale={{ emptyText: ' ' }}
      />
    </div>
  );
}
