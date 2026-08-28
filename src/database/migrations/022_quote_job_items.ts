import { DatabaseMigration } from './types';

export const quoteJobItemsMigration: DatabaseMigration = {
  id: '022_quote_job_items',
  async up(database) {
    const columns = await database.getAllAsync<{ name: string }>('PRAGMA table_info(quotes);');
    const existing = new Set(columns.map((column) => column.name));

    if (!existing.has('job_id')) {
      await database.execAsync('ALTER TABLE quotes ADD COLUMN job_id TEXT;');
    }

    if (!existing.has('customer_id')) {
      await database.execAsync('ALTER TABLE quotes ADD COLUMN customer_id TEXT;');
    }

    if (!existing.has('items_json')) {
      await database.execAsync('ALTER TABLE quotes ADD COLUMN items_json TEXT;');
    }

    if (!existing.has('subtotal')) {
      await database.execAsync('ALTER TABLE quotes ADD COLUMN subtotal REAL;');
    }

    if (!existing.has('discount_total')) {
      await database.execAsync('ALTER TABLE quotes ADD COLUMN discount_total REAL;');
    }

    await database.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_quotes_job_id
      ON quotes(job_id);
    `);
  },
};
