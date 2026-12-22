import { useState, type ReactNode } from 'react';
import { Alert, Button, Drawer, Space, Typography, Upload, theme } from 'antd';
import { DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import type { MasterImportConfirm, MasterImportKind, MasterImportPreview } from '@wms/contracts';
import { useLockedConfirm } from '../../../components/form-protection/use-locked-confirm';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { RequestError } from '../../../components/RequestError';
import { spacing } from '../../../theme/design-tokens';
import { importCopy as copy, IMPORT_UI } from './copy';
import { importNeedsRestart } from './error-message';
import { downloadImportErrors } from './error-row-csv';
import { importImpactText } from './columns';
import { ImportRowsTable } from './rows-table';
import { useMasterImportConfirm, useMasterImportPreview, useMasterImportTemplate } from './use-master-import';
import { useRestoreFocus } from '../use-restore-focus';

function stageSummary(kind: MasterImportKind, preview: MasterImportPreview): string {
  if (kind === 'products') return copy.previewProducts(preview.productsToCreate);
  if (kind === 'batches') {
    if (preview.productsToReuse === 0)
      return copy.previewBatchesNoReuse(preview.batchesToCreate, preview.productsToCreate);
    return copy.previewBatches(preview.batchesToCreate, preview.productsToCreate, preview.productsToReuse);
  }
  return copy.previewCatalog(kind, preview.valid);
}

function FailureAlert({
  error,
  description,
  action,
}: {
  error: unknown;
  description?: ReactNode;
  action?: ReactNode;
}) {
  // R1/F25·F26：标题/原因/结果三分与全站一致；行级错误仍在预览表格中逐行展示。
  return <RequestError error={error} description={description} action={action} />;
}

/**
 * P2-6 导入抽屉（商品/批次共用）：①选择文件与下载模板 → ②预览逐行结论与错误行 →
 * ③二次确认后落库并显示结果。只建商品/批次，不建单据、不动库存；不新增路由与侧栏。
 */
export function ImportDrawer({ kind, onClose }: { kind: MasterImportKind; onClose: () => void }) {
  useRestoreFocus();
  const { token } = theme.useToken();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<MasterImportPreview | null>(null);
  const [result, setResult] = useState<MasterImportConfirm | null>(null);
  const template = useMasterImportTemplate(kind);
  const previewer = useMasterImportPreview(kind);
  const confirmer = useMasterImportConfirm(kind);
  const lock = useSubmitLock();
  const modal = useLockedConfirm();

  const choose = (next: File | null) => {
    setFile(next);
    setPreview(null);
    setResult(null);
    previewer.reset();
    confirmer.reset();
  };
  const runPreview = () =>
    lock.run(async () => {
      if (!file) return;
      setResult(null);
      confirmer.reset();
      try {
        setPreview(await previewer.mutateAsync({ file }));
      } catch {
        setPreview(null);
      }
    });
  const askConfirm = () => {
    if (!preview) return;
    const summary = stageSummary(kind, preview);
    const impact = importImpactText(preview.valid, preview.errors, preview.skipped);
    modal.confirm({
      title: copy.confirmTitle,
      content: (
        <div style={{ display: 'grid', gap: spacing[8] }}>
          <span>{impact}。</span>
          <span>{copy.confirmContent(summary)}</span>
          <span style={{ color: token.colorTextSecondary }}>{copy.confirmHint}</span>
        </div>
      ),
      okText: copy.confirm,
      cancelText: copy.preview,
      onOk: () =>
        lock.run(async () => {
          try {
            setResult(await confirmer.mutateAsync({ jobId: preview.jobId }));
          } catch {
            /* 失败原因在抽屉里展示，保留预览便于重新预览或改文件。 */
          }
        }),
    });
  };
  const footer = result ? (
    <Button type="primary" onClick={onClose}>
      {copy.done}
    </Button>
  ) : (
    <Space>
      <Button onClick={onClose} disabled={lock.busy}>
        {copy.close}
      </Button>
      {preview ? (
        <Button
          type="primary"
          onClick={askConfirm}
          loading={lock.busy}
          disabled={lock.busy || preview.valid === 0}
        >
          {copy.confirm}
        </Button>
      ) : (
        <Button type="primary" onClick={() => void runPreview()} loading={lock.busy} disabled={!file || lock.busy}>
          {lock.busy ? copy.previewing : copy.preview}
        </Button>
      )}
    </Space>
  );
  return (
    <Drawer
      title={copy.title(kind)}
      open
      width={IMPORT_UI.drawerWidth}
      onClose={onClose}
      destroyOnHidden
      footer={<div style={{ display: 'flex', justifyContent: 'flex-end' }}>{footer}</div>}
    >
      <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {copy.hint}
        </Typography.Paragraph>
        {!result && !preview && (
          <>
            <Space wrap size={spacing[8]}>
              <Button
                icon={<DownloadOutlined />}
                loading={template.isPending}
                disabled={lock.busy}
                onClick={() => template.mutate()}
              >
                {template.isPending ? copy.templateLoading : copy.template}
              </Button>
              <Typography.Text type="secondary">{copy.templateHint}</Typography.Text>
            </Space>
            {template.error && <FailureAlert error={template.error} description={copy.templateFailed} />}
            <Upload.Dragger
              accept=".xlsx,.csv"
              maxCount={1}
              showUploadList={false}
              disabled={lock.busy}
              beforeUpload={(next) => {
                choose(next);
                return false;
              }}
            >
              <p className="ant-upload-drag-icon">
                <InboxOutlined />
              </p>
              <p className="ant-upload-text">{copy.pick}</p>
              <p className="ant-upload-hint">{copy.pickHint}</p>
            </Upload.Dragger>
            {file && (
              <Space size={spacing[8]}>
                <Typography.Text type="secondary">{copy.selected}</Typography.Text>
                <Typography.Text strong>{file.name}</Typography.Text>
                <Button type="link" onClick={() => choose(null)} disabled={lock.busy}>
                  {copy.reselect}
                </Button>
              </Space>
            )}
          </>
        )}
        {(preview || result) && file && (
          <Space size={spacing[8]} wrap>
            <Typography.Text type="secondary">{copy.selected}</Typography.Text>
            <Typography.Text strong>{file.name}</Typography.Text>
            {!result && (
              <Button type="link" onClick={() => choose(null)} disabled={lock.busy}>
                {copy.reselect}
              </Button>
            )}
          </Space>
        )}
        {previewer.error && <FailureAlert error={previewer.error} description={copy.previewFailed} />}
        {confirmer.error && (
          <FailureAlert
            error={confirmer.error}
            description={importNeedsRestart(confirmer.error) ? copy.reuploadHint : copy.confirmFailed}
            action={
              importNeedsRestart(confirmer.error) ? (
                <Button onClick={() => void runPreview()} disabled={lock.busy || !file}>
                  {copy.reupload}
                </Button>
              ) : undefined
            }
          />
        )}
        {preview && !result && (
          <>
            <Alert
              type={preview.errors ? 'warning' : 'success'}
              showIcon
              title={copy.summary(preview.total, preview.valid, preview.errors, preview.skipped)}
              description={
                <span style={{ display: 'grid', gap: spacing[4] }}>
                  <span>{importImpactText(preview.valid, preview.errors, preview.skipped)}</span>
                  <span>
                    {stageSummary(kind, preview)}
                    {!preview.valid && ` ${copy.noValid}`}
                    {preview.valid > 0 && !preview.errors && ` ${copy.noErrors}`}
                  </span>
                </span>
              }
              action={
                preview.errors ? (
                  <Button onClick={() => downloadImportErrors(kind, preview.rows)}>{copy.downloadErrors}</Button>
                ) : undefined
              }
            />
            <ImportRowsTable kind={kind} rows={preview.rows} />
          </>
        )}
        {result && (
          <>
            <Alert
              type={result.failed ? 'warning' : 'success'}
              showIcon
              title={copy.confirmedSummary(result.created, result.failed, result.skipped)}
              description={
                kind === 'batches' ? copy.confirmedBatches(result.batchesCreated, result.productsCreated) : undefined
              }
            />
            <ImportRowsTable kind={kind} rows={result.rows} />
          </>
        )}
      </div>
    </Drawer>
  );
}
