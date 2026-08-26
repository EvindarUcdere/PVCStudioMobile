import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { z } from 'zod';

import {
  DataCorruptionError,
  DomainValidationError,
  EntityNotFoundError,
  RepositoryError,
} from '../../domain/designs/errors';
import { DesignProject } from '../../domain/designs/entities/DesignProject';
import { validateDesignTree } from '../../domain/designs/rules/validateDesignTree';
import { designProjectSchema } from '../../domain/designs/schemas/designProjectSchema';
import { cloneDesignProject } from '../../domain/designs/utils/cloneDesignProject';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';
import { DesignRepository, ListDesignsOptions } from './DesignRepository';

type CloudDesignDocument = {
  data: DesignProject;
  updatedAt: string;
};

function validateProject(project: DesignProject): void {
  try {
    designProjectSchema.parse(project);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new DomainValidationError(
        'Design project validation failed.',
        error.issues.map((issue) => issue.message),
      );
    }

    throw error;
  }

  const treeValidation = validateDesignTree(project.rootNode);
  if (!treeValidation.isValid) {
    throw new DomainValidationError('Design tree validation failed.', treeValidation.errors);
  }
}

function mapRepositoryError(error: unknown, message: string): RepositoryError {
  if (
    error instanceof RepositoryError ||
    error instanceof DomainValidationError ||
    error instanceof DataCorruptionError
  ) {
    return error;
  }

  const detail = getErrorDetail(error);
  return new RepositoryError(detail ? `${message} ${detail}` : message, { cause: error });
}

function getErrorDetail(error: unknown): string | null {
  if (!error || typeof error !== 'object') {
    return null;
  }

  const code = 'code' in error ? String(error.code) : null;
  const message = 'message' in error ? String(error.message) : null;
  if (!code && !message) {
    return null;
  }

  return [code, message].filter(Boolean).join(': ');
}

export class FirestoreDesignRepository implements DesignRepository {
  async create(project: DesignProject): Promise<DesignProject> {
    try {
      validateProject(project);
      const existing = await this.getByIdIncludingDeleted(project.id);
      if (existing) {
        throw new RepositoryError('Design project already exists.');
      }

      const parsed = designProjectSchema.parse({
        ...project,
        syncStatus: 'synced',
      });
      await saveCloudDesign(parsed);
      return parsed;
    } catch (error) {
      throw mapRepositoryError(error, 'Design project create failed.');
    }
  }

  async getById(id: string): Promise<DesignProject | null> {
    const project = await this.getByIdIncludingDeleted(id);
    return project && !project.deletedAt ? project : null;
  }

  async getByIdIncludingDeleted(id: string): Promise<DesignProject | null> {
    try {
      const services = getFirebaseServices();
      const workspace = await getCloudWorkspacePath();
      if (!services || !workspace) {
        throw new RepositoryError('Firebase company workspace is required for designs.');
      }

      const snapshot = await getDoc(
        doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.designs, id),
      );

      return snapshot.exists() ? parseCloudDesign(snapshot.data()) : null;
    } catch (error) {
      throw mapRepositoryError(error, 'Design project read failed.');
    }
  }

  async list(options: ListDesignsOptions = {}): Promise<DesignProject[]> {
    try {
      const services = getFirebaseServices();
      const workspace = await getCloudWorkspacePath();
      if (!services || !workspace) {
        throw new RepositoryError('Firebase company workspace is required for designs.');
      }

      const snapshots = await getDocs(
        collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.designs),
      );
      const search = options.search?.trim().toLocaleLowerCase('tr-TR') ?? '';
      const offset = options.offset ?? 0;
      const limit = options.limit ?? 100;

      return snapshots.docs
        .map((snapshot) => parseCloudDesign(snapshot.data()))
        .filter((project): project is DesignProject => project !== null)
        .filter((project) => options.includeDeleted || !project.deletedAt)
        .filter((project) => !options.customerId || project.customerId === options.customerId)
        .filter((project) => !options.jobId || project.jobId === options.jobId)
        .filter((project) => !options.jobStatus || project.jobStatus === options.jobStatus)
        .filter((project) => !search || project.name.toLocaleLowerCase('tr-TR').includes(search))
        .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
        .slice(offset, offset + limit);
    } catch (error) {
      throw mapRepositoryError(error, 'Design project list failed.');
    }
  }

  async update(project: DesignProject): Promise<DesignProject> {
    try {
      const existing = await this.getById(project.id);
      if (!existing) {
        throw new EntityNotFoundError('DesignProject', project.id);
      }

      const nextProject: DesignProject = {
        ...project,
        updatedAt: createIsoTimestamp(),
        deletedAt: null,
        syncStatus: 'synced',
        version: existing.version + 1,
      };
      validateProject(nextProject);
      await saveCloudDesign(nextProject);
      return nextProject;
    } catch (error) {
      throw mapRepositoryError(error, 'Design project update failed.');
    }
  }

  async softDelete(id: string): Promise<void> {
    await this.markDeleted(id, true);
  }

  async restore(id: string): Promise<void> {
    await this.markDeleted(id, false);
  }

  async duplicate(id: string, newName?: string): Promise<DesignProject> {
    const original = await this.getById(id);
    if (!original) {
      throw new EntityNotFoundError('DesignProject', id);
    }

    return this.create(cloneDesignProject(original, newName));
  }

  private async markDeleted(id: string, deleted: boolean): Promise<void> {
    try {
      const existing = await this.getByIdIncludingDeleted(id);
      if (!existing) {
        throw new EntityNotFoundError('DesignProject', id);
      }

      const now = createIsoTimestamp();
      const nextProject: DesignProject = {
        ...existing,
        deletedAt: deleted ? now : null,
        updatedAt: now,
        syncStatus: 'synced',
        version: existing.version + 1,
      };
      await saveCloudDesign(nextProject);
    } catch (error) {
      throw mapRepositoryError(error, 'Design project delete state change failed.');
    }
  }
}

async function saveCloudDesign(project: DesignProject): Promise<void> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace) {
    throw new RepositoryError('Firebase company workspace is required for designs.');
  }

  const authorizedCompanyId = await ensureCompanyWorkspace();
  if (authorizedCompanyId !== workspace.rootId) {
    throw new RepositoryError('Design workspace is not authorized.');
  }

  await setDoc(
    doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.designs, project.id),
    {
      data: project,
      updatedAt: project.updatedAt,
      syncedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

function parseCloudDesign(value: unknown): DesignProject | null {
  const document = value as Partial<CloudDesignDocument>;
  const parsed = designProjectSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}
