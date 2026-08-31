import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';

import { productionProfilePriceSchema } from '../../domain/designs/pricing/productionProfilePriceSchema';
import { ProductionProfilePrice } from '../../domain/designs/pricing/productionProfilePricing';
import { logger } from '../logger';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from './companyWorkspaceService';
import { isFirebasePermissionError } from './firebaseErrorUtils';
import { getFirebaseServices } from './firebaseConfig';
import { COMPANY_COLLECTIONS, FIRESTORE_ROOT_COLLECTIONS } from './firestoreSchema';

export type SaveProductionProfilePriceInput = Omit<ProductionProfilePrice, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string | undefined;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
};

type CloudProductionProfilePriceDocument = {
  data?: unknown;
};

export async function listProductionProfilePrices(companyId: string): Promise<ProductionProfilePrice[]> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== companyId) {
    return [];
  }

  try {
    const snapshots = await getDocs(
      collection(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.companies,
        workspace.rootId,
        COMPANY_COLLECTIONS.productionProfilePrices,
      ),
    );
    return snapshots.docs
      .map((snapshot) => parseProductionProfilePrice(snapshot.data(), snapshot.id))
      .filter((price): price is ProductionProfilePrice => price !== null)
      .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime());
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Production profile price list skipped without permission', { companyId });
      return [];
    }

    logger.error('Production profile price list failed', error);
    return [];
  }
}

export async function getProductionProfilePrice(
  companyId: string,
  id: string,
): Promise<ProductionProfilePrice | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== companyId) {
    return null;
  }

  try {
    const snapshot = await getDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.companies,
        workspace.rootId,
        COMPANY_COLLECTIONS.productionProfilePrices,
        id,
      ),
    );
    return snapshot.exists() ? parseProductionProfilePrice(snapshot.data(), snapshot.id) : null;
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Production profile price get skipped without permission', { companyId, priceId: id });
      return null;
    }

    logger.error('Production profile price get failed', error);
    return null;
  }
}

export async function saveProductionProfilePrice(
  input: SaveProductionProfilePriceInput,
): Promise<ProductionProfilePrice | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== input.companyId) {
    return null;
  }

  const now = new Date().toISOString();
  const parsed = productionProfilePriceSchema.parse({
    ...input,
    id: input.id ?? newProductionProfilePriceId(),
    createdAt: input.createdAt ?? now,
    updatedAt: now,
  });

  try {
    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      return null;
    }

    const activeConflict = await findActivePriceConflict(parsed);
    if (activeConflict && activeConflict.id !== parsed.id) {
      logger.error('Production profile price conflict', undefined, {
        action: 'production_profile_price_conflict',
        entityId: activeConflict.id,
        entityType: 'productionProfilePrice',
      });
      return null;
    }

    await setDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.companies,
        workspace.rootId,
        COMPANY_COLLECTIONS.productionProfilePrices,
        parsed.id,
      ),
      {
        data: removeUndefinedValues(parsed),
        companyId: parsed.companyId,
        productionProfileSystemId: parsed.productionProfileSystemId,
        profileId: parsed.profileId ?? null,
        color: parsed.color ?? null,
        variant: parsed.variant ?? null,
        pricingUnit: parsed.pricingUnit,
        currency: parsed.currency,
        status: parsed.status,
        validFrom: parsed.validFrom,
        validTo: parsed.validTo ?? null,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return parsed;
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Production profile price save skipped without permission', {
        companyId: input.companyId,
        productionProfileSystemId: input.productionProfileSystemId,
      });
      return null;
    }

    logger.error('Production profile price save failed', error);
    return null;
  }
}

export async function archiveProductionProfilePrice(
  companyId: string,
  id: string,
): Promise<ProductionProfilePrice | null> {
  const existing = await getProductionProfilePrice(companyId, id);
  if (!existing) {
    return null;
  }

  return saveProductionProfilePrice({
    ...existing,
    status: 'ARCHIVED',
  });
}

async function findActivePriceConflict(price: ProductionProfilePrice): Promise<ProductionProfilePrice | null> {
  if (price.status !== 'ACTIVE') {
    return null;
  }

  const prices = await listProductionProfilePrices(price.companyId);
  return (
    prices.find(
      (candidate) =>
        candidate.status === 'ACTIVE' &&
        candidate.id !== price.id &&
        candidate.productionProfileSystemId === price.productionProfileSystemId &&
        (candidate.profileId ?? null) === (price.profileId ?? null) &&
        (candidate.color ?? null) === (price.color ?? null) &&
        (candidate.variant ?? null) === (price.variant ?? null) &&
        dateRangesOverlap(candidate.validFrom, candidate.validTo, price.validFrom, price.validTo),
    ) ?? null
  );
}

function parseProductionProfilePrice(value: unknown, documentId: string): ProductionProfilePrice | null {
  const document = value as CloudProductionProfilePriceDocument;
  const parsed = productionProfilePriceSchema.safeParse(document.data ?? value);
  if (!parsed.success) {
    logger.error('Production profile price document invalid', parsed.error, {
      action: 'production_profile_price_parse',
      entityId: documentId,
      entityType: 'productionProfilePrice',
    });
    return null;
  }

  return parsed.data;
}

function dateRangesOverlap(
  firstFrom: string,
  firstTo: string | null | undefined,
  secondFrom: string,
  secondTo: string | null | undefined,
): boolean {
  const firstStart = new Date(firstFrom).getTime();
  const firstEnd = firstTo ? new Date(firstTo).getTime() : Number.POSITIVE_INFINITY;
  const secondStart = new Date(secondFrom).getTime();
  const secondEnd = secondTo ? new Date(secondTo).getTime() : Number.POSITIVE_INFINITY;

  return firstStart <= secondEnd && secondStart <= firstEnd;
}

function removeUndefinedValues<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => removeUndefinedValues(item)) as T;
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entryValue]) => entryValue !== undefined)
        .map(([entryKey, entryValue]) => [entryKey, removeUndefinedValues(entryValue)]),
    ) as T;
  }

  return value;
}

function newProductionProfilePriceId(): string {
  return `production-profile-price-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
