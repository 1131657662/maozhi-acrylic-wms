import { Card, Col, Descriptions, Row, theme } from 'antd';
import { billTypeText, documentExtraCopy, type InboundReceipt } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { detailCopy as text, detailValue } from './detail-copy';

export function ReceiptInformation({ receipt }: { receipt: InboundReceipt }) {
  const { token } = theme.useToken();
  const groups = [
    [
      text.partyGroup,
      [
        [text.supplier, receipt.supplierName],
        [text.warehouse, receipt.warehouseName],
      ],
    ],
    [
      text.transportGroup,
      [
        [text.deliveryNo, receipt.deliveryNo],
        [text.vehicleNo, receipt.vehicleNo],
        [documentExtraCopy.containerNo, receipt.containerNo],
      ],
    ],
    [
      text.contactGroup,
      [
        [text.sender, receipt.deliveryName],
        [text.phone, receipt.deliveryPhone],
        [text.address, receipt.deliveryAddress],
      ],
    ],
    [
      text.registrationGroup,
      [
        [text.date, receipt.effectiveBusinessDate],
        [documentExtraCopy.billType, receipt.billType ? billTypeText('inbound', receipt.billType) : null],
        [text.creator, receipt.createdBy],
        [text.createdAt, formatTime(receipt.createdAt)],
        [text.memo, receipt.memo],
      ],
    ],
  ] as const;
  return (
    <Card title={text.info} size="small">
      <Row gutter={[token.margin, token.margin]}>
        {groups.map(([title, fields]) => (
          <Col key={title} xs={24} sm={12} xl={6}>
            <section aria-label={title}>
              <h3
                style={{
                  fontSize: token.fontSize,
                  fontWeight: token.fontWeightStrong,
                  margin: 0,
                  marginBottom: token.marginXS,
                }}
              >
                {title}
              </h3>
              <Descriptions
                size="small"
                column={1}
                items={fields.map(([label, value]) => ({ key: label, label, children: detailValue(value) }))}
              />
            </section>
          </Col>
        ))}
      </Row>
    </Card>
  );
}
