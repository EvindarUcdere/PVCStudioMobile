import { EntityNotFoundError, RepositoryError } from '../../domain/designs/errors';
import { Quote, QuoteItem, QuoteStatus } from '../../domain/quotes/entities/Quote';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { SaveQuoteInput, QuoteRepository } from './QuoteRepository';
import { SqliteDatabaseLike } from './SqliteDesignRepository';

type QuoteRow = {
  id: string;
  design_id: string;
  design_name: string;
  customer_name: string | null;
  customer_phone: string | null;
  note: string | null;
  status: QuoteStatus;
  width: number;
  height: number;
  quantity: number;
  profile_system_name: string;
  color_name: string;
  glass_type_name: string;
  unit_total: number;
  total: number;
  message: string;
  job_id?: string | null;
  customer_id?: string | null;
  items_json?: string | null;
  subtotal?: number | null;
  discount_total?: number | null;
  created_at: string;
  updated_at: string;
};

export class SqliteQuoteRepository implements QuoteRepository {
  constructor(private readonly database: SqliteDatabaseLike) {}

  async save(input: SaveQuoteInput): Promise<Quote> {
    try {
      const existing =
        (await this.getById(input.id)) ??
        (input.jobId ? await this.getLatestByJobId(input.jobId) : null) ??
        (await this.getLatestByDesignId(input.designId));
      const id = existing?.id ?? input.id;
      const now = createIsoTimestamp();
      const createdAt = existing?.createdAt ?? now;
      const status = resolveStatus(existing?.status, input.status);
      const inputItems = input.items ?? [createSingleDesignQuoteItem(input)];
      const items = mergeQuoteItems(existing?.items ?? [], inputItems);
      const subtotal = input.subtotal ?? sumQuoteItems(items);
      const discountTotal = input.discountTotal ?? existing?.discountTotal ?? 0;
      const primaryItem = items[0] ?? createSingleDesignQuoteItem(input);
      const total = Math.max(0, subtotal - discountTotal);

      await this.database.runAsync(
        `
          INSERT OR REPLACE INTO quotes
          (id, design_id, design_name, customer_name, customer_phone, note, status, width, height,
           quantity, profile_system_name, color_name, glass_type_name, unit_total, total, message,
           created_at, updated_at, job_id, customer_id, items_json, subtotal, discount_total)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        `,
        [
          id,
          primaryItem.designId,
          items.length > 1 ? `${items.length} tasarımlı teklif` : primaryItem.designName,
          input.customerName,
          input.customerPhone,
          input.note,
          status,
          primaryItem.width,
          primaryItem.height,
          items.reduce((sum, item) => sum + item.quantity, 0),
          primaryItem.profileSystemName,
          primaryItem.colorName,
          primaryItem.glassTypeName,
          primaryItem.unitTotal,
          total,
          buildQuoteMessage(input, items, total),
          createdAt,
          now,
          input.jobId ?? existing?.jobId ?? null,
          input.customerId ?? existing?.customerId ?? null,
          JSON.stringify(items),
          subtotal,
          discountTotal,
        ],
      );

      const saved = await this.getById(id);
      if (!saved) {
        throw new RepositoryError('Saved quote could not be read.');
      }

      return saved;
    } catch (error) {
      if (error instanceof RepositoryError) {
        throw error;
      }

      throw new RepositoryError('Quote save failed.', { cause: error });
    }
  }

  async getById(id: string): Promise<Quote | null> {
    const row = await this.database.getFirstAsync<QuoteRow>(
      'SELECT * FROM quotes WHERE id = ? LIMIT 1;',
      [id],
    );

    return row ? toDomain(row) : null;
  }

  private async getLatestByDesignId(designId: string): Promise<Quote | null> {
    const row = await this.database.getFirstAsync<QuoteRow>(
      'SELECT * FROM quotes WHERE design_id = ? ORDER BY updated_at DESC LIMIT 1;',
      [designId],
    );

    return row ? toDomain(row) : null;
  }

  private async getLatestByJobId(jobId: string): Promise<Quote | null> {
    const row = await this.database.getFirstAsync<QuoteRow>(
      'SELECT * FROM quotes WHERE job_id = ? ORDER BY updated_at DESC LIMIT 1;',
      [jobId],
    );

    return row ? toDomain(row) : null;
  }

  async list(options: { designId?: string; jobId?: string; limit?: number; offset?: number } = {}): Promise<Quote[]> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (options.designId) {
      where.push('design_id = ?');
      params.push(options.designId);
    }

    if (options.jobId) {
      where.push('job_id = ?');
      params.push(options.jobId);
    }

    params.push(options.limit ?? 100, options.offset ?? 0);

    const rows = await this.database.getAllAsync<QuoteRow>(
      `
        SELECT * FROM quotes
        ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY updated_at DESC
        LIMIT ? OFFSET ?;
      `,
      params,
    );

    return rows.map(toDomain);
  }

  async updateStatus(id: string, status: QuoteStatus): Promise<Quote> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new EntityNotFoundError('Quote', id);
    }

    await this.database.runAsync(
      'UPDATE quotes SET status = ?, updated_at = ? WHERE id = ?;',
      [status, createIsoTimestamp(), id],
    );

    const saved = await this.getById(id);
    if (!saved) {
      throw new RepositoryError('Updated quote could not be read.');
    }

    return saved;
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

function toDomain(row: QuoteRow): Quote {
  const fallbackItem = createLegacyQuoteItem(row);
  const items = parseQuoteItems(row.items_json) ?? [fallbackItem];
  const primaryItem = items[0] ?? fallbackItem;
  const subtotal = row.subtotal ?? sumQuoteItems(items);
  const discountTotal = row.discount_total ?? 0;

  return {
    id: row.id,
    designId: primaryItem.designId,
    jobId: row.job_id ?? null,
    customerId: row.customer_id ?? null,
    designName: row.design_name,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    note: row.note,
    status: row.status,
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
    total: row.total,
    message: row.message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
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

function createLegacyQuoteItem(row: QuoteRow): QuoteItem {
  return {
    id: `quote-item-${row.design_id}`,
    designId: row.design_id,
    designName: row.design_name,
    width: row.width,
    height: row.height,
    quantity: row.quantity,
    profileSystemName: row.profile_system_name,
    colorName: row.color_name,
    glassTypeName: row.glass_type_name,
    unitTotal: row.unit_total,
    lineTotal: row.total,
  };
}

function parseQuoteItems(value: string | null | undefined): QuoteItem[] | null {
  if (!value) {
    return null;
  }

  try {
    const parsed = JSON.parse(value) as QuoteItem[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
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
