import { businessCopy } from '../../business-copy';
import { RequestError } from '../../components/RequestError';
import { useState } from 'react';
import { Alert, Button, Space, Typography, Upload } from 'antd';
import { ProForm, ProFormSelect } from '@ant-design/pro-components';
import type { CatalogUploadResult, OwnerCatalogConfig } from '@wms/contracts';
import { useUpload } from './use-upload';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { UploadErrors } from './upload-errors';
import { candidateCopy } from './candidate-copy';
import { useIsAdmin } from '../auth/role-gate';

export function CatalogUpload({
  ownerCode,
  catalogConfig,
  capabilityVersionNo,
  onCandidate,
  hasCandidate,
  disabled = false,
  disabledReason,
}: {
  ownerCode: string;
  catalogConfig?: OwnerCatalogConfig;
  capabilityVersionNo?: number | null;
  onCandidate: (result: CatalogUploadResult) => void;
  hasCandidate: boolean;
  disabled?: boolean;
  disabledReason?: string | null;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [encoding, setEncoding] = useState('gb18030');
  const { mutateAsync: upload, data: result, error, reset } = useUpload();
  const lock = useSubmitLock();
  const run = (rebuildOfVersionId?: number) =>
    lock.run(async () => {
      if (disabled) return;
      if (file) return upload({ ownerCode, file, encoding, rebuildOfVersionId }, { onSuccess: onCandidate });
    });
  return (
    <ProForm submitter={false} layout="vertical" initialValues={{ encoding: 'gb18030' }}>
      {disabled && (
        <Alert
          type="warning"
          showIcon
          title={disabledReason ?? '当前不能上传候选目录'}
          style={{ marginBottom: 16 }}
        />
      )}
      {catalogConfig && (
        <Alert
          type="info"
          showIcon
          title={`按${capabilityVersionNo ? `作业设置 v${capabilityVersionNo}` : '系统默认'}解析`}
          description={`规格列 ${catalogConfig.columns.spec} · 条码列 ${catalogConfig.columns.barcode} · 重量列 ${catalogConfig.columns.weight} · 单位 ${catalogConfig.weightUnit} · 完整码精确匹配${catalogConfig.columns.productCode ? ` · 商品编码列 ${catalogConfig.columns.productCode}` : ' · 不做商品归属'}`}
          style={{ marginBottom: 16 }}
        />
      )}
      <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
        商品归属只按该货主配置的商品编码列匹配；未配置商品编码列或未匹配时为未映射（仅参考重量/预填）；不按条码前缀推断商品编码。
      </Typography.Text>
      <SnapshotFields
        file={file}
        encoding={encoding}
        pending={lock.busy || disabled}
        onFile={(value) => {
          setFile(value);
          reset();
        }}
        onEncoding={(value) => {
          setEncoding(value);
          reset();
        }}
      />
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        {error && <RequestError type="error" showIcon error={error} description={businessCopy.catalogUpload1} />}
        <UploadErrors error={error} />
        {result?.duplicate && (
          <DuplicateNotice result={result} pending={lock.busy} disabled={disabled} onRebuild={run} />
        )}
        <Button
          type={hasCandidate ? 'default' : 'primary'}
          loading={lock.busy}
          disabled={!file || lock.busy || disabled}
          onClick={() => {
            void run().catch(() => undefined);
          }}
        >
          {lock.text(businessCopy.catalogUpload3)}
        </Button>
      </Space>
    </ProForm>
  );
}

interface SnapshotFieldsProps {
  file: File | null;
  encoding: string;
  pending: boolean;
  onFile: (file: File | null) => void;
  onEncoding: (encoding: string) => void;
}
function SnapshotFields({ file, encoding, pending, onFile, onEncoding }: SnapshotFieldsProps) {
  return (
    <>
      <ProForm.Item label="全量条码文件（txt）" htmlFor="catalog-snapshot" required extra={businessCopy.catalogUpload4}>
        <Upload
          id="catalog-snapshot"
          accept=".txt"
          maxCount={1}
          disabled={pending}
          beforeUpload={() => false}
          onChange={({ fileList }) => onFile(fileList[0]?.originFileObj ?? null)}
          fileList={file ? [{ uid: 'selected', name: file.name, status: 'done' }] : []}
        >
          <Button disabled={pending}>选择全量文件</Button>
        </Upload>
      </ProForm.Item>
      <ProFormSelect
        name="encoding"
        label="文件编码"
        width="sm"
        fieldProps={{ value: encoding, onChange: (value) => onEncoding(String(value)), disabled: pending }}
        options={[
          { label: 'UTF-8', value: 'utf-8' },
          { label: 'GB18030', value: 'gb18030' },
        ]}
      />
    </>
  );
}

function DuplicateNotice({
  result,
  pending,
  disabled,
  onRebuild,
}: {
  result: CatalogUploadResult;
  pending: boolean;
  disabled: boolean;
  onRebuild: (id?: number) => Promise<unknown>;
}) {
  const modal = useLockedConfirm();
  const admin = useIsAdmin();
  const rebuild = () =>
    modal.confirm({
      title: '确认重建相同内容的版本？',
      content: `内容与 ${duplicateLabel(result)} 相同。重建会保留一条新的版本历史，仍需另行发布。`,
      okText: '确认重建版本',
      cancelText: '不重建',
      onOk: () => onRebuild(result.matchedVersionId ?? undefined),
    });
  return (
    <Alert
      type="info"
      showIcon
      title={
        result.version?.status === 'abandoned'
          ? candidateCopy.duplicateAbandoned(duplicateLabel(result))
          : candidateCopy.duplicate(duplicateLabel(result))
      }
      description={
        admin
          ? '未创建新版本，当前目录未变。只有确需保留新版本历史时才重建。'
          : '未创建新版本，当前目录未变。重建候选仅管理员可操作。'
      }
      action={
        admin ? (
          <Button onClick={rebuild} disabled={pending || disabled}>
            仍需重建
          </Button>
        ) : undefined
      }
    />
  );
}

function duplicateLabel(result: CatalogUploadResult): string {
  return result.ownerVersionNo ? `v${result.ownerVersionNo}` : '该历史版本';
}
