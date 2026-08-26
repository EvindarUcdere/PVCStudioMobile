import { DesignEditorScreen } from '../../../src/features/design-editor/screens/DesignEditorScreen';
import { ProtectedRoute } from '../../../src/features/access/ProtectedRoute';

export default function DesignEditorRoute() {
  return (
    <ProtectedRoute permission="MANAGE_DESIGNS">
      <DesignEditorScreen />
    </ProtectedRoute>
  );
}
