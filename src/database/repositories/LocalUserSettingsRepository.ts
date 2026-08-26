import { getDatabase } from '../client';
import { normalizeUserRole, UserRole } from '../../domain/access/userAccess';

const operatorNameKey = 'local_operator_name';
const legacyDeviceIdKey = 'local_device_id';
const userRoleKey = 'local_user_role';
const userRoleAuthenticatedKey = 'local_user_role_authenticated';

type MetadataRow = {
  value: string | null;
};

export async function getLocalOperatorName(): Promise<string | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<MetadataRow>(
    'SELECT value FROM app_metadata WHERE key = ? LIMIT 1;',
    [operatorNameKey],
  );
  const name = row?.value?.trim();
  return name ? name : null;
}

export async function saveLocalOperatorName(name: string): Promise<string | null> {
  const normalized = name.trim();
  const database = await getDatabase();
  await database.runAsync(
    `
      INSERT OR REPLACE INTO app_metadata (key, value, updated_at)
      VALUES (?, ?, ?);
    `,
    [operatorNameKey, normalized, new Date().toISOString()],
  );

  return normalized ? normalized : null;
}

export async function getLegacyLocalDeviceId(): Promise<string | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<MetadataRow>(
    'SELECT value FROM app_metadata WHERE key = ? LIMIT 1;',
    [legacyDeviceIdKey],
  );
  const deviceId = row?.value?.trim();
  return deviceId ? deviceId : null;
}

export async function getLocalUserRole(): Promise<UserRole> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<MetadataRow>(
    'SELECT value FROM app_metadata WHERE key = ? LIMIT 1;',
    [userRoleKey],
  );
  return normalizeUserRole(row?.value);
}

export async function saveLocalUserRole(role: UserRole): Promise<UserRole> {
  const normalized = normalizeUserRole(role);
  const database = await getDatabase();
  await database.runAsync(
    `
      INSERT OR REPLACE INTO app_metadata (key, value, updated_at)
      VALUES (?, ?, ?);
    `,
    [userRoleKey, normalized, new Date().toISOString()],
  );

  return normalized;
}

export async function isLocalUserRoleAuthenticated(): Promise<boolean> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<MetadataRow>(
    'SELECT value FROM app_metadata WHERE key = ? LIMIT 1;',
    [userRoleAuthenticatedKey],
  );
  return row?.value === 'true';
}

export async function saveLocalUserRoleAuthenticated(authenticated: boolean): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `
      INSERT OR REPLACE INTO app_metadata (key, value, updated_at)
      VALUES (?, ?, ?);
    `,
    [userRoleAuthenticatedKey, authenticated ? 'true' : 'false', new Date().toISOString()],
  );
}
