import { AuthGate } from '../AuthGate';
import { AccountsPage } from '../../features/system/accounts-page';

export default function SystemAccounts() {
  return (
    <AuthGate>
      <AccountsPage />
    </AuthGate>
  );
}
