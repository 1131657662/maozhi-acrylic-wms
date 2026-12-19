import { Button, Flex, Popconfirm, Table, Tag, Typography } from 'antd';
import type { ReactNode } from 'react';
import { tonnes, workItemStatusLabels, type WorkListItem, type WorkListLine } from '@wms/contracts';
import {
  batchGradeText,
  itemLabel,
  itemSourceText,
  kilograms,
  modelText,
  productLine,
  stagedBatchGradeText,
  weightSourceText,
} from './format';
import { WORK_LIST_UI as ui, workListCopy as copy } from './copy';
import type { Staged } from './staging';

interface Row {
  key: string;
  lineNo: number;
  product: ReactNode;
  batch: string;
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
      batch: batchGradeText(item),
      package: packageCell(item.barcode, item.unitWeightGrams),
      pieces: item.pieceCount,
      total: `${tonnes(item.weightGrams)} ${copy.tonnesUnit}`,
      source: sourceCell(itemSourceText(item), weightSourceText(item)),
      status:
        item.reviewStatus === 'pending' ? (
          <Flex vertical gap={2}>
            <Tag color="success">{workItemStatusLabels.active}</Tag>
            <Tag color="warning">{copy.reviewPending}</Tag>
            {(item.reviewReasons ?? []).length > 0 && (
              <Typography.Text type="secondary">
                {(item.reviewReasons ?? []).map((reason) => copy.reviewReasonLabels[reason] ?? reason).join('、')}
              </Typography.Text>
            )}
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
      batch: stagedBatchGradeText(entry.input),
      package: (
        <Flex vertical>
          {packageCell(entry.input.barcode, entry.input.unitWeightGrams ?? grams ?? 0)}
          {note && <Typography.Text type="secondary">{note}</Typography.Text>}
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
        { title: copy.columnProduct, dataIndex: 'product', width: ui.productWidth },
        { title: copy.columnBatch, dataIndex: 'batch', width: ui.batchWidth },
        { title: copy.columnPackage, dataIndex: 'package', width: ui.packageWidth },
        { title: copy.columnPieces, dataIndex: 'pieces', width: ui.numberWidth, align: 'right' },
        { title: copy.columnTotal, dataIndex: 'total', width: ui.numberWidth, align: 'right' },
        { title: copy.columnSource, dataIndex: 'source', width: ui.sourceWidth },
        { title: copy.columnStatus, dataIndex: 'status', width: ui.statusWidth },
        { title: copy.columnActions, dataIndex: 'actions', width: ui.actionsWidth },
      ]}
    />
  );
}

function pad(lineNo: number): string {
  return String(lineNo).padStart(2, '0');
}
function productCell(name: string, model: string | null): ReactNode {
  return (
    <Flex vertical>
      <span>{name}</span>
      <Typography.Text type="secondary">{modelText(model)}</Typography.Text>
    </Flex>
  );
}
function packageCell(barcode: string | null, unitWeightGrams: number): ReactNode {
  return (
    <Flex vertical>
      <span>{barcode ? copy.barcodeText(barcode) : copy.noBarcode}</span>
      <Typography.Text type="secondary">{copy.perPiece(kilograms(unitWeightGrams))}</Typography.Text>
    </Flex>
  );
}
function sourceCell(main: string, secondary: string | null): ReactNode {
  return (
    <Flex vertical>
      <span>{main}</span>
      {secondary && <Typography.Text type="secondary">{secondary}</Typography.Text>}
    </Flex>
  );
}
