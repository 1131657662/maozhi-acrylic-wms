import type { MaintenanceHealth } from '@wms/contracts';

/**
 * P22 健康总览：把「运行可用性」与「监控信息完整度」分开。
 * - 运行可用性只看数据库与磁盘；error 仍是故障，pending 是检查中。
 * - 监控信息完整度看请求统计、消息扫描与最近备份；unsupported/unknown 只算未接入（中性），
 *   不单独把总体提升为故障或关注；error 与消息扫描失败/中断沿用现有业务语义。
 * - 不新增最近备份的故障时效阈值。
 */
export type HealthAvailability = 'ok' | 'checking' | 'error';
export type HealthCoverage = 'complete' | 'partial' | 'checking' | 'attention' | 'error';

export interface HealthSummary {
  availability: HealthAvailability;
  coverage: HealthCoverage;
}

export function summarizeHealth(health: MaintenanceHealth): HealthSummary {
  return { availability: availabilityOf(health), coverage: coverageOf(health) };
}

function availabilityOf(health: MaintenanceHealth): HealthAvailability {
  if (health.database.status === 'error' || health.disk.status === 'error') return 'error';
  if (health.database.status === 'pending' || health.disk.status === 'pending') return 'checking';
  return 'ok';
}

function coverageOf(health: MaintenanceHealth): HealthCoverage {
  if (health.backup.status === 'error') return 'error';
  if (health.http.status === 'error' || messageScanUnhealthy(health) || backupRunUnhealthy(health)) return 'attention';
  if (coverageChecking(health)) return 'checking';
  if (coveragePartial(health)) return 'partial';
  return 'complete';
}

function messageScanUnhealthy(health: MaintenanceHealth): boolean {
  return health.messages.status === 'failed' || health.messages.status === 'interrupted';
}

function backupRunUnhealthy(health: MaintenanceHealth): boolean {
  const latest = health.backup.latest?.status;
  const schedule = health.backup.latestSchedule?.status;
  return (
    latest === 'failed' ||
    latest === 'interrupted' ||
    schedule === 'failed' ||
    schedule === 'interrupted'
  );
}

function coverageChecking(health: MaintenanceHealth): boolean {
  return (
    health.http.status === 'pending' ||
    health.backup.status === 'pending' ||
    health.messages.status === 'running'
  );
}

function coveragePartial(health: MaintenanceHealth): boolean {
  return (
    health.http.status === 'unsupported' ||
    health.backup.status === 'unsupported' ||
    health.messages.status === 'unknown'
  );
}
