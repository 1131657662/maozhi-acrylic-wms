import { useState } from 'react';
import { Alert, Button, Drawer, Space, Table, Tag, Typography, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import type { ProductImportResult } from '@wms/contracts';
import { useImportProducts } from './use-import-products';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { RequestError } from '../../components/RequestError';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';

/** 商品导入（P2-1）：整表上传后逐行显示结果与中文原因，错误行不阻塞其他行。 */
export function ProductImportDrawer({ onClose }: { onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ProductImportResult | null>(null);
  const upload = useImportProducts();
  const lock = useSubmitLock();
  const run = () =>
    lock.run(async () => {
      if (!file) return;
      try {
        setResult(await upload.mutateAsync({ file }));
      } catch {
        /* RequestError shows the failure below. */
      }
    });
  return (
    <Drawer
      title={t.importTitle}
      open
      width={MASTER_DRAWER_SIZE}
      onClose={onClose}
      destroyOnHidden
      extra={
        <Space>
          <Button onClick={onClose}>{t.importClose}</Button>
          <Button type="primary" loading={lock.busy} disabled={!file} onClick={() => void run()}>
            {result ? t.importRetry : t.importSubmit}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t.importHint}
        </Typography.Paragraph>
        <Upload.Dragger
          accept=".xlsx,.csv"
          maxCount={1}
          beforeUpload={(next) => {
            setFile(next);
            setResult(null);
            return false;
          }}
          onRemove={() => {
            setFile(null);
            setResult(null);
          }}
          fileList={file ? [{ uid: file.name, name: file.name }] : []}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">{t.importPick}</p>
        </Upload.Dragger>
        {upload.error && <RequestError error={upload.error} />}
        {result && (
          <>
            <Alert
              type={result.failed ? 'warning' : 'success'}
              showIcon
              message={result.total ? t.importSummary(result.created, result.failed) : t.importEmpty}
            />
            {result.rows.length > 0 && (
              <Table
                size="small"
                rowKey="row"
                pagination={false}
                scroll={{ y: 320 }}
                dataSource={result.rows}
                columns={[
                  { title: t.importRow, dataIndex: 'row', width: 70 },
                  {
                    title: t.importResult,
                    dataIndex: 'status',
                    width: 90,
                    render: (status: 'created' | 'failed') =>
                      status === 'created' ? (
                        <Tag color="success">{t.importCreated}</Tag>
                      ) : (
                        <Tag color="error">{t.importFailed}</Tag>
                      ),
                  },
                  { title: t.productName, dataIndex: 'name', width: 140, render: (value?: string) => value ?? '—' },
                  { title: t.spec, dataIndex: 'model', width: 140, render: (value?: string) => value ?? '—' },
                  { title: t.importMessage, dataIndex: 'message', render: (value?: string) => value ?? '—' },
                ]}
              />
            )}
          </>
        )}
      </Space>
    </Drawer>
  );
}
