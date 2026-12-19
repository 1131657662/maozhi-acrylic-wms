import { AuthGate } from '../AuthGate';
import { InvoicesPage } from '../../features/billing/invoices-page';

export default function BillingInvoicesPage() {
  return (
    <AuthGate>
      <InvoicesPage />
    </AuthGate>
  );
}
