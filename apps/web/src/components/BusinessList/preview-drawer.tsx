import type { ReactNode } from 'react';
import { Alert, Button, Descriptions, Drawer, Space, Spin, Table } from 'antd';
import { listFeedback } from './list-feedback';

export interface PreviewFact {
  label: string;
  value: ReactNode;
}

export interface PreviewLineColumn {
  key: string;
  title: string;
  width?: number;
  align?: 'left' | 'right';
}

interface Props {
  open: boolean;
  onClose: () => void;
  onClosed?: () => void;
  testId: string;
  title: ReactNode;
  status?: ReactNode;
  loading: boolean;
  error?: Error | null;
  onRetry: () => void;
  facts: PreviewFact[];
  lineTitle: string;
  lineColumns: PreviewLineColumn[];
  lineRows: Record<string, ReactNode>[];
  memo?: ReactNode;
  footer: ReactNode;
}

/**
 * P8-L：双击/ Space 的只读快速预览。内容来自现有详情 GET，不写库存、不确认、不发货；
 * 底部只做导航，且必须使用 `ListDetailLink` 以保留 `listReturn`。
 */
export function ListPreviewDrawer({
  open,
  onClose,
  onClosed,
  testId,
  title,
  status,
  loading,
  error,
  onRetry,
  facts,
  lineTitle,
  lineColumns,
  lineRows,
  memo,
  footer,
}: Props) {
  return (
    <Drawer
      title={
        <span className="business-preview-title">
          <span>{title}</span>
          {status}
        </span>
      }
      open={open}
      onClose={onClose}
      size={720}
      styles={{ wrapper: { maxWidth: '92vw' } }}
      destroyOnHidden
      afterOpenChange={(next) => {
        if (!next) onClosed?.();
      }}
      footer={
        <Space className="business-preview-footer" size="small" wrap>
          {footer}
        </Space>
      }
    >
      <div data-testid={testId} aria-busy={loading}>
        {loading ? (
          <Spin description={listFeedback.previewLoading} />
        ) : error ? (
          <Alert
            type="error"
            showIcon
            title={listFeedback.previewFailed}
            description={error.message}
            action={<Button onClick={onRetry}>{listFeedback.retry}</Button>}
          />
        ) : (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions
              size="small"
              column={{ xs: 1, sm: 2, md: 2 }}
              items={facts.map((fact) => ({ key: fact.label, label: fact.label, children: fact.value || '—' }))}
            />
            <section>
              <h3 className="business-preview-section-title">{lineTitle}</h3>
              <Table
                size="small"
                rowKey="key"
                pagination={false}
                dataSource={lineRows.map((cells, index) => ({ ...cells, key: String(cells.key ?? index) }))}
                columns={lineColumns.map((column) => ({
                  title: column.title,
                  dataIndex: column.key,
                  key: column.key,
                  width: column.width,
                  align: column.align,
                  ellipsis: true,
                }))}
                scroll={{ x: 'max-content' }}
              />
            </section>
            {memo && (
              <section>
                <h3 className="business-preview-section-title">{listFeedback.previewMemo}</h3>
                <div className="business-preview-memo">{memo}</div>
              </section>
            )}
          </Space>
        )}
      </div>
    </Drawer>
  );
}
