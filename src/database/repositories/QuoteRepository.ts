import { Quote, QuoteStatus } from '../../domain/quotes/entities/Quote';

export type SaveQuoteInput = Omit<
  Quote,
  'createdAt' | 'updatedAt' | 'jobId' | 'customerId' | 'items' | 'subtotal' | 'discountTotal'
> &
  Partial<Pick<Quote, 'jobId' | 'customerId' | 'items' | 'subtotal' | 'discountTotal'>>;

export interface QuoteRepository {
  save(input: SaveQuoteInput): Promise<Quote>;
  getById(id: string): Promise<Quote | null>;
  list(options?: { designId?: string; jobId?: string; limit?: number; offset?: number }): Promise<Quote[]>;
  updateStatus(id: string, status: QuoteStatus): Promise<Quote>;
}
