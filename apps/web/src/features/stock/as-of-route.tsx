import { AuthGate } from '../../pages/AuthGate';
import { StockAsOfPage } from './as-of-page';

export default function StockAsOfRoute() {
  return (
    <AuthGate>
      <StockAsOfPage />
    </AuthGate>
  );
}
