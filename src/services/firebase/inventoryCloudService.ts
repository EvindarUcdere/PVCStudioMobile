import {
  collection,
  doc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { z } from 'zod';

import { RepositoryError } from '../../domain/designs/errors';
import {
  InventoryItem,
  InventoryRemnant,
  InventoryOperationResult,
  releaseReservedStock,
  reserveStock,
  consumeReservedStock,
  stockIn,
  StockMovement,
  returnConsumedStock,
} from '../../domain/inventory/realInventory';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { createId } from '../../domain/designs/utils/id';
import { logger } from '../logger';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from './companyWorkspaceService';
import { isFirebasePermissionError } from './firebaseErrorUtils';
import { getFirebaseServices } from './firebaseConfig';
import { COMPANY_COLLECTIONS } from './firestoreSchema';

const inventoryItemSchema: z.ZodType<InventoryItem> = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  itemType: z.enum(['PVC_PROFILE', 'REINFORCEMENT', 'ACCESSORY', 'GLASS', 'PVC_PANEL', 'INSECT_SCREEN', 'CONSUMABLE', 'OTHER']),
  referenceId: z.string().min(1),
  stockCode: z.string().optional(),
  name: z.string().min(1),
  unit: z.enum(['BAR', 'PIECE', 'METER', 'M2', 'SHEET', 'SET', 'KG', 'BOX']),
  onHandQuantity: z.number().nonnegative(),
  reservedQuantity: z.number().nonnegative(),
  minimumQuantity: z.number().nonnegative().nullable().optional(),
  location: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  variant: z.string().nullable().optional(),
  stockLengthMm: z.number().positive().nullable().optional(),
  trackingPolicy: z.enum(['TRACKED', 'PURCHASE_TO_ORDER', 'NOT_TRACKED']),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const stockMovementSchema: z.ZodType<StockMovement> = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  inventoryItemId: z.string().min(1),
  movementType: z.enum(['IN', 'RESERVE', 'RELEASE', 'CONSUME', 'ADJUST', 'RETURN']),
  quantity: z.number().positive(),
  unit: z.enum(['BAR', 'PIECE', 'METER', 'M2', 'SHEET', 'SET', 'KG', 'BOX']),
  orderId: z.string().nullable().optional(),
  productionId: z.string().nullable().optional(),
  productionOrderId: z.string().nullable().optional(),
  requirementId: z.string().nullable().optional(),
  idempotencyKey: z.string().min(1),
  reason: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  createdAt: z.string().min(1),
  createdBy: z.string().nullable().optional(),
});

const inventoryRemnantSchema: z.ZodType<InventoryRemnant> = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  itemType: z.enum(['PVC_PROFILE', 'REINFORCEMENT']),
  referenceId: z.string().min(1),
  lengthMm: z.number().positive(),
  color: z.string().nullable().optional(),
  variant: z.string().nullable().optional(),
  status: z.enum(['REUSABLE', 'SCRAP', 'UNKNOWN']),
  sourceProductionId: z.string().min(1),
  createdAt: z.string().min(1),
});

export type SaveInventoryItemInput = Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string | undefined;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
};

export type InventoryMovementCommand = {
  companyId: string;
  inventoryItemId: string;
  quantity: number;
  idempotencyKey: string;
  movementType: 'IN' | 'RESERVE' | 'CONSUME' | 'RELEASE' | 'RETURN';
  orderId?: string | null | undefined;
  productionId?: string | null | undefined;
  productionOrderId?: string | null | undefined;
  requirementId?: string | null | undefined;
  reason?: string | null | undefined;
  note?: string | null | undefined;
  createdBy?: string | null | undefined;
};

export type SaveInventoryRemnantInput = InventoryRemnant;

export async function saveInventoryItem(input: SaveInventoryItemInput): Promise<InventoryItem | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace || workspace.rootId !== input.companyId) {
    return null;
  }

  const authorizedCompanyId = await ensureCompanyWorkspace();
  if (authorizedCompanyId !== workspace.rootId) {
    return null;
  }

  const now = createIsoTimestamp();
  const item = inventoryItemSchema.parse({
    ...input,
    id: input.id ?? createId(),
    createdAt: input.createdAt ?? now,
    updatedAt: now,
  });

  try {
    await setDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.inventoryItems, item.id),
      {
        data: item,
        companyId: item.companyId,
        itemType: item.itemType,
        referenceId: item.referenceId,
        status: item.status,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Inventory item save skipped without permission', {
        companyId: item.companyId,
        itemType: item.itemType,
        referenceId: item.referenceId,
      });
      return null;
    }

    throw error;
  }

  return item;
}

