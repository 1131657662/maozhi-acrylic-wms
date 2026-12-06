import { useMemo, useState } from 'react';
import { FileTextOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Collapse,
  Descriptions,
  type DescriptionsProps,
  Select,
  Segmented,
  Skeleton,
  Space,
  Table,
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
import { EmptyState, StatCard, StatusTag } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { spacing, fontSize } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { changeColumns, lineColumns } from './columns';
import { statementCopy as t, STATEMENT_UI } from './copy';
import { StatementCorrectionModal } from './correction-modal';
import { StatementError, statementErrorMessage } from './error';
import { usePrintStatement, useStatement } from './keys';
import { StatementPrintModal } from './print';
import './statements.css';

type DirectionFilter = 'all' | 'inbound' | 'outbound';

export function StatementDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const admin = useIsAdmin();
  const query = useStatement(id);
  const print = usePrintStatement();
  const { owners } = useOwnerDirectory();
  const [printed, setPrinted] = useState<StatementPrintResult | null>(null);
  const [correcting, setCorrecting] = useState(false);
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
  const correctionButton = (
    <Button disabled={ownerInactive} onClick={() => setCorrecting(true)}>
      {t.correctionForm.trigger}
    </Button>
  );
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
        <Space wrap size={spacing[4]}>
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
          <Button loading={print.isPending} onClick={() => void reprint()}>
            {t.reprint}
          </Button>
          {admin ? (
            ownerInactive ? (
              <Tooltip title={t.correctionForm.ownerInactive}>
                <span>{correctionButton}</span>
              </Tooltip>
            ) : (
              correctionButton
            )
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
          <StatCard
            label={t.detail.inboundTotal}
            value={t.quantity(detail.totals.inbound.packages, detail.totals.inbound.weightGrams)}
          />
          <StatCard
            label={t.detail.outboundTotal}
            value={t.quantity(detail.totals.outbound.packages, detail.totals.outbound.weightGrams)}
            type="success"
          />
          <StatCard
            label={t.detail.referenceOpening}
            value={referenceValue(detail.reference.opening.packages, detail.reference.opening.weightGrams)}
          />
          <StatCard
            label={t.detail.referenceClosing}
            value={referenceValue(detail.reference.closing.packages, detail.reference.closing.weightGrams)}
          />
        </div>
        <Typography.Text type="secondary">{t.detail.referenceHint}</Typography.Text>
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
                label: `${t.detail.changesTitle}（${detail.changes.length} 行）`,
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
      {printed ? <StatementPrintModal result={printed} onClose={() => setPrinted(null)} /> : null}
      {correcting ? (
        <StatementCorrectionModal
          open
          detail={detail}
          onClose={() => setCorrecting(false)}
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

function VersionChain({
  detail,
  navigate,
}: {
  detail: StatementDetail;
  navigate: ReturnType<typeof useNavigate>;
}) {
  return (
    <section data-testid="statement-version-chain">
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {t.detail.versionChain}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t.detail.versionChainHint}</Typography.Paragraph>
      <Space wrap size={spacing[4]}>
        {detail.versionChain.map((version) => (
          <Button
            key={version.id}
            type={version.id === detail.statementId ? 'primary' : 'link'}
            size="small"
            onClick={() => navigate(`/statements/${version.id}`)}
          >
            {t.versionText(version.version)} · {statementStatusLabels[version.status]}
          </Button>
        ))}
      </Space>
    </section>
  );
}
