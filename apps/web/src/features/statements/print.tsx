import { Alert, Button, Descriptions, Modal, Space, Table, Typography } from 'antd';
import type { StatementLine, StatementPrintResult } from '@wms/contracts';
import { listTime, statementStatusLabels } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { changeColumns, lineColumns } from './columns';
import { STATEMENT_UI, statementCopy as t } from './copy';
import { StatementError } from './error';
import './statements.css';

export function StatementPrintModal({
  result,
  error,
  onClose,
}: {
  result: StatementPrintResult;
  error?: unknown;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      className="statement-print-modal"
      width={STATEMENT_UI.printWidth}
      title={t.print.preview(result.statement.statementNo)}
      onCancel={onClose}
      footer={[
        <Button key="close" onClick={onClose}>
          {t.print.close}
        </Button>,
        <Button key="print" type="primary" onClick={() => window.print()}>
          {t.print.action}
        </Button>,
      ]}
    >
      {error ? <StatementError error={error} /> : null}
      <Alert type="info" showIcon title={t.print.note} style={{ marginBottom: spacing[16] }} />
      <StatementPrintView result={result} />
    </Modal>
  );
}

export function StatementPrintView({ result }: { result: StatementPrintResult }) {
  const { statement } = result;
  const outbound = statement.lines.filter((line) => line.direction === 'outbound');
  const inbound = statement.lines.filter((line) => line.direction === 'inbound');
  return (
    <div className="statement-print-view" data-testid="statement-print">
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        {t.print.title}
      </Typography.Title>
      <Descriptions
        column={3}
        size="small"
        items={[
          { key: 'number', label: t.detail.number, children: statement.statementNo },
          { key: 'owner', label: t.detail.owner, children: statement.ownerName },
          { key: 'period', label: t.detail.period, children: statement.period },
          { key: 'version', label: t.detail.version, children: t.versionText(statement.version) },
          {
            key: 'status',
            label: t.detail.status,
            children: statementStatusLabels[statement.status],
          },
          {
            key: 'generated',
            label: t.detail.generatedAt,
            children: `${listTime(statement.generatedAt)} · ${statement.generatedByName}`,
          },
          { key: 'printedAt', label: t.print.printedAt, children: listTime(result.printedAt) },
          { key: 'printedBy', label: t.print.printedBy, children: result.printedBy },
          {
            key: 'reference',
            label: t.detail.referenceClosing,
            children: referenceText(statement.reference.closing.packages, statement.reference.closing.weightGrams),
          },
        ]}
      />
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%', marginTop: spacing[16] }}>
        <Typography.Text strong>
          {t.detail.inboundTotal}：{t.quantity(statement.totals.inbound.packages, statement.totals.inbound.weightGrams)}
          {'　'}
          {t.detail.outboundTotal}：
          {t.quantity(statement.totals.outbound.packages, statement.totals.outbound.weightGrams)}
        </Typography.Text>
        <PrintTable title={t.print.outboundSection} lines={outbound} empty={t.print.emptyDirection} />
        <PrintTable title={t.print.inboundSection} lines={inbound} empty={t.print.emptyDirection} />
        {statement.changes.length > 0 && (
          <section>
            <Typography.Title level={5}>{t.detail.changesTitle}</Typography.Title>
            <div className="statement-table-scroll">
              <Table
                rowKey="id"
                size="small"
                pagination={false}
                dataSource={statement.changes}
                columns={changeColumns}
                scroll={{ x: STATEMENT_UI.changeTableWidth }}
              />
            </div>
          </section>
        )}
      </Space>
    </div>
  );
}

function PrintTable({ title, lines, empty }: { title: string; lines: StatementLine[]; empty: string }) {
  return (
    <section>
      <Typography.Title level={5}>{title}</Typography.Title>
      <div className="statement-table-scroll">
        <Table<StatementLine>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={lines}
          columns={lineColumns}
          scroll={{ x: STATEMENT_UI.lineTableWidth }}
          locale={{ emptyText: empty }}
        />
      </div>
    </section>
  );
}

function referenceText(packages: number | null, grams: number | null): string {
  if (packages === null || grams === null) return t.dash;
  return t.quantity(packages, grams);
}
