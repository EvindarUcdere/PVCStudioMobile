export const FIRESTORE_ROOT_COLLECTIONS = {
  companies: 'companies',
  users: 'users',
  licenses: 'licenses',
  profileCatalog: 'profileCatalog',
} as const;

export const COMPANY_COLLECTIONS = {
  settings: 'settings',
  sync: 'sync',

  customers: 'customers',
  designs: 'designs',
  jobProjects: 'jobProjects',
  quotes: 'quotes',

  paymentPlans: 'paymentPlans',
  paymentInstallments: 'paymentInstallments',
  cashTransactions: 'cashTransactions',

  stockItems: 'stockItems',
  stockConsumptions: 'stockConsumptions',
  inventoryItems: 'inventoryItems',
  stockMovements: 'stockMovements',
  inventoryRemnants: 'inventoryRemnants',

  activityLogs: 'activityLogs',

  productionProfileSystems: 'productionProfileSystems',
  productionRules: 'productionRules',
  productionProfilePrices: 'productionProfilePrices',
  productionOrders: 'productionOrders',
  productionOrderCounters: 'productionOrderCounters',
} as const;

export const SETTINGS_DOCUMENTS = {
  companyProfile: 'company-profile',
  pricingSettings: 'pricing-settings',
} as const;

export const SYNC_DOCUMENTS = {
  summary: 'summary',
} as const;

export const PROFILE_CATALOG_SCOPES = {
  global: 'global',
} as const;

export const PROFILE_CATALOG_COLLECTIONS = {
  brands: 'brands',
  systems: 'systems',
  profiles: 'profiles',
  profileDimensions: 'profileDimensions',
  profileSources: 'profileSources',
  profileCompatibilities: 'profileCompatibilities',
} as const;

export const FIRESTORE_MODULES = {
  workspace: [
    FIRESTORE_ROOT_COLLECTIONS.companies,
    FIRESTORE_ROOT_COLLECTIONS.users,
    FIRESTORE_ROOT_COLLECTIONS.licenses,
  ],
  sales: [
    COMPANY_COLLECTIONS.customers,
    COMPANY_COLLECTIONS.designs,
    COMPANY_COLLECTIONS.jobProjects,
    COMPANY_COLLECTIONS.quotes,
  ],
  finance: [
    COMPANY_COLLECTIONS.paymentPlans,
    COMPANY_COLLECTIONS.paymentInstallments,
    COMPANY_COLLECTIONS.cashTransactions,
  ],
  stock: [
    COMPANY_COLLECTIONS.stockItems,
    COMPANY_COLLECTIONS.stockConsumptions,
    COMPANY_COLLECTIONS.inventoryItems,
    COMPANY_COLLECTIONS.stockMovements,
    COMPANY_COLLECTIONS.inventoryRemnants,
  ],
  production: [
    COMPANY_COLLECTIONS.productionProfileSystems,
    COMPANY_COLLECTIONS.productionRules,
    COMPANY_COLLECTIONS.productionProfilePrices,
    COMPANY_COLLECTIONS.productionOrders,
    COMPANY_COLLECTIONS.productionOrderCounters,
  ],
  settings: [COMPANY_COLLECTIONS.settings, COMPANY_COLLECTIONS.sync],
  audit: [COMPANY_COLLECTIONS.activityLogs],
  catalog: [
    FIRESTORE_ROOT_COLLECTIONS.profileCatalog,
    PROFILE_CATALOG_COLLECTIONS.brands,
    PROFILE_CATALOG_COLLECTIONS.systems,
    PROFILE_CATALOG_COLLECTIONS.profiles,
    PROFILE_CATALOG_COLLECTIONS.profileDimensions,
    PROFILE_CATALOG_COLLECTIONS.profileSources,
    PROFILE_CATALOG_COLLECTIONS.profileCompatibilities,
  ],
} as const;

export type FirestoreRootCollection =
  (typeof FIRESTORE_ROOT_COLLECTIONS)[keyof typeof FIRESTORE_ROOT_COLLECTIONS];

export type CompanyCollection = (typeof COMPANY_COLLECTIONS)[keyof typeof COMPANY_COLLECTIONS];
