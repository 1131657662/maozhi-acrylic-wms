import { Table, Tag, Typography } from 'antd';
import type { MasterImportConfirmRow, MasterImportKind, MasterImportPreviewRow } from '@wms/contracts';
import { importCopy as copy, IMPORT_UI } from './copy';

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

/** 预览/确认共用结果表：行号、结论、货主/品名/规格/批号、原因或提示。 */
export function ImportRowsTable({ kind, rows }: { kind: MasterImportKind; rows: readonly ImportRow[] }) {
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
      scroll={{ y: IMPORT_UI.tableScrollY }}
      columns={[
        { title: copy.columns.row, dataIndex: 'row', width: 72 },
        { title: copy.columns.status, dataIndex: 'status', width: 88, render: (_, row) => statusTag(row.status) },
        ...(kind === 'batches'
          ? [
              {
                title: copy.columns.productAction,
                dataIndex: 'productAction',
                width: 116,
                render: (_: unknown, row: ImportRow) =>
                  row.productAction ? copy.productAction[row.productAction] : IMPORT_UI.reasonMissing,
              },
            ]
          : []),
        ...(kind === 'vehicles'
          ? [{ title: '车牌', dataIndex: 'plate', width: 150, render: (value?: string) => value || '—' }]
          : [
              ...(kind === 'products' || kind === 'batches'
                ? [{ title: copy.columns.owner, dataIndex: 'owner', width: 128, render: (value?: string) => value || '—' }]
                : []),
              { title: copy.columns.name, dataIndex: 'name', width: 160, render: (value?: string) => value || '—' },
              { title: copy.columns.code, dataIndex: 'code', width: 120, render: (value?: string) => value || '—' },
              ...(kind === 'products' || kind === 'batches'
                ? [
                    {
                      title: copy.columns.model,
                      dataIndex: 'model',
                      width: 132,
                      render: (value?: string) => value || '—',
                    },
                    {
                      title: copy.columns.batchNo,
                      dataIndex: 'batchNo',
                      width: 112,
                      render: (value?: string) => value || '—',
                    },
                  ]
                : []),
            ]),
        { title: copy.columns.reason, key: 'reason', render: (_, row) => reason(row) },
      ]}
    />
  );
}
