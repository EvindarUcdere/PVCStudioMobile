import { Firestore, collection, doc, getDoc, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore';

import {
  createActivityLogRepository,
  createCashTransactionRepository,
  createCustomerRepository,
  createDesignRepository,
  createJobRepository,
  createQuoteRepository,
  createStockRepository,
} from '../../database/repositories/createRepositories';
import { getCompanyProfile, saveCompanyProfile } from '../../database/repositories/CompanyProfileRepository';
import { getPricingSettings, savePricingSettings } from '../../database/repositories/PricingSettingsRepository';
import {
  listStockConsumptions,
  saveStockConsumptionForDesign,
  StockConsumptionLine,
} from '../../database/repositories/StockConsumptionRepository';
import { CompanyProfile } from '../../domain/company/entities/CompanyProfile';
import { ActivityLog } from '../../domain/activity/entities/ActivityLog';
import { Customer } from '../../domain/customers/entities/Customer';
import { DesignProject } from '../../domain/designs/entities/DesignProject';
import { PriceEstimateRates } from '../../domain/designs/pricing/calculateDesignPriceEstimate';
import { CashTransaction } from '../../domain/finance/entities/CashTransaction';
import { StockItem } from '../../domain/inventory/entities/StockItem';
import { JobProject } from '../../domain/jobs/entities/JobProject';
import { Quote } from '../../domain/quotes/entities/Quote';
import { logger } from '../logger';
import { getFirebaseServices } from './firebaseConfig';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from './companyWorkspaceService';
import {
  COMPANY_COLLECTIONS,
  FIRESTORE_ROOT_COLLECTIONS,
  SETTINGS_DOCUMENTS,
  SYNC_DOCUMENTS,
} from './firestoreSchema';

export type FullSyncResult = {
  userId: string;
  companyId: string;
  customers: number;
  designs: number;
  jobs: number;
  quotes: number;
  cashTransactions: number;
  stockItems: number;
  stockConsumptions: number;
  activityLogs: number;
  pricingSettings: boolean;
  companyProfile: boolean;
  cloudTotals?: {
    customers: number;
    designs: number;
    jobs: number;
    quotes: number;
    cashTransactions: number;
    stockItems: number;
    stockConsumptions: number;
    activityLogs: number;
  };
};

type CloudDesignDocument = {
  data: DesignProject;
  updatedAt: string;
};

type CloudCustomerDocument = {
  data: Customer;
  updatedAt: string;
};

type CloudJobProjectDocument = {
  data: JobProject;
  updatedAt: string;
};

type CloudQuoteDocument = {
  data: Quote;
  updatedAt: string;
};

type CloudCashTransactionDocument = {
  data: CashTransaction;
  updatedAt: string;
};

type CloudStockItemDocument = {
  data: StockItem;
  updatedAt: string;
};

type CloudStockConsumptionDocument = {
  designId: string;
  consumedAt: string;
  lines: StockConsumptionLine[];
};

type CloudActivityLogDocument = {
  data: ActivityLog;
  updatedAt: string;
};

type CloudPricingDocument = {
  settings: PriceEstimateRates;
};

type CloudCompanyProfileDocument = {
  profile: CompanyProfile;
};

export async function backupAllLocalDataToCloud(): Promise<FullSyncResult | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return null;
  }

  await ensureCompanyWorkspace();

  const customerRepository = await createCustomerRepository();
  const designRepository = await createDesignRepository();
  const jobRepository = await createJobRepository();
  const quoteRepository = await createQuoteRepository();
  const cashTransactionRepository = await createCashTransactionRepository();
  const stockRepository = await createStockRepository();
  const activityLogRepository = await createActivityLogRepository();
  const customers = await customerRepository.list({ includeDeleted: true, limit: 1000 });
  const designs = await designRepository.list({ includeDeleted: true, limit: 1000 });
  const jobs = await jobRepository.list({ includeDeleted: true, limit: 1000 });
  const quotes = await quoteRepository.list({ limit: 1000 });
  const cashTransactions = await cashTransactionRepository.list({ limit: 1000 });
  const stockItems = await stockRepository.list({ includeInactive: true, limit: 1000 });
  const stockConsumptions = await listStockConsumptions();
  const activityLogs = await activityLogRepository.list({ limit: 1000 });
  const pricingSettings = await getPricingSettings();
  const companyProfile = await getCompanyProfile();
  const batch = writeBatch(services.firestore);
  const workspaceDoc = doc(services.firestore, workspace.rootCollection, workspace.rootId);

  customers.forEach((customer) => {
    batch.set(doc(workspaceDoc, COMPANY_COLLECTIONS.customers, customer.id), {
      data: customer,
      updatedAt: customer.updatedAt,
      syncedAt: serverTimestamp(),
    });
  });

  designs.forEach((design) => {
    batch.set(doc(workspaceDoc, COMPANY_COLLECTIONS.designs, design.id), {
      data: design,
      updatedAt: design.updatedAt,
      syncedAt: serverTimestamp(),
    });
  });

  jobs.forEach((job) => {
    batch.set(doc(workspaceDoc, COMPANY_COLLECTIONS.jobProjects, job.id), {
      data: job,
      updatedAt: job.updatedAt,
      syncedAt: serverTimestamp(),
    });
  });

  quotes.forEach((quote) => {
    batch.set(doc(workspaceDoc, COMPANY_COLLECTIONS.quotes, quote.id), {
      data: quote,
      updatedAt: quote.updatedAt,
      syncedAt: serverTimestamp(),
    });
  });

  cashTransactions.forEach((transaction) => {
    batch.set(doc(workspaceDoc, COMPANY_COLLECTIONS.cashTransactions, transaction.id), {
      data: transaction,
      updatedAt: transaction.updatedAt,
      syncedAt: serverTimestamp(),
    });
  });

  stockItems.forEach((item) => {
    batch.set(doc(workspaceDoc, COMPANY_COLLECTIONS.stockItems, item.id), {
      data: item,
      updatedAt: item.updatedAt,
      syncedAt: serverTimestamp(),
    });
  });

  stockConsumptions.forEach((consumption) => {
    batch.set(doc(workspaceDoc, COMPANY_COLLECTIONS.stockConsumptions, consumption.designId), {
      designId: consumption.designId,
      consumedAt: consumption.consumedAt,
      lines: consumption.lines,
      syncedAt: serverTimestamp(),
    });
  });

  activityLogs.forEach((activityLog) => {
    batch.set(doc(workspaceDoc, COMPANY_COLLECTIONS.activityLogs, activityLog.id), {
      data: activityLog,
      updatedAt: activityLog.createdAt,
      syncedAt: serverTimestamp(),
    });
  });

  batch.set(
    workspaceDoc,
    {
      companyId: workspace.rootId,
      pricingSettings,
      companyProfile,
      syncSummary: {
        customerCount: customers.length,
        designCount: designs.length,
        jobCount: jobs.length,
        quoteCount: quotes.length,
        cashTransactionCount: cashTransactions.length,
        stockItemCount: stockItems.length,
        stockConsumptionCount: stockConsumptions.length,
        activityLogCount: activityLogs.length,
        pricingSettings: true,
        companyProfile: true,
      },
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  batch.set(
    doc(workspaceDoc, COMPANY_COLLECTIONS.settings, SETTINGS_DOCUMENTS.pricingSettings),
    {
      settings: pricingSettings,
      syncedAt: serverTimestamp(),
    },
    { merge: true },
  );
  batch.set(
    doc(workspaceDoc, COMPANY_COLLECTIONS.settings, SETTINGS_DOCUMENTS.companyProfile),
    {
      profile: companyProfile,
      syncedAt: serverTimestamp(),
    },
    { merge: true },
  );
  batch.set(
    doc(workspaceDoc, COMPANY_COLLECTIONS.sync, SYNC_DOCUMENTS.summary),
    {
      customerCount: customers.length,
      designCount: designs.length,
      jobCount: jobs.length,
      quoteCount: quotes.length,
      cashTransactionCount: cashTransactions.length,
      stockItemCount: stockItems.length,
      stockConsumptionCount: stockConsumptions.length,
      activityLogCount: activityLogs.length,
      pricingSettings: true,
      companyProfile: true,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  try {
    await batch.commit();
    return {
      userId: workspace.userId,
      companyId: workspace.rootId,
      customers: customers.length,
      designs: designs.length,
      jobs: jobs.length,
      quotes: quotes.length,
      cashTransactions: cashTransactions.length,
      stockItems: stockItems.length,
      stockConsumptions: stockConsumptions.length,
      activityLogs: activityLogs.length,
      pricingSettings: true,
      companyProfile: true,
    };
  } catch (error) {
    logger.error('Full cloud backup failed', error);
    return null;
  }
}

export async function backupJobToCloud(job: JobProject): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    await setSingleDocument(services.firestore, workspace.rootId, COMPANY_COLLECTIONS.jobProjects, job.id, {
      data: job,
      updatedAt: job.updatedAt,
      syncedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.info('Job project cloud backup skipped without permission', { jobId: job.id });
      return false;
    }

    logger.error('Job project cloud backup failed', error);
    return false;
  }
}

export async function hasCloudStockConsumptionForDesign(designId: string): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    const snapshot = await getDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.stockConsumptions, designId),
    );
    return snapshot.exists();
  } catch (error) {
    logger.error('Stock consumption cloud check failed', error);
    return false;
  }
}

