import { DatabaseMigration } from './types';

export const productionProfileVerifiedSourcesMigration: DatabaseMigration = {
  id: '019_production_profile_verified_sources',
  async up(database) {
    const verificationStatusColumn = await database.getFirstAsync<{ name: string }>(
      "SELECT name FROM pragma_table_info('production_profile_systems') WHERE name = 'verification_status' LIMIT 1;",
    );
    const sourceReferencesColumn = await database.getFirstAsync<{ name: string }>(
      "SELECT name FROM pragma_table_info('production_profile_systems') WHERE name = 'source_references_json' LIMIT 1;",
    );
    const profileCatalogColumn = await database.getFirstAsync<{ name: string }>(
      "SELECT name FROM pragma_table_info('production_profile_systems') WHERE name = 'profile_catalog_json' LIMIT 1;",
    );

    if (!verificationStatusColumn) {
      await database.execAsync(`
        ALTER TABLE production_profile_systems
        ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'draft';
      `);
    }

    if (!sourceReferencesColumn) {
      await database.execAsync(`
        ALTER TABLE production_profile_systems
        ADD COLUMN source_references_json TEXT NOT NULL DEFAULT '[]';
      `);
    }

    if (!profileCatalogColumn) {
      await database.execAsync(`
        ALTER TABLE production_profile_systems
        ADD COLUMN profile_catalog_json TEXT NOT NULL DEFAULT '[]';
      `);
    }
  },
};
