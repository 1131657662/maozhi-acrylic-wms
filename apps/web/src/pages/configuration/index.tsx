import { AuthGate } from '../AuthGate';
import { ConfigurationPage } from '../../features/configuration/page';

export default function ConfigurationIndexPage() {
  return (
    <AuthGate>
      <ConfigurationPage />
    </AuthGate>
  );
}
