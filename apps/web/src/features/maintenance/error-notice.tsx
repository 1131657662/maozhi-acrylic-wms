import { Alert, Button } from 'antd';
import { maintenanceErrorView } from './error-state';
import { maintenanceCopy as t } from './copy';

export function MaintenanceError({ error, retry, title }: { error: unknown; retry?: () => unknown; title?: string }) {
  const view = maintenanceErrorView(error, title);
  return (
    <Alert
      type={view.alertType}
      showIcon
      title={view.title}
      description={view.reason || undefined}
      action={
        view.login ? (
          <Button onClick={() => window.location.assign('/user/login')}>{t.login}</Button>
        ) : (
          retry && <Button onClick={() => void retry()}>{t.retry}</Button>
        )
      }
    />
  );
}
