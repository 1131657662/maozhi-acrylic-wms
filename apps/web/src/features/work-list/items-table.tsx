import { Button, Flex, Popconfirm, Table, Tag, Typography } from 'antd';
import type { ReactNode } from 'react';
import { tonnes, workItemStatusLabels, type WorkListItem, type WorkListLine } from '@wms/contracts';
import {
  batchGradeTitle,
  batchGradeText,
  itemLabel,
  itemSourceText,
  kilograms,
  modelText,
  productLine,
  stagedBatchGradeTitle,
  stagedBatchGradeText,
  weightSourceText,
} from './format';
import { WORK_LIST_UI as ui, workListCopy as copy } from './copy';
import type { Staged } from './staging';

interface Row {
  key: string;
  lineNo: number;
  product: ReactNode;
  batch: ReactNode;
  package: ReactNode;
  pieces: number;
  total: string;
  source: ReactNode;
  status: ReactNode;
  actions: ReactNode;
}

interface Props {
  items: WorkListItem[];
  lines: WorkListLine[];
  staged: Staged[];
  writable: boolean;
  onRemove: (item: WorkListItem) => void;
  onReplace: (item: WorkListItem) => void;
  onCancelStage: (key: string) => void;
}

/** 有效清单：服务端有效项 + 暂存的新增/换包行；撤回与换包原项用状态标签提示待保存。 */
export function WorkListItems({ items, lines, staged, writable, onRemove, onReplace, onCancelStage }: Props) {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const active = items.filter((item) => item.status === 'active');
  const stagedOf = (itemId: string) => staged.find((entry) => entry.kind !== 'add' && entry.itemId === itemId);
  const rows: Row[] = active.map((item) => {
    const pending = stagedOf(item.id);
    return {
      key: item.id,
      lineNo: item.lineNo,
      product: productCell(item.productName, item.productModel),
      batch: batchLine(batchGradeText(item), batchGradeTitle(item)),
      package: packageCell(item.barcode, item.unitWeightGrams),
      pieces: item.pieceCount,
      total: `${tonnes(item.weightGrams)} ${copy.tonnesUnit}`,
      source: sourceCell(itemSourceText(item), weightSourceText(item)),
      status:
        item.reviewStatus === 'pending' ? (
          <Flex vertical gap={2}>
            <Tag color="success">{workItemStatusLabels.active}</Tag>
            <Tag color="warning">{copy.reviewPending}</Tag>
            {(item.reviewReasons ?? []).length > 0 &&
              (() => {
                const reasonsText = (item.reviewReasons ?? [])
                  .map((reason) => copy.reviewReasonLabels[reason] ?? reason)
                  .join('、');
                return (
                  <Typography.Text type="secondary" className="work-list-cell-line" aria-label={reasonsText}>
                    {reasonsText}
                  </Typography.Text>
                );
              })()}
          </Flex>
        ) : (
          <Tag color="success">{workItemStatusLabels.active}</Tag>
        ),
      actions: pending ? (
        <Flex gap="small" align="center">
          <Tag color="warning">{pending.kind === 'remove' ? copy.stagedRemove : copy.stagedReplace}</Tag>
          <Button size="small" type="link" onClick={() => onCancelStage(pending.key)}>
            {copy.cancelStage}
          </Button>
        </Flex>
      ) : writable ? (
        <Flex gap="small">
          <Popconfirm
            title={copy.removeTitle}
            description={copy.removeHint}
            okText={copy.removeConfirm}
            cancelText={copy.cancel}
            onConfirm={() => onRemove(item)}
          >
            <Button size="small" aria-label={copy.removeItem(itemLabel(item))}>
              {copy.remove}
            </Button>
          </Popconfirm>
          <Button size="small" aria-label={copy.replaceItem(itemLabel(item))} onClick={() => onReplace(item)}>
            {copy.replace}
          </Button>
        </Flex>
      ) : null,
    };
  });
  for (const entry of staged) {
    if (entry.kind === 'remove') continue;
    const old = entry.kind === 'replace' ? active.find((item) => item.id === entry.itemId) : undefined;
    const line = lineById.get(entry.lineId);
    const grams = entry.previewWeightGrams;
    const note = old ? copy.traceReplacedFrom(itemLabel(old)) : null;
    rows.push({
      key: entry.key,
      lineNo: line?.lineNo ?? 0,
      product: productCell(line ? productLine(line) : copy.dash, line?.productModel ?? null),
      batch: batchLine(stagedBatchGradeText(entry.input), stagedBatchGradeTitle(entry.input)),
      package: (
        <Flex vertical>
          {packageCell(entry.input.barcode, entry.input.unitWeightGrams ?? grams ?? 0)}
          {note && (
            <Typography.Text type="secondary" className="work-list-cell-line" aria-label={note}>
              {note}
            </Typography.Text>
          )}
        </Flex>
      ),
      pieces: entry.input.pieceCount,
      total: grams == null ? copy.pendingTotal : `${tonnes(grams * entry.input.pieceCount)} ${copy.tonnesUnit}`,
      source: sourceCell(copy.pendingSource, null),
      status: <Tag color="processing">{copy.stagedAdd}</Tag>,
      actions: writable ? (
        <Button size="small" type="link" onClick={() => onCancelStage(entry.key)}>
          {copy.cancelStage}
        </Button>
      ) : null,
    });
  }
  return (
    <Table<Row>
      rowKey="key"
      dataSource={rows}
      pagination={false}
      size="small"
      tableLayout="fixed"
      scroll={{ x: ui.itemsTableWidth }}
      locale={{ emptyText: copy.empty }}
      data-testid="work-list-items"
      columns={[
        { title: copy.lineNo, dataIndex: 'lineNo', width: ui.lineNoWidth, render: (lineNo: number) => pad(lineNo) },
        // R3 设计审查：固定窄列 + 长文案时单元内逐行省略（aria-label 保留全文），不越出 td 叠压相邻列。
        { title: copy.columnProduct, dataIndex: 'product', width: ui.productWidth, ellipsis: true },
        { title: copy.columnBatch, dataIndex: 'batch', width: ui.batchWidth, ellipsis: true },
        { title: copy.columnPackage, dataIndex: 'package', width: ui.packageWidth, ellipsis: true },
        { title: copy.columnPieces, dataIndex: 'pieces', width: ui.numberWidth, align: 'right' },
        { title: copy.columnTotal, dataIndex: 'total', width: ui.numberWidth, align: 'right', ellipsis: true },
        { title: copy.columnSource, dataIndex: 'source', width: ui.sourceWidth, ellipsis: true },
        { title: copy.columnStatus, dataIndex: 'status', width: ui.statusWidth, ellipsis: true },
        { title: copy.columnActions, dataIndex: 'actions', width: ui.actionsWidth },
      ]}
    />
  );
}

