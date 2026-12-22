import { friendlyError, presentationFor } from '../../api/errors';
import { maintenanceCopy as t } from './copy';

export type MaintenanceAlertType = 'error' | 'warning' | 'info';

export interface MaintenanceErrorView {
  title: string;
  reason: string;
  alertType: MaintenanceAlertType;
  /** 需要“重新登录”动作：只认统一呈现的登录动作（由稳定业务码决定），不按 401 状态猜。 */
  login: boolean;
}

/**
 * R1/F25·F26：系统维护页错误统一取自 presentation（标题/原因/级别/动作同源），
 * 页面只允许覆盖更贴近本页的业务标题（如健康检查的数据库不可用说明）。
 */
export function maintenanceErrorView(error: unknown, title?: string): MaintenanceErrorView {
  const info = friendlyError(error);
  const view = presentationFor(info);
  const alertType: MaintenanceAlertType =
    view.severity === 'warning' ? 'warning' : view.severity === 'info' ? 'info' : 'error';
  // 备份文件被拒下载沿用既有业务提示（存量文案不改）；具体不符点由统一呈现的真实原因补充说明。
  const rejectedDownload = info.code === 'BACKUP_CORRUPT' || info.code === 'BACKUP_NOT_FOUND';
  return {
    title: title ?? (rejectedDownload ? t.downloadRejected : view.title),
    reason: view.reason,
    alertType,
    login: view.actions.some((action) => action.kind === 'login'),
  };
}

/** 健康检查的数据库连接异常按稳定业务码识别（MAINTENANCE_DATABASE_UNAVAILABLE），不按 HTTP 503 猜。 */
export function maintenanceDatabaseUnavailable(error: unknown): boolean {
  return friendlyError(error).code === 'MAINTENANCE_DATABASE_UNAVAILABLE';
}
