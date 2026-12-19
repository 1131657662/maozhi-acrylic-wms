import { Button, Flex, Table, Typography } from 'antd';
import { tonnes, type WorkListLine } from '@wms/contracts';
import { modelText, planBatchGradeText, productLine } from './format';
import { WORK_LIST_UI as ui, workListCopy as copy } from './copy';

/** 按商品行加入：每条单据行一个入口，行上的型号、批次与等级随作业项一并登记。 */
export function WorkListLines({
  lines,
  remaining,
  remainingState,
  add,
}: {
  lines: WorkListLine[];
  remaining?: ReadonlyMap<string, { packages: number; weightGrams: number }>;
  /** P15-A/RV-03：有效量状态。loading 显示「正在核验」；其余缺值情形一律「暂不可核验」，绝不写 0。 */
  remainingState?: 'loading' | 'unavailable';
  add: (line: WorkListLine) => void;
}) {
  const remainingText = (line: WorkListLine) => {
    const item = remaining?.get(line.id);
    if (item) return copy.remaining(item.packages, tonnes(item.weightGrams));
    if (remainingState === 'loading') return copy.remainingLoading;
    // P15-RV-03：map 已加载但缺这一行，与整表读取失败一视同仁——显示「暂不可核验」并保留重试，
    // 不得静默省略（省略会被读成「没有待发」），更不得写 0；真实 0 由上面的 item 分支显示 0。
    return copy.remainingUnavailable;
  };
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
          render: (_, line) => {
            const remainingLabel = remainingText(line);
            return (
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
                {remainingLabel && <Typography.Text type="secondary">{remainingLabel}</Typography.Text>}
              </Flex>
            );
          },
        },
        { title: copy.columnBatch, width: ui.batchWidth, render: (_, line) => planBatchGradeText(line) },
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
