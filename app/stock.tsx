import { StockScreen } from '../src/features/stock/screens/StockScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function StockRoute() {
  return (
    <ProtectedRoute permission="VIEW_STOCK">
      <StockScreen />
    </ProtectedRoute>
  );
}
