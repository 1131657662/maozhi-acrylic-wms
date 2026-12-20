import { AuthGate } from '../AuthGate';
import { SettlementPage } from '../../features/billing/settlement';

export default function BillingSettlementPage() {
  return (
    <AuthGate>
      <SettlementPage />
    </AuthGate>
  );
}
