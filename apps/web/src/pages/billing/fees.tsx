import { AuthGate } from '../AuthGate';
import { FeesPage } from '../../features/billing/fees-page';

export default function BillingFeesPage() {
  return (
    <AuthGate>
      <FeesPage />
    </AuthGate>
  );
}
