import { Link, useLocation, useNavigate } from '@umijs/max';
import { OverflowText } from '../OverflowText';
import type { ReactNode } from 'react';
import { Button, Tooltip } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { internalDestination, listDestination } from '../../features/outbound/list-route';

const RETURN_HOVER_DELAY_SECONDS = 0.3;
const SCROLL_PREFIX = 'wms:list-scroll:';

/** P8-L：跳详情前记录列表表内滚动位置，返回时恢复。 */
function rememberListScroll(pathname: string, search: string) {
  const body = document.querySelector<HTMLElement>('[data-table-resize-root] .ant-table-body');
  if (body) sessionStorage.setItem(SCROLL_PREFIX + pathname + search, String(body.scrollTop));
}

export function ListDetailLink({ to, children }: { to: string; children: ReactNode }) {
  const location = useLocation();
  const state = { listReturn: internalDestination(location.pathname + location.search + location.hash) };
  const onClick = () => rememberListScroll(location.pathname, location.search);
  if (typeof children === 'string')
    return <OverflowText text={children} link={<Link to={to} state={state} onClick={onClick} />} />;
  return (
    <Link to={to} state={state} onClick={onClick}>
      {children}
    </Link>
  );
}

/** P8-L：预览/详情页 footer 的主操作导航按钮；同样携带 listReturn，不用裸 href。 */
export function ListDetailButton({ to, children }: { to: string; children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <Button
      type="primary"
      onClick={() => {
        rememberListScroll(location.pathname, location.search);
        navigate(to, {
          state: { listReturn: internalDestination(location.pathname + location.search + location.hash) },
        });
      }}
    >
      {children}
    </Button>
  );
}
function useListDestination(fallback: string) {
  const { state }: { state: unknown } = useLocation();
  const value = state && typeof state === 'object' && 'listReturn' in state ? state.listReturn : undefined;
  return listDestination(value, fallback);
}

export function ListBackLink({ fallback, children }: { fallback: string; children: ReactNode }) {
  return <Link to={useListDestination(fallback)}>{children}</Link>;
}

export function DetailBackArrow({ fallback, label }: { fallback: string; label: string }) {
  const to = useListDestination(fallback);
  return (
    <Tooltip title={label} placement="bottom" mouseEnterDelay={RETURN_HOVER_DELAY_SECONDS} trigger={['hover', 'focus']}>
      <Link className="document-back-arrow" to={to} aria-label={label}>
        <ArrowLeftOutlined aria-hidden />
      </Link>
    </Tooltip>
  );
}
