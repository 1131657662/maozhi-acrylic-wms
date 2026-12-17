/**
 * P22：备份与恢复页内子视图。默认任务；只改页内状态，不写 URL 参数、不做深链。
 */
export const BACKUP_SUBVIEWS = ['tasks', 'files', 'policy'] as const;
export type BackupSubview = (typeof BACKUP_SUBVIEWS)[number];
export const DEFAULT_BACKUP_SUBVIEW: BackupSubview = 'tasks';

export function isBackupSubview(value: string): value is BackupSubview {
  return (BACKUP_SUBVIEWS as readonly string[]).includes(value);
}