export async function listInventoryItems(companyId: string): Promise<InventoryItem[]> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace || workspace.rootId !== companyId) {
    return [];
  }

  try {
    const snapshots = await getDocs(collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.inventoryItems));
    return snapshots.docs
      .map((snapshot) => parseInventoryItem(snapshot.data()))
      .filter((item): item is InventoryItem => item !== null)
      .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Inventory item list skipped without permission', { companyId });
      return [];
    }

    throw error;
  }
}

export async function listStockMovements(companyId: string, inventoryItemId?: string): Promise<StockMovement[]> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace || workspace.rootId !== companyId) {
    return [];
  }

  const snapshots = await getDocs(collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockMovements));
  return snapshots.docs
    .map((snapshot) => parseStockMovement(snapshot.data()))
    .filter((movement): movement is StockMovement => movement !== null)
    .filter((movement) => !inventoryItemId || movement.inventoryItemId === inventoryItemId)
    .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
}

export async function saveInventoryRemnant(input: SaveInventoryRemnantInput): Promise<InventoryRemnant | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace || workspace.rootId !== input.companyId) {
    return null;
  }

  const authorizedCompanyId = await ensureCompanyWorkspace();
  if (authorizedCompanyId !== workspace.rootId) {
    return null;
  }

  const remnant = inventoryRemnantSchema.parse(input);
  await setDoc(
    doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.inventoryRemnants, remnant.id),
    {
      data: remnant,
      companyId: remnant.companyId,
      itemType: remnant.itemType,
      referenceId: remnant.referenceId,
      status: remnant.status,
      createdAt: remnant.createdAt,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  return remnant;
}

export async function applyInventoryMovement(command: InventoryMovementCommand): Promise<InventoryOperationResult | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace || workspace.rootId !== command.companyId) {
    return null;
  }

  const authorizedCompanyId = await ensureCompanyWorkspace();
  if (authorizedCompanyId !== workspace.rootId) {
    return null;
  }

  const itemRef = doc(
    services.firestore,
    workspace.rootCollection,
    workspace.rootId,
    COMPANY_COLLECTIONS.inventoryItems,
    command.inventoryItemId,
  );
  const movementRef = doc(
    services.firestore,
    workspace.rootCollection,
    workspace.rootId,
    COMPANY_COLLECTIONS.stockMovements,
    command.idempotencyKey,
  );

  return runTransaction(services.firestore, async (transaction) => {
    const [itemSnapshot, movementSnapshot] = await Promise.all([
      transaction.get(itemRef),
      transaction.get(movementRef),
    ]);

    if (!itemSnapshot.exists()) {
      throw new RepositoryError('Inventory item not found.');
    }

    const item = parseInventoryItem(itemSnapshot.data());
    if (!item) {
      throw new RepositoryError('Inventory item data is invalid.');
    }

    const existingMovement = movementSnapshot.exists() ? parseStockMovement(movementSnapshot.data()) : null;
    const operationInput = {
      item,
      quantity: command.quantity,
      idempotencyKey: command.idempotencyKey,
      existingMovements: existingMovement ? [existingMovement] : [],
      now: createIsoTimestamp(),
    };
    const result =
      command.movementType === 'IN'
        ? stockIn(operationInput)
        : command.movementType === 'RESERVE'
          ? reserveStock(operationInput)
          : command.movementType === 'CONSUME'
            ? consumeReservedStock(operationInput)
            : command.movementType === 'RELEASE'
              ? releaseReservedStock(operationInput)
              : returnConsumedStock(operationInput);

    if (result.status !== 'APPLIED') {
      return result;
    }

    const movement = stockMovementSchema.parse({
      ...result.movement,
      id: command.idempotencyKey,
      companyId: command.companyId,
      orderId: command.orderId ?? null,
      productionId: command.productionId ?? null,
      productionOrderId: command.productionOrderId ?? null,
      requirementId: command.requirementId ?? null,
      reason: command.reason ?? null,
      note: command.note ?? null,
      createdBy: command.createdBy ?? null,
    });

    transaction.set(itemRef, {
      data: result.item,
      companyId: result.item.companyId,
      itemType: result.item.itemType,
      referenceId: result.item.referenceId,
      status: result.item.status,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    transaction.set(movementRef, {
      data: movement,
      companyId: movement.companyId,
      inventoryItemId: movement.inventoryItemId,
      movementType: movement.movementType,
      idempotencyKey: movement.idempotencyKey,
      createdAt: movement.createdAt,
      syncedAt: serverTimestamp(),
    }, { merge: true });

    return { ...result, movement };
  });
}

function parseInventoryItem(value: unknown): InventoryItem | null {
  const document = value as { data?: unknown };
  const parsed = inventoryItemSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}

function parseStockMovement(value: unknown): StockMovement | null {
  const document = value as { data?: unknown };
  const parsed = stockMovementSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}
