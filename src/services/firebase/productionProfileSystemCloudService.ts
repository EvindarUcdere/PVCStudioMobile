import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';

import {
  getStringField,
  normalizeLegacyProductionProfileSystem,
} from '../../domain/production-calculation/legacyProfileNormalization';
import { productionProfileSystemSchema } from '../../domain/production-calculation/productionProfileSystemSchema';
import { ProductionProfileSystem } from '../../domain/production-calculation/types';
import { logger } from '../logger';
import { getFirebaseServices } from './firebaseConfig';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from './companyWorkspaceService';
import { COMPANY_COLLECTIONS, FIRESTORE_ROOT_COLLECTIONS } from './firestoreSchema';
import { listCompanyProductionRules } from './companyProductionRuleCloudService';

type CloudProductionProfileSystemDocument = {
  data: ProductionProfileSystem;
  updatedAt: string;
};

export async function listProductionProfileSystemsFromCloud(
  companyId: string,
): Promise<ProductionProfileSystem[]> {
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
        COMPANY_COLLECTIONS.productionProfileSystems,
      ),
    );
    const rules = await listCompanyProductionRules(workspace.rootId);
    return snapshots.docs
      .map((snapshot) => parseCloudProfile(snapshot.data(), snapshot.id))
      .filter((profile): profile is ProductionProfileSystem => profile !== null)
      .map((profile) => ({
        ...profile,
        companyProductionRules: rules.filter((rule) => rule.productionProfileSystemId === profile.id),
      }))
      .sort((first, second) => {
        if (first.status === 'ARCHIVED' && second.status !== 'ARCHIVED') {
          return 1;
        }

        if (first.status !== 'ARCHIVED' && second.status === 'ARCHIVED') {
          return -1;
        }

        return new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime();
      });
  } catch (error) {
    logger.error('Production profile systems cloud list failed', error);
    return [];
  }
}

export async function getProductionProfileSystemFromCloud(
  companyId: string,
  profileSystemId: string,
): Promise<ProductionProfileSystem | null> {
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
        COMPANY_COLLECTIONS.productionProfileSystems,
        profileSystemId,
      ),
    );
    return snapshot.exists() ? parseCloudProfile(snapshot.data(), snapshot.id) : null;
  } catch (error) {
    logger.error('Production profile system cloud get failed', error);
    return null;
  }
}

export async function saveProductionProfileSystemToCloud(
  input: ProductionProfileSystem,
): Promise<ProductionProfileSystem | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== input.companyId) {
    return null;
  }

  const parsed = productionProfileSystemSchema.parse(input);
  const firestoreSafeProfile = removeUndefinedValues(parsed);

  try {
    await ensureCompanyWorkspace();
    await setDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.companies,
        workspace.rootId,
        COMPANY_COLLECTIONS.productionProfileSystems,
        parsed.id,
      ),
      {
        data: firestoreSafeProfile,
        companyId: parsed.companyId,
        displayName: parsed.displayName,
        brand: parsed.brand,
        seriesName: parsed.seriesName,
        version: parsed.version,
        status: parsed.status,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return parsed;
  } catch (error) {
    logger.error('Production profile system cloud save failed', error);
    return null;
  }
}

function parseCloudProfile(value: unknown, documentId = 'unknown'): ProductionProfileSystem | null {
  const document = value as Partial<CloudProductionProfileSystemDocument>;
  const normalized = normalizeLegacyProductionProfileSystem(document.data ?? value, document);
  const parsed = productionProfileSystemSchema.safeParse(normalized);
  if (!parsed.success) {
    logger.error('Production profile system cloud document invalid', parsed.error, {
      action: 'production_profile_parse',
      entityId: documentId,
      entityType: 'productionProfileSystem',
      metadata: {
        documentId,
        displayName: getStringField(normalized, 'displayName'),
        brand: getStringField(normalized, 'brand'),
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return null;
  }

  return parsed.data;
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
