import { ConfigProvider, Table, Typography, theme, type TableColumnsType } from 'antd';
import { documentExtraCopy, tonnes, type InboundReceipt } from '@wms/contracts';
import { receiptEditorCopy as editor } from './editor-copy';
import { detailCopy as text, detailValue } from './detail-copy';
import { receiptAmounts } from './detail-facts';
import { OverflowText } from '../../components/OverflowText';

type Line = InboundReceipt['lines'][number];
function visibleColumns(lines: Line[]): TableColumnsType<Line> {
  const columns: TableColumnsType<Line> = [
    { title: editor.sequence, key: 'sequence', width: 92, render: (_, __, index) => index + 1 },
    {
      title: editor.product,
      key: 'product',
      ellipsis: { showTitle: false },
      render: (_, line) => <OverflowText text={`${detailValue(line.productName)} · ${line.productCode}`} />,
    },
  ];
  if (lines.some((l) => detailValue(l.productModel) !== text.missing))
    columns.push({
      title: text.model,
      key: 'model',
      width: '18%',
      ellipsis: true,
      render: (_, line) => detailValue(line.productModel),
    });
  columns.push(
    { title: editor.packages, key: 'packages', dataIndex: 'packages', align: 'right', width: 72 },
    { title: text.weight, key: 'weight', align: 'right', width: 108, render: (_, line) => tonnes(line.weightGrams) },
  );
  if (lines.some((l) => detailValue(l.memo) !== text.missing))
    columns.push({
      title: documentExtraCopy.lineMemo,
      key: 'memo',
      width: '18%',
      ellipsis: true,
      render: (_, line) => detailValue(line.memo),
    });
  return columns;
}
export function ReceiptLines({ lines }: { lines: Line[] }) {
  const { token } = theme.useToken();
  const columns = visibleColumns(lines),
    sum = receiptAmounts(lines);
  return (
    <section>
      <h2>{text.linesTitle(lines.length)}</h2>
      <ConfigProvider theme={{ components: { Table: { cellPaddingBlockSM: token.paddingXXS } } }}>
        <Table
          rowKey="id"
          size="small"
          aria-label={editor.detail}
          columns={columns}
          dataSource={lines}
          tableLayout="fixed"
          pagination={false}
          locale={{ emptyText: text.emptyLines }}
          summary={() =>
            lines.length > 0 && (
              <Table.Summary.Row>
                {columns.map((c, i) =>
                  i === 1 ? null : (
                    <Table.Summary.Cell
                      key={c.key}
                      index={i}
                      colSpan={i === 0 ? 2 : 1}
                      align={c.key === 'packages' || c.key === 'weight' ? 'right' : 'left'}
                    >
                      {i === 0
                        ? text.lineSum(lines.length)
                        : c.key === 'packages'
                          ? sum.packages
                          : c.key === 'weight'
                            ? tonnes(sum.grams)
                            : null}
                    </Table.Summary.Cell>
                  ),
                )}
              </Table.Summary.Row>
            )
          }
        />
      </ConfigProvider>
    </section>
  );
}
export function ReceiptTotals({ receipt }: { receipt: InboundReceipt }) {
  const sum = receiptAmounts(receipt.lines);
  return (
    <Typography.Text strong aria-label={text.totals}>
      {receipt.lines.length} 行 · {sum.packages} 包 · {tonnes(sum.grams)} 吨
    </Typography.Text>
  );
}
