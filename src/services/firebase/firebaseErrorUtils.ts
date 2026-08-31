export function isFirebasePermissionError(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const message = error instanceof Error ? error.message : String(error ?? '');

  return code === 'permission-denied' || message.includes('Missing or insufficient permissions');
}