export async function backupStockConsumptionToCloud(
  designId: string,
  consumedAt: string,
  lines: StockConsumptionLine[],
): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    await setSingleDocument(services.firestore, workspace.rootId, COMPANY_COLLECTIONS.stockConsumptions, designId, {
      designId,
      consumedAt,
      lines,
      syncedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    logger.error('Stock consumption cloud backup failed', error);
    return false;
  }
}

export async function backupStockItemToCloud(item: StockItem): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    await setSingleDocument(services.firestore, workspace.rootId, COMPANY_COLLECTIONS.stockItems, item.id, {
      data: item,
      updatedAt: item.updatedAt,
      syncedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    logger.error('Stock item cloud backup failed', error);
    return false;
  }
}

export async function backupCashTransactionToCloud(transaction: CashTransaction): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    await setSingleDocument(services.firestore, workspace.rootId, COMPANY_COLLECTIONS.cashTransactions, transaction.id, {
      data: transaction,
      updatedAt: transaction.updatedAt,
      syncedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    logger.error('Cash transaction cloud backup failed', error);
    return false;
  }
}

export async function backupCustomerToCloud(customer: Customer): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    await setSingleDocument(services.firestore, workspace.rootId, COMPANY_COLLECTIONS.customers, customer.id, {
      data: customer,
      updatedAt: customer.updatedAt,
      syncedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.info('Customer cloud backup skipped without permission', { customerId: customer.id });
      return false;
    }

    logger.error('Customer cloud backup failed', error);
    return false;
  }
}

