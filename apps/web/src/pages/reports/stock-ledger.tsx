import { AuthGate } from '../AuthGate';
import { ReportStockLedger } from '../../features/reports/pages';

export default function Page() {
  return (
    <AuthGate>
      <ReportStockLedger />
    </AuthGate>
  );
}
