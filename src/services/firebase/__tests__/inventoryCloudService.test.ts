import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setDoc } from 'firebase/firestore';
import { SaveInventoryItemInput } from '../inventoryCloudService';

const documents = new Map<string, unknown>();

vi.mock('firebase/firestore', () => ({
  collection: (...segments: unknown[]) => ({ path: toPath(segments) }),
  doc: (...segments: unknown[]) => ({ path: toPath(segments) }),
  getDocs: vi.fn(async (ref: { path: string }) => ({
    docs: Array.from(documents.entries())
      .filter(([path]) => path.startsWith(`${ref.path}/`))
      .map(([path, data]) => ({ id: path.split('/').at(-1), data: () => data })),
  })),
  runTransaction: vi.fn(async (_firestore: unknown, callback: (transaction: unknown) => Promise<unknown>) =>
    callback({
      get: async (ref: { path: string }) => ({
        exists: () => documents.has(ref.path),
        data: () => documents.get(ref.path),
      }),
      set: (ref: { path: string }, data: unknown) => {
        documents.set(ref.path, data);
      },
    }),
  ),
  serverTimestamp: () => 'SERVER_TIME',
  setDoc: vi.fn(async (ref: { path: string }, data: unknown) => {
    documents.set(ref.path, data);
  }),
}));

function toPath(segments: unknown[]): string {
  return segments.slice(typeof segments[0] === 'object' ? 1 : 0).map(String).join('/');
}

vi.mock('../firebaseConfig', () => ({
  getFirebaseServices: () => ({ firestore: {} }),
}));

vi.mock('../companyWorkspaceService', () => ({
  ensureCompanyWorkspace: vi.fn(async () => 'company-1'),
  getCloudWorkspacePath: vi.fn(async () => ({
    rootCollection: 'companies',
    rootId: 'company-1',
    userId: 'user-1',
  })),
}));

describe('inventoryCloudService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    documents.clear();
  });

  it('applies reserve transaction and writes an idempotent movement', async () => {
    const { applyInventoryMovement, saveInventoryItem } = await import('../inventoryCloudService');
    const saved = await saveInventoryItem(inventoryItem());

    const result = await applyInventoryMovement({
      companyId: 'company-1',
      inventoryItemId: saved!.id,
      quantity: 3,
      idempotencyKey: 'production-1:reserve:profile-a',
      movementType: 'RESERVE',
    });

    expect(result?.status).toBe('APPLIED');
    expect(documents.get('companies/company-1/inventoryItems/inventory-1')).toMatchObject({
      data: { onHandQuantity: 5, reservedQuantity: 3 },
    });
    expect(documents.get('companies/company-1/stockMovements/production-1:reserve:profile-a')).toMatchObject({
      data: { movementType: 'RESERVE', quantity: 3 },
    });
  });

  it('applies stock entry as an IN movement with movement metadata', async () => {
    const { applyInventoryMovement, saveInventoryItem } = await import('../inventoryCloudService');
    const saved = await saveInventoryItem(inventoryItem({ onHandQuantity: 1 }));

    const result = await applyInventoryMovement({
      companyId: 'company-1',
      inventoryItemId: saved!.id,
      quantity: 6,
      idempotencyKey: 'stock-entry-1',
      movementType: 'IN',
      reason: 'Satinalma girisi',
      note: 'Irsaliye 42',
    });

    expect(result?.status).toBe('APPLIED');
    expect(documents.get('companies/company-1/inventoryItems/inventory-1')).toMatchObject({
      data: { onHandQuantity: 7, reservedQuantity: 0 },
    });
    expect(documents.get('companies/company-1/stockMovements/stock-entry-1')).toMatchObject({
      data: { movementType: 'IN', quantity: 6, reason: 'Satinalma girisi', note: 'Irsaliye 42' },
    });
  });

  it('saves production-specific inventory item types', async () => {
    const { saveInventoryItem } = await import('../inventoryCloudService');
    const saved = await saveInventoryItem(inventoryItem({
      itemType: 'PVC_PANEL',
      referenceId: 'pvc-panel',
      stockCode: 'PVC-PANEL',
      name: 'PVC dolgu panel',
      unit: 'M2',
    }));

    expect(saved).toMatchObject({
      itemType: 'PVC_PANEL',
      referenceId: 'pvc-panel',
      unit: 'M2',
    });
  });

  it('returns null for Firestore permission denials without throwing', async () => {
    const { saveInventoryItem } = await import('../inventoryCloudService');
    vi.mocked(setDoc).mockRejectedValueOnce({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });

    await expect(saveInventoryItem(inventoryItem())).resolves.toBeNull();
  });

  it('saves inventory remnants for reusable production leftovers', async () => {
    const { saveInventoryRemnant } = await import('../inventoryCloudService');
    const saved = await saveInventoryRemnant({
      id: 'remnant-job-1-profile-a-1',
      companyId: 'company-1',
      itemType: 'PVC_PROFILE',
      referenceId: 'profile-a',
      lengthMm: 850,
      color: 'white',
      variant: '70',
      status: 'UNKNOWN',
      sourceProductionId: 'job-1',
      createdAt: '2026-08-25T00:00:00.000Z',
    });

    expect(saved).toMatchObject({
      id: 'remnant-job-1-profile-a-1',
      itemType: 'PVC_PROFILE',
      lengthMm: 850,
    });
    expect(documents.get('companies/company-1/inventoryRemnants/remnant-job-1-profile-a-1')).toMatchObject({
      data: { referenceId: 'profile-a', lengthMm: 850 },
    });
  });

  it('returns idempotent replay without decreasing stock again', async () => {
    const { applyInventoryMovement, saveInventoryItem } = await import('../inventoryCloudService');
    const saved = await saveInventoryItem(inventoryItem({ onHandQuantity: 2, reservedQuantity: 0 }));
    documents.set('companies/company-1/stockMovements/production-1:consume:profile-a', {
      data: {
        id: 'production-1:consume:profile-a',
        companyId: 'company-1',
        inventoryItemId: saved!.id,
        movementType: 'CONSUME',
        quantity: 3,
        unit: 'BAR',
        idempotencyKey: 'production-1:consume:profile-a',
        createdAt: '2026-08-17T00:00:00.000Z',
      },
    });

    const result = await applyInventoryMovement({
      companyId: 'company-1',
      inventoryItemId: saved!.id,
      quantity: 3,
      idempotencyKey: 'production-1:consume:profile-a',
      movementType: 'CONSUME',
    });

    expect(result?.status).toBe('IDEMPOTENT_REPLAY');
    expect(documents.get('companies/company-1/inventoryItems/inventory-1')).toMatchObject({
      data: { onHandQuantity: 2, reservedQuantity: 0 },
    });
  });
});

function inventoryItem(overrides: Partial<SaveInventoryItemInput> = {}): SaveInventoryItemInput {
  return {
    id: 'inventory-1',
    companyId: 'company-1',
    itemType: 'PVC_PROFILE',
    referenceId: 'profile-a',
    stockCode: 'PRF-A',
    name: 'Profil A',
    unit: 'BAR',
    onHandQuantity: 5,
    reservedQuantity: 0,
    minimumQuantity: null,
    location: null,
    color: null,
    variant: null,
    stockLengthMm: null,
    trackingPolicy: 'TRACKED',
    status: 'ACTIVE',
    ...overrides,
  };
}
