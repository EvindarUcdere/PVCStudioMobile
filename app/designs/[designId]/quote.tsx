import { QuotePreviewScreen } from '../../../src/features/quotes/screens/QuotePreviewScreen';
import { ProtectedRoute } from '../../../src/features/access/ProtectedRoute';

export default function DesignQuoteRoute() {
  return (
    <ProtectedRoute permission="VIEW_QUOTES">
      <QuotePreviewScreen />
    </ProtectedRoute>
  );
}
