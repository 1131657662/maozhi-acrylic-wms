import { Table, Tag, Typography } from 'antd';
import type { MasterImportConfirmRow, MasterImportKind, MasterImportPreviewRow } from '@wms/contracts';
import { importCopy as copy, IMPORT_UI } from './copy';
import { importPreviewColumns } from './columns';

export type ImportRow = MasterImportPreviewRow | MasterImportConfirmRow;

const STATUS_TONE: Record<ImportRow['status'], 'processing' | 'success' | 'default' | 'error'> = {
  ready: 'processing',
  skip: 'default',
  created: 'success',
  skipped: 'default',
  error: 'error',
};

function statusTag(status: ImportRow['status']) {
  return <Tag color={STATUS_TONE[status] === 'default' ? undefined : STATUS_TONE[status]}>{copy.status[status]}</Tag>;
}
function reason(row: ImportRow) {
  if (row.message) return <Typography.Text type="danger">{row.message}</Typography.Text>;
  if (row.warning) return <Typography.Text type="warning">{row.warning}</Typography.Text>;
  return IMPORT_UI.reasonMissing;
}

/**
 * P23-15：预览/确认共用结果表，按导入类型使用列定义（行号/结论/原因优先，原因列最小宽 240，表内横滚）。
 * 货主/客户/仓库不套用编码列；商品不显示批号；分类保留编码列；车辆显示车牌。
 */
export function ImportRowsTable({ kind, rows }: { kind: MasterImportKind; rows: readonly ImportRow[] }) {
  const valueColumn = (key: string) => ({
    title: '',
    dataIndex: key,
    render: (value?: string) => value || '—',
  });
  return (
    <Table<ImportRow>
      size="small"
      rowKey="row"
      dataSource={rows as ImportRow[]}
      pagination={{
        pageSize: IMPORT_UI.pageSize,
        pageSizeOptions: [...IMPORT_UI.pageSizes],
        showSizeChanger: true,
        showTotal: (total) => `共 ${total} 行`,
      }}
      scroll={{ x: 'max-content', y: IMPORT_UI.tableScrollY }}
      columns={importPreviewColumns(kind).map((column) => {
        if (column.key === 'row')
          return { title: column.title, dataIndex: 'row', width: column.width };
        if (column.key === 'status')
          return {
            title: column.title,
            dataIndex: 'status',
            width: column.width,
            render: (_: unknown, row: ImportRow) => statusTag(row.status),
          };
        if (column.key === 'reason')
          return {
            title: column.title,
            key: 'reason',
            width: column.width,
            render: (_: unknown, row: ImportRow) => reason(row),
          };
        if (column.key === 'productAction')
          return {
            title: column.title,
            dataIndex: 'productAction',
            width: column.width,
            render: (_: unknown, row: ImportRow) =>
              row.productAction ? copy.productAction[row.productAction] : IMPORT_UI.reasonMissing,
          };
        return { ...valueColumn(column.key), title: column.title, width: column.width };
      })}
    />
  );
}
