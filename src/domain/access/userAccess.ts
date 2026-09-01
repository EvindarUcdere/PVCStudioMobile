export type UserRole = 'ADMIN' | 'WORKSHOP' | 'DESIGNER';

export type UserPermission =
  | 'VIEW_ALL'
  | 'VIEW_PRICES'
  | 'EDIT_PRICES'
  | 'VIEW_COSTS'
  | 'VIEW_FINANCE'
  | 'MANAGE_SETTINGS'
  | 'VIEW_STOCK'
  | 'MANAGE_STOCK'
  | 'VIEW_WORKSHOP'
  | 'MANAGE_PRODUCTION'
  | 'VIEW_CUSTOMERS'
  | 'MANAGE_CUSTOMERS'
  | 'VIEW_DESIGNS'
  | 'MANAGE_DESIGNS'
  | 'VIEW_JOBS'
  | 'MANAGE_JOBS'
  | 'VIEW_QUOTES'
  | 'MANAGE_QUOTES';

export type UserAccessProfile = {
  role: UserRole;
  label: string;
  description: string;
  permissions: Set<UserPermission>;
};

const roleDefinitions: Record<UserRole, Omit<UserAccessProfile, 'permissions'> & { permissions: UserPermission[] }> = {
  ADMIN: {
    role: 'ADMIN',
    label: 'Tam Yetkili',
    description: 'Butun alanlari, fiyatlari, maliyetleri, ayarlari ve kullanici yetkilerini gorur.',
    permissions: [
      'VIEW_ALL',
      'VIEW_PRICES',
      'EDIT_PRICES',
      'VIEW_COSTS',
      'VIEW_FINANCE',
      'MANAGE_SETTINGS',
      'VIEW_STOCK',
      'MANAGE_STOCK',
      'VIEW_WORKSHOP',
      'MANAGE_PRODUCTION',
      'VIEW_CUSTOMERS',
      'MANAGE_CUSTOMERS',
      'VIEW_DESIGNS',
      'MANAGE_DESIGNS',
      'VIEW_JOBS',
      'MANAGE_JOBS',
      'VIEW_QUOTES',
      'MANAGE_QUOTES',
    ],
  },
  WORKSHOP: {
    role: 'WORKSHOP',
    label: 'Atolye',
    description: 'Atolyeye gonderilen uretim kayitlarini, imalat recetesini ve uretim asamasini kullanir.',
    permissions: ['VIEW_WORKSHOP', 'MANAGE_PRODUCTION', 'VIEW_JOBS', 'VIEW_STOCK'],
  },
  DESIGNER: {
    role: 'DESIGNER',
    label: 'Tasarim / Is Emri',
    description: 'Musteri, tasarim ve is emri olusturur; fiyat, maliyet, finans ve teknik stok ayarlarini gormez.',
    permissions: [
      'VIEW_CUSTOMERS',
      'MANAGE_CUSTOMERS',
      'VIEW_DESIGNS',
      'MANAGE_DESIGNS',
      'VIEW_JOBS',
      'MANAGE_JOBS',
    ],
  },
};

export const userRoleOptions = Object.values(roleDefinitions).map((role) => ({
  value: role.role,
  label: role.label,
  description: role.description,
}));

export function getUserAccessProfile(role: UserRole): UserAccessProfile {
  const definition = roleDefinitions[role] ?? roleDefinitions.ADMIN;
  return {
    ...definition,
    permissions: new Set(definition.permissions),
  };
}

export function normalizeUserRole(value: string | null | undefined): UserRole {
  if (value === 'ADMIN' || value === 'WORKSHOP' || value === 'DESIGNER') {
    return value;
  }

  return 'ADMIN';
}

export function hasPermission(role: UserRole, permission: UserPermission): boolean {
  const access = getUserAccessProfile(role);
  return access.permissions.has('VIEW_ALL') || access.permissions.has(permission);
}
