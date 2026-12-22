import type { ReactNode } from 'react';
import { useLocation } from '@umijs/max';
import { Alert, Button, Space, type AlertProps } from 'antd';
import { friendlyError, presentationFor, type ErrorAction } from '../api/errors';
import { useIsAdmin } from '../features/auth/role-gate';
import { internalDestination } from '../features/outbound/list-route';

/**
 * R1/F25·F26 页内/弹窗错误统一呈现：
 * - 标题/原因/结果级别/动作全部来自 `presentationFor(friendlyError(error))`；
 * - 未知结果保留原因与“查看记录”等入口（新标签打开，不丢失当前页面已填写内容）；
 * - 页面额外上下文（行级明细、保留输入说明）只作追加说明，不替换统一原因。
 */
export function RequestError({
  error,
  retry,
  action,
  title,
  description,
  type,
  ...props
}: Omit<AlertProps, 'title'> & {
  error: unknown;
  retry?: () => unknown;
  title?: ReactNode;
}) {
  const location = useLocation();
  const admin = useIsAdmin();
  const info = friendlyError(error);
  const presentation = presentationFor(info, { isAdmin: admin });
  const loginPath = `/user/login?redirect=${encodeURIComponent(
    internalDestination(location.pathname + location.search + location.hash),
  )}`;
  const buttons: ReactNode[] = [];
  if (!action) {
    for (const item of presentation.actions as ErrorAction[]) {
      if (item.kind === 'link' && item.href) {
        buttons.push(
          <Button
            key={`${item.kind}:${item.href}`}
            size="small"
            aria-label={item.label}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {item.label}
          </Button>,
        );
      } else if (item.kind === 'login') {
        buttons.push(
          <Button key="login" size="small" aria-label={item.label} onClick={() => window.location.assign(loginPath)}>
            {item.label}
          </Button>,
        );
      } else if ((item.kind === 'retry' || item.kind === 'refresh') && retry) {
        buttons.push(
          <Button key={item.kind} size="small" aria-label={item.label} onClick={() => void retry()}>
            {item.label}
          </Button>,
        );
      } else if (item.kind === 'back') {
        buttons.push(
          <Button key="back" size="small" aria-label={item.label} onClick={() => window.history.back()}>
            {item.label}
          </Button>,
        );
      }
      // contact（联系管理员）已写进原因，不渲染无动作按钮。
    }
  }
  const alertType = type ?? (presentation.severity === 'warning' ? 'warning' : presentation.severity === 'info' ? 'info' : 'error');
  const reasonNode = presentation.reason ? <div data-testid="request-error-reason">{presentation.reason}</div> : null;
  const extra = description ? <div>{description}</div> : null;
  return (
    <Alert
      {...props}
      type={alertType}
      showIcon
      title={title ?? presentation.title}
      description={
        reasonNode || extra ? (
          <>
            {reasonNode}
            {extra}
          </>
        ) : undefined
      }
      action={action ?? (buttons.length ? <Space wrap>{buttons}</Space> : undefined)}
    />
  );
}
