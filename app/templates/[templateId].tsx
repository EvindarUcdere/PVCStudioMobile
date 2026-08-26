import { TemplateDetailsScreen } from '../../src/features/templates/screens/TemplateDetailsScreen';
import { ProtectedRoute } from '../../src/features/access/ProtectedRoute';

export default function TemplateDetailsRoute() {
  return (
    <ProtectedRoute permission="VIEW_DESIGNS">
      <TemplateDetailsScreen />
    </ProtectedRoute>
  );
}
