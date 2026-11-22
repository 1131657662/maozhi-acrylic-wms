import { useQueryClient } from '@tanstack/react-query';
import type { WebOutboundRow } from '@wms/contracts';
import { webListKeys } from '../web-lists/keys';
import { shipmentCopy as text } from './shipment-copy';
import type { CSSProperties } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import '../inbound/object-page.css';
import './object-page.css';
import { useLocation, useParams } from '@umijs/max';
import { Alert, Button, Skeleton, theme } from 'antd';
import { useOrder } from './use-order';
import { Confirm } from './confirm';
import { ListBackLink } from '../../components/BusinessList/navigation';
import { receiptAnchor } from './list-copy';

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
    <div
      id={receiptAnchor}
      className="receipt-object outbound-object"
      style={createDesignCssVariables(token) as CSSProperties}
    >
      <Confirm key={order.id} order={order} readOnly={readOnly} />
    </div>
  );
}
