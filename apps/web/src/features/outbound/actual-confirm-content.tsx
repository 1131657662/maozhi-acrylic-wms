import { Alert, Typography, Flex } from 'antd';
import { tonnes, type ActualQuantity, type ShipmentList } from '@wms/contracts';
import { gramsToKilograms } from '../document-lines/measure-format';
import { VehicleField } from '../master-data/vehicle-field';
import { shipmentCopy as text } from './shipment-copy';
import { ShipmentDifferenceValue } from './shipment-difference';

export function ActualConfirmContent({ data, lines }: { data: ShipmentList; lines: ActualQuantity[] }) {
  const active = lines.filter((line) => line.actualPackages || line.actualWeightGrams);
  // P5-0 契约允许空白为 null；P5-0 Web 四态界面由 t4 替换，这里只防止把 null 参与数值运算。
  const packages = lines.reduce((sum, line) => sum + (line.actualPackages ?? 0), 0);
  const grams = lines.reduce((sum, line) => sum + (line.actualWeightGrams ?? 0), 0);
  return (
    <Flex vertical gap="middle">
      <VehicleField />
      <Typography.Text strong>{text.total(active.length, text.quantity(packages, grams))}</Typography.Text>
      {lines.map((line, index) =>
        line.actualPackages || line.actualWeightGrams ? (
          <div key={line.lineId}>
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
        ) : null,
      )}
      <Alert type="warning" title={text.notice(data.nextSeq)} />
    </Flex>
  );
}
