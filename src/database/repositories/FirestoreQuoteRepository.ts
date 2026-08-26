import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { z } from 'zod';

import { EntityNotFoundError, RepositoryError } from '../../domain/designs/errors';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { Quote, QuoteItem, QuoteStatus } from '../../domain/quotes/entities/Quote';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';
import { QuoteRepository, SaveQuoteInput } from './QuoteRepository';

type CloudQuoteDocument = {
  data: Quote;
  updatedAt: string;
};

const quoteSchema: z.ZodType<Quote> = z.object({
  id: z.string().min(1),
  designId: z.string().min(1),
  jobId: z.string().nullable(),
  customerId: z.string().nullable(),
  designName: z.string().min(1),
  customerName: z.string().nullable(),
  customerPhone: z.string().nullable(),
  note: z.string().nullable(),
  status: z.enum(['draft', 'sent', 'accepted', 'rejected']),
  items: z.array(
    z.object({
      id: z.string().min(1),
      designId: z.string().min(1),
      designName: z.string().min(1),
      width: z.number(),
      height: z.number(),
      quantity: z.number().int(),
      profileSystemName: z.string(),
      colorName: z.string(),
      glassTypeName: z.string(),
      unitTotal: z.number(),
      lineTotal: z.number(),
    }),
  ),
  subtotal: z.number(),
  discountTotal: z.number(),
  width: z.number(),
  height: z.number(),
  quantity: z.number().int(),
  profileSystemName: z.string(),
  colorName: z.string(),
  glassTypeName: z.string(),
  unitTotal: z.number(),
  total: z.number(),
  message: z.string(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export class FirestoreQuoteRepository implements QuoteRepository {
  async save(input: SaveQuoteInput): Promise<Quote> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for quotes.');
    }

    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      throw new RepositoryError('Quote workspace is not authorized.');
    }

    const existing =
      (await this.getById(input.id)) ??
      (input.jobId ? await this.getLatestByJobId(input.jobId) : null) ??
      (await this.getLatestByDesignId(input.designId));
    const id = existing?.id ?? input.id;
    const now = createIsoTimestamp();
    const inputItems = input.items ?? [createSingleDesignQuoteItem(input)];
    const items = mergeQuoteItems(existing?.items ?? [], inputItems);
    const subtotal = input.subtotal ?? sumQuoteItems(items);
    const discountTotal = input.discountTotal ?? existing?.discountTotal ?? 0;
    const primaryItem = items[0] ?? createSingleDesignQuoteItem(input);
    const total = Math.max(0, subtotal - discountTotal);
    const quote: Quote = {
      id,
      designId: primaryItem.designId,
      jobId: input.jobId ?? existing?.jobId ?? null,
      customerId: input.customerId ?? existing?.customerId ?? null,
      designName: items.length > 1 ? `${items.length} tasarimli teklif` : primaryItem.designName,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      note: input.note,
      status: resolveStatus(existing?.status, input.status),
      items,
      subtotal,
      discountTotal,
      width: primaryItem.width,
      height: primaryItem.height,
      quantity: items.reduce((sum, item) => sum + item.quantity, 0),
      profileSystemName: primaryItem.profileSystemName,
      colorName: primaryItem.colorName,
      glassTypeName: primaryItem.glassTypeName,
      unitTotal: primaryItem.unitTotal,
      total,
      message: buildQuoteMessage(input, items, total),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const parsed = quoteSchema.parse(quote);
    await setDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.quotes, id),
      {
        data: parsed,
        updatedAt: parsed.updatedAt,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return parsed;
  }

  async getById(id: string): Promise<Quote | null> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for quotes.');
    }

    const snapshot = await getDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.quotes, id),
    );

    return snapshot.exists() ? parseCloudQuote(snapshot.data()) : null;
  }

  async list(options: { designId?: string; jobId?: string; limit?: number; offset?: number } = {}): Promise<Quote[]> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for quotes.');
    }

    const snapshots = await getDocs(
      collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.quotes),
    );
    const offset = options.offset ?? 0;
    const limit = options.limit ?? 100;

    return snapshots.docs
      .map((snapshot) => parseCloudQuote(snapshot.data()))
      .filter((quote): quote is Quote => quote !== null)
      .filter((quote) => !options.designId || quote.items.some((item) => item.designId === options.designId))
      .filter((quote) => !options.jobId || quote.jobId === options.jobId)
      .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
      .slice(offset, offset + limit);
  }

  async updateStatus(id: string, status: QuoteStatus): Promise<Quote> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new EntityNotFoundError('Quote', id);
    }

    return this.save({
      ...existing,
      status,
    });
  }

  private async getLatestByDesignId(designId: string): Promise<Quote | null> {
    const quotes = await this.list({ designId, limit: 1 });
    return quotes[0] ?? null;
  }

  private async getLatestByJobId(jobId: string): Promise<Quote | null> {
    const quotes = await this.list({ jobId, limit: 1 });
    return quotes[0] ?? null;
  }
}

