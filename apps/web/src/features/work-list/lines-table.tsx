import { Button, Flex, Table, Typography } from 'antd';
import { tonnes, type WorkListLine } from '@wms/contracts';
import { batchGradeText, modelText, productLine } from './format';
import { WORK_LIST_UI as ui, workListCopy as copy } from './copy';

/** 按商品行加入：每条单据行一个入口，行上的型号、批次与等级随作业项一并登记。 */
export function WorkListLines({
  lines,
  remaining,
  add,
}: {
  lines: WorkListLine[];
  remaining?: ReadonlyMap<string, { packages: number; weightGrams: number }>;
  add: (line: WorkListLine) => void;
}) {
  return (
    <Table<WorkListLine>
      rowKey="id"
      dataSource={lines}
      pagination={false}
      size="small"
      tableLayout="fixed"
      scroll={{ x: ui.linesTableWidth }}
      data-testid="work-list-lines"
      columns={[
        { title: copy.lineNo, dataIndex: 'lineNo', width: ui.lineNoWidth, render: (n: number) => pad(n) },
        {
          title: copy.columnProduct,
          width: ui.productWidth,
          render: (_, line) => (
            <Flex vertical>
              <span>{productLine(line)}</span>
              <Typography.Text type="secondary">{modelText(line.productModel)}</Typography.Text>
              {(line.contractNo?.trim() || line.memo?.trim()) && (
                <Typography.Text type="secondary">
                  {[
                    line.contractNo?.trim() ? copy.contractNo(line.contractNo.trim()) : '',
                    line.memo?.trim() ? copy.memo(line.memo.trim()) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography.Text>
              )}
              {remaining?.get(line.id) && (
                <Typography.Text type="secondary">
                  {copy.remaining(remaining.get(line.id)!.packages, tonnes(remaining.get(line.id)!.weightGrams))}
                </Typography.Text>
              )}
            </Flex>
          ),
        },
        { title: copy.columnBatch, width: ui.batchWidth, render: (_, line) => batchGradeText(line) },
        {
          title: copy.planned,
          width: ui.planWidth,
          align: 'right',
          render: (_, line) => copy.plannedText(line.plannedPackages, tonnes(line.plannedWeightGrams)),
        },
        {
          title: copy.columnActions,
          width: ui.addWidth,
          render: (_, line) => (
            <Button size="small" aria-label={copy.addLine(line.lineNo)} onClick={() => add(line)}>
              {copy.add}
            </Button>
          ),
        },
      ]}
    />
  );
}

function pad(lineNo: number): string {
  return String(lineNo).padStart(2, '0');
}
