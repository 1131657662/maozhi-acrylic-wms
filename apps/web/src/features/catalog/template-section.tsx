import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Space, Table, Typography, Upload } from 'antd';
import { CloudUploadOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import {
  listTime,
  type CatalogTemplate,
  type CatalogTemplateValidation,
  type CatalogUploadResult,
} from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { ApiError } from '../../api/client';
import { Card, EmptyState, SectionTitle, StatusTag, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { catalogTemplateCopy as copy } from './manage-copy';
import { catalogP24Keys, catalogP24Paths, applyTemplate, createTemplate, validateTemplate } from './p24-api';
import { useCatalogP24Command } from './p24-command';
import { downloadCatalogFile, templateDownloadName, templateErrorDownloadNames } from './p24-download';
import { catalogQueryCopy } from './query-copy';
import { catalogProductDisplayText } from './product-display';
import { CandidateRebuild } from './candidate-rebuild';
import { useIsAdmin } from '../auth/role-gate';

export function CatalogTemplateSection({
  ownerCode,
  ownerName,
  versionId,
  template,
  onTemplate,
  onRebuilt,
}: {
  ownerCode: string;
  ownerName?: string;
  versionId: number | null;
  template: CatalogTemplate | null;
  onTemplate: (template: CatalogTemplate | null) => void;
  onRebuilt?: (result: CatalogUploadResult) => void;
}) {
  const { message } = App.useApp();
  const modal = useLockedConfirm();
  const admin = useIsAdmin();
  const [file, setFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<CatalogTemplateValidation | null>(null);
  const [applied, setApplied] = useState<{ groups: number; barcodes: number; errors: number } | null>(null);
  const [errorFile, setErrorFile] = useState<'xlsx' | 'csv' | null>(null);
  const candidate = useQuery({
    ...catalogP24Keys.candidate(versionId ?? 0),
    enabled: Boolean(versionId),
  });
  const validate = useCatalogP24Command(
    (
      input: {
        templateId: string;
        fileName: string;
        size: number;
        lastModified: number;
        file: File;
      },
      key: string,
    ) => validateTemplate(versionId!, input.templateId, input.file, key),
    { invalidate: true },
  );
  const apply = useCatalogP24Command(
    (input: { templateId: string; runId: string; expectedBaseRevision: number }, key: string) =>
      applyTemplate(versionId!, input.templateId, { runId: input.runId, expectedBaseRevision: input.expectedBaseRevision }, key),
    { invalidate: true },
  );

  if (!versionId) {
    return (
      <section data-testid="catalog-section-template">
        <Card title={<SectionTitle title={copy.title} />}>
          <EmptyState description={ownerCode ? copy.templateNoTemplate : copy.ownerRequired} />
        </Card>
      </section>
    );
  }

  const currentRevision = candidate.data?.candidateRevision;
  const stale = candidate.data?.workflowStage === 'stale';
  const revisionMatches = Boolean(
    validation && currentRevision !== undefined && validation.baseRevision === currentRevision,
  );
  const hardContextMatches = Boolean(
    template &&
      validation &&
      template.sourceSnapshotSha256 === validation.sourceSnapshotSha256 &&
      template.sourceKeyDefSha256 === validation.sourceKeyDefSha256 &&
      template.templateVersion === validation.templateVersion,
  );
  const canApply = Boolean(validation?.canApply && revisionMatches && hardContextMatches && !stale);
  const contextState = (same: boolean | null) =>
    same === null ? copy.templateStatePending : same ? copy.templateStateChecked : copy.templateStateChanged;
  const snapshotSame = validation && template ? template.sourceSnapshotSha256 === validation.sourceSnapshotSha256 : null;
  const keyDefSame = validation && template ? template.sourceKeyDefSha256 === validation.sourceKeyDefSha256 : null;
  const versionSame = validation && template ? template.templateVersion === validation.templateVersion : null;
  const ownerLabel = ownerName?.trim() || copy.templateOwnerFallback;

  async function runValidate() {
    if (!template || !file) return;
    setApplied(null);
    try {
      const result = await validate.mutateAsync({
        templateId: template.templateId,
        fileName: file.name,
        size: file.size,
        lastModified: file.lastModified,
        file,
      });
      setValidation(result);
    } catch {
      setValidation(null);
    }
  }
  function confirmApply() {
    if (!template || !validation || stale) return;
    const { summary } = validation;
    modal.confirm({
      title: copy.templateApplyTitle,
      content: (
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Alert type="info" showIcon title={copy.templateContextHint} />
          <div>{copy.templateApplyCounts(summary.passedGroups, summary.passedBarcodes, summary.errorGroups)}</div>
          <div>{`冲突 ${summary.conflictGroups} 组 · 错误 ${summary.errorGroups} 组 · 重复行 ${summary.duplicateRows} 行`}</div>
          <Typography.Text type="secondary">{copy.templateApplyHint}</Typography.Text>
        </Space>
      ),
      okText: copy.templateApplyConfirm,
      cancelText: copy.confirmCancel,
      onOk: async () => {
        try {
          const result = await apply.mutateAsync({
            templateId: template.templateId,
            runId: validation.runId,
            expectedBaseRevision: validation.baseRevision,
          });
          setApplied({ groups: result.appliedGroups, barcodes: result.appliedBarcodes, errors: result.errorGroups });
          void message.success(copy.savedMapping(result.appliedGroups, result.appliedBarcodes));
        } catch {
          /* 应用失败保留弹窗内错误展示（下方 RequestError）。 */
        }
      },
    });
  }
  async function downloadErrors(format: 'xlsx' | 'csv') {
    if (!versionId || !validation) return;
    setErrorFile(format);
    try {
      const path = `${catalogP24Paths.templateErrors(versionId, validation.runId)}?format=${format}`;
      await downloadCatalogFile(path, templateErrorDownloadNames[format]);
    } catch {
      /* 错误由下方 RequestError 展示 */
    } finally {
      setErrorFile(null);
    }
  }
  async function downloadTemplate(format: 'xlsx' | 'csv') {
    if (!versionId) return;
    try {
      const result = await generate.mutateAsync({ scope: 'pending', format });
      onTemplate(result.template);
      await downloadCatalogFile(result.downloadPath, templateDownloadName(result.template.templateId, format));
      void message.success(copy.templateCreated);
    } catch {
      /* RequestError 展示 */
    }
  }
  const generate = useCatalogP24Command(
    (input: { scope: 'pending'; format: 'xlsx' | 'csv' }, key: string) =>
      createTemplate(versionId!, input, key),
    { invalidate: true },
  );

  return (
    <section data-testid="catalog-section-template">
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Card
          title={<SectionTitle title={copy.title} />}
          extra={
            <Toolbar wrap>
              <Button
                icon={<DownloadOutlined />}
                loading={generate.isPending}
                onClick={() => void downloadTemplate('xlsx')}
              >
                {copy.templateXlsx}
              </Button>
              <Button
                icon={<DownloadOutlined />}
                loading={generate.isPending}
                onClick={() => void downloadTemplate('csv')}
              >
                {copy.templateCsv}
              </Button>
            </Toolbar>
          }
        >
          <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
            <Alert type="info" showIcon title={copy.templateContextHint} description={copy.hint} />
            {stale && (
              <Alert
                data-testid="catalog-stale-notice"
                type="warning"
                showIcon
                title={copy.staleNoticeTitle}
                description={copy.staleNoticeHint}
                action={
                  admin && onRebuilt ? (
                    <CandidateRebuild versionId={versionId} onCandidate={onRebuilt} />
                  ) : undefined
                }
              />
            )}
            {generate.error && <RequestError type="error" error={generate.error} />}
            {template ? (
              <Space wrap size={spacing[8]} data-testid="catalog-template-context">
                <StatusTag status={`${copy.templateContextOwner}：${ownerLabel}`} type="default" />
                <StatusTag
                  status={`${copy.templateContextVersion}：${contextState(versionSame)}`}
                  type={versionSame === false ? 'warning' : 'processing'}
                />
                <StatusTag
                  status={`${copy.templateContextSnapshot}：${contextState(snapshotSame)}`}
                  type={snapshotSame === false ? 'warning' : 'default'}
                />
                <StatusTag
                  status={`${copy.templateContextKeyDef}：${contextState(keyDefSame)}`}
                  type={keyDefSame === false ? 'warning' : 'default'}
                />
                <StatusTag status={`${copy.templateContextRevision}：${template.candidateRevision}`} type="default" />
                <Typography.Text type="secondary">{`生成于 ${listTime(template.createdAt)} · ${template.rowCount} 行`}</Typography.Text>
              </Space>
            ) : (
              <EmptyState description={copy.templateNoTemplate} />
            )}
            <Space wrap size={spacing[8]} align="start">
              <div>
                <label htmlFor="catalog-template-file">{copy.templateUpload}</label>
                <div>
                  <Upload
                    id="catalog-template-file"
                    accept=".xlsx,.csv"
                    maxCount={1}
                    fileList={file ? [{ uid: 'template-file', name: file.name, status: 'done' }] : []}
                    beforeUpload={(next) => {
                      setFile(next);
                      setValidation(null);
                      setApplied(null);
                      validate.reset();
                      return false;
                    }}
                    onRemove={() => {
                      setFile(null);
                      setValidation(null);
                      setApplied(null);
                    }}
                  >
                    <Button icon={<CloudUploadOutlined />}>{copy.templateUpload}</Button>
                  </Upload>
                </div>
                <Typography.Text type="secondary">{copy.templateUploadHint}</Typography.Text>
              </div>
              <div style={{ paddingTop: spacing[16] }}>
                <Button
                  disabled={!template || !file || validate.isPending}
                  loading={validate.isPending}
                  onClick={() => void runValidate()}
                >
                  {copy.templateValidate}
                </Button>
                {file && (
                  <Button
                    style={{ marginInlineStart: spacing[8] }}
                    icon={<ReloadOutlined />}
                    disabled={!template || validate.isPending}
                    onClick={() => void runValidate()}
                  >
                    {copy.templateRevalidate}
                  </Button>
                )}
              </div>
            </Space>
            {validate.error && (
              <RequestError
                type="error"
                error={validate.error}
                description={
                  validate.error instanceof ApiError && validate.error.status === 409
                    ? copy.templateStaleHard
                    : undefined
                }
              />
            )}
            {applied && (
              <Alert
                type="success"
                showIcon
                title={`已应用通过项：${applied.groups} 组、影响 ${applied.barcodes} 条码`}
                description={`错误 ${applied.errors} 组仍保留在错误清单；来源条码未删除。候选修订已增加，请重新预览检查后再应用补丁。`}
              />
            )}
            {validation && (
              <>
                <Space wrap size={spacing[8]} data-testid="catalog-template-summary">
                  <StatusTag status={`${copy.templateRows}：${validation.summary.totalRows} 行`} type="default" />
                  <StatusTag status={`${copy.templatePassed}：${validation.summary.passedGroups} 组 / ${validation.summary.passedBarcodes} 条码`} type="success" />
                  <StatusTag status={`${copy.templateConflict}：${validation.summary.conflictGroups} 组 / ${validation.summary.conflictBarcodes} 条码`} type="warning" />
                  <StatusTag status={`${copy.templateError}：${validation.summary.errorGroups} 组 / ${validation.summary.errorBarcodes} 条码`} type="error" />
                  {validation.summary.duplicateRows > 0 && (
                    <StatusTag status={`重复行 ${validation.summary.duplicateRows} 行（合并一次）`} type="processing" />
                  )}
                </Space>
                <Alert
                  type={revisionMatches ? 'success' : 'warning'}
                  showIcon
                  title={
                    revisionMatches
                      ? copy.templateContextOk
                      : copy.templateRevisionConflictTitle
                  }
                  description={
                    revisionMatches
                      ? `${copy.templateRunRevision}：${validation.baseRevision}；${hardContextMatches ? copy.templateContextOk : copy.templateContextChanged}`
                      : `${copy.templateRevisionChanged}（本次检查候选修订 ${validation.baseRevision}，当前 ${currentRevision ?? '待核实'}）`
                  }
                />
                {!hardContextMatches && (
                  <Alert type="error" showIcon title={copy.templateStaleHard} />
                )}
                {(validation.conflicts.length > 0 || validation.errors.length > 0) && (
                  <Space wrap size={spacing[8]}>
                    <Button
                      icon={<DownloadOutlined />}
                      loading={errorFile === 'xlsx'}
                      onClick={() => void downloadErrors('xlsx')}
                    >
                      {`${copy.templateErrors}（XLSX）`}
                    </Button>
                    <Button
                      icon={<DownloadOutlined />}
                      loading={errorFile === 'csv'}
                      onClick={() => void downloadErrors('csv')}
                    >
                      {`${copy.templateErrors}（CSV）`}
                    </Button>
                  </Space>
                )}
                {validation.conflicts.length > 0 && (
                  <Table
                    size="small"
                    rowKey={(_, index) => String(index)}
                    pagination={false}
                    dataSource={validation.conflicts}
                    scroll={{ x: 1080 }}
                    columns={[
                      {
                        title: copy.templateGroup,
                        render: (_, row) =>
                          row.sourceFields.map((field) => `${field.label}：${field.value ?? '—'}`).join(' · '),
                      },
                      { title: copy.templateRowNo, render: (_, row) => row.rows.join('、') },
                      {
                        title: copy.templateTarget,
                        render: (_, row) =>
                          row.targets
                            .map((target) =>
                              catalogProductDisplayText({
                                code: target.systemProductCode,
                                name: target.name,
                                model: target.model,
                                externalCode: target.externalCode,
                              }),
                            )
                            .filter(Boolean)
                            .join('；') || '—',
                      },
                      { title: copy.templateReason, dataIndex: 'reason' },
                    ]}
                  />
                )}
                {validation.errors.length > 0 && (
                  <Table
                    size="small"
                    rowKey={(row, index) => `${row.row ?? 'x'}-${row.code}-${index}`}
                    pagination={false}
                    dataSource={validation.errors}
                    scroll={{ x: 900 }}
                    columns={[
                      { title: copy.templateRowNo, dataIndex: 'row', width: 80 },
                      {
                        title: copy.templateGroup,
                        render: (_, row) =>
                          row.sourceFields.map((field) => `${field.label}：${field.value ?? '—'}`).join(' · ') || '—',
                      },
                      {
                        title: copy.templateTarget,
                        render: (_, row) =>
                          row.target
                            ? catalogProductDisplayText({
                                code: row.target.systemProductCode,
                                name: row.target.name,
                                model: row.target.model,
                                externalCode: row.target.externalCode,
                              }) || '—'
                            : '—',
                      },
                      { title: copy.templateReason, dataIndex: 'reason' },
                    ]}
                  />
                )}
                {validation.errorsTruncated && (
                  <Typography.Text type="secondary">{catalogQueryCopy.notRecorded}</Typography.Text>
                )}
                <Space wrap size={spacing[8]}>
                  <Button
                    type="primary"
                    disabled={!canApply || apply.isPending || stale}
                    loading={apply.isPending}
                    onClick={confirmApply}
                  >
                    {copy.templateApply}
                  </Button>
                  {!validation.canApply && (
                    <Typography.Text type="secondary">{copy.templateNoPassed}</Typography.Text>
                  )}
                  {stale && <Typography.Text type="secondary">{copy.staleReadonly}</Typography.Text>}
                  {apply.error && <RequestError type="error" error={apply.error} description={copy.templateRevisionChanged} />}
                </Space>
              </>
            )}
          </Space>
        </Card>
      </Space>
    </section>
  );
}
