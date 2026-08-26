import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { z } from 'zod';

import { RepositoryError } from '../../domain/designs/errors';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { createId } from '../../domain/designs/utils/id';
import { CashTransaction } from '../../domain/finance/entities/CashTransaction';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';
import {
  CashTransactionRepository,
  ListCashTransactionsOptions,
  SaveCashTransactionInput,
} from './CashTransactionRepository';

type CloudCashTransactionDocument = {
  data: CashTransaction;
  updatedAt: string;
};

const cashTransactionSchema: z.ZodType<CashTransaction> = z.object({
  id: z.string().min(1),
  type: z.enum(['income', 'expense']),
  category: z.enum([
    'job_payment',
    'pvc_profile',
    'glass',
    'accessory',
    'hardware',
    'labor',
    'transport',
    'material',
    'rent',
    'utilities',
    'other',
  ]),
  title: z.string().min(1),
  amount: z.number().positive(),
  transactionDate: z.string().min(1),
  customerId: z.string().nullable(),
  designId: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  syncStatus: z.enum(['local', 'pending', 'synced', 'conflict']),
  version: z.number().int(),
});

export class FirestoreCashTransactionRepository implements CashTransactionRepository {
  async save(input: SaveCashTransactionInput): Promise<CashTransaction> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();
    const title = input.title.trim();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for cash transactions.');
    }

    if (!title || input.amount <= 0) {
      throw new RepositoryError('Cash transaction title and positive amount are required.');
    }

    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      throw new RepositoryError('Cash transaction workspace is not authorized.');
    }

    const id = input.id ?? createId();
    const existing = await this.getById(id);
    const now = createIsoTimestamp();
    const transaction: CashTransaction = {
      id,
      type: input.type,
      category: input.category,
      title,
      amount: input.amount,
      transactionDate: input.transactionDate,
      customerId: input.customerId ?? null,
      designId: input.designId ?? null,
      notes: normalizeOptionalText(input.notes),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      syncStatus: input.syncStatus ?? 'synced',
      version: input.version ?? (existing ? existing.version + 1 : 1),
    };
    const parsed = cashTransactionSchema.parse(transaction);

    await setDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.cashTransactions, id),
      {
        data: parsed,
        updatedAt: parsed.updatedAt,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return parsed;
  }

  async getById(id: string): Promise<CashTransaction | null> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for cash transactions.');
    }

    const snapshot = await getDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.cashTransactions, id),
    );

    return snapshot.exists() ? parseCloudCashTransaction(snapshot.data()) : null;
  }

  async list(options: ListCashTransactionsOptions = {}): Promise<CashTransaction[]> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for cash transactions.');
    }

    const snapshots = await getDocs(
      collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.cashTransactions),
    );
    const offset = options.offset ?? 0;
    const limit = options.limit ?? 200;

    return snapshots.docs
      .map((snapshot) => parseCloudCashTransaction(snapshot.data()))
      .filter((transaction): transaction is CashTransaction => transaction !== null)
      .filter((transaction) => !options.customerId || transaction.customerId === options.customerId)
      .filter((transaction) => !options.designId || transaction.designId === options.designId)
      .filter((transaction) => !options.fromDate || transaction.transactionDate >= options.fromDate)
      .filter((transaction) => !options.toDate || transaction.transactionDate <= options.toDate)
      .sort((first, second) => {
        const dateCompare = second.transactionDate.localeCompare(first.transactionDate);
        return dateCompare !== 0
          ? dateCompare
          : new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime();
      })
      .slice(offset, offset + limit);
  }
}

function parseCloudCashTransaction(value: unknown): CashTransaction | null {
  const document = value as Partial<CloudCashTransactionDocument>;
  const parsed = cashTransactionSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}
