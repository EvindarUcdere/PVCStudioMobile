import { FinanceScreen } from '../src/features/finance/screens/FinanceScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function FinanceRoute() {
  return (
    <ProtectedRoute permission="VIEW_FINANCE">
      <FinanceScreen />
    </ProtectedRoute>
  );
}
