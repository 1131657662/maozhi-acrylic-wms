import { Button, Space, Tag } from 'antd';
import type { TableProps } from 'antd';
import { Link } from '@umijs/max';
import {
  listTime,
  statementStatusLabels,
  type StatementSummary,
} from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { statementCopy as t } from './copy';

interface ColumnOptions {
  reprint: (row: StatementSummary) => void;
}

/**
 * 月单列表 9 列：月单号、货主、业务月、版本/状态、入库合计、出库合计、生成时间/人、明细行、操作。
 * 列宽按比例分配、不使用固定列，1440/1280 下表宽跟随容器，避免横向滚动与固定列遮挡。
 */
export function statementColumns({ reprint }: ColumnOptions): TableProps<StatementSummary>['columns'] {
  return [
    {
      title: t.columns.number,
      dataIndex: 'statementNo',
      width: '12%',
      render: (_, row) => (
        <Link to={`/statements/${row.statementId}`} data-testid="statement-number">
          {row.statementNo}
        </Link>
      ),
    },
    {
      title: t.columns.owner,
      dataIndex: 'ownerName',
      width: '10%',
      ellipsis: true,
    },
    { title: t.columns.period, dataIndex: 'period', width: '8%' },
    {
      title: t.columns.versionStatus,
      key: 'versionStatus',
      width: '15%',
      render: (_, row) => (
        <span className="statement-version-status">
          <span data-testid="statement-version">{t.versionText(row.version)}</span>
          <Tag
            color={row.status === 'original' ? 'processing' : 'warning'}
            style={{ marginInlineEnd: 0 }}
            data-testid="statement-status"
          >
            {statementStatusLabels[row.status]}
          </Tag>
        </span>
      ),
    },
    {
      title: t.columns.inbound,
      key: 'inbound',
      width: '10%',
      align: 'right',
      render: (_, row) => (
        <QuantityLines
          testId="statement-inbound-total"
          packages={row.totals.inbound.packages}
          grams={row.totals.inbound.weightGrams}
        />
      ),
    },
    {
      title: t.columns.outbound,
      key: 'outbound',
      width: '10%',
      align: 'right',
      render: (_, row) => (
        <QuantityLines
          testId="statement-outbound-total"
          packages={row.totals.outbound.packages}
          grams={row.totals.outbound.weightGrams}
        />
      ),
    },
    {
      title: t.columns.generated,
      key: 'generated',
      width: '17%',
      render: (_, row) => (
        <span className="statement-cell-lines statement-cell-lines--start">
          <span data-testid="statement-generated-at">{listTime(row.generatedAt)}</span>
          <span className="statement-cell-sub" data-testid="statement-generated-by">
            {row.generatedByName}
          </span>
        </span>
      ),
    },
    {
      title: t.columns.lines,
      dataIndex: 'lineCount',
      width: '7%',
      align: 'right',
      render: (value: number) =>
        value === 0 ? (
          <span className="statement-zero-line" data-testid="statement-zero-line">
            <span>{t.zeroLine}</span>
            <span className="statement-cell-sub">{t.zeroLineHint}</span>
          </span>
        ) : (
          <span data-testid="statement-line-count">{t.linesText(value)}</span>
        ),
    },
    {
      title: t.columns.actions,
      key: 'actions',
      width: '11%',
      render: (_, row) => (
        <Space size={spacing[8]}>
          <Link to={`/statements/${row.statementId}`}>{t.view}</Link>
          <Button type="link" size="small" onClick={() => reprint(row)}>
            {t.reprint}
          </Button>
        </Space>
      ),
    },
  ];
}

function QuantityLines({
  testId,
  packages,
  grams,
}: {
  testId: string;
  packages: number;
  grams: number;
}) {
  return (
    <span className="statement-cell-lines" data-testid={testId}>
      <span>{t.packagesText(packages)}</span>
      <span>{t.tonnesText(grams)}</span>
    </span>
  );
}
