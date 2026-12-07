import { AuthGate } from '../../pages/AuthGate';
import { StockWorkspace } from './workspace';

export default function StockQueryRoute() {
  return (
    <AuthGate>
      <StockWorkspace />
    </AuthGate>
  );
}