export async function backupDesignToCloud(design: DesignProject): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    await setSingleDocument(services.firestore, workspace.rootId, COMPANY_COLLECTIONS.designs, design.id, {
      data: design,
      updatedAt: design.updatedAt,
      syncedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.info('Design cloud backup skipped without permission', { designId: design.id });
      return false;
    }

    logger.error('Design cloud backup failed', error);
    return false;
  }
}

export async function backupQuoteToCloud(quote: Quote): Promise<boolean> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return false;
  }

  try {
    await setSingleDocument(services.firestore, workspace.rootId, COMPANY_COLLECTIONS.quotes, quote.id, {
      data: quote,
      updatedAt: quote.updatedAt,
      syncedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    logger.error('Quote cloud backup failed', error);
    return false;
  }
}

export async function restoreAllCloudDataToLocal(): Promise<FullSyncResult | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace) {
    return null;
  }

  try {
    await ensureCompanyWorkspace();
    const workspaceDoc = doc(services.firestore, workspace.rootCollection, workspace.rootId);
    const customerRepository = await createCustomerRepository();
    const designRepository = await createDesignRepository();
    const jobRepository = await createJobRepository();
    const quoteRepository = await createQuoteRepository();
    const cashTransactionRepository = await createCashTransactionRepository();
    const stockRepository = await createStockRepository();
    const activityLogRepository = await createActivityLogRepository();
    const localCustomers = await customerRepository.list({ includeDeleted: true, limit: 1000 });
    const localDesigns = await designRepository.list({ includeDeleted: true, limit: 1000 });
    const localJobs = await jobRepository.list({ includeDeleted: true, limit: 1000 });
    const customerSnapshots = await getDocsOrEmpty(collection(workspaceDoc, COMPANY_COLLECTIONS.customers), COMPANY_COLLECTIONS.customers);
    const designSnapshots = await getDocsOrEmpty(collection(workspaceDoc, COMPANY_COLLECTIONS.designs), COMPANY_COLLECTIONS.designs);
    const jobSnapshots = await getDocsOrEmpty(collection(workspaceDoc, COMPANY_COLLECTIONS.jobProjects), COMPANY_COLLECTIONS.jobProjects);
    const quoteSnapshots = await getDocsOrEmpty(collection(workspaceDoc, COMPANY_COLLECTIONS.quotes), COMPANY_COLLECTIONS.quotes);
    const cashTransactionSnapshots = await getDocsOrEmpty(
      collection(workspaceDoc, COMPANY_COLLECTIONS.cashTransactions),
      COMPANY_COLLECTIONS.cashTransactions,
    );
    const stockItemSnapshots = await getDocsOrEmpty(collection(workspaceDoc, COMPANY_COLLECTIONS.stockItems), COMPANY_COLLECTIONS.stockItems);
    const stockConsumptionSnapshots = await getDocsOrEmpty(
      collection(workspaceDoc, COMPANY_COLLECTIONS.stockConsumptions),
      COMPANY_COLLECTIONS.stockConsumptions,
    );
    const activityLogSnapshots = await getDocsOrEmpty(collection(workspaceDoc, COMPANY_COLLECTIONS.activityLogs), COMPANY_COLLECTIONS.activityLogs);
    const pricingSnapshots = await getDocsOrEmpty(collection(workspaceDoc, COMPANY_COLLECTIONS.settings), COMPANY_COLLECTIONS.settings);
    let restoredCustomers = 0;
    let restoredDesigns = 0;
    let restoredJobs = 0;
    let restoredQuotes = 0;
    let restoredCashTransactions = 0;
    let restoredStockItems = 0;
    let restoredStockConsumptions = 0;
    let restoredActivityLogs = 0;
    let restoredPricingSettings = false;
    let restoredCompanyProfile = false;

    for (const snapshot of customerSnapshots.docs) {
      const document = snapshot.data() as CloudCustomerDocument;
      const cloudCustomer = document.data;
      const localCustomer = localCustomers.find((customer) => customer.id === cloudCustomer.id) ?? null;

      if (!localCustomer || isCloudNewer(cloudCustomer.updatedAt, localCustomer.updatedAt)) {
        await customerRepository.save({
          id: cloudCustomer.id,
          fullName: cloudCustomer.fullName,
          phone: cloudCustomer.phone,
          address: cloudCustomer.address,
          notes: cloudCustomer.notes,
          deletedAt: cloudCustomer.deletedAt,
          syncStatus: cloudCustomer.syncStatus,
          version: cloudCustomer.version,
        });
        restoredCustomers += 1;
      }
    }

    for (const snapshot of designSnapshots.docs) {
      const document = snapshot.data() as CloudDesignDocument;
      const cloudDesign = normalizeCloudDesign(document.data);
      const localDesign = localDesigns.find((design) => design.id === cloudDesign.id) ?? null;

      if (!localDesign) {
        if (!cloudDesign.deletedAt) {
          await designRepository.create(cloudDesign);
          restoredDesigns += 1;
        }
        continue;
      }

      if (isCloudNewer(cloudDesign.updatedAt, localDesign.updatedAt)) {
        if (cloudDesign.deletedAt) {
          if (!localDesign.deletedAt) {
            await designRepository.softDelete(cloudDesign.id);
          }
        } else {
          if (localDesign.deletedAt) {
            await designRepository.restore(cloudDesign.id);
          }
          await designRepository.update({ ...cloudDesign, deletedAt: null });
        }
        restoredDesigns += 1;
      }
    }

    for (const snapshot of jobSnapshots.docs) {
      const document = snapshot.data() as CloudJobProjectDocument;
      const cloudJob = document.data;
      const localJob = localJobs.find((job) => job.id === cloudJob.id) ?? null;

      if (!localJob || isCloudNewer(cloudJob.updatedAt, localJob.updatedAt)) {
        await jobRepository.save({
          id: cloudJob.id,
          name: cloudJob.name,
          customerId: cloudJob.customerId,
          status: cloudJob.status,
          notes: cloudJob.notes,
          deletedAt: cloudJob.deletedAt,
          syncStatus: cloudJob.syncStatus,
          version: cloudJob.version,
        });
        restoredJobs += 1;
      }
    }

    for (const snapshot of quoteSnapshots.docs) {
      const document = snapshot.data() as CloudQuoteDocument;
      const cloudQuote = document.data;
      const localQuote = await quoteRepository.getById(cloudQuote.id);

      if (!localQuote || isCloudNewer(cloudQuote.updatedAt, localQuote.updatedAt)) {
        await quoteRepository.save({
          id: cloudQuote.id,
          designId: cloudQuote.designId,
          designName: cloudQuote.designName,
          customerName: cloudQuote.customerName,
          customerPhone: cloudQuote.customerPhone,
          note: cloudQuote.note,
          status: cloudQuote.status,
          width: cloudQuote.width,
          height: cloudQuote.height,
          quantity: cloudQuote.quantity,
          profileSystemName: cloudQuote.profileSystemName,
          colorName: cloudQuote.colorName,
          glassTypeName: cloudQuote.glassTypeName,
          unitTotal: cloudQuote.unitTotal,
          total: cloudQuote.total,
          message: cloudQuote.message,
        });
        restoredQuotes += 1;
      }
    }

    for (const snapshot of cashTransactionSnapshots.docs) {
      const document = snapshot.data() as CloudCashTransactionDocument;
      const cloudTransaction = document.data;
      const localTransaction = await cashTransactionRepository.getById(cloudTransaction.id);

      if (!localTransaction || isCloudNewer(cloudTransaction.updatedAt, localTransaction.updatedAt)) {
        await cashTransactionRepository.save({
          id: cloudTransaction.id,
          type: cloudTransaction.type,
          category: cloudTransaction.category,
          title: cloudTransaction.title,
          amount: cloudTransaction.amount,
          transactionDate: cloudTransaction.transactionDate,
          customerId: cloudTransaction.customerId,
          designId: cloudTransaction.designId,
          notes: cloudTransaction.notes,
          syncStatus: cloudTransaction.syncStatus,
          version: cloudTransaction.version,
        });
        restoredCashTransactions += 1;
      }
    }

    for (const snapshot of stockItemSnapshots.docs) {
      const document = snapshot.data() as CloudStockItemDocument;
      const cloudItem = document.data;
      const localItem = await stockRepository.getById(cloudItem.id);

      if (!localItem || isCloudNewer(cloudItem.updatedAt, localItem.updatedAt)) {
        await stockRepository.save({
          id: cloudItem.id,
          name: cloudItem.name,
          type: cloudItem.type,
          quantity: cloudItem.quantity,
          unit: cloudItem.unit,
          minimumQuantity: cloudItem.minimumQuantity,
          purchasePrice: cloudItem.purchasePrice,
          isActive: cloudItem.isActive,
          notes: cloudItem.notes,
          metadata: cloudItem.metadata ?? {},
          syncStatus: cloudItem.syncStatus,
          version: cloudItem.version,
        });
        restoredStockItems += 1;
      }
    }

    for (const snapshot of stockConsumptionSnapshots.docs) {
      const data = snapshot.data() as CloudStockConsumptionDocument;
      if (data.designId && data.consumedAt && Array.isArray(data.lines)) {
        await saveStockConsumptionForDesign(data.designId, data.lines, data.consumedAt);
        restoredStockConsumptions += 1;
      }
    }

    for (const snapshot of activityLogSnapshots.docs) {
      const document = snapshot.data() as CloudActivityLogDocument;
      if (document.data?.id && document.data?.createdAt) {
        await activityLogRepository.upsert({
          ...document.data,
          actorUserId: document.data.actorUserId ?? null,
          actorName: document.data.actorName ?? null,
        });
        restoredActivityLogs += 1;
      }
    }

    const pricingDocument = pricingSnapshots.docs.find((snapshot) => snapshot.id === SETTINGS_DOCUMENTS.pricingSettings);
    if (pricingDocument) {
      const data = pricingDocument.data() as CloudPricingDocument;
      if (data.settings) {
        await savePricingSettings(data.settings);
        restoredPricingSettings = true;
      }
    }

    const companyProfileDocument = pricingSnapshots.docs.find((snapshot) => snapshot.id === SETTINGS_DOCUMENTS.companyProfile);
    if (companyProfileDocument) {
      const data = companyProfileDocument.data() as CloudCompanyProfileDocument;
      if (data.profile) {
        await saveCompanyProfile(data.profile);
        restoredCompanyProfile = true;
      }
    }

    return {
      userId: workspace.userId,
      companyId: workspace.rootId,
      customers: restoredCustomers,
      designs: restoredDesigns,
      jobs: restoredJobs,
      quotes: restoredQuotes,
      cashTransactions: restoredCashTransactions,
      stockItems: restoredStockItems,
      stockConsumptions: restoredStockConsumptions,
      activityLogs: restoredActivityLogs,
      pricingSettings: restoredPricingSettings,
      companyProfile: restoredCompanyProfile,
      cloudTotals: {
        customers: customerSnapshots.size,
        designs: designSnapshots.size,
        jobs: jobSnapshots.size,
        quotes: quoteSnapshots.size,
        cashTransactions: cashTransactionSnapshots.size,
        stockItems: stockItemSnapshots.size,
        stockConsumptions: stockConsumptionSnapshots.size,
        activityLogs: activityLogSnapshots.size,
      },
    };
  } catch (error) {
    logger.error('Full cloud restore failed', error);
    return null;
  }
}

