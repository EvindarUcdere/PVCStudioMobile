import { DatabaseMigration } from './types';

export const productionCuttingRulesMigration: DatabaseMigration = {
  id: '021_production_cutting_rules',
  async up(database) {
    const cuttingRulesColumn = await database.getFirstAsync<{ name: string }>(
      "SELECT name FROM pragma_table_info('production_profile_systems') WHERE name = 'cutting_rules_json' LIMIT 1;",
    );

    if (!cuttingRulesColumn) {
      await database.execAsync(`
        ALTER TABLE production_profile_systems
        ADD COLUMN cutting_rules_json TEXT NOT NULL DEFAULT '[]';
      `);
    }
  },
};
