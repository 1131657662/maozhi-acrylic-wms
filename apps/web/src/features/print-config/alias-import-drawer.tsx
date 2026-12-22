import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Drawer, Space, Table, Tag, Typography } from 'antd';
import type { PrintAliasImportPreview, PrintAliasObjectType } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { printCopy } from '../print/copy';
import { printErrorText } from '../print/errors';
import {
  commitPrintAliasImport,
  downloadAliasTemplate,
  previewPrintAliasImport,
  triggerBlobDownload,
} from '../print/api';
import { buildAliasErrorCsv, parseAliasImportXlsx, type AliasImportSheetRow } from '../print/xlsx';

const copy = printCopy.aliases.import;
const OBJECT_LABELS: Record<PrintAliasObjectType, string> = printCopy.aliases.types;

const actionColor: Record<string, string> = {
  create: 'success',
  update: 'processing',
  noop: 'default',
  error: 'error',
};

type PreviewRow = PrintAliasImportPreview['rows'][number];

export function AliasImportDrawer({
  open,
  ownerCode,
  ownerName,
  objectType,
  onClose,
  onSaved,
}: {
  open: boolean;
  ownerCode: string;
  ownerName: string;
  objectType: PrintAliasObjectType;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<AliasImportSheetRow[] | null>(null);
  const [preview, setPreview] = useState<PrintAliasImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);

  useEffect(() => {
    if (open) return;
    setFileName(null);
    setRows(null);
    setPreview(null);
    setError(null);
    setParsing(false);
    setPreviewing(false);
    setCommitting(false);
  }, [open]);

  async function chooseFile(file: File | null) {
    setPreview(null);
    setRows(null);
    setError(null);
    setFileName(file?.name ?? null);
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) {
      setError(copy.parseFailed);
      return;
    }
    setParsing(true);
    try {
      const parsed = await parseAliasImportXlsx(await file.arrayBuffer());
      setRows(parsed);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.parseFailed);
    } finally {
      setParsing(false);
    }
  }

  async function runPreview() {
    if (!rows?.length) {
      setError(copy.selectFileFirst);
      return;
    }
    setPreviewing(true);
    setError(null);
    try {
      const result = await previewPrintAliasImport({ ownerCode, objectType, rows });
      setPreview(result);
    } catch (caught) {
      setPreview(null);
      setError(printErrorText(caught));
    } finally {
      setPreviewing(false);
    }
  }

  async function commit() {
    if (!preview?.valid) return;
    setCommitting(true);
    setError(null);
    try {
      const result = await commitPrintAliasImport({
        previewToken: preview.previewToken,
        fingerprint: preview.fingerprint,
      });
      message.success(copy.done(result.applied, result.created, result.updated, result.unchanged));
      setPreview(null);
      setRows(null);
      setFileName(null);
      onSaved();
      onClose();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'PRINT_ALIAS_PREVIEW_EXPIRED') {
        setPreview(null);
        setError(copy.previewExpired);
      } else {
        setError(printErrorText(caught));
      }
    } finally {
      setCommitting(false);
    }
  }

  function downloadErrors() {
    if (!preview) return;
    const blob = new Blob([buildAliasErrorCsv(preview)], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, copy.errorListName);
  }

  async function downloadTemplate() {
    try {
      await downloadAliasTemplate();
    } catch (caught) {
      message.error(`${copy.templateDownloadFailed}：${printErrorText(caught)}`);
    }
  }

  const columns = [
    { title: copy.rowNo, dataIndex: 'rowNo', width: 60 },
    {
      title: copy.objectName,
      key: 'objectName',
      width: 150,
      render: (_: unknown, row: PreviewRow) => row.objectName ?? '—',
    },
    { title: copy.alias, dataIndex: 'alias', width: 150 },
    {
      title: copy.enabled,
      key: 'enabled',
      width: 80,
      render: (_: unknown, row: PreviewRow) => (row.enabled ? '是' : '否'),
    },
    {
      title: copy.action,
      key: 'action',
      width: 80,
      render: (_: unknown, row: PreviewRow) => (
        <Tag color={actionColor[row.action]}>{copy.actions[row.action]}</Tag>
      ),
    },
    {
      title: copy.issues,
      key: 'issues',
      width: 200,
      render: (_: unknown, row: PreviewRow) => row.issues.join('；') || '—',
    },
  ];

  return (
    <Drawer
      title={copy.title}
      open={open}
      onClose={onClose}
      size={680}
      destroyOnHidden
      data-testid="print-alias-import-drawer"
      footer={
        <div className="wms-print-drawer-footer">
          <Button onClick={onClose}>{copy.cancel}</Button>
          <Button loading={previewing} disabled={!rows?.length || parsing} onClick={() => void runPreview()}>
            {previewing ? copy.previewing : copy.preview}
          </Button>
          <Button
            type="primary"
            loading={committing}
            disabled={!preview?.valid}
            onClick={() => void commit()}
          >
            {committing ? copy.confirming : copy.confirm}
          </Button>
        </div>
      }
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <Typography.Paragraph type="secondary" className="wms-print-note">
          {copy.intro}
        </Typography.Paragraph>
        <div className="wms-print-import-owner">
          <span>
            {printCopy.aliases.owner}：{ownerName}
          </span>
          <span>
            {printCopy.aliases.typeLabel}：{OBJECT_LABELS[objectType]}
          </span>
        </div>
        {error && <Alert type="error" showIcon title={error} />}
        <Space wrap size={8}>
          <Button onClick={() => void downloadTemplate()}>{printCopy.aliases.downloadTemplate}</Button>
          <Button onClick={() => inputRef.current?.click()}>{copy.chooseFile}</Button>
          <Typography.Text type="secondary">{fileName ?? copy.noFile}</Typography.Text>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx"
            aria-label={copy.fileLabel}
            data-testid="print-alias-file-input"
            style={{ display: 'none' }}
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = '';
              void chooseFile(file);
            }}
          />
        </Space>
        {parsing && <Typography.Text type="secondary">{copy.parsing}</Typography.Text>}
        {rows && !preview && (
          <Typography.Text type="secondary">
            {copy.previewRows(rows.length, rows.length)}
          </Typography.Text>
        )}
        {preview && (
          <>
            <Alert
              type={preview.valid ? 'success' : 'warning'}
              showIcon
              title={preview.valid ? copy.valid : copy.invalid}
              description={
                preview.issues.length ? (
                  <span>{preview.issues.join('；')}</span>
                ) : undefined
              }
              action={
                !preview.valid ? (
                  <Button size="small" onClick={downloadErrors}>
                    {copy.downloadErrors}
                  </Button>
                ) : undefined
              }
            />
            <Table<PreviewRow>
              rowKey="rowNo"
              size="small"
              pagination={false}
              dataSource={preview.rows}
              columns={columns}
              scroll={{ x: 720 }}
              data-testid="print-alias-import-preview"
            />
          </>
        )}
      </Space>
    </Drawer>
  );
}
