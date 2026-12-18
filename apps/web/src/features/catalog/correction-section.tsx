import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Input, Modal, Radio, Space, Table, Tag, Typography } from 'antd';
import { listTime, type CatalogCorrectionDetail, type CatalogOwnerOverview } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, SectionTitle, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { catalogKeys } from './keys';
import { catalogP24Keys, createCorrection, publishCatalogVersion } from './p24-api';
import { useCatalogP24Command } from './p24-command';
import { catalogCorrectionCopy as copy, catalogImportCopy as importCopy } from './manage-copy';
import { catalogQueryCopy } from './query-copy';
import { catalogMappingStatusLabel, catalogPublishKindLabel, catalogVersionLabel } from './query-display';
import { MasterSelect } from '../master-data/select';
import { catalogProductDisplayText } from './product-display';

function scopeLabel(scope: 'source_group' | 'partial_barcodes'): string {
  return scope === 'source_group' ? copy.scopeSourceGroup : copy.scopePartial;
}

function sourceFieldsText(fields: Record<string, string | null> | undefined): string {
  if (!fields) return '';
  return Object.entries(fields)
    .map(([key, value]) => `${importCopy.fieldLabels[key] ?? key}：${value ?? '—'}`)
    .join(' · ');
}

function ImpactPanel({
  detail,
  showPublish = false,
}: {
  detail: CatalogCorrectionDetail;
  showPublish?: boolean;
}) {
  const { impact, readiness } = detail;
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }} data-testid="catalog-correction-impact">
      <Space wrap size={spacing[8]}>
        <Tag>{detail.scope === 'source_group' ? copy.scopeSourceGroup : copy.scopePartial}</Tag>
        <Tag>{`原因：${detail.reason}`}</Tag>
        <Tag>{`创建时间：${listTime(detail.createdAt)}`}</Tag>
        <Tag>{`操作人：${detail.createdBy}`}</Tag>
      </Space>
      <Space wrap size={spacing[8]}>
        <StatusTag status={`${copy.impactAffectedGroups}：${impact.affectedGroups} 组`} type="default" />
        <StatusTag status={`${copy.impactAffectedBarcodes}：${impact.affectedBarcodes} 条`} type="warning" />
        <StatusTag status={`${copy.impactPendingJobItems}：${impact.pendingJobItems}`} type="warning" />
        <StatusTag status={`${copy.impactPendingScanFacts}：${impact.pendingScanFacts} 条`} type="warning" />
        <StatusTag status={`${copy.impactOldVersionFacts}：${impact.oldVersionFacts} 条`} type="default" />
      </Space>
      {impact.sampleBarcodes.length > 0 && (
        <div style={{ overflowWrap: 'anywhere' }}>
          {`${copy.samplesLabel}：${impact.sampleBarcodes.join('、')}`}
        </div>
      )}
      <Alert
        type={impact.oldVersionUsageKnown ? 'info' : 'warning'}
        showIcon
        title={`${copy.impactOldUsage}：${impact.oldVersionUsageKnown ? copy.impactOldUsageKnown : copy.impactOldUsageUnknown}`}
        description={impact.oldVersionUsageNote ?? copy.reviewMarksHint}
      />
      {detail.scope === 'partial_barcodes' && (
        <Alert
          type="warning"
          showIcon
          title={copy.partialNotSupported}
          description={copy.fixSource}
        />
      )}
      {showPublish && (
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Space wrap size={spacing[8]}>
            {(['reference', 'scan_ready'] as const).map((kind) => {
              const readinessItem = readiness[kind === 'reference' ? 'reference' : 'scanReady'];
              return (
                <StatusTag
                  key={kind}
                  status={`${catalogPublishKindLabel(kind)}：${readinessItem.eligible ? copy.publishable : copy.notPublishable}`}
                  type={readinessItem.eligible ? 'success' : 'warning'}
                />
              );
            })}
          </Space>
          {(['reference', 'scan_ready'] as const).flatMap((kind) => {
            const item = readiness[kind === 'reference' ? 'reference' : 'scanReady'];
            return item.blockers.length
              ? [
                  <Alert
                    key={kind}
                    type="warning"
                    showIcon
                    title={`${catalogPublishKindLabel(kind)} · ${copy.blockersLabel}`}
                    description={item.blockers.map((blocker) => blocker.message).join('；')}
                  />,
                ]
              : [];
          })}
        </Space>
      )}
    </Space>
  );
}

