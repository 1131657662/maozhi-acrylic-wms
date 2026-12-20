import { Alert, Flex, Form, Select, Table, Tag, Typography } from 'antd';
import type { TableColumnsType } from 'antd';
import {
  tonnes,
  type ActualQuantity,
  type BucketGroup,
  type LineDisposition,
  type OutboundBucketOptionsLine,
  type ShipmentList,
} from '@wms/contracts';
import { ProForm } from '@ant-design/pro-components';
import { gramsToKilograms } from '../document-lines/measure-format';
import { ContainerNoField } from '../inbound/container-field';
import { VehicleInput } from '../master-data/vehicle-field';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';
import { ShipmentDifferenceValue } from './shipment-difference';
import { bucketBatchLabel } from './bucket-picker';

type Row = ActualQuantity & { index: number };

function disposition(line: ActualQuantity): LineDisposition {
  return line.lineDisposition ?? 'unrecorded';
}

function Quantity({ packages, grams }: { packages: number; grams: number }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        lineHeight: 'var(--wms-line-height-auxiliary)',
      }}
    >
      <span>
        {packages} {text.packageUnit}
      </span>
      <span>
        {tonnes(grams)} {text.tonneUnit}
      </span>
    </span>
  );
}

function difference(line: Row, data: ShipmentList) {
  const planned = data.lines[line.index]!;
  if (line.actualPackages == null || line.actualWeightGrams == null) return text.empty;
  return (
    <ShipmentDifferenceValue
      packages={line.actualPackages - planned.remainingPackages}
      grams={line.actualWeightGrams - planned.remainingWeightGrams}
    />
  );
}

/** 把 bucketGroups 的实际 (batchId, grade) 解析为业务批号文本/等级（不显示 UUID、不套用计划行值）。 */
function bucketGroupItems(groups: BucketGroup[], options: OutboundBucketOptionsLine | undefined): string[] {
  return groups.flatMap((group) => {
    const sample = options?.buckets.find(
      (bucket) => (bucket.batchId ?? null) === (group.batchId ?? null) && (bucket.grade?.trim() || null) === (group.grade?.trim() || null),
    );
    const batchId = group.batchId ?? null;
    const batch = batchId == null ? text.bucketUnbatched : sample ? bucketBatchLabel(sample) : text.bucketBatchMissing;
    const grade = group.grade?.trim() || text.bucketUngraded;
    return group.amounts.map(
      ([pieceWeightGrams, pieces]) =>
        `${batch} · ${grade} · ${gramsToKilograms(pieceWeightGrams)} kg × ${pieces} ${text.pieceUnit}（${tonnes(pieces * pieceWeightGrams)} 吨）`,
    );
  });
}

function ActualCell({ line, bucketOptions }: { line: Row; bucketOptions?: ReadonlyMap<string, OutboundBucketOptionsLine> }) {
  if (disposition(line) === 'not_shipped')
    return (
      <span>
        <Tag>{text.notShipped}</Tag>
      </span>
    );
  if (line.actualPackages == null || line.actualWeightGrams == null)
    return (
      <Typography.Text type="warning">
        {text.quantityPartial(line.actualPackages ?? null, line.actualWeightGrams ?? null)}
        {text.incompleteTag}
      </Typography.Text>
    );
  const bucketItems = line.bucketGroups?.length
    ? bucketGroupItems(line.bucketGroups, bucketOptions?.get(line.lineId))
    : [];
  return (
    <div data-testid={`confirm-shipped-${line.lineId}`}>
      <Quantity packages={line.actualPackages} grams={line.actualWeightGrams} />
      {bucketItems.length ? (
        <Typography.Text type="secondary" data-testid="confirm-bucket-lines">
          {text.bucketBreakdown(bucketItems.join('、'))}
        </Typography.Text>
      ) : null}
    </div>
  );
}

function ReasonCell({ line }: { line: Row }) {
  if (disposition(line) === 'not_shipped')
    return (
      <Typography.Text type="secondary" data-testid={`confirm-not-shipped-${line.lineId}`}>
        {line.notShippedReason?.trim() || text.notShippedNoReason}
      </Typography.Text>
    );
  if (!line.overageReason?.trim()) return <Typography.Text type="secondary">{text.empty}</Typography.Text>;
  return (
    <Typography.Text>
      {text.reason}：{line.overageReason}
    </Typography.Text>
  );
}

