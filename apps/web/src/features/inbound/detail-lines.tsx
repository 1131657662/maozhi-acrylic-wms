import { ConfigProvider, Table, Typography, theme, type TableColumnsType } from 'antd';
import { documentExtraCopy, tonnes, type InboundReceipt } from '@wms/contracts';
import { receiptEditorCopy as editor } from './editor-copy';
import { detailCopy as text, detailValue } from './detail-copy';
import { receiptAmounts } from './detail-facts';
import { DocumentSummaryRow } from '../../components/DocumentSummaryRow';
import { OverflowText } from '../../components/OverflowText';
import { productLabel } from '../../lib/product-label';
import { CustomFieldLineValues } from '../custom-fields/values';
import { lineMeasureCopy } from '../document-lines/copy';
import { lineMeasureMeta, pieceWeightsText } from '../document-lines/measure-format';
import '../document-lines/line-measure.css';

type Line = InboundReceipt['lines'][number];

/** 详情里的行批次/等级/计量：主行仍显示商品，第二行显示可选维度与逐件重量摘要。 */
function LineProduct({ line }: { line: Line }) {
  const meta = lineMeasureMeta(line);
  const pieces = line.measureMode === 'piece_weight' ? pieceWeightsText(line.pieceWeightsGrams) : null;
  return (
    <div>
      <OverflowText text={productLabel(detailValue(line.productName), line.productCode)} />
      {meta && (
        <Typography.Text type="secondary" className="receipt-line-meta">
          <OverflowText text={meta} />
        </Typography.Text>
      )}
      {pieces && (
        <Typography.Text type="secondary" className="receipt-line-meta">
          <OverflowText text={`${lineMeasureCopy.pieceWeights} ${pieces}`} />
        </Typography.Text>
      )}
    </div>
  );
}
function visibleColumns(lines: Line[]): TableColumnsType<Line> {
  const columns: TableColumnsType<Line> = [
    // P15-D：收起行号/数量列的固定宽度，1280 下明细表不再出现表内横向滚动。
    { title: editor.sequence, key: 'sequence', width: 64, render: (_, __, index) => index + 1 },
    {
      title: editor.product,
      key: 'product',
      ellipsis: { showTitle: false },
      render: (_, line) => <LineProduct line={line} />,
    },
  ];
  if (lines.some((l) => detailValue(l.productModel) !== text.missing))
    columns.push({
      title: text.model,
      key: 'model',
      width: '16%',
      ellipsis: true,
      render: (_, line) => detailValue(line.productModel),
    });
  columns.push(
    { title: editor.packages, key: 'packages', dataIndex: 'packages', align: 'right', width: 64 },
    { title: text.weight, key: 'weight', align: 'right', width: 100, render: (_, line) => tonnes(line.weightGrams) },
  );
  if (lines.some((l) => detailValue(l.memo) !== text.missing))
    columns.push({
      title: documentExtraCopy.lineMemo,
      key: 'memo',
      width: '16%',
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
              <DocumentSummaryRow
                label={text.lineSum(lines.length)}
                labelSpan={2}
                values={columns
                  .slice(2)
                  .map((c) => (c.key === 'packages' ? sum.packages : c.key === 'weight' ? tonnes(sum.grams) : null))}
              />
            )
          }
        />
      </ConfigProvider>
      <CustomFieldLineValues
        objectType="inbound_line"
        lines={lines.map((line, index) => ({
          key: line.id,
          label: `第 ${index + 1} 行 · ${detailValue(line.productName)}`,
          values: line.customFields,
        }))}
      />
    </section>
  );
}
