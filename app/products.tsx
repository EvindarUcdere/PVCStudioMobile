import { ProductsScreen } from '../src/features/products/screens/ProductsScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function ProductsRoute() {
  return (
    <ProtectedRoute permission="VIEW_STOCK">
      <ProductsScreen />
    </ProtectedRoute>
  );
}
