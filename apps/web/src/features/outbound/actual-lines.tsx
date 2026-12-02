import { DocumentSummaryRow } from '../../components/DocumentSummaryRow';
import { OverflowText } from '../../components/OverflowText';
import { objectCopy as copy } from './object-copy';
import { ConfigProvider, Form, InputNumber, Table, Typography, Flex, theme, type FormInstance } from 'antd';
import {
  OUTBOUND_ACTUAL_MAX_GRAMS,
  OUTBOUND_ACTUAL_MAX_PACKAGES,
  documentExtraCopy,
  tonnes,
  type ShipmentQuantity,
} from '@wms/contracts';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';
import { ShipmentDifference } from './shipment-difference';

export interface ActualForm {
  lines: { actualPackages?: number | null; actualWeightTonnes?: number | null; overageReason?: string }[];
}
interface Props {
  lines: ShipmentQuantity[];
  form?: FormInstance<ActualForm>;
  /** P3-3a：出库行批次/等级/计量说明（按 lineId 查计划行；只读详情展示，录入行不显示）。 */
  lineMeasures?: ReadonlyMap<string, string>;
}

export function ActualLines({ lines, form, lineMeasures }: Props) {
  const { token } = theme.useToken();
  return (
    <ConfigProvider theme={{ components: { Table: { cellPaddingBlockSM: token.paddingXXS } } }}>
      <Table<ShipmentQuantity>
        rowKey="lineId"
        dataSource={lines}
        pagination={false}
        tableLayout="fixed"
        scroll={{ x: ui.tableWidth }}
        style={{ minWidth: 0 }}
        data-testid="actual-lines"
        className={form ? 'shipment-input-lines' : 'shipment-plan-lines'}
        size="small"
        summary={() =>
          lines.length > 0 && (
            <DocumentSummaryRow
              label={copy.total}
              values={[
                text.quantity(
                  lines.reduce((n, l) => n + l.plannedPackages, 0),
                  lines.reduce((n, l) => n + l.plannedWeightGrams, 0),
                ),
                null,
                null,
                null,
                null,
              ]}
            />
          )
        }
        columns={[
          {
            title: text.product,
            minWidth: ui.productWidth,
            ellipsis: { showTitle: false },
            onHeaderCell: () => ({ style: { minWidth: ui.productWidth, whiteSpace: 'nowrap' } }),
            onCell: () => ({ style: { minWidth: ui.productWidth } }),
            render: (_, line) => <ProductCell line={line} measure={lineMeasures?.get(line.lineId)} />,
          },
          {
            title: text.planLine,
            width: ui.quantityWidth,
            align: 'right',
            onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            render: (_, line) =>
              form ? (
                <QuantityCell packages={line.plannedPackages} grams={line.plannedWeightGrams} />
              ) : (
                text.quantity(line.plannedPackages, line.plannedWeightGrams)
              ),
          },
          {
            title: text.shippedLine,
            width: ui.quantityWidth,
            align: 'right',
            onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            render: (_, line) =>
              form ? (
                <QuantityCell packages={line.effectivePackages} grams={line.effectiveWeightGrams} />
              ) : (
                text.quantity(line.effectivePackages, line.effectiveWeightGrams)
              ),
          },
          {
            title: text.pendingLine,
            width: ui.quantityWidth,
            align: 'right',
            onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            render: (_, line) =>
              form ? (
                <QuantityCell packages={line.remainingPackages} grams={line.remainingWeightGrams} />
              ) : (
                text.quantity(line.remainingPackages, line.remainingWeightGrams)
              ),
          },
          {
            title: text.actual,
            width: ui.inputWidth,
            render: (_, _line, index) => (form ? <ActualInputs index={index} /> : text.empty),
          },
          {
            title: text.difference,
            width: ui.differenceWidth,
            align: 'right',
            onHeaderCell: () => ({ style: { paddingInline: token.paddingXS } }),
            onCell: () => ({
              style: { paddingInline: token.paddingXS, fontSize: token.fontSizeSM, whiteSpace: 'nowrap' },
            }),
            render: (_, line, index) =>
              form ? <ShipmentDifference line={line} form={form} index={index} /> : text.empty,
          },
        ]}
      />
    </ConfigProvider>
  );
}

function ProductCell({ line, measure }: { line: ShipmentQuantity; measure?: string }) {
  const extras = [
    line.contractNo?.trim() ? `${documentExtraCopy.contractNo}：${line.contractNo}` : null,
    line.memo?.trim() ? `${documentExtraCopy.lineMemo}：${line.memo}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div>
      <OverflowText text={line.productName} />
      {measure && (
        <Typography.Text type="secondary">
          <OverflowText text={measure} />
        </Typography.Text>
      )}
      {extras && (
        <Typography.Text type="secondary">
          <OverflowText text={extras} />
        </Typography.Text>
      )}
    </div>
  );
}

function QuantityCell({ packages, grams }: { packages: number; grams: number }) {
  return (
    <>
      <div>
        {packages} {text.packageUnit}
      </div>
      <div>
        {tonnes(grams)} {text.tonneUnit}
      </div>
    </>
  );
}

function ActualInputs({ index }: { index: number }) {
  return (
    <Flex vertical gap="small">
      <Form.Item name={['lines', index, 'actualPackages']} noStyle>
        <InputNumber
          aria-label={`${text.packages} ${index + 1}`}
          placeholder={text.zero}
          min={0}
          max={OUTBOUND_ACTUAL_MAX_PACKAGES}
          precision={0}
          suffix={text.packageUnit}
        />
      </Form.Item>
      <Form.Item name={['lines', index, 'actualWeightTonnes']} noStyle>
        <InputNumber
          aria-label={`${text.tonnes} ${index + 1}`}
          placeholder={text.zero}
          min={0}
          max={OUTBOUND_ACTUAL_MAX_GRAMS / ui.gramsPerTonne}
          precision={ui.tonnePrecision}
          step={ui.tonneStep}
          suffix={text.tonneUnit}
        />
      </Form.Item>
    </Flex>
  );
}
