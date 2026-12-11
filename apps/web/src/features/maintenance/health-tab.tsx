import { Alert, Button, Skeleton } from 'antd';
import { listTime, messageCopy, type MaintenanceHealth } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { spacing } from '../../theme/design-tokens';
import { useHealth } from './hooks/use-health';
import { MaintenanceError } from './error-notice';
import { HealthCard } from './health-card';
import { maintenanceCopy as t } from './copy';
import { diskText, durationText, latencyText } from './presentation';
import { MessageScanHealth } from '../messages/scan-health';

export function HealthTab() {
  const {
    data: health,
    error: healthError,
    isLoading: loadingHealth,
    isFetching: fetchingHealth,
    refetch: refreshHealth,
  } = useHealth();
  return (
    <div style={{ display: 'grid', gap: spacing[16] }}>
      {health && !healthError && <HealthOverall health={health} />}
      <div>
        <Button loading={fetchingHealth} onClick={() => void refreshHealth()}>
          {t.refresh}
        </Button>
      </div>
      {healthError ? (
        <MaintenanceError
          error={healthError}
          retry={refreshHealth}
          title={healthError instanceof ApiError && healthError.status === 503 ? t.databaseUnavailable : t.unavailable}
        />
      ) : loadingHealth ? (
        <Skeleton active />
      ) : (
        health && <HealthChecks health={health} />
      )}
    </div>
  );
}

function HealthOverall({ health }: { health: MaintenanceHealth }) {
  const failed = [health.database, health.disk, health.backup].some((check) => check.status === 'error');
  const attention =
    health.messages.status === 'failed' ||
    health.messages.status === 'interrupted' ||
    [health.database, health.disk, health.backup, health.http].some((check) => check.status !== 'ok');
  const tone = failed ? 'error' : attention ? 'warning' : 'success';
  const title = failed ? t.overall.error : attention ? t.overall.attention : t.overall.ok;
  const backup = health.backup.lastSuccessAt ? listTime(health.backup.lastSuccessAt) : t.dash;
  return (
    <div data-testid="maintenance-health-overall">
      <Alert
        type={tone}
        showIcon
        title={title}
        description={
          <span>
            {t.overall.database}：
            {health.database.status === 'ok' && health.database.latencyMs !== null
              ? latencyText(health.database.latencyMs)
              : t.healthStatus[health.database.status]}
            {' · '}
            {t.overall.disk}：
            {health.disk.status === 'ok' && health.disk.freeBytes !== null
              ? diskText(health.disk.freeBytes)
              : t.healthStatus[health.disk.status]}
            {' · '}
            {t.overall.backup}：{backup}
            {' · '}
            {t.overall.messages}：
            {health.messages.status === 'unknown'
              ? t.overall.mode
              : (messageCopy.scanStatuses[health.messages.status] ?? t.overall.mode)}
          </span>
        }
      />
    </div>
  );
}

function HealthChecks({ health }: { health: MaintenanceHealth }) {
  const { database, disk, http, backup } = health;
  const unsupported = t.healthStatus.unsupported;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: spacing[16] }}>
      <MessageScanHealth scan={health.messages} />
      <HealthCard
        name="database"
        title={t.database}
        check={database}
        values={[[t.latency, database.latencyMs === null ? t.dash : latencyText(database.latencyMs)]]}
      />
      <HealthCard
        name="disk"
        title={t.disk}
        check={disk}
        values={[[t.free, disk.freeBytes === null ? t.dash : diskText(disk.freeBytes)]]}
      />
      <HealthCard
        name="http"
        title={t.http}
        check={http}
        values={[
          [t.requests, http.requests === null ? unsupported : String(http.requests)],
          [t.errors, http.errors === null ? unsupported : String(http.errors)],
          [t.p95, http.p95Ms === null ? unsupported : durationText(http.p95Ms)],
        ]}
      />
      <HealthCard
        name="backup"
        title={t.recentBackup}
        check={backup}
        values={[
          [t.latestStatus, backup.latest ? t.jobStatus[backup.latest.status] : t.dash],
          [t.lastSuccess, backup.lastSuccessAt ? listTime(backup.lastSuccessAt) : t.dash],
          [t.lastFailure, backup.lastFailure ? listTime(backup.lastFailure.at) : t.noFailure],
          [t.failureReason, backup.lastFailure?.reason ?? t.dash],
          [t.schedule, backup.latestSchedule ? t.scheduleStatus[backup.latestSchedule.status] : t.noSchedule],
          [t.scheduleTime, backup.latestSchedule ? listTime(backup.latestSchedule.at) : t.dash],
          [t.scheduleReason, backup.latestSchedule?.reason ?? t.dash],
        ]}
      />
    </div>
  );
}
