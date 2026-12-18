import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Col,
  Input,
  Row,
  Skeleton,
  Space,
  Tag,
  Typography,
  type InputRef,
} from 'antd';
import type { CatalogLookupResult, CatalogOwnerOverview } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, SectionTitle, StatusTag } from '../../components/ui';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import {
  catalogLookupVersionMatches,
  deriveCatalogLookupState,
  validateCatalogBarcode,
  type CatalogLookupViewState,
} from './catalog-query-state';
import { catalogKeys } from './keys';
import { catalogQueryCopy as copy } from './query-copy';
import { catalogPublishKindLabel, formatCatalogWeight } from './query-display';
import { catalogProductDisplayText } from './product-display';

type Found = Extract<CatalogLookupResult, { found: true }>;

/**
 * 首屏主用途（P23 B）：左侧完整码输入，右侧结论与输入同区；结果始终带
 * 货主 / vN / 本次完整码身份。版本不一致、改码、清空都停止展示旧重量；
 * 同码重查与失败重试使用新的请求身份；81 字符明确拒绝，不静默截断。
 */
export function CatalogLookup({
  ownerCode,
  ownerName,
  overview,
  onRefresh,
  refreshing,
  autoFocus = true,
}: {
  ownerCode: string;
  ownerName: string;
  overview: CatalogOwnerOverview;
  onRefresh: () => void | Promise<void>;
  refreshing: boolean;
  autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [dirty, setDirty] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState(0);
  const inputRef = useRef<InputRef>(null);
  const hasCurrent = Boolean(overview.current);
  const query = useQuery({
    ...catalogKeys.lookup(ownerCode, submitted, requestId),
    enabled: hasCurrent && Boolean(submitted) && !inputError,
  });

  useEffect(() => {
    if (!hasCurrent || !autoFocus) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
    // 仅在选定货主/进入页面且当前目录已发布时聚焦一次；发布候选/关闭管理抽屉不抢焦点。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const versionMatches = catalogLookupVersionMatches(query.data, overview, ownerCode);
  const state = deriveCatalogLookupState({
    hasCurrent,
    draft,
    submitted,
    dirty,
    inputError,
    fetching: query.isFetching,
    failed: query.isError,
    data: query.data,
    versionMatches,
  });

  function change(raw: string) {
    setDraft(raw);
    const validation = validateCatalogBarcode(raw);
    setInputError(validation.error);
    if (!validation.value) {
      setSubmitted('');
      setDirty(false);
      return;
    }
    if (submitted) setDirty(true);
  }

  function submit(raw: string) {
    if (!hasCurrent) return;
    const validation = validateCatalogBarcode(raw);
    if (validation.error) {
      setDraft(raw);
      setInputError(validation.error);
      if (submitted) setDirty(true);
      return;
    }
    if (!validation.value) {
      setDraft('');
      setSubmitted('');
      setDirty(false);
      setInputError(null);
      return;
    }
    setDraft(validation.value);
    setInputError(null);
    setDirty(false);
    setSubmitted(validation.value);
    // 每次显式提交（含同码重查/失败重试）都换请求身份，避免旧缓存或旧响应冒充新结论。
    setRequestId((current) => current + 1);
  }

  function retry() {
    setDirty(false);
    setRequestId((current) => current + 1);
  }

  return (
    <Card testId="catalog-barcode-lookup">
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <SectionTitle title={copy.lookupTitle} />
        <Row gutter={[spacing[16], spacing[16]]}>
          <Col xs={24} xl={10}>
            <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
              <Input.Search
                ref={inputRef}
                aria-label={copy.lookupLabel}
                aria-invalid={Boolean(inputError)}
                aria-describedby="catalog-lookup-hint catalog-lookup-error"
                placeholder={copy.lookupPlaceholder}
                value={draft}
                allowClear
                autoComplete="off"
                spellCheck={false}
                status={inputError ? 'error' : undefined}
                enterButton={copy.lookupAction}
                loading={state === 'loading'}
                onChange={(event) => change(event.target.value)}
                onSearch={submit}
              />
              <Typography.Text id="catalog-lookup-hint" type="secondary" style={{ display: 'block' }}>
                {copy.lookupInputHint}
              </Typography.Text>
              {inputError && (
                <Typography.Text
                  id="catalog-lookup-error"
                  type="danger"
                  role="alert"
                  style={{ display: 'block' }}
                >
                  {inputError}
                </Typography.Text>
              )}
            </Space>
          </Col>
          <Col xs={24} xl={14}>
            <LookupOutcome
              state={state}
              ownerName={ownerName}
              ownerVersionNo={overview.ownerVersionNo}
              submitted={submitted}
              draft={draft}
              data={query.data}
              error={query.error}
              refreshing={refreshing}
              onRefresh={onRefresh}
              onRetry={retry}
            />
          </Col>
        </Row>
      </Space>
    </Card>
  );
}

function LookupOutcome({
  state,
  ownerName,
  ownerVersionNo,
  submitted,
  draft,
  data,
  error,
  refreshing,
  onRefresh,
  onRetry,
}: {
  state: CatalogLookupViewState;
  ownerName: string;
  ownerVersionNo: number | null;
  submitted: string;
  draft: string;
  data?: CatalogLookupResult;
  error: unknown;
  refreshing: boolean;
  onRefresh: () => void | Promise<void>;
  onRetry: () => void;
}) {
  if (state === 'unpublished') {
    return (
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <StatusTag status={copy.lookupUnpublished} type="default" />
        <Typography.Text type="secondary">{copy.lookupUnpublishedHint}</Typography.Text>
      </Space>
    );
  }
  if (state === 'invalid') {
    return (
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <StatusTag status={copy.lookupInvalid} type="error" />
        <Typography.Text type="secondary">{copy.lookupInvalidHint}</Typography.Text>
      </Space>
    );
  }
  if (state === 'idle') {
    return (
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <StatusTag status={copy.lookupIdle} type="default" />
        <Typography.Text type="secondary">{copy.lookupIdleHint}</Typography.Text>
      </Space>
    );
  }
  if (state === 'dirty') {
    return (
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <Space wrap size={spacing[8]}>
          <StatusTag status={copy.lookupDirtyTag} type="warning" />
          <Typography.Text strong>{copy.lookupDirty}</Typography.Text>
        </Space>
        <Typography.Text type="secondary">{copy.lookupDirtyHint}</Typography.Text>
        {draft.trim() && (
          <Typography.Text style={{ overflowWrap: 'anywhere', wordBreak: 'break-all' }}>
            {draft.trim()}
          </Typography.Text>
        )}
      </Space>
    );
  }
  if (state === 'loading') {
    return (
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <Space wrap size={spacing[8]}>
          <StatusTag status={copy.lookupSearchingTag} type="processing" />
          <Typography.Text type="secondary">{copy.lookupLoading}</Typography.Text>
        </Space>
        <LookupIdentity ownerName={ownerName} ownerVersionNo={ownerVersionNo} barcode={submitted} />
        <Skeleton active title={false} paragraph={{ rows: 2 }} />
      </Space>
    );
  }
  if (state === 'error') {
    return (
      <RequestError
        type="error"
        error={error}
        action={<Button onClick={onRetry}>{copy.retryLookup}</Button>}
      />
    );
  }
  if (state === 'conflict') {
    return (
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <Alert
          type="warning"
          showIcon
          title={copy.lookupConflict}
          description={copy.lookupConflictHint}
          action={
            <Button loading={refreshing} onClick={() => void onRefresh()}>
              {copy.refreshAndQuery}
            </Button>
          }
        />
        <LookupIdentity ownerName={ownerName} ownerVersionNo={ownerVersionNo} barcode={submitted} />
      </Space>
    );
  }
  if (!data) return null;
  if (state === 'other-owner') {
    return (
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <StatusTag status={copy.lookupOtherOwnerTag} type="warning" />
        <LookupIdentity ownerName={ownerName} ownerVersionNo={ownerVersionNo} barcode={data.barcode} />
        <Alert type="warning" showIcon title={copy.lookupOtherOwner} />
      </Space>
    );
  }
  if (state === 'miss') {
    return (
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <StatusTag status={copy.lookupMissTag} type="warning" />
        <LookupIdentity ownerName={ownerName} ownerVersionNo={ownerVersionNo} barcode={data.barcode} />
        <EmptyState description={copy.lookupNotFound} />
      </Space>
    );
  }
  if (!data.found) return null;
  return (
    <LookupResult
      ownerName={ownerName}
      ownerVersionNo={ownerVersionNo}
      barcode={data.barcode}
      spec={data.entry.sourceSpec}
      weight={data.entry.weightGrams}
      attribution={data.attribution}
      product={data.product}
      entryProductCode={data.entry.productCode ?? null}
      entryProductName={data.entry.productName ?? null}
      entryProductModel={data.entry.productModel ?? null}
      entryProductExternalCode={data.entry.productExternalCode ?? null}
      publishKind={data.version.publishKind ?? null}
      mappingStatus={data.mappingStatus ?? data.entry.mappingStatus ?? null}
    />
  );
}

function LookupIdentity({
  ownerName,
  ownerVersionNo,
  barcode,
}: {
  ownerName: string;
  ownerVersionNo: number | null;
  barcode: string;
}) {
  return (
    <div
      style={{
        alignItems: 'center',
        display: 'flex',
        flexWrap: 'wrap',
        gap: spacing[4],
        minWidth: 0,
      }}
    >
      <Typography.Text strong>{ownerName}</Typography.Text>
      <Typography.Text type="secondary">/</Typography.Text>
      <Typography.Text>{ownerVersionNo ? `v${ownerVersionNo}` : copy.lookupVersionValue(ownerVersionNo)}</Typography.Text>
      <Typography.Text type="secondary">/</Typography.Text>
      <Typography.Text style={{ overflowWrap: 'anywhere', wordBreak: 'break-all' }}>{barcode}</Typography.Text>
    </div>
  );
}

function LookupResult({
  ownerName,
  ownerVersionNo,
  barcode,
  spec,
  weight,
  attribution,
  product,
  entryProductCode,
  entryProductName,
  entryProductModel,
  entryProductExternalCode,
  publishKind,
  mappingStatus,
}: {
  ownerName: string;
  ownerVersionNo: number | null;
  barcode: string;
  spec: string | null;
  weight: number;
  attribution: Found['attribution'];
  product: Found['product'];
  entryProductCode: string | null;
  entryProductName: string | null;
  entryProductModel: string | null;
  entryProductExternalCode: string | null;
  publishKind: Found['version']['publishKind'];
  mappingStatus: Found['mappingStatus'] | Found['entry']['mappingStatus'];
}) {
  const unmapped =
    attribution === 'unmapped' ||
    mappingStatus === 'unmapped' ||
    mappingStatus === 'invalid' ||
    mappingStatus === 'ambiguous';
  const productText = catalogProductDisplayText({
    code: product?.code ?? entryProductCode,
    name: product?.name ?? entryProductName,
    model: product?.model ?? entryProductModel,
    externalCode: product?.externalCode ?? entryProductExternalCode,
  });
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
      <Space wrap size={spacing[8]}>
        {unmapped ? (
          <StatusTag status={copy.lookupUnmapped} type="warning" />
        ) : (
          <StatusTag status={copy.lookupFound} type="success" />
        )}
        <StatusTag status={copy.lookupVersion(ownerVersionNo)} type="processing" />
        {publishKind && (
          <StatusTag
            status={catalogPublishKindLabel(publishKind)}
            type={publishKind === 'scan_ready' ? 'success' : 'processing'}
          />
        )}
        {unmapped ? (
          <Tag color="warning">{copy.lookupScanUnusable}</Tag>
        ) : (
          <>
            <Tag color="processing">{copy.lookupMapped}</Tag>
            <Tag color="success">{copy.lookupScanUsable}</Tag>
          </>
        )}
      </Space>
      <LookupIdentity ownerName={ownerName} ownerVersionNo={ownerVersionNo} barcode={barcode} />
      {unmapped && (
        <Alert type="warning" showIcon title={copy.lookupReferenceOnly} description={copy.lookupInputHint} />
      )}
      <div style={{ alignItems: 'baseline', display: 'flex', flexWrap: 'wrap', gap: spacing[8] }}>
        <Typography.Text type="secondary">
          {unmapped ? `${copy.singlePackageWeight}（参考资料）` : copy.singlePackageWeight}
        </Typography.Text>
        <span
          style={{
            fontSize: fontSize.kpi,
            fontWeight: fontWeight.semibold,
            lineHeight: `${lineHeight.kpi}px`,
            overflowWrap: 'anywhere',
          }}
        >
          {formatCatalogWeight(weight)}
        </span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8] }}>
        <Typography.Text type="secondary">{copy.spec}</Typography.Text>
        <span style={{ overflowWrap: 'anywhere' }}>{spec ?? copy.noSpec}</span>
      </div>
      {productText && !unmapped && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8] }}>
          <Typography.Text type="secondary">{copy.lookupProduct}</Typography.Text>
          <span style={{ overflowWrap: 'anywhere' }}>{productText}</span>
        </div>
      )}
      {!unmapped && product?.active === false && (
        <Alert type="warning" showIcon title={copy.lookupCurrentProductChanged} />
      )}
    </Space>
  );
}
