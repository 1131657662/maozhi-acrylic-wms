import { useMemo, useRef, useState } from 'react';
import { FileTextOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Collapse,
  Descriptions,
  type DescriptionsProps,
  Dropdown,
  Select,
  Segmented,
  Skeleton,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import {
  listTime,
  statementStatusLabels,
  type StatementDetail,
  type StatementLine,
  type StatementPrintResult,
} from '@wms/contracts';
import { EmptyState, StatusTag } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { useFocusReturn } from '../stock/use-focus-return';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { spacing, fontSize } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { changeColumns, lineColumns } from './columns';
import { statementCopy as t, STATEMENT_UI } from './copy';
import { StatementCorrectionModal } from './correction-modal';
import { StatementError, statementErrorMessage } from './error';
import { usePrintStatement, useStatement } from './keys';
import { StatementPrintModal } from './print';
import { StatementReprintTrigger } from '../print/print-panel';
import './statements.css';
import '../../styles/p20-visual.css';

type DirectionFilter = 'all' | 'inbound' | 'outbound';

export function StatementDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const query = useStatement(id);
  const print = usePrintStatement();
  const { owners } = useOwnerDirectory();
  const [printed, setPrinted] = useState<StatementPrintResult | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const openingOverlay = useRef(false);
  const printFocus = useFocusReturn<HTMLButtonElement>();
  const moreFocus = useFocusReturn<HTMLButtonElement>();
  const [direction, setDirection] = useState<DirectionFilter>('all');
  const detail = query.data;

  const visibleLines = useMemo(() => {
    const lines = detail?.lines ?? [];
    return direction === 'all' ? lines : lines.filter((line) => line.direction === direction);
  }, [detail?.lines, direction]);

  async function reprint() {
    if (!detail) return;
    try {
      setPrinted(await print.mutateAsync(detail.statementId));
    } catch (error) {
      void message.error(statementErrorMessage(error));
    }
  }

  if (query.error) {
    return (
      <PageContainer title={t.detailTitle}>
        <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
          <RequestError
            error={query.error}
            retry={query.refetch}
            title={t.errors.loadFailed}
            description={statementErrorMessage(query.error)}
          />
          <Link to="/statements">{t.errors.backToList}</Link>
        </Space>
      </PageContainer>
    );
  }
  if (!detail) {
    return (
      <PageContainer title={t.detailTitle}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </PageContainer>
    );
  }
  const owner = owners.find((item) => item.code === detail.ownerCode);
  const ownerInactive = owner?.active === false;
  return (
    <PageContainer
      title={
        <span
          data-testid="statement-page-title"
          style={{ alignItems: 'center', display: 'inline-flex', gap: spacing[4] }}
        >
          <FileTextOutlined style={{ fontSize: fontSize.cardTitle }} />
          {detail.statementNo}
        </span>
      }
      content={t.detail.description(detail.ownerName, detail.period, detail.version)}
      extra={
        <Space wrap size={spacing[8]} align="center">
          {detail.versionChain.length > 1 ? (
            <Select
              value={detail.statementId}
              style={{ width: STATEMENT_UI.versionWidth }}
              aria-label={t.detail.versionChain}
              options={detail.versionChain.map((version) => ({
                value: version.id,
                label: `${t.versionText(version.version)} · ${statementStatusLabels[version.status]}`,
              }))}
              onChange={(statementId) => navigate(`/statements/${statementId}`)}
            />
          ) : null}
          <Button
            type="primary"
            loading={print.isPending}
            aria-label={t.reprint}
            aria-busy={print.isPending}
            onClick={(event) => {
              printFocus.remember(event.currentTarget);
              void reprint();
            }}
          >
            {t.reprint}
          </Button>
          <StatementReprintTrigger
            type="default"
            testId="statement-reprint"
            label="模板重印"
            ariaLabel="模板重印"
            target={{
              id: detail.statementId,
              version: detail.version,
              statementNo: detail.statementNo,
              ownerCode: detail.ownerCode,
              ownerName: detail.ownerName,
              targetLabel: `${detail.statementNo} V${detail.version}`,
            }}
          />
          {admin ? (
            <Tooltip title={ownerInactive ? t.correctionForm.ownerInactive : undefined}>
              <span>
                <Dropdown
                  trigger={['click']}
                  open={moreOpen}
                  onOpenChange={(next) => {
                    if (next) moreFocus.remember(moreRef.current);
                    setMoreOpen(next);
                    if (!next) {
                      if (!openingOverlay.current) moreFocus.returnFocus();
                      openingOverlay.current = false;
                    }
                  }}
                  menu={{
                    items: [
                      {
                        key: 'correction',
                        disabled: ownerInactive,
                        label: <span data-testid="statement-correction-action">{t.correctionForm.trigger}</span>,
                        onClick: () => {
                          openingOverlay.current = true;
                          setMoreOpen(false);
                          moreFocus.remember(moreRef.current);
                          setCorrecting(true);
                        },
                      },
                    ],
                    onKeyDown: (event) => {
                      if (event.key !== 'Escape') return;
                      event.stopPropagation();
                      setMoreOpen(false);
                      moreFocus.returnFocus();
                    },
                  }}
                >
                  <Button
                    ref={moreRef}
                    data-testid="statement-more-actions"
                    aria-haspopup="menu"
                    aria-expanded={moreOpen}
                    onClick={() => moreFocus.remember(moreRef.current)}
                  >
                    {t.detail.moreActions}
                  </Button>
                </Dropdown>
              </span>
            </Tooltip>
          ) : null}
        </Space>
      }
    >
      <div className="statement-section">
        {detail.warnings.unattributed.count > 0 ? (
          <Alert
            type="warning"
            showIcon
            data-testid="statement-unattributed"
            title={t.detail.warningUnattributed(detail.warnings.unattributed.count)}
            description={
              <Typography.Text type="secondary">
                {detail.warnings.unattributed.items
                  .map((item) => t.detail.warningItem(item.sourceNo, item.businessDate))
                  .join('、')}
              </Typography.Text>
            }
          />
        ) : null}
        {print.error ? <StatementError error={print.error} title={t.print.failed} /> : null}
        <Descriptions
          column={3}
          size="small"
          items={headerItems(detail)}
          data-testid="statement-header"
        />
        <div className="statement-summary" data-testid="statement-summary">
          <div className="statement-summary-main">
            <SummaryItem
              label={t.detail.inboundTotal}
              value={t.quantity(detail.totals.inbound.packages, detail.totals.inbound.weightGrams)}
            />
            <SummaryItem
              label={t.detail.outboundTotal}
              value={t.quantity(detail.totals.outbound.packages, detail.totals.outbound.weightGrams)}
            />
          </div>
          <div className="statement-summary-reference" data-testid="statement-reference">
            <SummaryItem
              label={t.detail.referenceOpening}
              value={referenceValue(detail.reference.opening.packages, detail.reference.opening.weightGrams)}
              reference
            />
            <SummaryItem
              label={t.detail.referenceClosing}
              value={referenceValue(detail.reference.closing.packages, detail.reference.closing.weightGrams)}
              reference
            />
            <Typography.Text type="secondary" className="statement-summary-hint">
              {t.detail.referenceHint}
            </Typography.Text>
          </div>
        </div>
        {detail.reference.opening.unavailableReason || detail.reference.closing.unavailableReason ? (
          <Alert
            type="info"
            showIcon
            title={detail.reference.opening.unavailableReason ?? detail.reference.closing.unavailableReason}
          />
        ) : null}
        <VersionChain detail={detail} navigate={navigate} />
        <section>
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <Typography.Title level={5} style={{ margin: 0 }}>
              {t.detail.linesTitle(visibleLines.length)}
            </Typography.Title>
            <Segmented
              value={direction}
              onChange={(value) => setDirection(value as DirectionFilter)}
              options={[
                { value: 'all', label: t.direction.all },
                { value: 'inbound', label: t.direction.inbound },
                { value: 'outbound', label: t.direction.outbound },
              ]}
              data-testid="statement-direction-filter"
            />
            <div className="statement-table-scroll">
              <Table<StatementLine>
                rowKey="id"
                size="small"
                dataSource={visibleLines}
                columns={lineColumns}
                pagination={{ pageSize: 50, showSizeChanger: false, hideOnSinglePage: true }}
                scroll={{ x: STATEMENT_UI.lineTableWidth }}
                data-testid="statement-lines"
                locale={{ emptyText: <EmptyState description={t.detail.linesEmpty} /> }}
              />
            </div>
          </Space>
        </section>
        {detail.status === 'correction' ? (
          <Collapse
            defaultActiveKey={['changes']}
            items={[
              {
                key: 'changes',
                label: t.detail.changesTitleWithCount(detail.changes.length),
                children: (
                  <>
                    <Typography.Paragraph type="secondary">{t.detail.changesHint}</Typography.Paragraph>
                    <div className="statement-table-scroll">
                      <Table
                        rowKey="id"
                        size="small"
                        dataSource={detail.changes}
                        columns={changeColumns}
                        pagination={false}
                        scroll={{ x: STATEMENT_UI.changeTableWidth }}
                        data-testid="statement-changes"
                        locale={{ emptyText: t.detail.changesEmpty }}
                      />
                    </div>
                  </>
                ),
              },
            ]}
          />
        ) : null}
      </div>
      {printed ? (
        <StatementPrintModal
          result={printed}
          onClose={() => {
            setPrinted(null);
            printFocus.returnFocus();
          }}
        />
      ) : null}
      {correcting ? (
        <StatementCorrectionModal
          open
          detail={detail}
          onClose={() => {
            setCorrecting(false);
            moreFocus.returnFocus();
          }}
          onGenerated={(statementId) => navigate(`/statements/${statementId}`)}
        />
      ) : null}
    </PageContainer>
  );
}

