import { PdfPreviewScreen } from '../../../src/features/quotes/screens/PdfPreviewScreen';
import { ProtectedRoute } from '../../../src/features/access/ProtectedRoute';

export default function PdfPreviewRoute() {
  return (
    <ProtectedRoute permission="VIEW_JOBS">
      <PdfPreviewScreen />
    </ProtectedRoute>
  );
}
