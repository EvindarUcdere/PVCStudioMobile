import { collection, doc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { z } from 'zod';

import { ActivityLog } from '../../domain/activity/entities/ActivityLog';
import { RepositoryError } from '../../domain/designs/errors';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { createId } from '../../domain/designs/utils/id';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';
import { ActivityLogRepository, SaveActivityLogInput } from './ActivityLogRepository';

type CloudActivityLogDocument = {
  data: ActivityLog;
  updatedAt: string;
};

const activityLogSchema: z.ZodType<ActivityLog> = z.object({
  id: z.string().min(1),
  type: z.enum(['job_created', 'quote_accepted', 'payment_saved', 'workshop_status_changed', 'stock_consumed']),
  title: z.string().min(1),
  description: z.string().nullable(),
  entityType: z.string().nullable(),
  entityId: z.string().nullable(),
  customerName: z.string().nullable(),
  actorUserId: z.string().nullable(),
  actorName: z.string().nullable(),
  createdAt: z.string().min(1),
});

export class FirestoreActivityLogRepository implements ActivityLogRepository {
  async save(input: SaveActivityLogInput): Promise<ActivityLog> {
    const log = activityLogSchema.parse({
      id: createId(),
      type: input.type,
      title: input.title.trim(),
      description: normalizeOptionalText(input.description),
      entityType: normalizeOptionalText(input.entityType),
      entityId: normalizeOptionalText(input.entityId),
      customerName: normalizeOptionalText(input.customerName),
      actorUserId: normalizeOptionalText(input.actorUserId),
      actorName: normalizeOptionalText(input.actorName),
      createdAt: createIsoTimestamp(),
    });

    return this.upsert(log);
  }

  async upsert(log: ActivityLog): Promise<ActivityLog> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for activity logs.');
    }

    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      throw new RepositoryError('Activity log workspace is not authorized.');
    }

    const parsed = activityLogSchema.parse({
      ...log,
      title: log.title.trim(),
      description: normalizeOptionalText(log.description),
      entityType: normalizeOptionalText(log.entityType),
      entityId: normalizeOptionalText(log.entityId),
      customerName: normalizeOptionalText(log.customerName),
      actorUserId: normalizeOptionalText(log.actorUserId),
      actorName: normalizeOptionalText(log.actorName),
    });

    await setDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.activityLogs, parsed.id),
      {
        data: parsed,
        updatedAt: parsed.createdAt,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return parsed;
  }

  async list(options: { limit?: number; search?: string; entityType?: string; entityId?: string } = {}): Promise<ActivityLog[]> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for activity logs.');
    }

    const snapshots = await getDocs(
      collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.activityLogs),
    );
    const search = options.search?.trim().toLocaleLowerCase('tr-TR') ?? '';

    return snapshots.docs
      .map((snapshot) => parseCloudActivityLog(snapshot.data()))
      .filter((log): log is ActivityLog => log !== null)
      .filter((log) => !options.entityType || log.entityType === options.entityType)
      .filter((log) => !options.entityId || log.entityId === options.entityId)
      .filter((log) => {
        if (!search) {
          return true;
        }

        return [log.title, log.description, log.customerName, log.actorName]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('tr-TR')
          .includes(search);
      })
      .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
      .slice(0, options.limit ?? 200);
  }
}

function parseCloudActivityLog(value: unknown): ActivityLog | null {
  const document = value as Partial<CloudActivityLogDocument>;
  const parsed = activityLogSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}
