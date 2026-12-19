import { AuthGate } from '../AuthGate';
import { PrintConfigPage } from '../../features/print-config/page';

export default function PrintConfigIndexPage() {
  return (
    <AuthGate>
      <PrintConfigPage />
    </AuthGate>
  );
}
