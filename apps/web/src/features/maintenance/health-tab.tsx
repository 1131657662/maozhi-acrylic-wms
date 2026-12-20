import { Alert, Button, Skeleton } from 'antd';
import type { AlertProps } from 'antd';
import { listTime, messageCopy, type MaintenanceHealth } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { useHealth } from './hooks/use-health';
import { MaintenanceError } from './error-notice';
import { maintenanceDatabaseUnavailable } from './error-state';
import { HealthCard } from './health-card';
import { summarizeHealth, type HealthAvailability, type HealthCoverage } from './health-summary';
import { maintenanceCopy as t } from './copy';
import { diskText, durationText, latencyText } from './presentation';
import { MessageScanHealth } from '../messages/scan-health';

const availabilityTone: Record<HealthAvailability, AlertProps['type']> = {
  ok: 'success',
  checking: 'info',
  error: 'error',
};
const coverageTone: Record<HealthCoverage, AlertProps['type']> = {
  complete: 'success',
  partial: 'info',
  checking: 'info',
  attention: 'warning',
  error: 'error',
};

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
      {health && !healthError && <HealthSummary health={health} />}
      <div>
        <Button loading={fetchingHealth} onClick={() => void refreshHealth()}>
          {t.refresh}
        </Button>
      </div>
      {healthError ? (
        <MaintenanceError
          error={healthError}
          retry={refreshHealth}
          title={maintenanceDatabaseUnavailable(healthError) ? t.databaseUnavailable : t.unavailable}
        />
      ) : loadingHealth ? (
        <Skeleton active />
      ) : (
        health && <HealthChecks health={health} />
      )}
    </div>
  );
}

function HealthSummary({ health }: { health: MaintenanceHealth }) {
  const summary = summarizeHealth(health);
  const database = health.database;
  const disk = health.disk;
  const messages = health.messages;
  const backup = health.backup;
  const availabilityTitle =
    summary.availability === 'error' ? t.overall.error : summary.availability === 'checking' ? t.overall.checking : t.overall.ok;
  return (
    <div data-testid="maintenance-health-overall" style={{ display: 'grid', gap: spacing[8] }}>
      <Alert
        type={availabilityTone[summary.availability]}
        showIcon
        title={`${t.overall.availabilityLabel}：${availabilityTitle}`}
        description={
          <span>
            {t.overall.database}：
            {database.status === 'ok' && database.latencyMs !== null
              ? latencyText(database.latencyMs)
              : t.healthStatus[database.status]}
            {' · '}
            {t.overall.disk}：
            {disk.status === 'ok' && disk.freeBytes !== null ? diskText(disk.freeBytes) : t.healthStatus[disk.status]}
          </span>
        }
      />
      <div data-testid="maintenance-health-coverage">
        <Alert
          type={coverageTone[summary.coverage]}
          showIcon
          title={`${t.overall.coverageLabel}：${t.overall.coverage[summary.coverage]}`}
          description={
            <span>
              {t.http}：{t.healthStatus[health.http.status]}
              {' · '}
              {t.overall.messages}：
              {messages.status === 'unknown'
                ? t.overall.mode
                : (messageCopy.scanStatuses[messages.status] ?? t.overall.mode)}
              {' · '}
              {t.overall.backup}：{backup.lastSuccessAt ? listTime(backup.lastSuccessAt) : t.dash}
            </span>
          }
        />
      </div>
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
