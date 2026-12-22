import { useEffect, type ReactNode } from 'react';
import { App, Button, Space } from 'antd';
import { onRequestError } from '../api/error-events';
import { presentationFor, type ErrorAction } from '../api/errors';
import { internalDestination } from '../features/outbound/list-route';
import { ERROR_DEDUPE_MS, ERROR_HISTORY_LIMIT, ERROR_SUPPORT_THRESHOLD, errorUi } from '../text';

/**
 * R1/F25：全局写请求失败通知与页面/弹窗同一呈现来源。
 * - 不再对所有写错误追加“未保存/不会重复”；明确未执行与结果暂时无法确认分别提示。
 * - 结果未知/未执行时提供“查看相关单据/记录”入口（新标签打开，不打断当前填写）。
 * - 去重按稳定业务码 + 请求路径；5 秒内合并，连续多次给管理员核实提示。
 */
export function ErrorNotifications() {
  const { notification } = App.useApp();
  useEffect(() => {
    const recent = new Map<string, { time: number; failures: number }>();
    return onRequestError((error) => {
      const key = `${error.code || error.kind}:${error.requestPath || error.path}`;
      const previous = recent.get(key);
      const failures = (previous?.failures ?? 0) + 1;
      const now = Date.now();
      if (previous && now - previous.time < ERROR_DEDUPE_MS) {
        previous.failures = failures;
        return;
      }
      if (recent.size > ERROR_HISTORY_LIMIT) recent.clear();
      recent.set(key, { time: now, failures });
      // 全局通知挂载在 QueryClientProvider 外侧（app.tsx），不读取会话/角色；
      // 标题/原因/结果级别与页内一致，需管理员处理的动作在通知里仅给出说明（页内按角色给链接）。
      const presentation = presentationFor(error);
      const loginPath = `/user/login?redirect=${encodeURIComponent(
        internalDestination(window.location.pathname + window.location.search + window.location.hash),
      )}`;
      const buttons: ReactNode[] = [];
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
        }
      }
      const show =
        presentation.severity === 'warning'
          ? notification.warning
          : presentation.severity === 'info'
            ? notification.info
            : notification.error;
      show({
        key,
        title: presentation.title,
        duration: ERROR_DEDUPE_MS / 1000,
        description: (
          <div data-testid="error-notification-body">
            {presentation.reason && <p>{presentation.reason}</p>}
            {failures >= ERROR_SUPPORT_THRESHOLD && (
              <p>{presentation.outcome === 'unknown' ? errorUi.repeatedUnknown : errorUi.repeated}</p>
            )}
            {buttons.length > 0 && <Space wrap>{buttons}</Space>}
          </div>
        ),
      });
    });
  }, [notification]);
  return null;
}
