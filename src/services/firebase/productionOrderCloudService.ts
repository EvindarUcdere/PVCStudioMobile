import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';

import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { DesignProject } from '../../domain/designs/entities/DesignProject';
import { JobProject } from '../../domain/jobs/entities/JobProject';
import { ProductionOrder, ProductionOrderStatus } from '../../domain/production-orders/entities/ProductionOrder';
import { productionOrderSchema } from '../../domain/production-orders/productionOrderSchema';
import {
  buildProductionOrderPosition,
  compareDesignsForProductionPosition,
  createJobDesignVersionSetFingerprint,
  createJobSnapshotFingerprint,
} from '../../domain/production-orders/buildProductionSnapshot';
import { Quote } from '../../domain/quotes/entities/Quote';
import { logger } from '../logger';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from './companyWorkspaceService';
import { ensureFirebaseUser } from './firebaseAuthService';
import { isFirebasePermissionError } from './firebaseErrorUtils';
import { getFirebaseServices } from './firebaseConfig';
import { COMPANY_COLLECTIONS, FIRESTORE_ROOT_COLLECTIONS } from './firestoreSchema';
import { preparePdfDataForDesign } from '../../features/quotes/services/pdfDataPreparationService';

export type CreateProductionOrderInput = {
  companyId: string;
  jobId: string;
  design: DesignProject;
  quoteId?: string | null | undefined;
  status?: ProductionOrderStatus | undefined;
};

export type CreateProductionOrderFromJobInput = {
  companyId: string;
  job: JobProject;
  designs: DesignProject[];
  quote?: Pick<Quote, 'id'> | null | undefined;
  status?: ProductionOrderStatus | undefined;
};

type CloudProductionOrderDocument = {
  data?: unknown;
};

type ProductionOrderCounter = {
  currentRevision?: number;
  currentProductionOrderId?: string | null;
};

export async function listProductionOrdersForJob(companyId: string, jobId: string): Promise<ProductionOrder[]> {
  return (await listProductionOrdersForCompany(companyId))
    .filter((order) => order.jobId === jobId)
    .sort((first, second) => second.revisionNumber - first.revisionNumber || second.createdAt.localeCompare(first.createdAt));
}

export async function listProductionOrdersForCompany(companyId: string): Promise<ProductionOrder[]> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace || workspace.rootId !== companyId) {
    return [];
  }

  try {
    const snapshots = await getDocs(
      collection(services.firestore, FIRESTORE_ROOT_COLLECTIONS.companies, companyId, COMPANY_COLLECTIONS.productionOrders),
    );
    return snapshots.docs
      .map((snapshot) => parseProductionOrder(snapshot.data(), snapshot.id))
      .filter((order): order is ProductionOrder => order !== null)
      .sort((first, second) => second.revisionNumber - first.revisionNumber || second.createdAt.localeCompare(first.createdAt));
  } catch (error) {
    logger.error('Production order list failed', error);
    return [];
  }
}

export async function getProductionOrder(companyId: string, id: string): Promise<ProductionOrder | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace || workspace.rootId !== companyId) {
    return null;
  }

  try {
    const snapshot = await getDoc(
      doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.companies, companyId, COMPANY_COLLECTIONS.productionOrders, id),
    );
    return snapshot.exists() ? parseProductionOrder(snapshot.data(), snapshot.id) : null;
  } catch (error) {
    logger.error('Production order get failed', error);
    return null;
  }
}

export async function createProductionOrderFromDesign(
  input: CreateProductionOrderInput,
): Promise<ProductionOrder | null> {
  return createProductionOrderFromJob({
    companyId: input.companyId,
    job: {
      id: input.jobId,
      name: input.design.jobName ?? input.jobId,
      customerId: input.design.customerId,
      status: 'approved',
      notes: null,
      createdAt: input.design.createdAt,
      updatedAt: input.design.updatedAt,
      deletedAt: null,
      syncStatus: 'synced',
      version: input.design.version,
    },
    designs: [input.design],
    quote: input.quoteId ? { id: input.quoteId } : null,
    status: input.status,
  });
}

