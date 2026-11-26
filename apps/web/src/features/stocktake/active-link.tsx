import { Link } from '@umijs/max';
import { theme, Tooltip } from 'antd';
import { AuditOutlined } from '@ant-design/icons';
import { workbenchCopy as copy } from '@wms/contracts';
import { useWorkbench } from '../workbench/use-workbench';
import { useSession } from '../auth/use-session';

export function ActiveStocktakeLink({ collapsed }: { collapsed?: boolean }) {
  const { token } = theme.useToken();
  const { data: session } = useSession();
  const { data, error } = useWorkbench(true);
  const active = data?.pending.data?.stocktake;
  if (!session) return null;
  const target = active?.count.value === 1 ? active.items[0]!.href : '/stocktakes?status=counting';
  const state = target.startsWith('/stocktakes/') ? { listReturn: '/stocktakes?status=counting' } : undefined;
  const label =
    error || (data && !active) ? copy.stocktakeUnknown : `${copy.stocktake}（${active?.count.value ?? '…'}）`;
  if (collapsed)
    return (
      <Tooltip title={label} placement="right" trigger={['hover', 'focus']}>
        <Link to={target} state={state} aria-label={label} data-testid="active-stocktakes">
          <AuditOutlined aria-hidden />
        </Link>
      </Tooltip>
    );
  return (
    <Link
      to={target}
      state={state}
      data-testid="active-stocktakes"
      style={{ display: 'block', padding: token.paddingSM, fontWeight: token.fontWeightStrong, whiteSpace: 'normal' }}
    >
      {label}
    </Link>
  );
}