function headerItems(detail: StatementDetail) {
  const items: NonNullable<DescriptionsProps['items']> = [
    { key: 'owner', label: t.detail.owner, children: detail.ownerName },
    { key: 'period', label: t.detail.period, children: detail.period },
    { key: 'version', label: t.detail.version, children: t.versionText(detail.version) },
    {
      key: 'status',
      label: t.detail.status,
      children: (
        <StatusTag
          status={statementStatusLabels[detail.status]}
          type={detail.status === 'original' ? 'processing' : 'warning'}
        />
      ),
    },
    {
      key: 'generatedAt',
      label: t.detail.generatedAt,
      children: listTime(detail.generatedAt),
    },
    { key: 'generatedBy', label: t.detail.generatedBy, children: detail.generatedByName },
  ];
  if (detail.reason) items.push({ key: 'reason', label: t.detail.reason, children: detail.reason });
  if (detail.supersedesVersion) {
    items.push({
      key: 'supersedes',
      label: t.detail.supersedes,
      children: t.versionText(detail.supersedesVersion),
    });
  }
  return items;
}

function referenceValue(packages: number | null, grams: number | null): string {
  if (packages === null || grams === null) return t.dash;
  return t.quantity(packages, grams);
}

function SummaryItem({
  label,
  value,
  reference = false,
}: {
  label: string;
  value: string;
  reference?: boolean;
}) {
  return (
    <span
      className={reference ? 'statement-summary-item statement-summary-item--reference' : 'statement-summary-item'}
      data-testid={reference ? 'statement-reference-item' : undefined}
    >
      <span className="statement-summary-label">
        {label}
        {reference ? (
          <Tag className="statement-reference-tag" data-testid="statement-reference-tag">
            {t.detail.referenceTag}
          </Tag>
        ) : null}
      </span>
      <strong className="statement-summary-value">{value}</strong>
    </span>
  );
}