export function ActualConfirmContent({
  data,
  lines,
  bucketOptions,
  tripLabel,
  confirmBlock,
  subtitle,
  containerReady,
}: {
  data: ShipmentList;
  lines: ActualQuantity[];
  bucketOptions?: ReadonlyMap<string, OutboundBucketOptionsLine>;
  tripLabel?: string;
  confirmBlock?: string | null;
  subtitle?: string;
  containerReady: boolean;
}) {
  const form = Form.useFormInstance();
  const shipped = lines.filter((line) => disposition(line) === 'shipped');
  const notShipped = lines.filter((line) => disposition(line) === 'not_shipped');
  const pending = lines.length - shipped.length - notShipped.length;
  const incomplete = shipped.filter((line) => line.actualPackages == null || line.actualWeightGrams == null);
  const blocking = pending + incomplete.length;
  // P5-0：只有 shipped 行进入本次合计；not_shipped 保留本趟 0/0 记录，pending 行不参与。
  const packages = shipped.reduce((sum, line) => sum + (line.actualPackages ?? 0), 0);
  const grams = shipped.reduce((sum, line) => sum + (line.actualWeightGrams ?? 0), 0);
  const rows: Row[] = lines
    .map((line, index) => ({ ...line, index }))
    .filter((line) => disposition(line) !== 'unrecorded');
  const columns: TableColumnsType<Row> = [
    { title: text.confirmLineNo, width: ui.confirmRowWidth, align: 'right', render: (_, line) => line.index + 1 },
    {
      title: text.confirmProduct,
      width: ui.confirmProductWidth,
      ellipsis: true,
      render: (_, line) => data.lines[line.index]!.productName,
    },
    {
      title: text.confirmPendingQuantity,
      width: ui.confirmPendingWidth,
      align: 'right',
      render: (_, line) => {
        const planned = data.lines[line.index]!;
        return <Quantity packages={planned.remainingPackages} grams={planned.remainingWeightGrams} />;
      },
    },
    {
      title: text.confirmActualQuantity,
      width: ui.confirmActualWidth,
      align: 'right',
      render: (_, line) => <ActualCell line={line} bucketOptions={bucketOptions} />,
    },
    {
      title: text.confirmDifference,
      width: ui.confirmDifferenceWidth,
      align: 'right',
      render: (_, line) => difference(line, data),
    },
    {
      title: text.confirmReason,
      width: ui.confirmReasonWidth,
      render: (_, line) => <ReasonCell line={line} />,
    },
  ];
  const totals: [string, string][] = [
    [text.confirmPlan, text.quantity(data.plannedPackages, data.plannedWeightGrams)],
    [text.confirmShipped, text.quantity(data.effectivePackages, data.effectiveWeightGrams)],
    [text.confirmPending, text.quantity(data.remainingPackages, data.remainingWeightGrams)],
    [
      text.confirmActual,
      incomplete.length ? text.confirmPendingValue : text.quantity(packages, grams),
    ],
  ];
  return (
    <Flex vertical gap="middle">
      {subtitle ? (
        <Typography.Text type="secondary" data-testid="confirm-subtitle">
          {subtitle}
        </Typography.Text>
      ) : null}
      {tripLabel && (
        <Typography.Text strong data-testid="confirm-trip-label">
          {tripLabel}
        </Typography.Text>
      )}
      <dl
        data-testid="confirm-totals"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 16, margin: 0 }}
      >
        {totals.map(([label, value]) => (
          <div key={label}>
            <dt style={{ color: 'var(--wms-color-text-secondary)', fontSize: 12 }}>{label}</dt>
            <dd style={{ margin: 0, fontWeight: 600, whiteSpace: 'nowrap' }}>{value}</dd>
          </div>
        ))}
      </dl>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 'var(--wms-space-16, 16px)',
        }}
      >
        <ProForm.Item
          name="vehicleNo"
          label={text.confirmVehicle}
          rules={[{ required: true, whitespace: true }]}
        >
          <VehicleInput placeholder={text.vehiclePlaceholder} />
        </ProForm.Item>
        <ContainerNoField label={text.confirmContainer} placeholder={text.containerHint} />
        {containerReady && (
          <ProForm.Item
            name="containerType"
            label={text.confirmContainerType}
            dependencies={['containerNo']}
            rules={[
              {
                validator: async (_, value) => {
                  const containerNo = String(form.getFieldValue('containerNo') ?? '').trim();
                  if (containerNo && !value) throw new Error(text.containerTypeRequired);
                },
              },
            ]}
          >
            <Select
              allowClear
              aria-label={text.confirmContainerType}
              placeholder={text.containerTypePlaceholder}
              options={[...text.containerTypeOptions]}
            />
          </ProForm.Item>
        )}
      </div>
      <Typography.Text strong data-testid="confirm-total-line">
        {incomplete.length
          ? text.totalPending(shipped.length, notShipped.length)
          : text.total(shipped.length, text.quantity(packages, grams), notShipped.length)}
      </Typography.Text>
      <Table<Row>
        rowKey="lineId"
        size="small"
        pagination={false}
        dataSource={rows}
        columns={columns}
        tableLayout="fixed"
        scroll={{ y: ui.confirmTableHeight }}
        locale={{ emptyText: text.confirmEmpty }}
        data-testid="confirm-lines"
      />
      {blocking > 0 ? (
        <Alert type="warning" showIcon title={text.confirmMissing(blocking)} />
      ) : (
        <Alert type="warning" title={text.notice(data.nextSeq)} />
      )}
      {confirmBlock && <Alert type="error" showIcon title={confirmBlock} data-testid="confirm-blocked" />}
    </Flex>
  );
}