/**
 * 纠错章节（P24 §10.3）：从当前已发布目录/条码进入，管理员填写原因、范围与新目标，
 * 创建纠错候选（复制当前目录，不改当前指针）→ 显示影响（受影响条码/待处理作业项/旧目录使用未知显示未知）
 * → 按正常发布门禁发布新版本；旧版本、旧扫码事实不变；partial 候选不可直接发布，需修来源重解析。
 */
export function CatalogCorrectionSection({
  ownerCode,
  overview,
}: {
  ownerCode: string;
  overview?: CatalogOwnerOverview;
}) {
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const modal = useLockedConfirm();
  const base = overview?.current ?? null;
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState<'source_group' | 'partial_barcodes'>('source_group');
  const [barcodeDraft, setBarcodeDraft] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [requestId, setRequestId] = useState(0);
  const [newProductId, setNewProductId] = useState<string | undefined>();
  const [barcodesText, setBarcodesText] = useState('');
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState<CatalogCorrectionDetail | null>(null);
  const [createdTargets, setCreatedTargets] = useState<{
    oldLabel: string;
    newProductId?: string;
  } | null>(null);
  const [lookupId, setLookupId] = useState<string | null>(null);
  const [publishKind, setPublishKind] = useState<'reference' | 'scan_ready'>('reference');
  const [published, setPublished] = useState<{ versionLabel: string; kindLabel: string } | null>(null);
  const lookup = useQuery({
    ...catalogKeys.lookup(ownerCode, submitted, requestId),
    enabled: Boolean(base && submitted),
  });
  const found = lookup.data?.found ? lookup.data : undefined;
  const list = useQuery({
    ...catalogP24Keys.corrections(base?.versionId ?? 0, page),
    enabled: Boolean(base),
  });
  const selected = useQuery({
    ...catalogP24Keys.correction(lookupId ?? ''),
    enabled: Boolean(lookupId),
  });
  const correctionCandidate = useQuery({
    ...catalogP24Keys.candidate(detail?.correctionVersionId ?? 0),
    enabled: Boolean(detail),
  });
  const create = useCatalogP24Command(
    (input: Parameters<typeof createCorrection>[1], key: string) => createCorrection(base!.versionId, input, key),
  );
  const publish = useCatalogP24Command(
    (
      input: { versionId: number; baseRevision: number; contentSha256: string; expectedRevision: number; publishKind: 'reference' | 'scan_ready' },
      key: string,
    ) =>
      publishCatalogVersion(
        input.versionId,
        {
          baseRevision: input.baseRevision,
          contentSha256: input.contentSha256,
          publishKind: input.publishKind,
          expectedRevision: input.expectedRevision,
        },
        key,
      ),
  );
  const barcodes = barcodesText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const reasonOk = reason.trim().length > 0 && reason.trim().length <= 500;
  const canCreate =
    admin &&
    Boolean(base) &&
    reasonOk &&
    (scope === 'source_group'
      ? Boolean(found?.sourceGroupKey && newProductId)
      : barcodes.length > 0);
  const detailCandidate = correctionCandidate.data ?? null;
  const readiness = detailCandidate?.readiness ?? detail?.readiness ?? null;
  const candidateVersion = detailCandidate?.version ?? detail?.version ?? null;
  const selectedKind = publishKind === 'reference' ? 'reference' : 'scanReady';
  const kindReadiness = readiness ? readiness[selectedKind] : null;
  async function submitCreate() {
    if (!base || !canCreate) return;
    setPublished(null);
    try {
      const input =
        scope === 'source_group'
          ? {
              reason: reason.trim(),
              scope,
              sourceKeySha256: found!.sourceGroupKey!,
              barcodes: [],
              newProductId: newProductId!,
            }
          : {
              reason: reason.trim(),
              scope,
              sourceKeySha256: null,
              barcodes,
              newProductId: null,
            };
      const result = await create.mutateAsync(input);
      setDetail(result);
      setCreatedTargets({
        oldLabel: found?.product
          ? catalogProductDisplayText({
              code: found.product.code ?? found.entry.productCode,
              name: found.product.name,
              model: found.product.model,
              externalCode: found.product.externalCode,
            })
          : copy.lookupUnmapped,
        newProductId: scope === 'source_group' ? newProductId : undefined,
      });
      setReason('');
      setBarcodesText('');
      setNewProductId(undefined);
      void message.success(copy.created);
    } catch {
      /* 错误在页面展示 */
    }
  }
  function confirmPublish() {
    if (!detail || !candidateVersion || !detailCandidate || !kindReadiness?.eligible) return;
    modal.confirm({
      title: copy.publishConfirmTitle,
      content: (
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Alert type="warning" showIcon title={copy.publishConfirmHint} />
          <div>{`发布态：${catalogPublishKindLabel(publishKind)}`}</div>
          <div>{copy.publishConfirmBody}</div>
          <div>{`原目标：${detail.scope === 'source_group' ? copy.scopeSourceGroup : copy.scopePartial}`}</div>
        </Space>
      ),
      okText: copy.publishConfirm,
      cancelText: copy.confirmCancel,
      onOk: async () => {
        try {
          const result = await publish.mutateAsync({
            versionId: detail.correctionVersionId,
            baseRevision: detailCandidate.headRevision,
            contentSha256: candidateVersion.contentSha256,
            expectedRevision: detailCandidate.candidateRevision,
            publishKind,
          });
          const versionLabel = result.ownerVersionNo ? `v${result.ownerVersionNo}` : '版本号待核实';
          setPublished({ versionLabel, kindLabel: catalogPublishKindLabel(publishKind) });
          void message.success(copy.publishedDone(versionLabel, catalogPublishKindLabel(publishKind)));
        } catch {
          /* 保留弹窗内错误（下方 RequestError） */
        }
      },
    });
  }
  if (!admin) {
    return (
      <section data-testid="catalog-section-correction">
        <Card title={<SectionTitle title={copy.title} />}>
          <Alert type="info" showIcon title={copy.adminOnly} description={copy.hint} />
        </Card>
      </section>
    );
  }
  if (!base) {
    return (
      <section data-testid="catalog-section-correction">
        <Card title={<SectionTitle title={copy.title} />}>
          <EmptyState description={ownerCode ? copy.notPublished : copy.ownerRequired} />
        </Card>
      </section>
    );
  }
  return (
    <section data-testid="catalog-section-correction">
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Card title={<SectionTitle title={copy.title} />}>
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <Alert type="info" showIcon title={copy.hint} description={copy.entryHint} />
            <Space wrap size={spacing[8]}>
              <StatusTag
                status={`${copy.baseVersion}：${catalogVersionLabel(base)}`}
                type="processing"
              />
              <StatusTag
                status={`${catalogQueryCopy.publishKindReference}/${catalogQueryCopy.publishKindScanReady}`}
                type="default"
              />
            </Space>
            <Typography.Text strong>{copy.entryTitle}</Typography.Text>
            <Space wrap size={spacing[8]}>
              <Input.Search
                aria-label={copy.lookupLabel}
                placeholder={copy.lookupPlaceholder}
                value={barcodeDraft}
                allowClear
                enterButton={copy.lookupAction}
                loading={lookup.isFetching}
                onChange={(event) => setBarcodeDraft(event.target.value)}
                onSearch={(value) => {
                  const code = value.trim();
                  setSubmitted(code);
                  setRequestId((current) => current + 1);
                  setNewProductId(undefined);
                }}
                style={{ width: 'min(460px, 100%)' }}
              />
            </Space>
            {lookup.error && <RequestError type="error" error={lookup.error} />}
            {submitted && lookup.data?.found === false && !lookup.error && (
              <Alert type="warning" showIcon title={copy.lookupNotFound} />
            )}
            {found && (
              <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
                <Space wrap size={spacing[8]}>
                  <Tag>{`条码：${found.barcode}`}</Tag>
                  <Tag>{`对应状态：${catalogMappingStatusLabel(found.mappingStatus ?? found.entry.mappingStatus)}`}</Tag>
                  <Tag>{catalogQueryCopy.spec ? `${catalogQueryCopy.spec}：${found.entry.sourceSpec ?? catalogQueryCopy.noSpec}` : ''}</Tag>
                </Space>
                <div style={{ overflowWrap: 'anywhere' }}>
                  <strong>{`${copy.oldProductLabel}：`}</strong>
                  {found.product
                    ? catalogProductDisplayText({
                        code: found.product.code ?? found.entry.productCode,
                        name: found.product.name,
                        model: found.product.model,
                        externalCode: found.product.externalCode,
                      })
                    : copy.lookupUnmapped}
                </div>
                <div style={{ overflowWrap: 'anywhere' }}>
                  <strong>{`${copy.sourceGroupLabel}：`}</strong>
                  {found.sourceGroupKey
                    ? sourceFieldsText(found.sourceFields) || found.sourceGroupKey
                    : copy.sourceGroupMissing}
                </div>
              </Space>
            )}
            <Radio.Group
              aria-label={copy.scope}
              value={scope}
              onChange={(event) => setScope(event.target.value)}
              options={[
                { value: 'source_group', label: copy.scopeSourceGroup },
                { value: 'partial_barcodes', label: copy.scopePartial },
              ]}
            />
            {scope === 'source_group' && (
              <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
                <Typography.Text strong>{copy.newProductLabel}</Typography.Text>
                <Typography.Text type="secondary">{copy.newProductHint}</Typography.Text>
                <div style={{ maxWidth: 520 }}>
                  <MasterSelect
                    id="catalog-correction-product"
                    catalog="products"
                    owner={[ownerCode]}
                    valueField="id"
                    value={newProductId}
                    onChange={setNewProductId}
                    canCreate={false}
                    status="active"
                    placeholder={copy.newProductLabel}
                    aria-label={copy.newProductLabel}
                  />
                </div>
                {!found?.sourceGroupKey && (
                  <Alert type="warning" showIcon title={copy.createDisabledNoGroup} />
                )}
              </Space>
            )}
            {scope === 'partial_barcodes' && (
              <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
                <Alert type="warning" showIcon title={copy.scopePartialHint} />
                <label htmlFor="catalog-correction-barcodes">{copy.scopePartial}</label>
                <Input.TextArea
                  id="catalog-correction-barcodes"
                  rows={3}
                  value={barcodesText}
                  onChange={(event) => setBarcodesText(event.target.value)}
                  placeholder="每行一个受影响条码"
                  style={{ maxWidth: 520 }}
                />
              </Space>
            )}
            <label htmlFor="catalog-correction-reason">{copy.reason}</label>
            <Input.TextArea
              id="catalog-correction-reason"
              rows={2}
              maxLength={500}
              showCount
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              style={{ maxWidth: 640 }}
            />
            <Space wrap size={spacing[8]}>
              <Button
                type="primary"
                disabled={!canCreate || create.isPending}
                loading={create.isPending}
                onClick={() => void submitCreate()}
              >
                {copy.createTitle}
              </Button>
              {!reasonOk && reason.length > 0 && (
                <Typography.Text type="danger">{copy.reasonTooLong}</Typography.Text>
              )}
            </Space>
            {create.error && <RequestError type="error" error={create.error} description={copy.createFailed} />}
          </Space>
        </Card>
        {detail && (
          <Card title={<SectionTitle title={copy.createdDetailTitle} />}>
            <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
              <Space wrap size={spacing[8]}>
                <StatusTag
                  status={`${copy.correctionVersion}：${catalogVersionLabel(detail.version)}`}
                  type="processing"
                />
              <StatusTag status={scopeLabel(detail.scope)} type={detail.scope === 'source_group' ? 'processing' : 'warning'} />
              </Space>
              {createdTargets && (
                <Space wrap size={spacing[8]} align="center">
                  <div style={{ overflowWrap: 'anywhere' }}>
                    <strong>{`${copy.oldProductLabel}：`}</strong>
                    {createdTargets.oldLabel}
                  </div>
                  {createdTargets.newProductId && (
                    <div style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8] }}>
                      <strong>{`${copy.newProductLabel}：`}</strong>
                      <div style={{ maxWidth: 360 }}>
                        <MasterSelect
                          id="catalog-correction-created-product"
                          catalog="products"
                          owner={[ownerCode]}
                          valueField="id"
                          value={createdTargets.newProductId}
                          onChange={() => undefined}
                          disabled
                          canCreate={false}
                          status="active"
                          aria-label={copy.newProductLabel}
                        />
                      </div>
                    </div>
                  )}
                </Space>
              )}
              <ImpactPanel detail={detail} showPublish={detail.scope === 'source_group'} />
              {detail.scope === 'source_group' && (
                <Space wrap size={spacing[8]}>
                  <div>
                    <Typography.Text strong>{`${copy.publishKindTitle}：`}</Typography.Text>
                    <Radio.Group
                      aria-label={copy.publishKindTitle}
                      value={publishKind}
                      onChange={(event) => setPublishKind(event.target.value)}
                      options={[
                        { value: 'reference', label: catalogQueryCopy.publishKindReference },
                        { value: 'scan_ready', label: catalogQueryCopy.publishKindScanReady },
                      ]}
                    />
                  </div>
                  <Button
                    type="primary"
                    disabled={!kindReadiness?.eligible || publish.isPending || !detailCandidate}
                    loading={publish.isPending}
                    onClick={confirmPublish}
                  >
                    {copy.publish}
                  </Button>
                  {!kindReadiness?.eligible && (
                    <Typography.Text type="secondary">
                      {catalogPublishKindLabel(publishKind)}：{copy.notPublishable}
                    </Typography.Text>
                  )}
                </Space>
              )}
              {published && (
                <Alert
                  type="success"
                  showIcon
                  title={copy.publishedDone(published.versionLabel, published.kindLabel)}
                />
              )}
              {publish.error && <RequestError type="error" error={publish.error} />}
              {detailCandidate && (
                <Typography.Text type="secondary">
                  {`发布确认将展示原版 ${catalogVersionLabel(base)}、目标版 ${catalogVersionLabel(detailCandidate.version)}、发布态与影响；`}
                  {copy.publishConfirmBody}
                </Typography.Text>
              )}
            </Space>
          </Card>
        )}
        <Card title={<SectionTitle title={copy.listTitle} />}>
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <Typography.Text type="secondary">{copy.listHint}</Typography.Text>
            {list.error && (
              <RequestError
                type="error"
                error={list.error}
                action={<Button onClick={() => void list.refetch()}>{copy.retry}</Button>}
              />
            )}
            <Table
              rowKey="correctionId"
              size="small"
              loading={list.isLoading}
              dataSource={list.data?.items ?? []}
              pagination={
                list.data && list.data.total > 20
                  ? { current: page, pageSize: 20, total: list.data.total, onChange: setPage, showSizeChanger: false }
                  : false
              }
              scroll={{ x: 760 }}
              locale={{ emptyText: <EmptyState description={copy.listEmpty} /> }}
              columns={[
                {
                  title: copy.createdAt,
                  dataIndex: 'createdAt',
                  render: (value: string) => listTime(value),
                },
                { title: copy.scope, dataIndex: 'scope', render: (value: 'source_group' | 'partial_barcodes') => scopeLabel(value) },
                { title: copy.reason, dataIndex: 'reason' },
                { title: copy.actor, dataIndex: 'createdBy' },
                {
                  title: copy.barcodesAffected,
                  render: (_, row) => row.impact.affectedBarcodes,
                },
                {
                  title: copy.action,
                  render: (_, row) => (
                    <Button size="small" onClick={() => setLookupId(row.correctionId)}>
                      {copy.listView}
                    </Button>
                  ),
                },
              ]}
            />
          </Space>
        </Card>
      </Space>
      <Modal
        open={Boolean(lookupId)}
        title={copy.listView}
        onCancel={() => setLookupId(null)}
        footer={<Button onClick={() => setLookupId(null)}>{copy.confirmCancel}</Button>}
        width={760}
        destroyOnHidden
      >
        {selected.isLoading && <Typography.Text type="secondary">正在读取纠错影响…</Typography.Text>}
        {selected.error && <RequestError type="error" error={selected.error} />}
        {selected.data && (
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <Space wrap size={spacing[8]}>
              <StatusTag
                status={`${copy.correctionVersion}：${copy.versionLabel(selected.data.ownerVersionNo)}`}
                type="processing"
              />
              <StatusTag
                status={`${copy.baseVersion}：${catalogVersionLabel(base)}`}
                type="default"
              />
            </Space>
            <ImpactPanel detail={selected.data} showPublish />
          </Space>
        )}
      </Modal>
    </section>
  );
}