function VersionChain({
  detail,
  navigate,
}: {
  detail: StatementDetail;
  navigate: ReturnType<typeof useNavigate>;
}) {
  if (detail.versionChain.length === 1) {
    return (
      <div className="statement-version-single" data-testid="statement-version-chain">
        <Typography.Text type="secondary">
          {t.detail.versionSingle(
            `${t.versionText(detail.version)} · ${statementStatusLabels[detail.status]} · ${listTime(detail.generatedAt)}`,
          )}
        </Typography.Text>
      </div>
    );
  }
  return (
    <section className="statement-version-chain" data-testid="statement-version-chain">
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {t.detail.versionChain}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t.detail.versionChainHint}</Typography.Paragraph>
      <Space wrap size={spacing[4]}>
        {detail.versionChain.map((version) => {
          const current = version.id === detail.statementId;
          return (
            <Button
              key={version.id}
              type={current ? 'default' : 'link'}
              size="small"
              aria-current={current ? 'page' : undefined}
              data-testid={current ? 'statement-version-current' : 'statement-version-link'}
              className={current ? 'statement-version-current' : undefined}
              onClick={() => navigate(`/statements/${version.id}`)}
            >
              {t.versionText(version.version)} · {statementStatusLabels[version.status]}
              {current ? (
                <Tag color="processing" className="statement-version-current-tag" data-testid="statement-version-current-tag">
                  {t.detail.versionCurrent}
                </Tag>
              ) : null}
            </Button>
          );
        })}
      </Space>
    </section>
  );
}