function isCloudNewer(cloudUpdatedAt: string, localUpdatedAt: string): boolean {
  return new Date(cloudUpdatedAt).getTime() > new Date(localUpdatedAt).getTime();
}

async function getDocsOrEmpty(
  queryRef: Parameters<typeof getDocs>[0],
  collectionName: string,
): Promise<Awaited<ReturnType<typeof getDocs>>> {
  try {
    return await getDocs(queryRef);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      logger.info('Cloud restore skipped collection without role permission', { collectionName });
      return { docs: [], size: 0 } as unknown as Awaited<ReturnType<typeof getDocs>>;
    }

    throw error;
  }
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const code = 'code' in error ? String(error.code) : '';
  const message = 'message' in error ? String(error.message) : '';
  return code === 'permission-denied' || message.includes('Missing or insufficient permissions');
}

function normalizeCloudDesign(design: DesignProject): DesignProject {
  return {
    ...design,
    jobStatus: design.jobStatus ?? 'draft',
    jobName: design.jobName ?? null,
    jobId: design.jobId ?? null,
  };
}

async function setSingleDocument(
  firestore: Firestore,
  companyId: string,
  collectionName:
    | typeof COMPANY_COLLECTIONS.cashTransactions
    | typeof COMPANY_COLLECTIONS.customers
    | typeof COMPANY_COLLECTIONS.designs
    | typeof COMPANY_COLLECTIONS.jobProjects
    | typeof COMPANY_COLLECTIONS.quotes
    | typeof COMPANY_COLLECTIONS.stockItems
    | typeof COMPANY_COLLECTIONS.stockConsumptions,
  documentId: string,
  data: unknown,
): Promise<void> {
  const authorizedCompanyId = await ensureCompanyWorkspace();
  if (authorizedCompanyId !== companyId) {
    throw new Error('Cloud workspace is not authorized for this company.');
  }

  const batch = writeBatch(firestore);
  const workspaceDoc = doc(firestore, FIRESTORE_ROOT_COLLECTIONS.companies, companyId);
  batch.set(doc(workspaceDoc, collectionName, documentId), data);
  batch.set(
    workspaceDoc,
    {
      companyId,
      lastAutoSyncedAt: serverTimestamp(),
    },
    { merge: true },
  );
  await batch.commit();
}