function resolveStatus(currentStatus: QuoteStatus | undefined, nextStatus: QuoteStatus): QuoteStatus {
  const priority: Record<QuoteStatus, number> = {
    draft: 1,
    sent: 2,
    accepted: 3,
    rejected: 3,
  };

  if (!currentStatus) {
    return nextStatus;
  }

  return priority[currentStatus] > priority[nextStatus] ? currentStatus : nextStatus;
}

function parseCloudQuote(value: unknown): Quote | null {
  const document = value as Partial<CloudQuoteDocument>;
  const parsed = quoteSchema.safeParse(normalizeCloudQuote(document.data ?? value));
  return parsed.success ? parsed.data : null;
}

function createSingleDesignQuoteItem(input: SaveQuoteInput): QuoteItem {
  return {
    id: `quote-item-${input.designId}`,
    designId: input.designId,
    designName: input.designName,
    width: input.width,
    height: input.height,
    quantity: input.quantity,
    profileSystemName: input.profileSystemName,
    colorName: input.colorName,
    glassTypeName: input.glassTypeName,
    unitTotal: input.unitTotal,
    lineTotal: input.total,
  };
}

function mergeQuoteItems(existingItems: QuoteItem[], inputItems: QuoteItem[]): QuoteItem[] {
  const byDesignId = new Map(existingItems.map((item) => [item.designId, item]));

  inputItems.forEach((item) => {
    byDesignId.set(item.designId, item);
  });

  return Array.from(byDesignId.values());
}

function sumQuoteItems(items: QuoteItem[]): number {
  return items.reduce((sum, item) => sum + item.lineTotal, 0);
}

function buildQuoteMessage(input: SaveQuoteInput, items: QuoteItem[], total: number): string {
  if (items.length <= 1) {
    return input.message;
  }

  const lines = [
    'PVC Teklif',
    input.customerName ? `Musteri: ${input.customerName}` : null,
    input.customerPhone ? `Telefon: ${input.customerPhone}` : null,
    `Tasarim sayisi: ${items.length}`,
    `Toplam adet: ${items.reduce((sum, item) => sum + item.quantity, 0)}`,
    ...items.map(
      (item, index) =>
        `${index + 1}. ${item.designName}: ${item.width} x ${item.height} mm, ${item.quantity} adet, ${Math.round(
          item.lineTotal,
        ).toLocaleString('tr-TR')} TL`,
    ),
    `Toplam: ${Math.round(total).toLocaleString('tr-TR')} TL`,
    input.note ? `Not: ${input.note}` : null,
  ];

  return lines.filter(Boolean).join('\n');
}

function normalizeCloudQuote(value: unknown): unknown {
  if (!value || typeof value !== 'object') {
    return value;
  }

  const quote = value as Partial<Quote>;
  return {
    ...quote,
    jobId: quote.jobId ?? null,
    customerId: quote.customerId ?? null,
    items:
      quote.items ??
      (quote.designId && quote.designName
        ? [
            {
              id: `quote-item-${quote.designId}`,
              designId: quote.designId,
              designName: quote.designName,
              width: quote.width,
              height: quote.height,
              quantity: quote.quantity,
              profileSystemName: quote.profileSystemName,
              colorName: quote.colorName,
              glassTypeName: quote.glassTypeName,
              unitTotal: quote.unitTotal,
              lineTotal: quote.total,
            },
          ]
        : []),
    subtotal: quote.subtotal ?? quote.total,
    discountTotal: quote.discountTotal ?? 0,
  };
}
