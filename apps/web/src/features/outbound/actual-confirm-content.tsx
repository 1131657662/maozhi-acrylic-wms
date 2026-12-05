import { Alert, Tag, Typography, Flex } from 'antd';
import { tonnes, type ActualQuantity, type LineDisposition, type ShipmentList } from '@wms/contracts';
import { gramsToKilograms } from '../document-lines/measure-format';
import { VehicleField } from '../master-data/vehicle-field';
import { shipmentCopy as text } from './shipment-copy';
import { ShipmentDifferenceValue } from './shipment-difference';

export function ActualConfirmContent({ data, lines }: { data: ShipmentList; lines: ActualQuantity[] }) {
  const disposition = (line: ActualQuantity): LineDisposition => line.lineDisposition ?? 'unrecorded';
  const shipped = lines.filter((line) => disposition(line) === 'shipped');
  const notShipped = lines.filter((line) => disposition(line) === 'not_shipped');
  const pending = lines.length - shipped.length - notShipped.length;
  // P5-0：只有 shipped 行进入本次合计；not_shipped 保留本趟 0/0 记录，pending 行不参与。
  const packages = shipped.reduce((sum, line) => sum + (line.actualPackages ?? 0), 0);
  const grams = shipped.reduce((sum, line) => sum + (line.actualWeightGrams ?? 0), 0);
  return (
    <Flex vertical gap="middle">
      <VehicleField />
      <Typography.Text strong>
        {text.total(shipped.length, text.quantity(packages, grams), notShipped.length)}
      </Typography.Text>
      {pending > 0 && <Alert type="warning" showIcon title={text.confirmPending(pending)} />}
      {lines.map((line, index) =>
        disposition(line) === 'shipped' ? (
          <div key={line.lineId} data-testid={`confirm-shipped-${line.lineId}`}>
            <div>
              <Typography.Text>{data.lines[index]!.productName}</Typography.Text>
            </div>
            <Typography.Text>{text.quantity(line.actualPackages ?? 0, line.actualWeightGrams ?? 0)}</Typography.Text>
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
            <div>
              <Typography.Text type="secondary">
                {text.difference}：
                <ShipmentDifferenceValue
                  packages={(line.actualPackages ?? 0) - data.lines[index]!.remainingPackages}
                  grams={(line.actualWeightGrams ?? 0) - data.lines[index]!.remainingWeightGrams}
                />
              </Typography.Text>
            </div>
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
      <Alert type="warning" title={text.notice(data.nextSeq)} />
    </Flex>
  );
}