function pad(lineNo: number): string {
  return String(lineNo).padStart(2, '0');
}
function batchLine(value: string, title: string): ReactNode {
  return (
    <span className="work-list-cell-line" aria-label={title}>
      {value}
    </span>
  );
}
function productCell(name: string, model: string | null): ReactNode {
  const modelLine = modelText(model);
  return (
    <Flex vertical>
      <span className="work-list-cell-line" aria-label={name}>
        {name}
      </span>
      <Typography.Text type="secondary" className="work-list-cell-line" aria-label={modelLine}>
        {modelLine}
      </Typography.Text>
    </Flex>
  );
}
function packageCell(barcode: string | null, unitWeightGrams: number): ReactNode {
  const barcodeLine = barcode ? copy.barcodeText(barcode) : copy.noBarcode;
  const weightLine = copy.perPiece(kilograms(unitWeightGrams));
  return (
    <Flex vertical>
      <span className="work-list-cell-line" aria-label={barcodeLine}>
        {barcodeLine}
      </span>
      <Typography.Text type="secondary" className="work-list-cell-line" aria-label={weightLine}>
        {weightLine}
      </Typography.Text>
    </Flex>
  );
}
function sourceCell(main: string, secondary: string | null): ReactNode {
  return (
    <Flex vertical>
      <span className="work-list-cell-line" aria-label={main}>
        {main}
      </span>
      {secondary && (
        <Typography.Text type="secondary" className="work-list-cell-line" aria-label={secondary}>
          {secondary}
        </Typography.Text>
      )}
    </Flex>
  );
}
