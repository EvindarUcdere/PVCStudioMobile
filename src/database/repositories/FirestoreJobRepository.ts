import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { z } from 'zod';

import { EntityNotFoundError, RepositoryError } from '../../domain/designs/errors';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { createId } from '../../domain/designs/utils/id';
import { JobProject } from '../../domain/jobs/entities/JobProject';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';
import { JobRepository, ListJobProjectsOptions, SaveJobProjectInput } from './JobRepository';

type CloudJobProjectDocument = {
  data: JobProject;
  updatedAt: string;
};

const jobProjectSchema: z.ZodType<JobProject> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  customerId: z.string().nullable(),
  status: z.enum(['draft', 'quoted', 'approved', 'production', 'installation', 'done', 'canceled']),
  notes: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable(),
  syncStatus: z.enum(['local', 'pending', 'synced', 'conflict']),
  version: z.number().int(),
});

export class FirestoreJobRepository implements JobRepository {
  async save(input: SaveJobProjectInput): Promise<JobProject> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();
    const name = input.name.trim();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for jobs.');
    }

    if (!name) {
      throw new RepositoryError('Job project name is required.');
    }

    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      throw new RepositoryError('Job workspace is not authorized.');
    }

    const id = input.id ?? createId();
    const existing = await this.getRawById(id);
    const now = createIsoTimestamp();
    const job: JobProject = {
      id,
      name,
      customerId: input.customerId ?? existing?.customerId ?? null,
      status: input.status ?? existing?.status ?? 'draft',
      notes: normalizeOptionalText(input.notes),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: input.deletedAt ?? existing?.deletedAt ?? null,
      syncStatus: input.syncStatus ?? 'synced',
      version: input.version ?? (existing ? existing.version + 1 : 1),
    };

    await setDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.jobProjects, id),
      {
        data: job,
        updatedAt: job.updatedAt,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return job;
  }

  async getById(id: string): Promise<JobProject | null> {
    const job = await this.getRawById(id);
    return job && !job.deletedAt ? job : null;
  }

  async list(options: ListJobProjectsOptions = {}): Promise<JobProject[]> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for jobs.');
    }

    const snapshots = await getDocs(
      collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.jobProjects),
    );
    const search = options.search?.trim().toLocaleLowerCase('tr-TR') ?? '';
    const offset = options.offset ?? 0;
    const limit = options.limit ?? 100;

    return snapshots.docs
      .map((snapshot) => parseCloudJob(snapshot.data()))
      .filter((job): job is JobProject => job !== null)
      .filter((job) => options.includeDeleted || !job.deletedAt)
      .filter((job) => !options.customerId || job.customerId === options.customerId)
      .filter((job) => !options.status || job.status === options.status)
      .filter((job) => !search || job.name.toLocaleLowerCase('tr-TR').includes(search))
      .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
      .slice(offset, offset + limit);
  }

  async updateStatus(id: string, status: JobProject['status']): Promise<JobProject> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new EntityNotFoundError('JobProject', id);
    }

    return this.save({
      ...existing,
      status,
      syncStatus: 'synced',
      version: existing.version + 1,
    });
  }

  private async getRawById(id: string): Promise<JobProject | null> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for jobs.');
    }

    const snapshot = await getDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.jobProjects, id),
    );

    return snapshot.exists() ? parseCloudJob(snapshot.data()) : null;
  }
}

function parseCloudJob(value: unknown): JobProject | null {
  const document = value as Partial<CloudJobProjectDocument>;
  const parsed = jobProjectSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}
