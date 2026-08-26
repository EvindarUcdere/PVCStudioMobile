import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { z } from 'zod';

import { RepositoryError } from '../../domain/designs/errors';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';

export type StockConsumptionLine = {
  stockItemId: string;
  stockItemName: string;
  quantity: number;
  unit: string;
};

export type StockConsumptionRecord = {
  designId: string;
  consumedAt: string;
  lines: StockConsumptionLine[];
};

type CloudStockConsumptionDocument = StockConsumptionRecord & {
  syncedAt?: unknown;
};

const stockConsumptionLineSchema: z.ZodType<StockConsumptionLine> = z.object({
  stockItemId: z.string().min(1),
  stockItemName: z.string().min(1),
  quantity: z.number().positive(),
  unit: z.string().min(1),
});

const stockConsumptionSchema: z.ZodType<StockConsumptionRecord> = z.object({
  designId: z.string().min(1),
  consumedAt: z.string().min(1),
  lines: z.array(stockConsumptionLineSchema),
});

export async function hasStockConsumptionForDesign(designId: string): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    throw new RepositoryError('Firebase company workspace is required for stock consumptions.');
  }

  const snapshot = await getDoc(
    doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockConsumptions, designId),
  );

  return snapshot.exists();
}

export async function saveStockConsumptionForDesign(
  designId: string,
  lines: StockConsumptionLine[],
  consumedAt = new Date().toISOString(),
): Promise<void> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    throw new RepositoryError('Firebase company workspace is required for stock consumptions.');
  }

  const authorizedCompanyId = await ensureCompanyWorkspace();
  if (authorizedCompanyId !== workspace.rootId) {
    throw new RepositoryError('Stock consumption workspace is not authorized.');
  }

  const record = stockConsumptionSchema.parse({
    designId,
    consumedAt,
    lines,
  });

  await setDoc(
    doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockConsumptions, designId),
    {
      ...record,
      syncedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export async function listStockConsumptions(): Promise<StockConsumptionRecord[]> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    throw new RepositoryError('Firebase company workspace is required for stock consumptions.');
  }

  const snapshots = await getDocs(
    collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockConsumptions),
  );

  return snapshots.docs
    .map((snapshot) => parseCloudStockConsumption(snapshot.data()))
    .filter((record): record is StockConsumptionRecord => record !== null)
    .sort((first, second) => second.consumedAt.localeCompare(first.consumedAt));
}

function parseCloudStockConsumption(value: unknown): StockConsumptionRecord | null {
  const parsed = stockConsumptionSchema.safeParse(value as Partial<CloudStockConsumptionDocument>);
  return parsed.success ? parsed.data : null;
}
