import { Alert, Tag, Typography, Flex } from 'antd';
import { tonnes, type ActualQuantity, type LineDisposition, type ShipmentList } from '@wms/contracts';
import { gramsToKilograms } from '../document-lines/measure-format';
import { VehicleField } from '../master-data/vehicle-field';
import { shipmentCopy as text } from './shipment-copy';
import { ShipmentDifferenceValue } from './shipment-difference';

export function ActualConfirmContent({
  data,
  lines,
  tripLabel,
  confirmBlock,
}: {
  data: ShipmentList;
  lines: ActualQuantity[];
  tripLabel?: string;
  confirmBlock?: string | null;
}) {
  const disposition = (line: ActualQuantity): LineDisposition => line.lineDisposition ?? 'unrecorded';
  const shipped = lines.filter((line) => disposition(line) === 'shipped');
  const notShipped = lines.filter((line) => disposition(line) === 'not_shipped');
  const pending = lines.length - shipped.length - notShipped.length;
  const incomplete = shipped.filter((line) => line.actualPackages == null || line.actualWeightGrams == null);
  const blocking = pending + incomplete.length;
  // P5-0：只有 shipped 行进入本次合计；not_shipped 保留本趟 0/0 记录，pending 行不参与。
  const packages = shipped.reduce((sum, line) => sum + (line.actualPackages ?? 0), 0);
  const grams = shipped.reduce((sum, line) => sum + (line.actualWeightGrams ?? 0), 0);
  return (
    <Flex vertical gap="middle">
      {tripLabel && (
        <Typography.Text strong data-testid="confirm-trip-label">
          {tripLabel}
        </Typography.Text>
      )}
      <VehicleField />
      <Typography.Text strong>
        {incomplete.length
          ? text.totalPending(shipped.length, notShipped.length)
          : text.total(shipped.length, text.quantity(packages, grams), notShipped.length)}
      </Typography.Text>
      {lines.map((line, index) =>
        disposition(line) === 'shipped' ? (
          <div key={line.lineId} data-testid={`confirm-shipped-${line.lineId}`}>
            <div>
              <Typography.Text>{data.lines[index]!.productName}</Typography.Text>
            </div>
            <Typography.Text>
              {line.actualPackages != null && line.actualWeightGrams != null
                ? text.quantity(line.actualPackages, line.actualWeightGrams)
                : `${text.quantityPartial(line.actualPackages ?? null, line.actualWeightGrams ?? null)}${text.incompleteTag}`}
            </Typography.Text>
            {line.buckets?.length ? (
              <div data-testid="confirm-bucket-lines">
                <Typography.Text type="secondary">
                  {text.bucketBreakdown(
                    line.buckets
                      .map(
                        (bucket) =>
                          `${gramsToKilograms(bucket.pieceWeightGrams)} kg × ${bucket.pieces} ${text.pieceUnit}（${tonnes(bucket.pieces * bucket.pieceWeightGrams)} 吨）`,
                      )
                      .join('、'),
                  )}
                </Typography.Text>
              </div>
            ) : null}
            {line.actualPackages != null && line.actualWeightGrams != null && (
              <div>
                <Typography.Text type="secondary">
                  {text.difference}：
                  <ShipmentDifferenceValue
                    packages={line.actualPackages - data.lines[index]!.remainingPackages}
                    grams={line.actualWeightGrams - data.lines[index]!.remainingWeightGrams}
                  />
                </Typography.Text>
              </div>
            )}
            {line.overageReason && (
              <Typography.Text>
                {text.reason}：{line.overageReason}
              </Typography.Text>
            )}
          </div>
        ) : disposition(line) === 'not_shipped' ? (
          <div key={line.lineId} data-testid={`confirm-not-shipped-${line.lineId}`}>
            <Typography.Text>{data.lines[index]!.productName}</Typography.Text> <Tag>{text.notShipped}</Tag>
            <div>
              <Typography.Text type="secondary">
                {line.notShippedReason?.trim() || text.notShippedNoReason}
              </Typography.Text>
            </div>
          </div>
        ) : (
          <div key={line.lineId} data-testid={`confirm-pending-${line.lineId}`}>
            <Typography.Text>{data.lines[index]!.productName}</Typography.Text>{' '}
            <Tag color="warning">
              {disposition(line) === 'weight_pending' ? text.weightPending : text.dispositionUnrecorded}
            </Tag>
          </div>
        ),
      )}
      {blocking > 0 ? (
        <Alert type="warning" showIcon title={text.confirmMissing(blocking)} />
      ) : (
        <Alert type="warning" title={text.notice(data.nextSeq)} />
      )}
      {confirmBlock && <Alert type="error" showIcon title={confirmBlock} data-testid="confirm-blocked" />}
    </Flex>
  );
}
