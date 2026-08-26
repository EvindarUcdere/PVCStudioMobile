import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { z } from 'zod';

import { Customer } from '../../domain/customers/entities/Customer';
import { RepositoryError, EntityNotFoundError } from '../../domain/designs/errors';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { createId } from '../../domain/designs/utils/id';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';
import { CustomerRepository, ListCustomersOptions, SaveCustomerInput } from './CustomerRepository';

type CloudCustomerDocument = {
  data: Customer;
  updatedAt: string;
};

const customerSchema: z.ZodType<Customer> = z.object({
  id: z.string().min(1),
  fullName: z.string().min(1),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable(),
  syncStatus: z.enum(['local', 'pending', 'synced', 'conflict']),
  version: z.number().int(),
});

export class FirestoreCustomerRepository implements CustomerRepository {
  async save(input: SaveCustomerInput): Promise<Customer> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();
    const fullName = input.fullName.trim();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for customers.');
    }

    if (!fullName) {
      throw new RepositoryError('Customer full name is required.');
    }

    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      throw new RepositoryError('Customer workspace is not authorized.');
    }

    const id = input.id ?? createId();
    const existing = await this.getRawById(id);
    const now = createIsoTimestamp();
    const customer: Customer = {
      id,
      fullName,
      phone: normalizeOptionalText(input.phone),
      address: normalizeOptionalText(input.address),
      notes: normalizeOptionalText(input.notes),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: input.deletedAt ?? null,
      syncStatus: input.syncStatus ?? 'synced',
      version: input.version ?? (existing ? existing.version + 1 : 1),
    };

    await setDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.customers, id),
      {
        data: customer,
        updatedAt: customer.updatedAt,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return customer;
  }

  async getById(id: string): Promise<Customer | null> {
    const customer = await this.getRawById(id);
    return customer && !customer.deletedAt ? customer : null;
  }

  async list(options: ListCustomersOptions = {}): Promise<Customer[]> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for customers.');
    }

    const snapshots = await getDocs(
      collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.customers),
    );
    const search = options.search?.trim().toLocaleLowerCase('tr-TR') ?? '';
    const offset = options.offset ?? 0;
    const limit = options.limit ?? 100;

    return snapshots.docs
      .map((snapshot) => parseCloudCustomer(snapshot.data()))
      .filter((customer): customer is Customer => customer !== null)
      .filter((customer) => options.includeDeleted || !customer.deletedAt)
      .filter((customer) => {
        if (!search) {
          return true;
        }

        return [customer.fullName, customer.phone, customer.address]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('tr-TR')
          .includes(search);
      })
      .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
      .slice(offset, offset + limit);
  }

  async softDelete(id: string): Promise<Customer> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new EntityNotFoundError('Customer', id);
    }

    return this.save({
      ...existing,
      deletedAt: createIsoTimestamp(),
      syncStatus: 'synced',
      version: existing.version + 1,
    });
  }

  async restore(id: string): Promise<Customer> {
    const existing = await this.getRawById(id);
    if (!existing) {
      throw new EntityNotFoundError('Customer', id);
    }

    return this.save({
      ...existing,
      deletedAt: null,
      syncStatus: 'synced',
      version: existing.version + 1,
    });
  }

  private async getRawById(id: string): Promise<Customer | null> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for customers.');
    }

    const snapshot = await getDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.customers, id),
    );

    return snapshot.exists() ? parseCloudCustomer(snapshot.data()) : null;
  }
}

function parseCloudCustomer(value: unknown): Customer | null {
  const document = value as Partial<CloudCustomerDocument>;
  const parsed = customerSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}
