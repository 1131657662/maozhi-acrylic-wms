import { Button, Flex, Table, Typography } from 'antd';
import { tonnes, type WorkListLine } from '@wms/contracts';
import { batchGradeText, productLine } from './format';
import { WORK_LIST_UI as ui, workListCopy as copy } from './copy';

/** 按商品行加入：每条单据行一个入口，行上的型号、批次与等级随作业项一并登记。 */
export function WorkListLines({ lines, add }: { lines: WorkListLine[]; add: (line: WorkListLine) => void }) {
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
              <Typography.Text type="secondary">
                {line.productModel ? `型号 ${line.productModel}` : '型号未记录'}
              </Typography.Text>
            </Flex>
          ),
        },
        { title: copy.columnBatch, width: ui.batchWidth, render: (_, line) => batchGradeText(line) },
        {
          title: copy.planned,
          width: ui.planWidth,
          align: 'right',
          render: (_, line) => `${line.plannedPackages} 包 / ${tonnes(line.plannedWeightGrams)} ${copy.tonnesUnit}`,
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
