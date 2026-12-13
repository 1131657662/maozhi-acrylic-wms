import { ExportOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { Link } from '@umijs/max';
import { tonnes, type Detail } from '@wms/contracts';
import { Button, Form, Space, Tag, theme } from 'antd';
import type { CSSProperties, ReactNode } from 'react';
import { businessCopy } from '../../business-copy';
import { StatusTag } from '../../components/StatusTag';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { planEditorCopy as text } from './editor-copy';
import '../inbound/editor.css';
import './editor.css';

export function PlanFrame({ order, children, draftPanel }: { order?: Detail; children: ReactNode; draftPanel?: ReactNode }) {
  const { token } = theme.useToken();
  const hint = order?.status === 'partially_shipped' ? text.partial : order ? text.open : businessCopy.outboundEditor1;
  return (
    <PageContainer
      className="receipt-editor plan-editor"
      style={{ ...createDesignCssVariables(token), '--receipt-shadow': token.boxShadowTertiary } as CSSProperties}
      title={
        <h1>
          <ExportOutlined />
          {order ? text.editTitle : text.newTitle}
        </h1>
      }
      tags={order ? <StatusTag status={order.status} /> : <Tag>{text.newState}</Tag>}
      extra={[draftPanel, <Link key="back" to={order ? '/outbound/' + order.id : '/outbound'}>{order ? text.backDetail : text.backList}</Link>]}
      content={
        <div className="receipt-context">
          <strong>{order?.orderNo ?? text.number}</strong>
          <span>{hint}</span>
        </div>
      }
    >
      {children}
    </PageContainer>
  );
}

type Quantity = { plannedPackages?: number; plannedWeightTonnes?: number };
function PlanTotals({ order }: { order?: Detail }) {
  const form = Form.useFormInstance();
  const rows: Quantity[] = Form.useWatch('lines', form) ?? [];
  const locked = order?.status === 'open';
  const count = order?.lines.length ?? rows.length;
  const packages = locked
    ? order.lines.reduce((n, l) => n + l.plannedPackages, 0)
    : rows.reduce((n, l) => n + (l?.plannedPackages ?? 0), 0);
  const grams = locked
    ? order.lines.reduce((n, l) => n + l.plannedWeightGrams, 0)
    : rows.reduce((n, l) => n + Math.round((l?.plannedWeightTonnes ?? 0) * 1_000_000), 0);
  return (
    <div className="receipt-totals" aria-live="polite">
      <strong>{order?.status === 'partially_shipped' ? text.totalTrial : text.total}</strong>
      <span>{count} 行</span>
      <span>{packages} 包</span>
      <span>{tonnes(grams)} 吨</span>
    </div>
  );
}
export function PlanFooter({
  order,
  busy,
  blocked,
  cancel,
  onSaveDraft,
}: {
  order?: Detail;
  busy: boolean;
  blocked: boolean;
  cancel: () => void;
  onSaveDraft: () => void;
}) {
  return (
    <footer className="receipt-submit">
      <PlanTotals order={order} />
      <Space>
        <Button disabled={busy} onClick={onSaveDraft}>
          {text.saveDraft}
        </Button>
        <Button disabled={busy} onClick={cancel}>
          {text.cancel}
        </Button>
        <Button type="primary" htmlType="submit" loading={busy} disabled={busy || blocked}>
          {order ? text.save : text.create}
        </Button>
      </Space>
    </footer>
  );
}
