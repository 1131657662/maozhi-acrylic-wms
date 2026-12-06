import { DocumentSummaryRow } from '../../components/DocumentSummaryRow';
import { OverflowText } from '../../components/OverflowText';
import { objectCopy as copy } from './object-copy';
import {
  ConfigProvider,
  Form,
  Input,
  InputNumber,
  Select,
  Table,
  Typography,
  Flex,
  theme,
  type FormInstance,
} from 'antd';
import {
  OUTBOUND_ACTUAL_MAX_GRAMS,
  OUTBOUND_ACTUAL_MAX_PACKAGES,
  documentExtraCopy,
  tonnes,
  type LineDisposition,
  type OutboundBucketOptionsLine,
  type ShipmentQuantity,
} from '@wms/contracts';
import type { ActualForm } from './actual-form';
import { BucketActualValue, BucketLinePicker, type ActualLineInfo } from './bucket-picker';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';
import { ShipmentDifference } from './shipment-difference';

export type { ActualForm } from './actual-form';
interface Props {
  lines: ShipmentQuantity[];
  form?: FormInstance<ActualForm>;
  /** P3-3a：出库行批次/等级/计量说明（按 lineId 查计划行；只读详情展示，录入行不显示）。 */
  lineMeasures?: ReadonlyMap<string, string>;
  /** P3-3b2a：行计量模式/型号，用于决定按件重行是否展示桶选择；缺省按包/吨处理。 */
  lineInfo?: ReadonlyMap<string, ActualLineInfo>;
  /** P3-3b2a：只读候选桶（按 lineId）；确认时服务端加锁复核。 */
  bucketOptions?: ReadonlyMap<string, OutboundBucketOptionsLine>;
  /** P5-1：已结束待发的行不再接受新的装车登记。 */
  lockedLineIds?: ReadonlySet<string>;
}

export function ActualLines({ lines, form, lineMeasures, lineInfo, bucketOptions, lockedLineIds }: Props) {
  const { token } = theme.useToken();
  const pieceMode = (line: ShipmentQuantity) => lineInfo?.get(line.lineId)?.measureMode === 'piece_weight';
  const bucketRows = form
    ? lines
        .map((line, index) => ({ line, index, info: lineInfo?.get(line.lineId) }))
        .filter((row) => row.info?.measureMode === 'piece_weight')
    : [];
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
        expandable={
          bucketRows.length
            ? {
                expandedRowKeys: bucketRows.map((row) => row.line.lineId),
                showExpandColumn: false,
                expandedRowRender: (line) => {
                  const row = bucketRows.find((item) => item.line.lineId === line.lineId)!;
                  return (
                    <BucketLinePicker
                      line={line}
                      index={row.index}
                      info={row.info}
                      options={bucketOptions?.get(line.lineId)}
                    />
                  );
                },
              }
            : undefined
        }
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
            title: text.disposition,
            width: ui.stateWidth,
            onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            // P5-0 R1：对象页表格默认 nowrap；状态列允许换行，提示不越出单元格。
            onCell: () => ({ style: { whiteSpace: 'normal' } }),
            render: (_, line, index) =>
              form ? (
                <ActualStateCell index={index} piece={pieceMode(line)} locked={lockedLineIds?.has(line.lineId)} />
              ) : (
                <Typography.Text type="secondary">{text.dispositionUnrecorded}</Typography.Text>
              ),
          },
          {
            title: text.actual,
            width: ui.inputWidth,
            render: (_, line, index) =>
              !form ? (
                text.empty
              ) : pieceMode(line) ? (
                <BucketActualValue index={index} options={bucketOptions?.get(line.lineId)} />
              ) : (
                <ActualInputs index={index} disabled={lockedLineIds?.has(line.lineId)} />
              ),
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
              form ? (
                <ShipmentDifference
                  line={line}
                  form={form}
                  index={index}
                  bucket={pieceMode(line) ? bucketOptions?.get(line.lineId) : undefined}
                />
              ) : (
                text.empty
              ),
          },
        ]}
      />
    </ConfigProvider>
  );
}

function useDisposition(index: number): LineDisposition {
  const form = Form.useFormInstance<ActualForm>();
  return (Form.useWatch(['lines', index, 'lineDisposition'], form) as LineDisposition | undefined) ?? 'unrecorded';
}

function ActualStateCell({ index, piece, locked }: { index: number; piece: boolean; locked?: boolean }) {
  const { token } = theme.useToken();
  const disposition = useDisposition(index);
  return (
    <Flex vertical gap={token.marginXXS}>
      <Form.Item name={['lines', index, 'lineDisposition']} noStyle>
        <Select<LineDisposition>
          aria-label={`${text.disposition} ${index + 1}`}
          allowClear
          disabled={locked}
          style={{ width: '100%' }}
          placeholder={text.dispositionPlaceholder}
          options={[...text.dispositionChoices]}
        />
      </Form.Item>
      {disposition === 'not_shipped' && (
        <Form.Item name={['lines', index, 'notShippedReason']} noStyle>
          <Input
            aria-label={`${text.notShippedReason} ${index + 1}`}
            placeholder={text.notShippedReasonPlaceholder}
            maxLength={ui.reasonMax}
            disabled={locked}
            style={{ width: '100%' }}
          />
        </Form.Item>
      )}
      {disposition === 'not_shipped' && (
        <Typography.Text type="secondary" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
          {text.notShippedHint}
        </Typography.Text>
      )}
      {disposition === 'weight_pending' && (
        <Typography.Text type="secondary" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
          {text.weightPendingHint}
        </Typography.Text>
      )}
      {disposition === 'unrecorded' && piece && (
        <Typography.Text type="secondary" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
          {text.unrecordedHint}
        </Typography.Text>
      )}
    </Flex>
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

function ActualInputs({ index, disabled: locked }: { index: number; disabled?: boolean }) {
  const disposition = useDisposition(index);
  const disabled = disposition === 'not_shipped' || locked;
  return (
    <Flex vertical gap="small">
      <Form.Item name={['lines', index, 'actualPackages']} noStyle>
        <InputNumber
          aria-label={`${text.packages} ${index + 1}`}
          placeholder={text.blank}
          min={0}
          max={OUTBOUND_ACTUAL_MAX_PACKAGES}
          precision={0}
          suffix={text.packageUnit}
          disabled={disabled}
        />
      </Form.Item>
      <Form.Item name={['lines', index, 'actualWeightTonnes']} noStyle>
        <InputNumber
          aria-label={`${text.tonnes} ${index + 1}`}
          placeholder={text.blank}
          min={0}
          max={OUTBOUND_ACTUAL_MAX_GRAMS / ui.gramsPerTonne}
          precision={ui.tonnePrecision}
          step={ui.tonneStep}
          suffix={text.tonneUnit}
          disabled={disabled}
        />
      </Form.Item>
    </Flex>
  );
}
