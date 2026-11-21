import { useQueryClient } from '@tanstack/react-query';
import type { WebOutboundRow } from '@wms/contracts';
import { webListKeys } from '../web-lists/keys';
import { shipmentCopy as text } from './shipment-copy';
import { DateCorrectionPanel } from '../date-corrections/panel';
import { ExportOutlined } from '@ant-design/icons';
import { documentExtraCopy } from '@wms/contracts';
import { Link, useLocation, useParams } from '@umijs/max';
import { Alert, Button, Collapse, Skeleton, Space, Tag, theme } from 'antd';
import { ProDescriptions } from '@ant-design/pro-components';
import { billTypeText, snapshotText } from '@wms/contracts';
import { useOrder } from './use-order';
import { StatusNotice, StatusTag } from '../../components/StatusTag';
import { Facts } from './facts';
import { Confirm } from './confirm';
import { formatTime } from '../../lib/format-time';
import { ListBackLink } from '../../components/BusinessList/navigation';
import { LifecyclePanel } from '../document-lifecycle/panel';
import { CorrectionSummaryPanel } from '../corrections/summary';
import { CorrectionDetailActions } from '../corrections/detail-actions';
import { ObjectAuditTimeline } from '../audit/events';
import { outboundListCopy, receiptAnchor } from './list-copy';

export function OrderDetail() {
  const client = useQueryClient();
  const { hash } = useLocation();
  const { token } = theme.useToken();
  const { id = '' } = useParams();
  const { data: order, isLoading: isLoadingOrder, error: orderError, refetch: reloadOrder } = useOrder(id);
  const back = <ListBackLink fallback="/outbound">← 返回出库列表</ListBackLink>;
  if (orderError || !order) {
    const cachedNo = client
      .getQueriesData<{ items: WebOutboundRow[] }>({ queryKey: webListKeys.outbound._def })
      .flatMap(([, page]) => page?.items ?? [])
      .find((row) => row.id === id)?.orderNo;
    return (
      <section>
        {back}
        <h1>{order?.orderNo ?? cachedNo ?? '出库详情'}</h1>
        {isLoadingOrder ? (
          <Skeleton active />
        ) : (
          <Alert
            type="error"
            title={text.unavailable}
            action={<Button onClick={() => void reloadOrder()}>重试</Button>}
          />
        )}
      </section>
    );
  }
  const readOnly =
    order.historyReadOnly || ['cancelled', 'voided'].includes(order.status) || hash === `#${receiptAnchor}`;
  return (
    <section id={receiptAnchor} style={{ display: 'flex', flexDirection: 'column', gap: token.marginMD }}>
      {back}
      <div className="page-title">
        <div>
          <span className="eyebrow">出库详情</span>
          <h1>
            <ExportOutlined aria-hidden style={{ fontSize: token.fontSizeLG, marginInlineEnd: token.marginXS }} />
            {order.orderNo}
          </h1>
        </div>
        <Space>
          {!readOnly && ['open', 'partially_shipped'].includes(order.status) && (
            <Link to={`/outbound/${order.id}/edit`}>
              <Button>编辑计划</Button>
            </Link>
          )}
          <StatusTag status={order.status} />
          {readOnly && (
            <Tag>{order.historyReadOnly ? outboundListCopy.historyReceipt : outboundListCopy.readOnlyReceipt}</Tag>
          )}
        </Space>
      </div>
      <StatusNotice status={order.status} kind="outbound" />
      <Confirm key={order.id} order={order} readOnly={readOnly}>
        <ProDescriptions
          size="small"
          column={3}
          dataSource={order}
          columns={[
            { title: '客户', render: () => snapshotText(order.customerName) },
            { title: '车牌', dataIndex: 'vehicleNo' },
            { title: '备注', dataIndex: 'memo' },
            { title: '仓库', render: () => snapshotText(order.warehouseName) },
            { title: '业务日期', render: () => order.effectiveBusinessDate ?? '未记录' },
          ]}
        />
        <Collapse
          ghost
          size="small"
          items={[
            {
              key: 'extra',
              label: text.details,
              children: (
                <ProDescriptions
                  size="small"
                  column={3}
                  dataSource={order}
                  columns={[
                    { title: documentExtraCopy.billType, render: () => billTypeText('outbound', order.billType) },
                    { title: documentExtraCopy.containerNo, render: () => snapshotText(order.containerNo) },
                    { title: '收货人', render: () => snapshotText(order.shipToName) },
                    { title: '电话', render: () => snapshotText(order.shipToPhone) },
                    { title: '地址', render: () => snapshotText(order.shipToAddress) },

                    { title: outboundListCopy.createdBy, render: () => order.createdBy ?? outboundListCopy.missing },
                    { title: '建单时间', dataIndex: 'createdAt', render: () => formatTime(order.createdAt) },
                  ]}
                />
              ),
            },
          ]}
        />
      </Confirm>
      <Facts order={order} />
      {order.corrections && (
        <CorrectionSummaryPanel summary={order.corrections} number={order.orderNo} createdAt={order.createdAt} />
      )}
      <DateCorrectionPanel readOnly={readOnly} target={{ kind: 'outbound', id: order.id }} />
      <LifecyclePanel readOnly={readOnly} kind="outbound" id={order.id} />
      {!readOnly && (
        <CorrectionDetailActions
          primary={false}
          hideUnavailable
          hidePrint
          kind="outbound"
          id={order.id}
          number={order.orderNo}
          allowed={order.corrections?.allowed ?? false}
        />
      )}
      <ObjectAuditTimeline kind="outbound" id={order.id} />
    </section>
  );
}