export async function createProductionOrderFromJob(
  input: CreateProductionOrderFromJobInput,
): Promise<ProductionOrder | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  const user = await ensureFirebaseUser();
  if (!services || !workspace || workspace.rootId !== input.companyId) {
    return null;
  }

  const authorizedCompanyId = await ensureCompanyWorkspace();
  if (authorizedCompanyId !== input.companyId) {
    return null;
  }

  const sortedDesigns = [...input.designs].sort(compareDesignsForProductionPosition);
  if (sortedDesigns.length === 0) {
    return null;
  }

  const preparedByDesign = await Promise.all(sortedDesigns.map(async (design) => ({
    design,
    prepared: await preparePdfDataForDesign(design),
  })));
  if (preparedByDesign.some((item) => !item.prepared)) {
    return null;
  }

  const hasUnsafeProduction = preparedByDesign.some((item) => item.prepared?.productionSafety.status !== 'SAFE');
  const requestedStatus = input.status ?? (hasUnsafeProduction ? 'DRAFT' : 'READY_FOR_PRODUCTION');
  if (
    input.status !== undefined
    && requestedStatus !== 'DRAFT'
    && hasUnsafeProduction
  ) {
    throw new Error('Production order cannot be marked ready while production safety is not SAFE.');
  }

  const now = createIsoTimestamp();
  const positions = preparedByDesign.map((item, index) => buildProductionOrderPosition({
    positionNo: index + 1,
    design: item.design,
    prepared: item.prepared!,
    calculatedAt: now,
  }));
  const jobSnapshotFingerprint = createJobSnapshotFingerprint(positions);
  const versionSetFingerprint = createJobDesignVersionSetFingerprint(sortedDesigns);
  const idempotencyId = createProductionOrderId(input.job.id, versionSetFingerprint);
  const counterId = createProductionCounterId(input.job.id);
  const orderRef = doc(
    services.firestore,
    FIRESTORE_ROOT_COLLECTIONS.companies,
    input.companyId,
    COMPANY_COLLECTIONS.productionOrders,
    idempotencyId,
  );
  const counterRef = doc(
    services.firestore,
    FIRESTORE_ROOT_COLLECTIONS.companies,
    input.companyId,
    COMPANY_COLLECTIONS.productionOrderCounters,
    counterId,
  );

  try {
    const saved = await runTransaction(services.firestore, async (transaction) => {
      const existingSnapshot = await transaction.get(orderRef);
      if (existingSnapshot.exists()) {
        return parseProductionOrder(existingSnapshot.data(), existingSnapshot.id);
      }

      const counterSnapshot = await transaction.get(counterRef);
      const counter = (counterSnapshot.exists() ? counterSnapshot.data() : {}) as ProductionOrderCounter;
      const revisionNumber = Math.max(0, counter.currentRevision ?? 0) + 1;
      const order = productionOrderSchema.parse({
        id: idempotencyId,
        companyId: input.companyId,
        jobId: input.job.id,
        quoteId: input.quote?.id ?? null,
        productionNumber: buildProductionNumber(input.job.id, revisionNumber),
        revisionNumber,
        status: requestedStatus,
        positions,
        jobSnapshotFingerprint,
        createdAt: now,
        createdByUserId: user?.uid ?? null,
        updatedAt: now,
        supersedesProductionOrderId: counter.currentProductionOrderId ?? null,
      });

      transaction.set(orderRef, {
        data: order,
        companyId: order.companyId,
        jobId: order.jobId,
        quoteId: order.quoteId,
        productionNumber: order.productionNumber,
        revisionNumber: order.revisionNumber,
        status: order.status,
        positionCount: order.positions.length,
        jobSnapshotFingerprint: order.jobSnapshotFingerprint,
        createdAt: order.createdAt,
        createdByUserId: order.createdByUserId,
        updatedAt: serverTimestamp(),
      });
      transaction.set(counterRef, {
        companyId: input.companyId,
        jobId: input.job.id,
        currentRevision: revisionNumber,
        currentProductionOrderId: order.id,
        updatedAt: serverTimestamp(),
      }, { merge: true });

      return order;
    });

    return saved;
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Production order create skipped without permission', {
        companyId: input.companyId,
        jobId: input.job.id,
      });
      return null;
    }

    logger.error('Production order create failed', error);
    throw error;
  }
}

export async function updateProductionOrderStatus(
  companyId: string,
  id: string,
  status: ProductionOrderStatus,
): Promise<ProductionOrder | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();
  if (!services || !workspace || workspace.rootId !== companyId) {
    return null;
  }

  const existing = await getProductionOrder(companyId, id);
  if (!existing) {
    return null;
  }

  const updated = productionOrderSchema.parse({
    ...existing,
    status,
    updatedAt: createIsoTimestamp(),
  });
  await setDoc(
    doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.companies, companyId, COMPANY_COLLECTIONS.productionOrders, id),
    {
      data: updated,
      status: updated.status,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  return updated;
}

function parseProductionOrder(value: unknown, documentId: string): ProductionOrder | null {
  const document = value as CloudProductionOrderDocument;
  const parsed = productionOrderSchema.safeParse(document.data ?? value);
  if (!parsed.success) {
    logger.error('Production order document invalid', parsed.error, {
      action: 'production_order_parse',
      entityId: documentId,
      entityType: 'productionOrder',
    });
    return null;
  }

  return parsed.data;
}

function createProductionOrderId(jobId: string, versionSetFingerprint: string): string {
  return safeDocumentId(`production-order-${jobId}-${versionSetFingerprint}`);
}

function createProductionCounterId(jobId: string): string {
  return safeDocumentId(jobId);
}

function buildProductionNumber(jobId: string, revisionNumber: number): string {
  return `${jobId}-R${revisionNumber}`;
}

function safeDocumentId(value: string): string {
  return value.replace(/[^A-Za-z0-9._:-]/g, '-').slice(0, 240);
}
