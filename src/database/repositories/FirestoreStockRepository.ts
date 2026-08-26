import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { z } from 'zod';

import { EntityNotFoundError, RepositoryError } from '../../domain/designs/errors';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { createId } from '../../domain/designs/utils/id';
import { StockItem } from '../../domain/inventory/entities/StockItem';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';
import { ListStockItemsOptions, SaveStockItemInput, StockRepository } from './StockRepository';

type CloudStockItemDocument = {
  data: StockItem;
  updatedAt: string;
};

const stockItemSchema: z.ZodType<StockItem> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum([
    'pvc_profile',
    'glass',
    'accessory',
    'hardware',
    'roller_shutter',
    'insect_screen',
    'consumable',
    'other',
  ]),
  quantity: z.number().min(0),
  unit: z.enum(['meter', 'square_meter', 'piece', 'set', 'kg', 'box']),
  minimumQuantity: z.number().min(0),
  purchasePrice: z.number().nullable(),
  isActive: z.boolean(),
  notes: z.string().nullable(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).default({}),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  syncStatus: z.enum(['local', 'pending', 'synced', 'conflict']),
  version: z.number().int(),
});

export class FirestoreStockRepository implements StockRepository {
  async save(input: SaveStockItemInput): Promise<StockItem> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();
    const name = input.name.trim();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for stock items.');
    }

    if (!name || input.quantity < 0 || input.minimumQuantity < 0) {
      throw new RepositoryError('Stock item name and non-negative quantities are required.');
    }

    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      throw new RepositoryError('Stock item workspace is not authorized.');
    }

    const id = input.id ?? createId();
    const existing = await this.getById(id);
    const now = createIsoTimestamp();
    const stockItem = stockItemSchema.parse({
      id,
      name,
      type: input.type,
      quantity: input.quantity,
      unit: input.unit,
      minimumQuantity: input.minimumQuantity,
      purchasePrice: input.purchasePrice ?? null,
      isActive: input.isActive ?? true,
      notes: normalizeOptionalText(input.notes),
      metadata: input.metadata ?? existing?.metadata ?? {},
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      syncStatus: input.syncStatus ?? 'synced',
      version: input.version ?? (existing ? existing.version + 1 : 1),
    });

    await setDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockItems, id),
      {
        data: stockItem,
        updatedAt: stockItem.updatedAt,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return stockItem;
  }

  async getById(id: string): Promise<StockItem | null> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for stock items.');
    }

    const snapshot = await getDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockItems, id),
    );

    return snapshot.exists() ? parseCloudStockItem(snapshot.data()) : null;
  }

  async list(options: ListStockItemsOptions = {}): Promise<StockItem[]> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for stock items.');
    }

    const snapshots = await getDocs(
      collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockItems),
    );
    const offset = options.offset ?? 0;
    const limit = options.limit ?? 200;

    return snapshots.docs
      .map((snapshot) => parseCloudStockItem(snapshot.data()))
      .filter((item): item is StockItem => item !== null)
      .filter((item) => options.includeInactive || item.isActive)
      .filter((item) => !options.lowStockOnly || item.quantity <= item.minimumQuantity)
      .filter((item) => !options.type || item.type === options.type)
      .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
      .slice(offset, offset + limit);
  }

  async setActive(id: string, isActive: boolean): Promise<StockItem> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new EntityNotFoundError('StockItem', id);
    }

    return this.save({
      ...existing,
      isActive,
      syncStatus: 'synced',
      version: existing.version + 1,
    });
  }

  async adjustQuantity(id: string, delta: number): Promise<StockItem> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for stock items.');
    }

    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      throw new RepositoryError('Stock item workspace is not authorized.');
    }

    const documentRef = doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockItems, id);
    return runTransaction(services.firestore, async (transaction) => {
      const snapshot = await transaction.get(documentRef);
      if (!snapshot.exists()) {
        throw new EntityNotFoundError('StockItem', id);
      }

      const existing = parseCloudStockItem(snapshot.data());
      if (!existing) {
        throw new RepositoryError('Stock item data is invalid.');
      }

      const nextQuantity = existing.quantity + delta;
      if (nextQuantity < 0) {
        throw new RepositoryError('Stock item quantity cannot be negative.');
      }

      const now = createIsoTimestamp();
      const updated = stockItemSchema.parse({
        ...existing,
        quantity: nextQuantity,
        updatedAt: now,
        syncStatus: 'synced',
        version: existing.version + 1,
      });

      transaction.set(
        documentRef,
        {
          data: updated,
          updatedAt: updated.updatedAt,
          syncedAt: serverTimestamp(),
        },
        { merge: true },
      );

      return updated;
    });
  }
}

function parseCloudStockItem(value: unknown): StockItem | null {
  const document = value as Partial<CloudStockItemDocument>;
  const parsed = stockItemSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}
