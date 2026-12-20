import { useEffect, useRef, useState } from 'react';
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
import {
  canCommitValidation,
  createValidationEpoch,
  invalidateValidationContext,
  isValidationTicketCurrent,
  selectValidationFile,
  startValidationTicket,
  templateContextKey,
  type ValidationEpoch,
  type ValidationTicket,
} from './template-validation-binding';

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
  const fileRef = useRef<File | null>(null);
  const [validation, setValidation] = useState<CatalogTemplateValidation | null>(null);
  const [validationTicket, setValidationTicket] = useState<ValidationTicket | null>(null);
  const [applied, setApplied] = useState<{ groups: number; barcodes: number; errors: number } | null>(null);
  const [errorFile, setErrorFile] = useState<'xlsx' | 'csv' | null>(null);
  const [invalidated, setInvalidated] = useState(false);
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
  const generate = useCatalogP24Command(
    (input: { scope: 'pending'; format: 'xlsx' | 'csv' }, key: string) =>
      createTemplate(versionId!, input, key),
    { invalidate: true },
  );

  const currentRevision = candidate.data?.candidateRevision;
  const stale = candidate.data?.workflowStage === 'stale';
  // R04：模板硬上下文键不含候选修订；修订变化仍按原方式提示“候选修订已变化，请重新预览检查”（保留旧摘要用于提示）。
  const contextKey = templateContextKey({
    versionId: versionId ?? null,
    ownerCode,
    templateId: template?.templateId,
    templateVersion: template?.templateVersion,
    sourceSnapshotSha256: template?.sourceSnapshotSha256,
    sourceKeyDefSha256: template?.sourceKeyDefSha256,
  });
  const [epoch, setEpoch] = useState<ValidationEpoch>(() => createValidationEpoch(contextKey));
  const epochRef = useRef(epoch);
  const contextKeyRef = useRef(contextKey);
  contextKeyRef.current = contextKey;
  const templateRef = useRef(template);
  templateRef.current = template;
  const validationRef = useRef(validation);
  validationRef.current = validation;
  const ticketRef = useRef(validationTicket);
  ticketRef.current = validationTicket;
  /** 在途校验的票：用于判断换/删文件时是否有旧结果（含未返回的请求）需要提示已失效。 */
  const pendingTicketRef = useRef<ValidationTicket | null>(null);
  const appliedContextRef = useRef(contextKey);

  const applyEpoch = (next: ValidationEpoch) => {
    epochRef.current = next;
    setEpoch(next);
  };
  const clearValidationState = () => {
    setValidation(null);
    setValidationTicket(null);
    setApplied(null);
    setErrorFile(null);
    setInvalidated(false);
  };
  const invalidateForContext = (nextContextKey: string) => {
    const hadResult = Boolean(validationRef.current) || ticketRef.current !== null || pendingTicketRef.current !== null;
    pendingTicketRef.current = null;
    applyEpoch(invalidateValidationContext(epochRef.current, nextContextKey));
    clearValidationState();
    if (hadResult) setInvalidated(true);
    validate.reset();
  };
  // 模板/版本/货主上下文变化：旧校验结果立即失效（不得显示/下载/应用）。
  useEffect(() => {
    if (appliedContextRef.current === contextKey) return;
    appliedContextRef.current = contextKey;
    invalidateForContext(contextKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextKey]);

  if (!versionId) {
    return (
      <section data-testid="catalog-section-template">
        <Card title={<SectionTitle title={copy.title} />}>
          <EmptyState description={ownerCode ? copy.templateNoTemplate : copy.ownerRequired} />
        </Card>
      </section>
    );
  }

  const boundValidation =
    validation &&
    validationTicket &&
    isValidationTicketCurrent(epoch, validationTicket) &&
    epoch.contextKey === contextKey
      ? validation
      : null;
  const revisionMatches = Boolean(
    boundValidation && currentRevision !== undefined && boundValidation.baseRevision === currentRevision,
  );
  const hardContextMatches = Boolean(
    template &&
      boundValidation &&
      template.sourceSnapshotSha256 === boundValidation.sourceSnapshotSha256 &&
      template.sourceKeyDefSha256 === boundValidation.sourceKeyDefSha256 &&
      template.templateVersion === boundValidation.templateVersion,
  );
  const canApply = Boolean(boundValidation?.canApply && revisionMatches && hardContextMatches && !stale);
  const contextState = (same: boolean | null) =>
    same === null ? copy.templateStatePending : same ? copy.templateStateChecked : copy.templateStateChanged;
  const snapshotSame = boundValidation && template ? template.sourceSnapshotSha256 === boundValidation.sourceSnapshotSha256 : null;
  const keyDefSame = boundValidation && template ? template.sourceKeyDefSha256 === boundValidation.sourceKeyDefSha256 : null;
  const versionSame = boundValidation && template ? template.templateVersion === boundValidation.templateVersion : null;
  const ownerLabel = ownerName?.trim() || copy.templateOwnerFallback;

  function chooseFile(next: File | null) {
    // 已有校验结果或在途校验都算旧结果：换/删文件后提示“上次检查结果已失效”。
    const hadResult = Boolean(validationRef.current) || ticketRef.current !== null || pendingTicketRef.current !== null;
    pendingTicketRef.current = null;
    fileRef.current = next;
    setFile(next);
    // 换/删文件立即作废在途与既有校验结果（请求序号推进）；仅当确有旧结果时提示已失效。
    applyEpoch(selectValidationFile(epochRef.current, next));
    clearValidationState();
    if (hadResult) setInvalidated(true);
    validate.reset();
  }
  async function runValidate() {
    const currentTemplate = templateRef.current;
    const selectedFile = fileRef.current;
    if (!currentTemplate || !selectedFile) return;
    const started = startValidationTicket(epochRef.current);
    if (!started.ticket) return;
    const ticket = started.ticket;
    applyEpoch(started.epoch);
    clearValidationState();
    pendingTicketRef.current = ticket;
    try {
      const result = await validate.mutateAsync({
        templateId: currentTemplate.templateId,
        fileName: selectedFile.name,
        size: selectedFile.size,
        lastModified: selectedFile.lastModified,
        file: selectedFile,
      });
      // 迟到响应：已换/删文件、模板上下文变化或已发起新校验 → 丢弃，不写入页面、不可应用。
      if (!isValidationTicketCurrent(epochRef.current, ticket)) return;
      if (pendingTicketRef.current === ticket) pendingTicketRef.current = null;
      setValidation(result);
      setValidationTicket(ticket);
    } catch {
      if (pendingTicketRef.current === ticket) pendingTicketRef.current = null;
      if (isValidationTicketCurrent(epochRef.current, ticket)) {
        setValidation(null);
        setValidationTicket(null);
      }
    }
  }
  function confirmApply() {
    const currentTemplate = template;
    const bound = boundValidation;
    const ticket = validationTicket;
    if (!currentTemplate || !bound || !ticket || stale) return;
    const captured = {
      ticket,
      runId: bound.runId,
      baseRevision: bound.baseRevision,
      templateId: currentTemplate.templateId,
    };
    const { summary } = bound;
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
        // R04：点击确认前复检——弹窗打开后若换/删文件、换模板或重新校验，则不发送应用请求。
        const live = epochRef.current;
        if (
          !canCommitValidation(live, captured.ticket) ||
          live.contextKey !== contextKeyRef.current ||
          templateRef.current?.templateId !== captured.templateId ||
          ticketRef.current !== captured.ticket
        ) {
          void message.warning(copy.templateApplyInvalidated);
          return;
        }
        try {
          const result = await apply.mutateAsync({
            templateId: captured.templateId,
            runId: captured.runId,
            expectedBaseRevision: captured.baseRevision,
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
    const bound = boundValidation;
    const ticket = validationTicket;
    if (!versionId || !bound || !ticket || !isValidationTicketCurrent(epochRef.current, ticket)) return;
    setErrorFile(format);
    try {
      const path = `${catalogP24Paths.templateErrors(versionId, bound.runId)}?format=${format}`;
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
                      chooseFile(next);
                      return false;
                    }}
                    onRemove={() => {
                      chooseFile(null);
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
                  validate.error instanceof ApiError &&
                  ['CATALOG_TEMPLATE_STALE', 'CATALOG_CANDIDATE_STALE'].includes(validate.error.code)
                    ? copy.templateStaleHard
                    : undefined
                }
              />
            )}
            {!boundValidation && invalidated && (
              <Alert
                data-testid="catalog-template-invalidated"
                type="warning"
                showIcon
                title={copy.templateResultInvalidated}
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
            {boundValidation && (
              <>
                <Space wrap size={spacing[8]} data-testid="catalog-template-summary">
                  <StatusTag status={`${copy.templateRows}：${boundValidation.summary.totalRows} 行`} type="default" />
                  <StatusTag status={`${copy.templatePassed}：${boundValidation.summary.passedGroups} 组 / ${boundValidation.summary.passedBarcodes} 条码`} type="success" />
                  <StatusTag status={`${copy.templateConflict}：${boundValidation.summary.conflictGroups} 组 / ${boundValidation.summary.conflictBarcodes} 条码`} type="warning" />
                  <StatusTag status={`${copy.templateError}：${boundValidation.summary.errorGroups} 组 / ${boundValidation.summary.errorBarcodes} 条码`} type="error" />
                  {boundValidation.summary.duplicateRows > 0 && (
                    <StatusTag status={`重复行 ${boundValidation.summary.duplicateRows} 行（合并一次）`} type="processing" />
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
                      ? `${copy.templateRunRevision}：${boundValidation.baseRevision}；${hardContextMatches ? copy.templateContextOk : copy.templateContextChanged}`
                      : `${copy.templateRevisionChanged}（本次检查候选修订 ${boundValidation.baseRevision}，当前 ${currentRevision ?? '待核实'}）`
                  }
                />
                {!hardContextMatches && (
                  <Alert type="error" showIcon title={copy.templateStaleHard} />
                )}
                {(boundValidation.conflicts.length > 0 || boundValidation.errors.length > 0) && (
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
                {boundValidation.conflicts.length > 0 && (
                  <Table
                    size="small"
                    rowKey={(_, index) => String(index)}
                    pagination={false}
                    dataSource={boundValidation.conflicts}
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
                {boundValidation.errors.length > 0 && (
                  <Table
                    size="small"
                    rowKey={(row, index) => `${row.row ?? 'x'}-${row.code}-${index}`}
                    pagination={false}
                    dataSource={boundValidation.errors}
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
                {boundValidation.errorsTruncated && (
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
                  {!boundValidation.canApply && (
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
