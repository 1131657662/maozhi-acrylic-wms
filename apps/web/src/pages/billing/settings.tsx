import { AuthGate } from '../AuthGate';
import { SettingsPage } from '../../features/billing/settings-page';

export default function BillingSettingsPage() {
  return (
    <AuthGate>
      <SettingsPage />
    </AuthGate>
  );
}
