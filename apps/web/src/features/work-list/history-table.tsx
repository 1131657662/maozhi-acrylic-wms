import { Flex, Table, Tag, Typography } from 'antd';
import { tonnes, workItemStatusLabels, type WorkListItem } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { batchGradeTitle, batchGradeText, itemLabel, kilograms, modelText } from './format';
import { WORK_LIST_UI as ui, workListCopy as copy } from './copy';

/**
 * 变更痕迹：撤回与替换的原项只保留历史，不再计入有效清单；显示操作人、时间与替换关系。
 * 重开核对读取服务端清单，被替换项始终保持历史状态（端侧重传旧记录也不会复活）。
 */
export function WorkListHistory({ items }: { items: WorkListItem[] }) {
  const history = items.filter((item) => item.status !== 'active');
  if (!history.length) return null;
  const byId = new Map(items.map((item) => [item.id, item]));
  return (
    <details className="work-list-history" data-testid="work-list-history">
      <summary>{copy.history(history.length)}</summary>
      <Typography.Paragraph type="secondary" className="work-list-history-hint">
        {copy.historyHint}
      </Typography.Paragraph>
      <Table<WorkListItem>
        rowKey="id"
        dataSource={history}
        pagination={false}
        size="small"
        tableLayout="fixed"
        scroll={{ x: ui.historyTableWidth }}
        columns={[
          { title: copy.lineNo, dataIndex: 'lineNo', width: ui.lineNoWidth, render: (n: number) => pad(n) },
          {
            title: copy.columnProduct,
            width: ui.productWidth,
            ellipsis: true,
            render: (_, item) => (
              <Flex vertical>
                <span className="work-list-cell-line" aria-label={item.productName}>
                  {item.productName}
                </span>
                <Typography.Text type="secondary" className="work-list-cell-line" aria-label={modelText(item.productModel)}>
                  {modelText(item.productModel)}
                </Typography.Text>
              </Flex>
            ),
          },
          {
            title: copy.columnBatch,
            width: ui.batchWidth,
            ellipsis: true,
            render: (_, item) => (
              <span className="work-list-cell-line" aria-label={batchGradeTitle(item)}>
                {batchGradeText(item)}
              </span>
            ),
          },
          {
            title: copy.columnPackage,
            width: ui.packageWidth,
            ellipsis: true,
            render: (_, item) => (
              <Flex vertical>
                <span className="work-list-cell-line" aria-label={itemLabel(item)}>
                  {itemLabel(item)}
                </span>
                <Typography.Text
                  type="secondary"
                  className="work-list-cell-line"
                  aria-label={copy.perPiece(kilograms(item.unitWeightGrams))}
                >
                  {copy.perPiece(kilograms(item.unitWeightGrams))}
                </Typography.Text>
              </Flex>
            ),
          },
          { title: copy.columnPieces, width: ui.numberWidth, align: 'right', render: (_, item) => item.pieceCount },
          {
            title: copy.columnTotal,
            width: ui.numberWidth,
            align: 'right',
            ellipsis: true,
            render: (_, item) => `${tonnes(item.weightGrams)} ${copy.tonnesUnit}`,
          },
          {
            title: copy.columnStatus,
            width: ui.statusWidth,
            render: (_, item) => (
              <Tag color={item.status === 'replaced' ? 'warning' : 'default'}>{workItemStatusLabels[item.status]}</Tag>
            ),
          },
          {
            title: copy.columnOperator,
            width: ui.operatorWidth,
            ellipsis: true,
            render: (_, item) => (
              <Flex vertical>
                <span className="work-list-cell-line" aria-label={item.endedBy ?? copy.dash}>
                  {item.endedBy ?? copy.dash}
                </span>
                <Typography.Text
                  type="secondary"
                  className="work-list-cell-line"
                  aria-label={item.endedAt ? formatTime(item.endedAt) : copy.dash}
                >
                  {item.endedAt ? formatTime(item.endedAt) : copy.dash}
                </Typography.Text>
              </Flex>
            ),
          },
          {
            title: copy.columnTrace,
            width: ui.traceWidth,
            onCell: () => ({ className: 'work-list-trace-cell' }),
            render: (_, item) => <TraceText item={item} byId={byId} />,
          },
        ]}
      />
    </details>
  );
}

function TraceText({ item, byId }: { item: WorkListItem; byId: ReadonlyMap<string, WorkListItem> }) {
  if (item.status === 'replaced') {
    const next = item.replacedByItemId ? byId.get(item.replacedByItemId) : undefined;
    return (
      <Flex vertical>
        <span>{next ? copy.traceReplaced(itemLabel(next)) : copy.traceReplacedUnknown}</span>
        {item.revokeReason && (
          <Typography.Text type="secondary">{copy.traceReason(item.revokeReason)}</Typography.Text>
        )}
      </Flex>
    );
  }
  return <span>{item.revokeReason ? copy.traceReason(item.revokeReason) : copy.traceNoReason}</span>;
}

function pad(lineNo: number): string {
  return String(lineNo).padStart(2, '0');
}
