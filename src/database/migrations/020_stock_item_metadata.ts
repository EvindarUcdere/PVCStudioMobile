import { DatabaseMigration } from './types';

export const stockItemMetadataMigration: DatabaseMigration = {
  id: '020_stock_item_metadata',
  async up(database) {
    await database.execAsync(`
      ALTER TABLE stock_items ADD COLUMN metadata_json TEXT;
    `);
  },
};
