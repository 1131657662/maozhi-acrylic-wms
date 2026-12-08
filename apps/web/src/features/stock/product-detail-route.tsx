import { AuthGate } from '../../pages/AuthGate';
import { ProductDetailPage } from './product-detail-page';

export default function ProductDetailRoute() {
  return (
    <AuthGate>
      <ProductDetailPage />
    </AuthGate>
  );
}
