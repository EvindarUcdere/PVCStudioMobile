import { beforeEach, describe, expect, it, vi } from 'vitest';

const documents = new Map<string, Record<string, unknown>>();
let currentUserId = 'user-1';

vi.mock('firebase/firestore', () => ({
  deleteField: () => ({ __delete: true }),
  doc: (...segments: unknown[]) => ({ path: toPath(segments) }),
  getDoc: vi.fn(async (ref: { path: string }) => ({
    exists: () => documents.has(ref.path),
    data: () => documents.get(ref.path),
  })),
  runTransaction: vi.fn(async (_firestore: unknown, callback: (transaction: unknown) => Promise<unknown>) =>
    callback({
      get: async (ref: { path: string }) => ({
        exists: () => documents.has(ref.path),
        data: () => documents.get(ref.path),
      }),
      set: (ref: { path: string }, data: Record<string, unknown>, options?: { merge?: boolean }) => {
        documents.set(ref.path, options?.merge ? deepMerge(documents.get(ref.path) ?? {}, data) : data);
      },
      update: (ref: { path: string }, updates: Record<string, unknown>) => {
        documents.set(ref.path, applyUpdates(documents.get(ref.path) ?? {}, updates));
      },
    }),
  ),
  serverTimestamp: () => 'SERVER_TIME',
}));

vi.mock('../firebaseConfig', () => ({
  getFirebaseServices: () => ({ firestore: {} }),
}));

vi.mock('../firebaseAuthService', () => ({
  ensureFirebaseUser: vi.fn(async () => ({ uid: currentUserId })),
}));

vi.mock('../../../database/repositories/LocalUserSettingsRepository', () => ({
  getLegacyLocalDeviceId: vi.fn(async () => null),
}));

function toPath(segments: unknown[]): string {
  return segments.slice(typeof segments[0] === 'object' ? 1 : 0).map(String).join('/');
}

function deepMerge(current: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> {
  const merged = { ...current };
  Object.entries(next).forEach(([key, value]) => {
    if (isPlainObject(value) && isPlainObject(merged[key])) {
      merged[key] = deepMerge(merged[key] as Record<string, unknown>, value);
      return;
    }

    merged[key] = value;
  });
  return merged;
}

function applyUpdates(current: Record<string, unknown>, updates: Record<string, unknown>): Record<string, unknown> {
  const next = { ...current };
  Object.entries(updates).forEach(([path, value]) => {
    const parts = path.split('.');
    const last = parts.pop()!;
    let target = next;
    parts.forEach((part) => {
      const child = isPlainObject(target[part]) ? { ...(target[part] as Record<string, unknown>) } : {};
      target[part] = child;
      target = child;
    });

    if (isPlainObject(value) && value.__delete === true) {
      delete target[last];
    } else {
      target[last] = value;
    }
  });
  return next;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

describe('licenseService role seats', () => {
  beforeEach(() => {
    documents.clear();
    currentUserId = 'user-1';
    documents.set('licenses/company-1', {
      companyId: 'company-1',
      companyName: 'PVC Test',
      isActive: true,
      maxUsers: 3,
      activeUserIds: { 'user-1': true },
      rolePasswords: {
        ADMIN: 'owner-pass',
        WORKSHOP: 'workshop-pass',
        DESIGNER: 'designer-pass',
      },
    });
  });

  it('claims a role seat after a valid company role password', async () => {
    const { validateLicenseRolePassword } = await import('../licenseService');

    await expect(validateLicenseRolePassword('company-1', 'WORKSHOP', 'workshop-pass')).resolves.toEqual({ ok: true });

    expect(documents.get('licenses/company-1')).toMatchObject({
      activeRoleSeats: { WORKSHOP: 'user-1' },
    });
  });

  it('blocks another device from using an already claimed role', async () => {
    const { validateLicenseRolePassword } = await import('../licenseService');

    await validateLicenseRolePassword('company-1', 'WORKSHOP', 'workshop-pass');
    currentUserId = 'user-2';

    await expect(validateLicenseRolePassword('company-1', 'WORKSHOP', 'workshop-pass')).resolves.toMatchObject({
      ok: false,
      reason: 'role-in-use',
    });
  });

  it('releases a claimed role seat', async () => {
    const { releaseLicenseRoleSeat, validateLicenseRolePassword } = await import('../licenseService');

    await validateLicenseRolePassword('company-1', 'WORKSHOP', 'workshop-pass');

    await expect(releaseLicenseRoleSeat('company-1', 'WORKSHOP')).resolves.toBe(true);
    expect(documents.get('licenses/company-1')).toMatchObject({
      activeRoleSeats: {},
    });
  });

  it('shows role assignments in the license seat summary', async () => {
    const { getLicenseSeatSummary, validateLicenseRolePassword } = await import('../licenseService');

    await validateLicenseRolePassword('company-1', 'WORKSHOP', 'workshop-pass');

    await expect(getLicenseSeatSummary('company-1')).resolves.toMatchObject({
      seats: [expect.objectContaining({ userId: 'user-1', roles: ['WORKSHOP'] })],
    });
  });
});
