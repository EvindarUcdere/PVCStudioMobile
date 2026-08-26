import { QuotesScreen } from '../src/features/quotes/screens/QuotesScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function QuotesRoute() {
  return (
    <ProtectedRoute permission="VIEW_QUOTES">
      <QuotesScreen />
    </ProtectedRoute>
  );
}
