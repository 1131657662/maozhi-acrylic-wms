import { Table, Tag, Typography } from 'antd';
import { isPublicTrial, monthRangeText } from './model';
import { billingCopy as t } from './copy';
import { Money } from './shared';
import type { PublicSnapshot } from './schema';

/**
 * 公开预览的唯一渲染入口：只读取服务端公开白名单内容，不接收内部详情对象，
 * 不渲染内部备注、内部编号或任何审计信息。
 */
export function PublicPreview({
  snapshot,
  title,
  testId = 'billing-public-preview',
}: {
  snapshot: PublicSnapshot;
  title?: string;
  testId?: string;
}) {
  const copy = t.invoices.preview;
  const trial = isPublicTrial(snapshot) || (snapshot.statusLabel ?? '').includes('试算');
  return (
    <div className="billing-preview" data-testid={testId}>
      <div className="billing-preview-head">
        <div className="billing-tag-row">
          <h3 className="billing-preview-title">{title ?? (trial ? copy.title : `${copy.title} · ${snapshot.invoiceNo ?? ''}`)}</h3>
          {trial ? <Tag color="warning">{copy.trialTag}</Tag> : null}
          {snapshot.versionStatusLabel ? <Tag>{snapshot.versionStatusLabel}</Tag> : null}
          {trial ? null : <Tag>{`${copy.version} v${snapshot.versionNo}`}</Tag>}
        </div>
        {trial ? <Typography.Text type="secondary">{copy.noInternal}</Typography.Text> : null}
      </div>

      <dl className="billing-preview-meta">
        <div>
          <dt>{copy.applicant}</dt>
          <dd>{snapshot.ownerName}</dd>
        </div>
        <div>
          <dt>{copy.warehouses}</dt>
          <dd>{snapshot.warehouseNames.length ? snapshot.warehouseNames.join('、') : '—'}</dd>
        </div>
        <div>
          <dt>{copy.months}</dt>
          <dd>{monthRangeText(snapshot.fromMonth, snapshot.toMonth)}</dd>
        </div>
        <div>
          <dt>{copy.algorithm}</dt>
          <dd>{snapshot.algorithmLabel}</dd>
        </div>
        <div>
          <dt>{copy.precision}</dt>
          <dd>{snapshot.precisionLabel}</dd>
        </div>
        <div>
          <dt>{copy.scope}</dt>
          <dd>{snapshot.roundingScopeLabel}</dd>
        </div>
        {!trial && snapshot.confirmedAt ? (
          <div>
            <dt>{copy.confirmedAt}</dt>
            <dd>{snapshot.confirmedAt}</dd>
          </div>
        ) : null}
        {snapshot.previousFinalReceivable !== null && snapshot.previousFinalReceivable !== undefined ? (
          <div>
            <dt>{copy.previousReceivable}</dt>
            <dd>{snapshot.previousFinalReceivable}</dd>
          </div>
        ) : null}
        {snapshot.deltaAmount !== null && snapshot.deltaAmount !== undefined ? (
          <div>
            <dt>{copy.delta}</dt>
            <dd>{snapshot.deltaAmount}</dd>
          </div>
        ) : null}
        {snapshot.correctionReason ? (
          <div>
            <dt>{copy.correctionReason}</dt>
            <dd>{snapshot.correctionReason}</dd>
          </div>
        ) : null}
      </dl>

      <section>
        <h4 className="billing-section-title">{copy.summary}</h4>
        <Table
          size="small"
          rowKey={(row) => `${row.warehouseName ?? ''}-${row.month}-${row.label}-${row.quantity}-${row.unit}`}
          pagination={false}
          scroll={{ x: 620 }}
          dataSource={snapshot.summary}
          locale={{ emptyText: t.settlement.noSummary }}
          columns={[
            { title: copy.columns.warehouse, dataIndex: 'warehouseName', width: 120, render: (value: string | null | undefined) => value || '—' },
            { title: copy.columns.month, dataIndex: 'month', width: 88 },
            { title: copy.columns.label, dataIndex: 'label', width: 140 },
            { title: copy.columns.quantity, dataIndex: 'quantity', width: 80, align: 'right' },
            { title: copy.columns.unit, dataIndex: 'unit', width: 56 },
            { title: copy.columns.unitPrice, dataIndex: 'unitPrice', width: 88, align: 'right', render: (value: string) => value ?? '—' },
            {
              title: copy.columns.amount,
              dataIndex: 'amount',
              width: 112,
              align: 'right',
              render: (value: string) => <Money value={value} />,
            },
          ]}
        />
      </section>

      <section>
        <h4 className="billing-section-title">{copy.extras}</h4>
        <Table
          size="small"
          rowKey={(row) => `${row.occurredOn}-${row.name}-${row.amount}`}
          pagination={false}
          scroll={{ x: 560 }}
          dataSource={snapshot.extras}
          locale={{ emptyText: copy.noExtras }}
          columns={[
            { title: copy.extrasColumns.occurredOn, dataIndex: 'occurredOn', width: 112 },
            { title: copy.extrasColumns.name, dataIndex: 'name', width: 140 },
            { title: copy.extrasColumns.description, dataIndex: 'description', render: (value: string | null | undefined) => value || '—' },
            {
              title: copy.extrasColumns.amount,
              dataIndex: 'amount',
              width: 112,
              align: 'right',
              render: (value: string) => <Money value={value} />,
            },
          ]}
        />
      </section>

      {snapshot.warehouseSubtotals.length > 1 ? (
        <section>
          <h4 className="billing-section-title">{copy.warehouseSubtotals}</h4>
          <Table
            size="small"
            rowKey={(row) => row.warehouseName}
            pagination={false}
            dataSource={snapshot.warehouseSubtotals}
            columns={[
              { title: copy.columns.warehouse, dataIndex: 'warehouseName' },
              {
                title: copy.columns.amount,
                dataIndex: 'amount',
                width: 120,
                align: 'right',
                render: (value: string) => <Money value={value} />,
              },
            ]}
          />
        </section>
      ) : null}

      <div className="billing-stack-tight">
        <div className="billing-preview-total">
          <span>{copy.subtotal}</span>
          <Money value={snapshot.displaySubtotal} />
        </div>
        <div className="billing-preview-total">
          <span>{copy.rounding}</span>
          <Money value={snapshot.roundingAdjustment} />
        </div>
        <div className="billing-preview-total">
          <span>{copy.receivable}</span>
          <Money value={snapshot.finalReceivable} strong />
        </div>
      </div>
    </div>
  );
}
